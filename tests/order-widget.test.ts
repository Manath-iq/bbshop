import { deflateSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { createHmac } from "node:crypto";
import { Hono } from "hono";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { orderWidgetHtml, widgetCaption, widgetData, widgetPreview } from "../shared/order-widget";
import { type Order, type Snapshot } from "../shared/domain";
import { deliverWidgets, telegram } from "../worker/telegram";
import { handleError, type App } from "../worker/base";
import { type Env } from "../worker/base";

const order: Order = {
  id: "order-1", num: 42, status: "preparing", version: 3,
  early: 1797001200000, eta: 1797001800000, start: 1797000000000,
  requested: null, created: 1797000000000, total: 36900,
  items: [{ name: "Chocolate Banana", qty: 1 } as Snapshot], note: "", reason: "",
};

afterEach(() => vi.unstubAllGlobals());

it("fits Telegram's HTML and compressed limits", () => {
  expect(Buffer.byteLength(orderWidgetHtml)).toBeLessThanOrEqual(32768);
  expect(deflateSync(orderWidgetHtml, { level: 9 }).length).toBeLessThanOrEqual(4096);
});

it("bounds Unicode state and keeps totals from the order snapshot", () => {
  const large = { ...order, items: Array.from({ length: 20 }, () => ({ name: "🥤".repeat(200), qty: 10 } as Snapshot)), reason: "я".repeat(300) };
  const data = widgetData(large);
  expect(Buffer.byteLength(data)).toBeLessThanOrEqual(1024);
  expect(JSON.parse(data)).toMatchObject({ number: "BB-042", more: 18, total: "369 ₽" });
  expect(widgetCaption(large).length).toBeLessThanOrEqual(1024);
});

it("keeps untrusted names out of executable preview markup", () => {
  const source = widgetPreview({ ...order, items: [{ name: '</script><img src=x onerror=alert(1)>', qty: 1 } as Snapshot] });
  expect(source).not.toContain('<img src=x');
  expect(source).toContain('\\u003c');
  expect(widgetCaption({ ...order, status: "ready" })).toContain("Покажите номер");
});

it("keeps the caption short without repeating products or the address", () => {
  const caption = widgetCaption(order, true);
  expect(caption).toContain("BB-042 · Готовим");
  expect(caption).toContain("369 ₽");
  expect(caption).toContain("Пробный заказ — без оплаты и выдачи.");
  expect(caption).not.toContain("Chocolate Banana");
  expect(caption).not.toContain("Рамус Молл");
  expect(caption.length).toBeLessThan(160);
  expect(caption).toContain("примерно к ");
  expect(caption).not.toMatch(/\d{2}:\d{2}–\d{2}:\d{2}/);
});

function environment(messageId: number | null = null) {
  const writes: unknown[][] = [];
  const sqlite = new DatabaseSync(":memory:");
  onTestFinished(() => sqlite.close());
  for (const migration of ["0001.sql", "0002_order_widgets.sql", "0003_demo_telegram.sql"])
    sqlite.exec(readFileSync("migrations/" + migration, "utf8"));
  sqlite.prepare(`INSERT INTO orders(id,scope,uid,day,num,status,version,start,early,eta,total,items,reason,notify)
    VALUES(?, 'live', '123', '2026-12-11', ?, ?, ?, ?, ?, ?, ?, ?, '', 1)`)
    .run(order.id, order.num, order.status, order.version, order.start, order.early, order.eta, order.total, JSON.stringify(order.items));
  sqlite.prepare("UPDATE order_widgets SET message_id=?").run(messageId);
  const db = {
    prepare(query: string) {
      let params: SQLInputValue[] = [];
      return {
        bind(...values: SQLInputValue[]) { params = values; return this; },
        async all() { return { results: sqlite.prepare(query).all(...params) }; },
        async first() { return sqlite.prepare(query).get(...params) ?? null; },
        async run() { if (query.includes("delivered_version=")) writes.push(params); return { meta: sqlite.prepare(query).run(...params) }; },
      };
    },
  };
  return { env: { DB: db as unknown as D1Database, APP_MODE: "production", TELEGRAM_BOT_TOKEN: "test", BOT_USERNAME: "bbshop_robot" } as Env, writes, sqlite };
}

it("creates the widget once and stores its Telegram message id", async () => {
  const { env, writes } = environment();
  const fetcher = vi.fn().mockResolvedValue(Response.json({ ok: true, result: { message_id: 77 } }));
  vi.stubGlobal("fetch", fetcher);
  await deliverWidgets(env);
  expect(fetcher.mock.calls[0][0]).toMatch(/\/sendPhoto$/);
  expect(fetcher.mock.calls[0][1].body.get("caption")).toBe(widgetCaption(order));
  expect(writes[0].slice(0, 5)).toEqual([77, 1, 3, 3, "sent"]);
});

it("edits existing data and caption, treating identical content as delivered", async () => {
  const { env, writes } = environment(77);
  const fetcher = vi.fn().mockImplementation(() => Promise.resolve(Response.json({ ok: false, error_code: 400, description: "Bad Request: message is not modified" })));
  vi.stubGlobal("fetch", fetcher);
  await deliverWidgets(env);
  expect(fetcher.mock.calls.map((call) => call[0].split("/").at(-1))).toEqual(["editMessageWidgetData", "editMessageCaption"]);
  expect(writes[0][4]).toBe("sent");
});

it("edits the existing photo instead of sending a second message", async () => {
  const { env, sqlite } = environment(77);
  sqlite.prepare("UPDATE order_widgets SET message_kind='photo'").run();
  const fetcher = vi.fn().mockResolvedValue(Response.json({ ok: true, result: { message_id: 77 } }));
  vi.stubGlobal("fetch", fetcher);
  await deliverWidgets(env);
  expect(fetcher.mock.calls[0][0]).toMatch(/\/editMessageMedia$/);
  expect(fetcher.mock.calls[0][1].body.get("message_id")).toBe("77");
  expect(sqlite.prepare("SELECT message_kind,message_id FROM order_widgets").get()).toMatchObject({ message_kind: "photo", message_id: 77 });
});

it("retries flood limits and keeps demo isolated", async () => {
  const { env, writes } = environment();
  const fetcher = vi.fn().mockResolvedValue(Response.json({ ok: false, error_code: 429, parameters: { retry_after: 90 } }));
  vi.stubGlobal("fetch", fetcher);
  await deliverWidgets(env);
  expect(writes[0][4]).toBe("queued");
  expect(Number(writes[0][7])).toBeGreaterThan(Date.now() + 85000);
  await deliverWidgets({ ...env, APP_MODE: "demo" });
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it("keeps a concurrent status update queued and preserves the message id", async () => {
  const { env, sqlite } = environment();
  vi.stubGlobal("fetch", vi.fn().mockImplementation(() => {
    sqlite.prepare("UPDATE orders SET status='ready',version=version+1 WHERE id=?").run(order.id);
    return Promise.resolve(Response.json({ ok: true, result: { message_id: 77 } }));
  }));
  await deliverWidgets(env);
  expect(sqlite.prepare("SELECT state,delivered_version,message_id,lease FROM order_widgets").get()).toMatchObject({
    state: "queued", delivered_version: 3, message_id: 77, lease: null,
  });
});

it("sends demo widgets only to the verified recipient, never to the demo uid", async () => {
  const { env, sqlite } = environment();
  sqlite.prepare("UPDATE orders SET scope='demo-scope' WHERE id=?").run(order.id);
  sqlite.prepare("INSERT INTO telegram_recipients VALUES('123','726186585')").run();
  const fetcher = vi.fn().mockResolvedValue(Response.json({ ok: true, result: { message_id: 88 } }));
  vi.stubGlobal("fetch", fetcher);
  await deliverWidgets({ ...env, APP_MODE: "demo" });
  const payload = fetcher.mock.calls[0][1].body as FormData;
  expect(payload.get("chat_id")).toBe("726186585");
  expect(payload.get("caption")).toContain("Пробный заказ");
});

it("does not send anonymous browser demo orders", async () => {
  const { env, sqlite } = environment();
  sqlite.prepare("UPDATE orders SET scope='anonymous' WHERE id=?").run(order.id);
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  await deliverWidgets({ ...env, APP_MODE: "demo" });
  expect(fetcher).not.toHaveBeenCalled();
});

it("links only signed Telegram identities and reuses their isolated demo catalog", async () => {
  const { env, sqlite } = environment();
  env.APP_MODE = "demo";
  sqlite.prepare("INSERT INTO catalog VALUES('seed','products','water',0,'{}')").run();
  const app = new Hono<App>();
  app.onError(handleError);
  app.route("/", telegram);
  function initData(id: number) {
    const params = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: "Тест" }) });
    params.sort();
    const key = createHmac("sha256", "WebAppData").update("test").digest();
    params.set("hash", createHmac("sha256", key).update([...params].map(([k,v]) => `${k}=${v}`).join("\n")).digest("hex"));
    return params.toString();
  }
  const authenticate = (raw: string) => app.request("https://example.test/api/auth/telegram", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ initData: raw }),
  }, env);
  expect((await authenticate(initData(726186585))).status).toBe(200);
  expect((await authenticate(initData(726186585))).status).toBe(200);
  expect(sqlite.prepare("SELECT count(*) AS count FROM telegram_recipients").get()?.count).toBe(1);
  expect(sqlite.prepare("SELECT count(*) AS count FROM catalog WHERE scope<>'seed'").get()?.count).toBe(1);
  expect((await authenticate(initData(726186585).replace("726186585", "111111111"))).status).toBe(401);
  expect((await authenticate(initData(222222222))).status).toBe(200);
  expect(sqlite.prepare("SELECT count(DISTINCT uid) AS count FROM telegram_recipients").get()?.count).toBe(2);
});

