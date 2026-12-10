import { deflateSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { orderWidgetHtml, widgetCaption, widgetData, widgetPreview } from "../shared/order-widget";
import { type Order, type Snapshot } from "../shared/domain";
import { deliverWidgets } from "../worker/telegram";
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

function environment(messageId: number | null = null) {
  const writes: unknown[][] = [];
  const sqlite = new DatabaseSync(":memory:");
  onTestFinished(() => sqlite.close());
  for (const migration of ["0001.sql", "0002_order_widgets.sql"])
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
  expect(fetcher.mock.calls[0][0]).toMatch(/\/sendWidget$/);
  expect(JSON.parse(fetcher.mock.calls[0][1].body).chat_data).toBe(widgetData(order));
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
