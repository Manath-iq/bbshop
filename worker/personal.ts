import { Hono } from "hono";
import { type App, body, sql, fail, catalog, type C } from "./base";
import {
  profileSchema,
  selection,
  calculateMix,
  dateKey,
  type Ingredient,
  type Snapshot,
} from "../shared/domain";
import { z } from "zod";
export const personal = new Hono<App>();
const app = personal;
const recipe = z.object({
  name: z.string().trim().min(1).max(40),
  mix: selection,
});
async function records(c: C, kind: string, day?: string) {
  return (
    await sql(
      c,
      "SELECT id,data FROM records WHERE uid=? AND kind=? AND (? IS NULL OR day=?) ORDER BY rowid DESC",
      c.get("user").uid,
      kind,
      day ?? null,
      day ?? null,
    ).all<{ id: string; data: string }>()
  ).results.map((x) => ({ ...JSON.parse(x.data), id: x.id }));
}
async function write(
  c: C,
  kind: string,
  id: string,
  data: object,
  day = dateKey(),
  mode: "update" | "add" | "put" = "put",
) {
  const text = JSON.stringify(data),
    uid = c.get("user").uid;
  const q =
    mode === "update"
      ? sql(
          c,
          "UPDATE records SET data=? WHERE uid=? AND kind=? AND id=?",
          text,
          uid,
          kind,
          id,
        )
      : sql(
          c,
          "INSERT INTO records VALUES(?,?,?,?,?) ON CONFLICT(uid,kind,id) DO " +
            (mode === "add" ? "NOTHING" : "UPDATE SET data=excluded.data"),
          uid,
          kind,
          id,
          day,
          text,
        );
  const r = await q.run();
  if (!r.meta.changes && mode === "update") fail(404, "Запись не найдена");
  return c.json({ id });
}
async function remove(c: C, kind: string) {
  await sql(
    c,
    "DELETE FROM records WHERE uid=? AND kind=? AND id=?",
    c.get("user").uid,
    kind,
    c.req.param("id")!,
  ).run();
  return c.json({ ok: true });
}
app.get("/api/profile", async (c) =>
  c.json((await records(c, "profile"))[0] ?? null),
);
app.get("/api/profile/onboarding", async (c) => {
  const found = await sql(c,
    "SELECT 1 FROM records WHERE uid=? AND kind IN ('profile','onboarding') LIMIT 1",
    c.get("user").uid,
  ).first();
  return c.json({ dismissed: !!found });
});
app.post("/api/profile/onboarding/skip", (c) =>
  write(c, "onboarding", "onboarding", { dismissed: true }),
);
app.put("/api/profile", async (c) => {
  const profile = await body(c, profileSchema);
  const uid = c.get("user").uid;
  await c.env.DB.batch([
    sql(c, "INSERT INTO records VALUES(?,?,?,?,?) ON CONFLICT(uid,kind,id) DO UPDATE SET data=excluded.data", uid, "profile", "profile", dateKey(), JSON.stringify(profile)),
    sql(c, "INSERT INTO records VALUES(?,?,?,?,?) ON CONFLICT(uid,kind,id) DO UPDATE SET data=excluded.data", uid, "onboarding", "onboarding", dateKey(), '{"dismissed":true}'),
  ]);
  return c.json({ id: "profile" });
});
app.delete("/api/profile", async (c) => {
  await sql(
    c,
    "DELETE FROM records WHERE uid=? AND kind IN ('profile','nutrition','hydration')",
    c.get("user").uid,
  ).run();
  return c.json({ ok: true });
});
app.get("/api/recipes", async (c) => c.json(await records(c, "recipes")));
for (const method of ["post", "patch"] as const)
  app[method](
    method === "post" ? "/api/recipes" : "/api/recipes/:id",
    async (c) => {
      const r = await body(c, recipe);
      try {
        calculateMix(r.mix, await catalog<Ingredient>(c, "ingredients"));
      } catch {
        fail(422, "Измените недоступный рецепт");
      }
      return write(
        c,
        "recipes",
        c.req.param("id") ?? crypto.randomUUID(),
        r,
        dateKey(),
        method === "post" ? "add" : "update",
      );
    },
  );
app.delete("/api/recipes/:id", (c) => remove(c, "recipes"));
app.get("/api/nutrition/day", async (c) => {
  const day = z.iso.date().parse(c.req.query("date") || dateKey());
  return c.json({
    nutrition: await records(c, "nutrition", day),
    hydration: await records(c, "hydration", day),
  });
});
const val = z.number().min(0).max(9999);
const entry = z.object({
  id: z.string().max(100),
  name: z.string().trim().min(1).max(80),
  kcal: val,
  protein: val,
  fat: val,
  carbs: val,
  orderId: z.uuid().optional(),
  index: z.number().int().nonnegative().optional(),
  qty: z.number().positive().max(10).optional(),
});
for (const method of ["post", "patch"] as const)
  app[method](
    method === "post" ? "/api/nutrition/entries" : "/api/nutrition/entries/:id",
    async (c) => {
      const e = await body(c, entry);
      if (e.orderId) {
        const row = await sql(
          c,
          "SELECT items FROM orders WHERE id=? AND uid=? AND status='completed'",
          e.orderId,
          c.get("user").uid,
        ).first<{ items: string }>();
        const item =
          row && (JSON.parse(row.items) as Snapshot[])[e.index ?? -1];
        if (!item || !e.qty || e.qty > item.qty)
          return fail(422, "Проверьте порцию");
        return write(
          c,
          "nutrition",
          e.orderId + "-" + e.index,
          {
            name: item.name,
            kcal: item.kcal * e.qty,
            protein: item.protein * e.qty,
            fat: item.fat * e.qty,
            carbs: item.carbs * e.qty,
          },
          dateKey(),
          "add",
        );
      }
      return write(
        c,
        "nutrition",
        c.req.param("id") ?? e.id,
        e,
        dateKey(),
        method === "post" ? "add" : "update",
      );
    },
  );
app.delete("/api/nutrition/entries/:id", (c) => remove(c, "nutrition"));
app.post("/api/hydration/entries", async (c) => {
  const v = await body(
    c,
    z.object({ id: z.uuid(), volume: z.number().int().min(1).max(2000) }),
  );
  return write(c, "hydration", v.id, v, dateKey(), "add");
});
app.delete("/api/hydration/entries/:id", (c) => remove(c, "hydration"));
