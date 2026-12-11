import { Hono } from "hono";
import { type App, body, sql, session, readSession, demo, fail, order, type Env } from "./base";
import { statuses, numberLabel, rub, type Snapshot } from "../shared/domain";
import { widgetCaption, widgetData } from "../shared/order-widget";
import { renderOrderCard } from "./order-card";
import { z } from "zod";
export const telegram = new Hono<App>();
const app = telegram;
const bytes = (s: string) => new TextEncoder().encode(s);
async function key(raw: BufferSource) {
  return crypto.subtle.importKey(
    "raw",
    raw,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}
export async function verifyInit(raw: string, token: string, now = Date.now()) {
  const p = new URLSearchParams(raw),
    hex = p.get("hash") || "",
    age = now / 1000 - Number(p.get("auth_date"));
  if (
    !/^[a-f0-9]{64}$/.test(hex) ||
    !Number.isFinite(age) ||
    age < -30 ||
    age > 3600 ||
    new Set(p.keys()).size !== p.size
  )
    return null;
  p.delete("hash");
  p.sort();
  const secret = await crypto.subtle.sign(
    "HMAC",
    await key(bytes("WebAppData")),
    bytes(token),
  );
  if (
    !(await crypto.subtle.verify(
      "HMAC",
      await key(secret),
      Uint8Array.from(hex.match(/../g)!, (x) => parseInt(x, 16)),
      bytes([...p].map(([k, v]) => k + "=" + v).join("\n")),
    ))
  )
    return null;
  try {
    return z
      .object({
        id: z.number().int().positive(), first_name: z.string(),
        last_name: z.string().optional(),
        username: z.string().max(64).optional(),
        photo_url: z.string().url().startsWith("https://").optional(),
      })
      .parse(JSON.parse(p.get("user") || ""));
  } catch {
    return null;
  }
}
app.post("/api/auth/telegram", async (c) => {
  if (!c.env.TELEGRAM_BOT_TOKEN)
    return fail(403, "Telegram не подключён");
  const { initData } = await body(
      c,
      z.object({ initData: z.string().max(12000) }),
    ),
    u = await verifyInit(initData, c.env.TELEGRAM_BOT_TOKEN);
  if (!u) return fail(401, "Откройте приложение заново в Telegram");
  if (demo(c)) {
    const current = await readSession(c);
    const currentRecipient = current
      ? await sql(c, "SELECT telegram_id FROM telegram_recipients WHERE uid=?", current.uid).first()
      : null;
    // Keep an existing anonymous demo's orders when linking it for the first time.
    // Never reassign a demo already owned by another Telegram account.
    const candidate = current && !currentRecipient ? current.uid : crypto.randomUUID();
    await sql(c, "INSERT OR IGNORE INTO telegram_recipients(uid,telegram_id) VALUES(?,?)", candidate, String(u.id)).run();
    const recipient = await sql(c, "SELECT uid FROM telegram_recipients WHERE telegram_id=?", String(u.id)).first<{ uid: string }>();
    if (!recipient) return fail(409, "Откройте приложение заново в Telegram");
    await sql(c, "INSERT OR IGNORE INTO catalog SELECT ?,kind,id,rank,data FROM catalog WHERE scope='seed'", recipient.uid).run();
    return session(c, { uid: recipient.uid, scope: recipient.uid, name: [u.first_name, u.last_name].filter(Boolean).join(" "), role: "client", username: u.username, photoUrl: u.photo_url || "/api/me/avatar" });
  }
  return session(c, {
    uid: String(u.id),
    scope: "live",
    role: c.env.STAFF_TELEGRAM_IDS?.split(",")
      .map((s) => s.trim())
      .includes(String(u.id))
      ? "staff"
      : "client",
    name: [u.first_name, u.last_name].filter(Boolean).join(" "),
    username: u.username,
    photoUrl: u.photo_url || "/api/me/avatar",
  });
});
app.get("/api/me/avatar", async (c) => {
  if (!c.env.TELEGRAM_BOT_TOKEN) return c.body(null, 404);
  const user = c.get("user");
  const recipient = demo(c)
    ? await sql(c, "SELECT telegram_id FROM telegram_recipients WHERE uid=?", user.uid).first<{ telegram_id: string }>()
    : { telegram_id: user.uid };
  if (!recipient) return c.body(null, 404);
  try {
    const root = "https://api.telegram.org/bot" + c.env.TELEGRAM_BOT_TOKEN;
    const photosResponse = await fetch(root + "/getUserProfilePhotos", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: recipient.telegram_id, limit: 1 }),
      signal: AbortSignal.timeout(5000),
    });
    const photos = await photosResponse.json() as { ok: boolean; result?: { photos: { file_id: string; width: number }[][] } };
    const sizes = photos.result?.photos[0];
    const photo = sizes?.find((size) => size.width >= 160) ?? sizes?.[0];
    if (!photos.ok || !photo) return c.body(null, 404);
    const fileResponse = await fetch(root + "/getFile", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: photo.file_id }), signal: AbortSignal.timeout(5000),
    });
    const file = await fileResponse.json() as { ok: boolean; result?: { file_path: string } };
    const path = file.result?.file_path;
    if (!file.ok || !path || !/^[\w/-]+\.[a-zA-Z0-9]+$/.test(path) || path.includes("..")) return c.body(null, 404);
    const image = await fetch("https://api.telegram.org/file/bot" + c.env.TELEGRAM_BOT_TOKEN + "/" + path, { signal: AbortSignal.timeout(5000), redirect: "error" });
    if (!image.ok) return c.body(null, 502);
    // Keep bot-token file URLs on the server; stream only the image to its owner.
    return new Response(image.body, { headers: {
      "Content-Type": "image/jpeg", "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    } });
  } catch { return c.body(null, 502); }
});
async function bot(env: Env, payload: object, method = "sendMessage") {
  const r = await fetch(
    "https://api.telegram.org/bot" + env.TELEGRAM_BOT_TOKEN + "/" + method,
    {
      method: "POST",
      headers: payload instanceof FormData ? undefined : { "Content-Type": "application/json" },
      body: payload instanceof FormData ? payload : JSON.stringify(payload),
      signal: AbortSignal.timeout(8000),
    },
  );
  return (await r.json()) as {
    ok: boolean;
    result?: { message_id: number };
    description?: string;
    error_code?: number;
    parameters?: { retry_after?: number };
  };
}
app.post("/api/telegram/webhook", async (c) => {
  if (
    !c.env.TELEGRAM_BOT_TOKEN ||
    !c.env.TELEGRAM_WEBHOOK_SECRET ||
    c.req.header("X-Telegram-Bot-Api-Secret-Token") !==
      c.env.TELEGRAM_WEBHOOK_SECRET
  )
    fail(403, "Доступ закрыт");
  const u = await body(
    c,
    z.object({
      update_id: z.number().int(),
      message: z
        .object({
          text: z.string().optional(),
          chat: z.object({ id: z.number(), type: z.string() }),
        })
        .optional(),
    }),
  );
  const seen = await sql(
    c,
    "INSERT OR IGNORE INTO telegram_updates VALUES(?,?)",
    u.update_id,
    Date.now(),
  ).run();
  if (
    seen.meta.changes &&
    u.message?.chat.type === "private" &&
    /^\/(start|help)\b/.test(u.message.text || "")
  ) {
    const origin = c.env.APP_URL || new URL(c.req.url).origin;
    const button = (text: string, path: string) => ({
      text, web_app: { url: new URL(path, origin).href },
    });
    const markup = {
      inline_keyboard: [
        [button("🍓 Выбрать из меню", "/menu")],
        [button("🥤 Собрать микс", "/mix"), button("🧾 Мои заказы", "/orders")],
      ],
    };
    const welcome = /^\/start\b/.test(u.message.text || "");
    const text = welcome
      ? "<b>Что смешаем сегодня?</b> 🥤\n\nБархатная ваниль, шоколад с бананом или что-нибудь ягодное? Выбирай в меню. Если хочется свой вкус — заходи в Mix Lab и собери коктейль с нуля."
      : "<b>Как заказать в BB SHOP</b>\n\nВыбери напиток или перекус, добавь в корзину и оформи заказ. В разделе «Мои заказы» появятся его номер и статус.";
    const caption = text + (demo(c) ? "\n\n<i>Сейчас бар в деморежиме — можно попробовать оформить заказ.</i>" : "");
    const common = { chat_id: u.message.chat.id, reply_markup: markup, parse_mode: "HTML" };
    try {
      const result = welcome
        ? await bot(c.env, { ...common, photo: new URL("/images/bot-welcome.jpg", origin).href, caption }, "sendPhoto")
        : await bot(c.env, { ...common, text: caption });
      if (!result.ok) throw Error("bot unavailable");
    } catch (error) {
      await sql(
        c,
        "DELETE FROM telegram_updates WHERE id=?",
        u.update_id,
      ).run();
      throw error;
    }
  }
  return c.json({ ok: true });
});
export async function deliverWidgets(env: Env) {
  if (!env.TELEGRAM_BOT_TOKEN) return;
  const rows = (await env.DB.prepare(
    "SELECT w.oid FROM order_widgets w JOIN orders o ON o.id=w.oid LEFT JOIN telegram_recipients r ON r.uid=o.uid WHERE w.state='queued' AND w.next<=? AND w.lease_until<? AND o.notify=1 AND ((?='demo' AND o.scope<>'live' AND r.telegram_id IS NOT NULL) OR (?<>'demo' AND o.scope='live')) ORDER BY w.next LIMIT 3",
  ).bind(Date.now(), Date.now(), env.APP_MODE ?? "", env.APP_MODE ?? "").all<{ oid: string }>()).results;
  await Promise.all(rows.map(async ({ oid }) => {
    const lease = crypto.randomUUID();
    const locked = await env.DB.prepare(
      "UPDATE order_widgets SET lease=?,lease_until=? WHERE oid=? AND state='queued' AND lease_until<?",
    ).bind(lease, Date.now() + 120000, oid, Date.now()).run();
    if (!locked.meta.changes) return;
    const row = await env.DB.prepare(
      "SELECT o.*,w.message_id,w.message_kind,w.attempts,COALESCE(r.telegram_id,o.uid) AS chat_id FROM orders o JOIN order_widgets w ON w.oid=o.id LEFT JOIN telegram_recipients r ON r.uid=o.uid WHERE o.id=?",
    ).bind(oid).first();
    if (!row) return;
    const current = order(row);
    let messageId = row.message_id as number | null;
    const isDemo = env.APP_MODE === "demo";
    const caption = widgetCaption(current, isDemo);
    let result;
    try {
      if (messageId && row.message_kind === "widget") {
        result = await bot(env, {
          chat_id: row.chat_id, message_id: messageId, chat_data: widgetData(current, isDemo),
        }, "editMessageWidgetData");
        if (result.description?.includes("message is not modified")) result.ok = true;
        if (result.ok) {
          result = await bot(env, { chat_id: row.chat_id, message_id: messageId, caption }, "editMessageCaption");
          if (result.description?.includes("message is not modified")) result.ok = true;
        }
      } else {
        const image = await renderOrderCard(current, isDemo);
        const payload = new FormData();
        payload.set("chat_id", String(row.chat_id));
        payload.set("reply_markup", JSON.stringify({ inline_keyboard: [[{
          text: "Открыть заказ",
          url: "https://t.me/" + env.BOT_USERNAME + "?startapp=order_" + oid,
        }]] }));
        payload.set("card", new Blob([new Uint8Array(image)], { type: "image/png" }), "order.png");
        if (messageId) {
          payload.set("message_id", String(messageId));
          payload.set("media", JSON.stringify({ type: "photo", media: "attach://card", caption }));
          result = await bot(env, payload, "editMessageMedia");
          if (result.description?.includes("message is not modified")) result.ok = true;
        } else {
          payload.set("photo", "attach://card");
          payload.set("caption", caption);
          result = await bot(env, payload, "sendPhoto");
          messageId = result.result?.message_id ?? null;
          if (result.ok && !messageId) result = { ok: false, error_code: 503 };
        }
      }
    } catch {
      result = { ok: false, error_code: 503 };
    }
    const attempts = Number(row.attempts) + 1;
    const state = result.ok ? "sent" : attempts >= 6 || [400, 403].includes(result.error_code ?? 0) ? "failed" : "queued";
    // A newer order version can arrive during the API call. Keep it queued;
    // never acknowledge that newer state using this older response.
    await env.DB.prepare(`UPDATE order_widgets SET message_id=COALESCE(?,message_id),
      delivered_version=CASE WHEN ? THEN ? ELSE delivered_version END,
      state=CASE WHEN (SELECT version FROM orders WHERE id=order_widgets.oid)>? THEN 'queued' ELSE ? END,
      attempts=CASE WHEN (SELECT version FROM orders WHERE id=order_widgets.oid)>? THEN 0 ELSE ? END,
      next=?,message_kind=CASE WHEN ? THEN 'photo' ELSE message_kind END,
      lease=NULL,lease_until=0 WHERE oid=? AND lease=?`)
      .bind(messageId, +result.ok, current.version, current.version, state,
        current.version, attempts, result.ok ? 0 : Date.now() + 1000 * (result.parameters?.retry_after ?? 2 ** (attempts + 2)), +(messageId != null && (row.message_id == null || row.message_kind === "photo")), oid, lease).run();
  }));
}

