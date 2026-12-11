import { expect, test } from "@playwright/test";

test("compact tracking keeps long orders and terminal reasons accessible", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByText("Выбор бара").waitFor();
  const order = {
    id: "tracking-test", num: 42, status: "preparing", version: 3,
    early: Date.now() - 120000, eta: Date.now() - 60000,
    requested: null, total: 658000, created: Date.now(), note: "Пожелание клиента", reason: "",
    items: Array.from({ length: 20 }, (_, i) => ({
      id: "vanilla-pro", name: `Vanilla Protein ${i + 1}`, qty: 1,
      size: 400, unit: "мл", price: 32900, composition: "молоко, ваниль",
    })),
    events: [{ status: "preparing", reason: "", at: Date.now() }], notifications: [], widget: null,
  };
  await page.route("**/api/orders/tracking-test", (route) => route.fulfill({ json: order }));
  await page.goto("/orders/tracking-test");
  await expect(page.getByText("Уточняем время готовности")).toBeVisible();
  await expect(page.locator(".tracking-item")).toHaveCount(3);
  await page.getByRole("button", { name: /Ещё позиций: 17/ }).click();
  await expect(page.getByRole("dialog").getByText("Vanilla Protein 20 × 1")).toBeAttached();
  await expect(page.getByRole("dialog").getByText("Комментарий: Пожелание клиента")).toBeVisible();
  await page.keyboard.press("Escape");
  order.status = "cancelled";
  order.reason = "Отменён по просьбе клиента";
  await page.reload();
  await expect(page.getByText(order.reason, { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Отменить заказ", exact: true })).toHaveCount(0);
  await expect(page.locator(".order-progress [aria-current]")).toHaveCount(0);
});
