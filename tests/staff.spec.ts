import { expect, test } from "./fixtures";
import type { Order } from "../shared/domain";

const sample = (status: string, index: number): Order => ({
  id: `staff-${index}`,
  num: index + 1,
  status,
  version: 1,
  created: Date.now() - 300000,
  start: Date.now() - 120000,
  early: Date.now() + 180000,
  eta: Date.now() + (index - 1) * 600000,
  requested: null,
  total: 65800,
  note: index === 0 ? "Без льда. Пожалуйста, не заменяйте молоко." : "",
  reason: "",
  items: [
    {
      id: "vanilla-pro",
      name: "Vanilla Protein",
      qty: 2,
      price: 32900,
      size: 400,
      unit: "мл",
      category: "Протеин",
      prepMin: 4,
      prepMax: 6,
      composition: "молоко 200 мл, сывороточный протеин 30 г, ваниль",
      allergens: "молоко",
      available: true,
      version: 1,
      kcal: 265,
      protein: 30,
      fat: 5,
      carbs: 25,
    },
  ],
});

for (const width of [360, 390, 430, 834]) {
  test(`barista workspace and order details at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width === 834 ? 1112 : 844 });
    const orders = ["pending", "accepted", "preparing", "ready"].map(sample);
    await page.route("**/api/staff/orders", (route) =>
      route.fulfill({ json: orders }),
    );
    await page.route(/\/api\/staff\/orders\/staff-\d+$/, (route) => {
      const order = orders.find((o) => route.request().url().endsWith(o.id));
      return route.fulfill({
        json: {
          ...order,
          events: [{ status: order?.status, at: Date.now(), reason: "" }],
          notifications: [],
          widget: { state: "sent" },
        },
      });
    });
    await page.goto("/staff");
    await page
      .getByRole("button", { name: "Открыть панель сотрудника" })
      .click();
    await expect(page.locator(".staff-order")).toHaveCount(4);
    await expect(page.locator(".dock")).toHaveCount(0);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    const columns = await page
      .locator(".staff-queue")
      .evaluate(
        (el) => getComputedStyle(el).gridTemplateColumns.split(" ").length,
      );
    expect(columns).toBe(width === 834 ? 2 : 1);
    await page.screenshot({
      path: `test-results/mobile/staff-new-${width}.png`,
    });
    await page.getByRole("button", { name: /^В работе/ }).click();
    await expect(page.locator(".staff-order")).toHaveCount(2);
    await page.getByRole("button", { name: /^Все/ }).click();
    await page.getByLabel("Найти заказ").fill("BB-001");
    await expect(page.locator(".staff-order")).toHaveCount(1);
    await page.getByRole("button", { name: "Состав", exact: true }).click();
    await expect(
      page.getByRole("dialog").getByText("Комментарий клиента"),
    ).toBeVisible();
    await expect(
      page.getByRole("dialog").getByText("Аллергены · молоко"),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Принять", exact: true }),
    ).toBeVisible();
      await expect.poll(() => page.getByRole("dialog").evaluate((el) => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual((width === 834 ? 1112 : 844) + 1);
      await page.screenshot({ path: `test-results/mobile/staff-details-${width}.png` });
    await page.getByText("Время и другие действия", { exact: true }).click();
    await page.getByRole("button", { name: "Отклонить", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Подтвердить", exact: true }),
    ).toBeDisabled();
    await page.getByLabel("Пояснение").fill("Позиция закончилась");
    await expect(
      page.getByRole("button", { name: "Подтвердить", exact: true }),
    ).toBeEnabled();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByRole("button", { name: "Меню", exact: true }).click();
    await page.getByLabel("Найти позицию").fill("Vanilla");
    const item = page.getByRole("group", {
      name: "Vanilla Protein",
      exact: true,
    });
    await item.getByRole("button", { name: "Убрать", exact: true }).click();
    await expect(item.getByText(/Стоп-лист/)).toBeVisible();
    await item.getByRole("button", { name: "Вернуть", exact: true }).click();
    await expect(item.getByText(/В наличии/)).toBeVisible();
    await page.screenshot({
      path: `test-results/mobile/staff-menu-${width}.png`,
    });
  });
}