export async function deliver(env: Env) {
  await Promise.all([deliverWidgets(env), deliverNotifications(env)]);
}

async function deliverNotifications(env: Env) {
  if (!env.TELEGRAM_BOT_TOKEN) return;
  const now = Date.now(),
    db = env.DB;
  const rows = (
    await db
      .prepare(
        "SELECT n.id,n.attempts,COALESCE(r.telegram_id,o.uid) AS uid,o.id AS oid,o.num,o.total,o.items,e.status,e.reason FROM notifications n JOIN orders o ON o.id=n.oid JOIN events e ON e.oid=n.oid AND e.version=n.version LEFT JOIN telegram_recipients r ON r.uid=o.uid WHERE n.state='queued' AND n.next<=? AND n.lease<? AND ((?='demo' AND o.scope<>'live' AND r.telegram_id IS NOT NULL) OR (?<>'demo' AND o.scope='live')) LIMIT 10",
      )
      .bind(now, now, env.APP_MODE ?? "", env.APP_MODE ?? "")
      .all<{
        id: number;
        uid: string;
        oid: string;
        num: number;
        total: number;
        items: string;
        attempts: number;
        status: string;
        reason: string;
      }>()
  ).results;
  for (const n of rows) {
    const locked = await db
      .prepare(
        "UPDATE notifications SET lease=?,attempts=attempts+1 WHERE id=? AND lease<? AND state='queued'",
      )
      .bind(now + 60000, n.id, now)
      .run();
    if (!locked.meta.changes) continue;
    const result = await bot(env, {
      chat_id: n.uid,
      text:
        (env.APP_MODE === "demo" ? "BB SHOP · Пробный заказ · " : "BB SHOP · ") +
        numberLabel(n.num) +
        " · " +
        statuses[n.status] +
        "\n" +
        (JSON.parse(n.items) as Snapshot[])
          .map((x) => x.name + " × " + x.qty)
          .join("\n") +
        "\n" +
        rub(n.total) +
        (env.APP_MODE === "demo" ? " · без оплаты и выдачи\nРамус Молл\n" : " · при получении\nРамус Молл\n") +
        n.reason,
      reply_markup: {
        inline_keyboard: [
          [
            {
              text: "Открыть заказ",
              url:
                "https://t.me/" + env.BOT_USERNAME + "?startapp=order_" + n.oid,
            },
          ],
        ],
      },
    }).catch(() => ({ ok: false, error_code: 503, parameters: undefined }));
    const state = result.ok
      ? "sent"
      : n.attempts >= 5 || [400, 403].includes(result.error_code ?? 0)
        ? "failed"
        : "queued";
    await db
      .prepare(
        "UPDATE notifications SET state=?,next=?,lease=0 WHERE id=? AND lease=?",
      )
      .bind(
        state,
        Date.now() +
          1000 * (result.parameters?.retry_after ?? 2 ** (n.attempts + 3)),
        n.id,
        now + 60000,
      )
      .run();
  }
}
app.post("/api/staff/notifications/:id/retry", async (c) => {
  const r = await sql(
    c,
    "UPDATE notifications SET state='queued',attempts=0,next=0 WHERE id=? AND state='failed' AND oid IN (SELECT id FROM orders WHERE scope=?)",
    c.req.param("id"),
    c.get("user").scope,
  ).run();
  if (!r.meta.changes) fail(409, "Повтор недоступен");
  c.executionCtx.waitUntil(deliver(c.env));
  return c.json({ ok: true });
});

app.post("/api/staff/orders/:id/widget/retry", async (c) => {
  const result = await sql(c,
    "UPDATE order_widgets SET state='queued',attempts=0,next=0 WHERE oid=? AND state='failed' AND lease_until<? AND oid IN (SELECT id FROM orders WHERE scope=? AND notify=1)",
    c.req.param("id"), Date.now(), c.get("user").scope,
  ).run();
  if (!result.meta.changes) fail(409, "Повтор недоступен");
  c.executionCtx.waitUntil(deliverWidgets(c.env));
  return c.json({ ok: true });
});
