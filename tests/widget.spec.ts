import { expect, test } from "@playwright/test";
import { widgetPreview } from "../shared/order-widget";
import { type Order, type Snapshot } from "../shared/domain";

for (const width of [200, 320, 430]) {
  test(`Telegram widget states at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 600 });
    const order: Order = {
      id: "preview", num: 42, version: 1, status: "preparing",
      start: Date.now(), early: Date.now() + 240000, eta: Date.now() + 360000,
      requested: null, created: Date.now(), total: 73800,
      items: Array.from({ length: 20 }, () => ({ name: "Очень длинное название коктейля из каталога", qty: 10 } as Snapshot)),
      note: "", reason: "Отмена по запросу",
    };
    for (const status of ["pending", "accepted", "preparing", "ready", "completed", "cancelled", "rejected", "not_collected"]) {
      await page.goto("about:blank");
      await page.setContent(widgetPreview({ ...order, status }));
      await expect(page.locator("#number")).toHaveText("BB-042");
      expect(await page.locator("body").evaluate((body) => body.scrollWidth)).toBeLessThanOrEqual(width);
      expect(await page.locator("body").evaluate((body) => body.scrollHeight)).toBeLessThanOrEqual(600);
    }
    await page.goto("about:blank");
    await page.setContent(widgetPreview({ ...order, eta: Date.now() - 60000 }));
    await expect(page.locator("#value")).toHaveText("Уточняем время");
    await expect(page.locator("#status")).toHaveText("Готовим ваш заказ");
    await page.goto("about:blank");
    await page.setContent(widgetPreview({ ...order, items: [{ name: "Chocolate Banana", qty: 2 } as Snapshot], status: "ready" }));
    await page.locator("main").screenshot({ path: `test-results/mobile/widget-ready-${width}.png` });
  });
}