it("serves avatar bytes for the authenticated recipient without exposing the bot token", async () => {
  const { env, sqlite } = environment();
  env.APP_MODE = "demo";
  sqlite.prepare("INSERT INTO telegram_recipients VALUES('123','726186585')").run();
  const app = new Hono<App>();
  app.use("*", async (c, next) => {
    c.set("user", { uid: "123", scope: "demo-scope", role: "client", name: "Тест" });
    await next();
  });
  app.route("/", telegram);
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json({ ok: true, result: { photos: [[{ width: 160, file_id: "photo" }]] } }))
    .mockResolvedValueOnce(Response.json({ ok: true, result: { file_path: "photos/file_1.jpg" } }))
    .mockResolvedValueOnce(new Response(new Uint8Array([255, 216, 255]), { headers: { "Content-Type": "image/jpeg" } }));
  vi.stubGlobal("fetch", fetcher);
  const response = await app.request("https://example.test/api/me/avatar?user_id=999", {}, env);
  expect(response.status).toBe(200);
  expect(response.headers.get("Content-Type")).toBe("image/jpeg");
  expect(response.headers.get("Cache-Control")).toContain("no-store");
  expect(JSON.parse(fetcher.mock.calls[0][1].body).user_id).toBe("726186585");
  expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([255, 216, 255]);
  expect(response.headers.get("Location")).toBeNull();
});

it("does not fetch an avatar for an anonymous demo session", async () => {
  const { env } = environment();
  env.APP_MODE = "demo";
  const app = new Hono<App>();
  app.use("*", async (c, next) => {
    c.set("user", { uid: "anonymous", scope: "anonymous", role: "client", name: "Гость" });
    await next();
  });
  app.route("/", telegram);
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  expect((await app.request("https://example.test/api/me/avatar", {}, env)).status).toBe(404);
  expect(fetcher).not.toHaveBeenCalled();
});
