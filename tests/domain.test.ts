import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import {
  calculateMix,
  maintenance,
  rankFood,
  stages,
  type Food,
  type Ingredient,
  type Profile,
} from "../shared/domain";
import { verifyInit } from "../worker/telegram";
import { createHmac } from "node:crypto";
const seed = readFileSync("seed/demo.sql", "utf8").trim().split("\n");
const rows = <T>(kind: string) =>
  seed
    .filter((s) => s.includes("'" + kind + "'"))
    .map((s) => JSON.parse(s.slice(s.indexOf("'{") + 1, -3)) as T);
const ingredients = rows<Ingredient>("ingredients"),
  foods = rows<Food>("products"),
  mix = { size: 350 as const, ids: ["milk", "whey-vanilla", "banana"] };
describe("Mix Lab", () => {
  it("uses portions and kopecks", () => {
    const f = calculateMix(mix, ingredients);
    expect(f.price).toBe(33900);
    expect(f.protein).toBeCloseTo(29.7);
    expect(f.kcal).toBeCloseTo(291.6);
    expect(calculateMix({ ...mix, size: 450 }, ingredients).price).toBe(39150);
  });
  it.each([
    [],
    ["milk", "milk"],
    ["milk", "oat"],
    ["missing"],
    ["milk", "banana", "mango", "blueberry"],
  ])("rejects invalid group selections %j", (...ids) => {
    expect(() => calculateMix({ size: 350, ids }, ingredients)).toThrow();
  });
});
it("prioritizes available food and excludes allergens before scoring", () => {
  const w = {
    stage: stages[2],
    type: "Кардио",
    duration: "До 30 мин",
    intensity: "Обычная",
    minutes: "",
  };
  expect(rankFood(foods, w)[0].f.id).toBe("water");
  expect(
    rankFood(foods, { ...w, stage: stages[3], type: "Силовая" })[0].f.protein,
  ).toBeGreaterThanOrEqual(20);
  expect(
    rankFood(foods, w, { exclude: "молоко" } as Profile).some(
      (x) => x.f.id === "vanilla-pro",
    ),
  ).toBe(false);
});
it("requires adult and complete profile", () => {
  const p = {
    adult: true,
    age: 30,
    height: 180,
    weight: 75,
    formula: "+5",
    activity: "1.5",
  } as Profile;
  expect(maintenance(p)).toBe(2600);
  expect(maintenance({ ...p, age: 17 })).toBe(null);
  expect(maintenance({ ...p, height: undefined })).toBe(null);
});
it("validates signed Telegram identity and expiry", async () => {
  const now = Date.now(),
    auth_date = Math.floor(now / 1000).toString(),
    user = JSON.stringify({ id: 42, first_name: "Test" }),
    token = "local-fixture";
  const hash = createHmac(
    "sha256",
    createHmac("sha256", "WebAppData").update(token).digest(),
  )
    .update("auth_date=" + auth_date + "\nuser=" + user)
    .digest("hex");
  const p = new URLSearchParams({ user, auth_date, hash });
  expect((await verifyInit(p.toString(), token, now))?.id).toBe(42);
  expect(await verifyInit(p.toString(), token, now + 3700000)).toBe(null);
  expect(await verifyInit(p.toString(), "different", now)).toBe(null);
});
import { pickupPlan } from "../shared/pickup";
it("schedules ASAP in working hours, avoids overlapping bookings and honors cutoff", () => {
  const now = Date.parse("2026-12-10T12:00:00+03:00"),
    min = 60000;
  const settings = { opens: 8, closes: 22, closed: 0, buffer: 2 },
    items = [{ qty: 2, prepMin: 4, prepMax: 6 }];
  const run = (at: number, busy: { start: number; eta: number }[] = []) =>
    pickupPlan(items, busy, settings, null, at);
  expect(run(now).asap).toBe(now + 14 * min);
  expect(run(now, [{ start: now + 5 * min, eta: now + 20 * min }]).asap).toBe(
    now + 34 * min,
  );
  expect(
    run(now, [{ start: now + 120 * min, eta: now + 140 * min }]).asap,
  ).toBe(now + 14 * min);
  const late = run(Date.parse("2026-12-10T21:50:00+03:00"));
  expect(late.asap).toBe(0);
  expect(late.slots[0]).toBeGreaterThan(now + 16 * 60 * min);
  expect(
    pickupPlan(items, [], { ...settings, closed: 1 }, null, now).slots,
  ).toEqual([]);
});
