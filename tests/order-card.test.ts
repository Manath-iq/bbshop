import { mkdirSync, writeFileSync } from "node:fs";
import { expect, it } from "vitest";
import { orderCardSvg, renderOrderCard } from "../worker/order-card";
import { type Order, type Snapshot } from "../shared/domain";

const sample: Order = {
  id: "test", num: 42, status: "preparing", version: 3,
  early: Date.now() + 240000, eta: Date.now() + 360000, start: Date.now(),
  requested: null, created: Date.now(), total: 36900,
  items: [{ name: "Chocolate Banana", qty: 1 } as Snapshot], note: "", reason: "",
};

it("renders local PNG cards with Cyrillic for Telegram", async () => {
  mkdirSync("test-results/cards", { recursive: true });
  for (const status of ["pending", "preparing", "ready", "cancelled"]) {
    const png = await renderOrderCard({ ...sample, status }, true);
    expect([...png.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(png.length).toBeLessThan(500000);
    writeFileSync(`test-results/cards/${status}.png`, png);
  }
});

it("escapes text and does not infer readiness from the estimate", () => {
  const svg = orderCardSvg({ ...sample, eta: Date.now() - 60000, items: [{ name: '<img src="evil">', qty: 1 } as Snapshot] }, true);
  expect(svg).toContain("Уточняем время");
  expect(svg).not.toContain("Можно забирать!");
  expect(svg).not.toContain('<img src="evil">');
});

it("shows one estimated ready time instead of a range", () => {
  const svg = orderCardSvg(sample, true);
  expect(svg).toContain("Примерно к ");
  expect(svg).not.toMatch(/\d{2}:\d{2}–\d{2}:\d{2}/);
});
