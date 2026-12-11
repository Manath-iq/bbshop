import { Hono, type Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import type { Food, Ingredient, Order } from "../shared/domain";
export type Env = {
  DB: D1Database;
  APP_MODE?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
  STAFF_TELEGRAM_IDS?: string;
  BOT_USERNAME?: string;
  APP_URL?: string;
};
type Session = { uid: string; scope: string; role: string; name: string; username?: string; photoUrl?: string };
export type App = { Bindings: Env; Variables: { user: Session; rid: string } };
export type C = Context<App>;
export const app = new Hono<App>();
export class Fault extends Error {
  constructor(
    public status: 400 | 401 | 403 | 404 | 409 | 422 | 429,
    message: string,
  ) {
    super(message);
  }
}
export function fail(status: Fault["status"], msg: string): never {
  throw new Fault(status, msg);
}
export const digest = async (s: string) =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)),
    ),
    (n) => n.toString(16).padStart(2, "0"),
  ).join("");
export const sql = (c: C, q: string, ...v: (string | number | null)[]) =>
  c.env.DB.prepare(q).bind(...v);
export const body = async <T>(c: C, schema: z.ZodType<T>) =>
  schema.parse(
    await c.req.json().catch(() => fail(422, "Проверьте формат запроса")),
  );
export const demo = (c: C) => c.env.APP_MODE === "demo";
export async function session(c: C, u: Session, staff = false) {
  const token = crypto.randomUUID() + crypto.randomUUID();
  await sql(
    c,
    "INSERT INTO sessions VALUES(?,?,?,?,?,?)",
    await digest(token),
    u.uid,
    u.scope,
    u.role,
    u.name,
    Date.now() + 86400000,
  ).run();
  setCookie(c, staff ? "bb_staff" : "bb_session", token, {
    httpOnly: true,
    secure: new URL(c.req.url).protocol === "https:",
    sameSite: "Lax",
    path: "/",
    maxAge: 86400,
  });
  return c.json({ name: u.name, role: u.role, demo: demo(c), username: u.username, photoUrl: u.photoUrl });
}
export async function readSession(c: C, staff = false) {
  const t = getCookie(c, staff ? "bb_staff" : "bb_session");
  if (!t) return null;
  const u = await sql(
    c,
    "SELECT uid,scope,role,name FROM sessions WHERE hash=? AND expires>?",
    await digest(t),
    Date.now(),
  ).first<Session>();
  return u && (demo(c) ? u.scope !== "live" : u.scope === "live") ? u : null;
}
export const catalog = async <T extends Food | Ingredient>(
  c: C,
  kind: string,
) =>
  (
    await sql(
      c,
      "SELECT data FROM catalog WHERE scope=? AND kind=? ORDER BY rank",
      c.get("user").scope,
      kind,
    ).all<{ data: string }>()
  ).results.map((x) => JSON.parse(x.data) as T);
export function order(row: Record<string, unknown>): Order {
  const {
    id,
    num,
    status,
    version,
    start,
    eta,
    early,
    requested,
    total,
    note,
    reason,
    created,
    items,
  } = row;
  return {
    id,
    num,
    status,
    version,
    start,
    eta,
    early,
    requested,
    total,
    note,
    reason,
    created,
    items: JSON.parse(String(items)),
  } as Order;
}
export const handleError = (e: Error, c: C) => {
  const bad = e instanceof z.ZodError;
  const conflict = /slot_conflict|UNIQUE constraint/.test(e.message);
  const status =
    e instanceof Fault ? e.status : bad ? 422 : conflict ? 409 : 500;
  return c.json(
    {
      requestId: c.get("rid"),
      error: {
        code: "HTTP_" + status,
        message:
          e instanceof Fault
            ? e.message
            : bad
              ? "Проверьте введённые значения"
              : conflict
                ? "Данные изменились. Обновите и подтвердите ещё раз"
                : "Не удалось выполнить операцию",
      },
    },
    status,
  );
};
app.onError(handleError);
app.use("/api/*", async (c, next) => {
  c.set("rid", crypto.randomUUID());
  c.header("Cache-Control", "no-store");
  c.header("X-Content-Type-Options", "nosniff");
  if (!["GET", "HEAD"].includes(c.req.method)) {
    if (
      c.req.header("Origin") &&
      c.req.header("Origin") !== new URL(c.req.url).origin
    )
      fail(403, "Недопустимый источник");
    if (
      Number(c.req.header("content-length")) > 32768 ||
      (await c.req.raw.clone().arrayBuffer()).byteLength > 32768
    )
      fail(422, "Слишком большой запрос");
  }
  if (
    c.req.path.startsWith("/api/auth/") ||
    (c.req.path === "/api/orders" && c.req.method === "POST") ||
    c.req.path.endsWith("/webhook")
  ) {
    const now = Date.now(),
      key =
        (c.req.header("cf-connecting-ip") || "local") +
        c.req.path +
        Math.floor(now / 60000);
    const row = await sql(
      c,
      "INSERT INTO rate_limits VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET n=n+1 RETURNING n",
      key,
      now + 60000,
    ).first<{ n: number }>();
    if ((row?.n ?? 0) > 100)
      fail(429, "Слишком много запросов. Попробуйте через минуту");
  }
  if (
    ![
      "/api/auth/demo",
      "/api/auth/telegram",
      "/api/telegram/webhook",
      "/api/config",
    ].includes(c.req.path)
  ) {
    const staff = c.req.path.startsWith("/api/staff/");
    const u =
      (staff && demo(c) ? await readSession(c, true) : await readSession(c)) ||
      fail(401, "Войдите в приложение");
    if (staff && demo(c) && u.uid !== (await readSession(c))?.uid)
      fail(401, "Откройте панель сотрудника заново");
    if (staff && u.role !== "staff") fail(403, "Требуются права сотрудника");
    c.set("user", u);
  }
  await next();
});
app.get("/api/config", (c) => c.json({ demo: demo(c) }));
app.post("/api/auth/demo", async (c) => {
  if (!demo(c)) fail(403, "Демо отключено");
  const current = await readSession(c);
  if (current)
    return c.json({ name: current.name, role: current.role, demo: true });
  const uid = crypto.randomUUID();
  await sql(
    c,
    "INSERT INTO catalog SELECT ?,kind,id,rank,data FROM catalog WHERE scope='seed'",
    uid,
  ).run();
  return session(c, { uid, scope: uid, name: "Гость", role: "client" });
});
app.post("/api/demo/staff", (c) => {
  if (!demo(c)) fail(403, "Демо отключено");
  return session(c, { ...c.get("user"), role: "staff" }, true);
});
app.post("/api/auth/logout", async (c) => {
  for (const name of ["bb_session", "bb_staff"])
    await sql(
      c,
      "DELETE FROM sessions WHERE hash=?",
      await digest(getCookie(c, name) || ""),
    ).run();
  return c.json({ ok: true });
});
app.get("/api/me", (c) => {
  const { role, name } = c.get("user");
  return c.json({ role, name, demo: demo(c) });
});
