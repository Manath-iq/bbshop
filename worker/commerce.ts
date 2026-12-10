import { pickupPlan } from "../shared/pickup";
import { Hono } from "hono";
import {
  type App,
  body,
  catalog,
  sql,
  fail,
  digest,
  order,
  type C,
} from "./base";
import {
  cartLine,
  calculateMix,
  dateKey,
  transitions,
  statuses,
  selection,
  type Food,
  type Ingredient,
  type Snapshot,
} from "../shared/domain";
import { z } from "zod";
import { deliver } from "./telegram";
export const commerce = new Hono<App>();
const app = commerce;
const request = z.object({
  lines: z.array(cartLine).min(1).max(20),
  requested: z.number().int().nullable(),
  note: z.string().max(300),
  notify: z.boolean(),
  quote: z.string().optional(),
  expires: z.number().int().optional(),
});
const MIN = 60000;
async function quote(c: C, input: z.infer<typeof request>) {
  const [foods, ingredients] = await Promise.all([
    catalog<Food>(c, "products"),
    catalog<Ingredient>(c, "ingredients"),
  ]);
  const items: Snapshot[] = input.lines.map((l) => {
    let f: Food | undefined;
    if (l.mix) {
      try {
        f = calculateMix(l.mix, ingredients);
      } catch {
        fail(409, "Проверьте состав микса и доступность ингредиентов");
      }
    } else f = foods.find((f) => f.id === l.id);
    if (!f?.available) return fail(409, "Позиция недоступна. Измените корзину");
    return { ...f, qty: l.qty, mix: l.mix };
  });
  const scope = c.get("user").scope,
    now = Date.now();
  const settings = (await sql(
    c,
    "SELECT * FROM shop_settings WHERE scope=?",
    scope,
  ).first<{
    opens: number;
    closes: number;
    closed: number;
    buffer: number;
  }>()) ?? { opens: 8, closes: 22, closed: 0, buffer: 2 };
  const busy = (
    await sql(
      c,
      "SELECT start,eta FROM orders WHERE scope=? AND status IN ('pending','accepted','preparing') AND eta>? ORDER BY start",
      scope,
      now,
    ).all<{ start: number; eta: number }>()
  ).results;
  const { work, minWork, slots, asap, eta } = pickupPlan(
    items,
    busy,
    settings,
    input.requested,
    now,
  );
  const total = items.reduce((s, f) => s + f.price * f.qty, 0);
  const expires = input.expires ?? now + 5 * MIN;
  const signature = await digest(
    JSON.stringify([scope, items, input.requested, eta, expires]),
  );
  const checks = items.flatMap((f) =>
    f.mix
      ? f.mix.ids.map((id) => ({
          kind: "ingredients",
          id,
          version: ingredients.find((i) => i.id === id)!.version,
        }))
      : [{ kind: "products", id: f.id, version: f.version }],
  );
  return {
    items,
    total,
    slots,
    asap,
    eta,
    early: eta - work + minWork,
    start: eta - work,
    expires,
    quote: signature,
    checks,
    changed: items.some((f, i) => f.price !== input.lines[i].price),
  };
}
app.get("/api/catalog", async (c) =>
  c.json(await catalog<Food>(c, "products")),
);
app.get("/api/products/:slug", async (c) =>
  c.json(
    (await catalog<Food>(c, "products")).find(
      (f) => f.id === c.req.param("slug"),
    ) ?? fail(404, "Позиция не найдена"),
  ),
);
app.get("/api/mix/config", async (c) =>
  c.json(await catalog<Ingredient>(c, "ingredients")),
);
app.post("/api/mix/quote", async (c) => {
  const m = await body(c, selection);
  try {
    return c.json(calculateMix(m, await catalog<Ingredient>(c, "ingredients")));
  } catch {
    return fail(422, "Проверьте состав рецепта");
  }
});
app.post("/api/orders/quote", async (c) =>
  c.json(await quote(c, await body(c, request))),
);
app.post("/api/orders", async (c) => {
  const input = await body(c, request),
    u = c.get("user"),
    key = z.uuid().parse(c.req.header("Idempotency-Key")),
    hash = await digest(JSON.stringify(input));
  const prior = () =>
    sql(c, "SELECT * FROM orders WHERE uid=? AND idem=?", u.uid, key).first();
  const existing = await prior();
  if (existing)
    return c.json(
      existing.hash === hash
        ? order(existing)
        : fail(409, "Ключ уже использован для другого заказа"),
    );
  const q = await quote(c, input);
  if (
    !q.eta ||
    q.changed ||
    q.quote !== input.quote ||
    q.expires < Date.now() ||
    q.expires > Date.now() + 5 * MIN
  )
    fail(409, "Обновите расчёт и подтвердите время и стоимость");
  const id = crypto.randomUUID(),
    now = Date.now(),
    day = dateKey(q.eta);
  // A single SQLite statement serializes allocation, capacity, and current catalog versions.
  try {
    const r = await sql(
      c,
      `INSERT INTO orders(id,scope,uid,day,num,start,early,eta,requested,total,items,note,created,updated,notify,idem,hash)
 SELECT ?,?,?,?,(SELECT COALESCE(MAX(num),0)+1 FROM orders WHERE scope=? AND day=?),?,?,?,?,?,?,?,?,?,?,?,?
 WHERE NOT EXISTS(SELECT 1 FROM json_each(?) j LEFT JOIN catalog c ON c.scope=? AND c.kind=json_extract(j.value,'$.kind') AND c.id=json_extract(j.value,'$.id') WHERE c.id IS NULL OR json_extract(c.data,'$.version')<>json_extract(j.value,'$.version'))`,
      id,
      u.scope,
      u.uid,
      day,
      u.scope,
      day,
      q.start,
      q.early,
      q.eta,
      input.requested,
      q.total,
      JSON.stringify(q.items),
      input.note,
      now,
      now,
      +input.notify,
      key,
      hash,
      JSON.stringify(q.checks),
      u.scope,
    ).run();
    if (!r.meta.changes) fail(409, "Меню обновилось. Проверьте стоимость");
  } catch (e) {
    const raced = await prior();
    if (raced && raced.hash === hash) return c.json(order(raced));
    throw e;
  }
  c.executionCtx.waitUntil(deliver(c.env));
  return c.json(order((await prior())!));
});
async function list(c: C, staff: boolean) {
  const u = c.get("user"),
    offset = z.coerce
      .number()
      .int()
      .nonnegative()
      .parse(c.req.query("offset") || 0);
  return c.json(
    (
      await sql(
        c,
        staff
          ? "SELECT * FROM orders WHERE scope=? ORDER BY start DESC LIMIT 100 OFFSET ?"
          : "SELECT * FROM orders WHERE uid=? ORDER BY created DESC LIMIT 100 OFFSET ?",
        staff ? u.scope : u.uid,
        offset,
      ).all()
    ).results.map(order),
  );
}
app.get("/api/orders", (c) => list(c, false));
app.get("/api/staff/orders", (c) => list(c, true));
const getOrder = async (c: C, staff: boolean) => {
  const id = c.req.param("id")!,
    u = c.get("user");
  const r = await sql(
    c,
    staff
      ? "SELECT * FROM orders WHERE id=? AND scope=?"
      : "SELECT * FROM orders WHERE id=? AND uid=?",
    id,
    staff ? u.scope : u.uid,
  ).first();
  return r ? order(r) : fail(404, "Заказ не найден");
};
async function detail(c: C, staff: boolean) {
  const o = await getOrder(c, staff);
  return c.json({
    ...o,
    events: (
      await sql(
        c,
        "SELECT status,reason,at FROM events WHERE oid=? ORDER BY seq",
        o.id,
      ).all()
    ).results,
    notifications: (
      await sql(c, "SELECT id,state FROM notifications WHERE oid=?", o.id).all()
    ).results,
    widget: await sql(c, "SELECT state FROM order_widgets WHERE oid=?", o.id).first(),
  });
}
app.get("/api/orders/:id", (c) => detail(c, false));
app.get("/api/staff/orders/:id", (c) => detail(c, true));
async function transition(c: C, staff: boolean) {
  const o = await getOrder(c, staff),
    v = await body(
      c,
      z.object({
        nextStatus: z.string(),
        expectedVersion: z.number().int(),
        reason: z.string().max(300).default(""),
      }),
    );
  if (
    !transitions[o.status]?.includes(v.nextStatus) ||
    (!staff && (o.status !== "pending" || v.nextStatus !== "cancelled"))
  )
    fail(409, "Этот переход уже недоступен");
  if (
    staff &&
    ["rejected", "cancelled", "not_collected"].includes(v.nextStatus) &&
    !v.reason.trim()
  )
    fail(422, "Укажите причину");
  const r = await sql(
    c,
    "UPDATE orders SET status=?,version=version+1,reason=?,updated=? WHERE id=? AND version=? AND status=?",
    v.nextStatus,
    v.reason,
    Date.now(),
    o.id,
    v.expectedVersion,
    o.status,
  ).run();
  if (!r.meta.changes) fail(409, "Заказ уже изменился");
  c.executionCtx.waitUntil(deliver(c.env));
  return c.json({ ok: true });
}
app.post("/api/orders/:id/cancel", (c) => transition(c, false));
app.post("/api/staff/orders/:id/transition", (c) => transition(c, true));
app.patch("/api/staff/orders/:id/eta", async (c) => {
  const o = await getOrder(c, true),
    v = await body(
      c,
      z.object({
        eta: z.number().int(),
        expectedVersion: z.number().int(),
        reason: z.string().trim().min(1).max(300),
      }),
    );
  if (
    !["pending", "accepted", "preparing"].includes(o.status) ||
    v.eta <= Math.max(o.start, Date.now()) ||
    dateKey(v.eta) !== dateKey(o.eta)
  )
    fail(422, "Проверьте время готовности");
  const result = await sql(
    c,
    "UPDATE orders SET eta=?,early=min(early,?),reason=?,updated=?,version=version+1 WHERE id=? AND version=?",
    v.eta,
    v.eta,
    v.reason,
    Date.now(),
    o.id,
    v.expectedVersion,
  ).run();
  if (!result.meta.changes) fail(409, "Обновите заказ");
  c.executionCtx.waitUntil(deliver(c.env));
  return c.json({ ok: true });
});
app.get("/api/staff/catalog", async (c) =>
  c.json({
    products: await catalog(c, "products"),
    ingredients: await catalog(c, "ingredients"),
  }),
);
for (const kind of ["products", "ingredients"])
  app.patch("/api/staff/" + kind + "/:id", async (c) => {
    const v = await body(
      c,
      z.object({
        version: z.number().int(),
        available: z.boolean(),
        price: z.number().int().min(0).max(10000000),
        prepMin: z.number().int().min(1).max(90).optional(),
        prepMax: z.number().int().min(1).max(90).optional(),
      }),
    );
    if ((v.prepMin ?? 0) > (v.prepMax ?? 0))
      fail(422, "Проверьте диапазон времени");
    const r = await sql(
      c,
      "UPDATE catalog SET data=json_patch(data,?) WHERE scope=? AND kind=? AND id=? AND json_extract(data,'$.version')=?",
      JSON.stringify({ ...v, version: v.version + 1 }),
      c.get("user").scope,
      kind,
      c.req.param("id")!,
      v.version,
    ).run();
    if (!r.meta.changes) fail(409, "Меню изменилось");
    return c.json({ ok: true });
  });
app.get("/api/demo/inbox", async (c) => {
  if (c.env.APP_MODE !== "demo") fail(404, "Демо отключено");
  return c.json(
    (
      await sql(
        c,
        "SELECT o.id,o.num,e.status,e.at FROM notifications n JOIN orders o ON o.id=n.oid JOIN events e ON e.oid=n.oid AND e.version=n.version WHERE o.uid=? AND n.state='demo' ORDER BY e.at DESC",
        c.get("user").uid,
      ).all()
    ).results.map((x) => ({ ...x, message: statuses[String(x.status)] })),
  );
});
