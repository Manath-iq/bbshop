import { test, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";
const shots = "test-results/mobile";
test("customer, barista, notification, diary and repeat", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await expect(page.getByText("Выбор бара")).toBeVisible();
  await page.goto("/menu/choco-banana");
  await page.getByRole("button", { name: "Порция и количество" }).click();
  await page.getByRole("button", { name: "Увеличить" }).click();
  await page.getByRole("button", { name: "Готово", exact: true }).click();
  await page.getByRole("button", { name: /738/ }).click();
  await page.getByRole("button", { name: "В корзину", exact: true }).click();
  await page.getByRole("button", { name: "К оформлению" }).click();
  await page.getByRole("button", { name: "Ко времени", exact: true }).click();
  await page.getByRole("button", { name: "Подтвердить заказ" }).click();
  await expect(page).toHaveURL(/orders\/.+/);
  await page.reload();
  await expect(page.getByText("Chocolate Banana × 2")).toBeVisible();
  await page.locator(".widget-preview summary").click();
  await expect(page.frameLocator(".widget-preview iframe").locator("#status")).toHaveText("Ждём подтверждения");
  const staff = await context.newPage();
  await staff.goto("/staff");
  await staff
    .getByRole("button", { name: "Открыть панель сотрудника" })
    .click();
  for (const [tab, act] of [
    ["Новые", "Принять"],
    ["Запланированные", "Начать готовить"],
    ["Готовим", "Готово"],
    ["Готовы", "Выдать"],
  ]) {
    await staff.getByRole("button", { name: tab, exact: true }).click();
    await staff.locator(".ordercard").first().click();
    await staff.getByRole("button", { name: act, exact: true }).click();
    await staff
      .getByRole("button", { name: "Подтвердить", exact: true })
      .click();
    await expect(staff.getByRole("dialog")).toHaveCount(0);
    await page.reload();
    await page.locator(".widget-preview summary").click();
    const widgetStatus: Record<string, string> = {
      "Принять": "Заказ принят", "Начать готовить": "Готовим ваш заказ",
      "Готово": "Можно забирать!", "Выдать": "Заказ выдан",
    };
    await expect(page.frameLocator(".widget-preview iframe").locator("#status")).toHaveText(widgetStatus[act]);
    if (act === "Готово") {
      await page.locator(".widget-preview iframe").screenshot({ path: shots + "/widget-ready.png" });
    }
  }
  await page.reload();
  await page.getByRole("button", { name: "Добавить в дневник" }).click();
  await page.goto("/nutrition");
  await expect(
    page.getByText("Chocolate Banana", { exact: true }).first(),
  ).toBeVisible();
  await page.getByRole("button", { name: "+250 мл", exact: true }).click();
  await expect(page.getByText("Вода · 250 мл")).toBeVisible();
  await page.goto("/orders");
  await expect(page.getByText("Уведомления о заказах")).toBeVisible();
});
test("mix, recipe, edit cart", async ({ page }) => {
  await page.goto("/mix");
  await page
    .getByRole("button", { name: "Рецепты", exact: true })
    .first()
    .click();
  await page.getByRole("button", { name: "Choco Power" }).click();
  await page.getByRole("button", { name: "Состав", exact: true }).click();
  await page
    .getByRole("button", { name: "Сохранить рецепт", exact: true })
    .click();
  await page.getByLabel("Название").fill("После зала");
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.locator(".buy .cta").click();
  await expect(page).toHaveURL(/cart/);
  await page.getByText("Изменить рецепт").click();
  await page.getByRole("button", { name: "450 мл" }).click();
  await page.locator(".buy .cta").click();
  await expect(page.locator(".cartrow")).toHaveCount(1);
});
for (const width of [320, 360, 390, 430])
  test("mobile layout " + width, async ({ page }) => {
    mkdirSync(shots, { recursive: true });
    await page.setViewportSize({ width, height: width === 320 ? 640 : 844 });
    for (const path of [
      "/",
      "/menu",
      "/menu/choco-banana",
      "/mix",
      "/workout",
      "/profile",
      "/nutrition",
      "/cart",
      "/orders",
      "/staff",
    ]) {
      await page.goto(path);
      await expect(page.locator("h1")).toBeVisible();
      await expect(page.getByText("Не удалось загрузить")).toHaveCount(0);
      await page.waitForTimeout(220);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await page.screenshot({
        path:
          shots +
          "/" +
          width +
          "-" +
          (path.slice(1).replaceAll("/", "-") || "home") +
          ".png",
      });
    }
  });
test("profile, filters, keyboard-sized viewport and staff tablet", async ({
  page,
}) => {
  await page.goto("/profile");
  await page.getByText("Настроить профиль").click();
  await page.getByLabel("Исключить ингредиенты и аллергены").fill("молоко");
  await page.setViewportSize({ width: 360, height: 470 });
  await page.getByText("Согласен сохранить профиль").click();
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goto("/workout");
  await page.getByRole("button", { name: "Во время", exact: true }).click();
  await expect(page.locator(".foodcard h3").first()).toHaveText(
    "Вода негазированная",
  );
  await page.goto("/menu");
  await page.getByPlaceholder("Название или ингредиент").fill("mango");
  await expect(page.locator(".foodcard")).toHaveCount(1);
  await page.setViewportSize({ width: 834, height: 1112 });
  await page.goto("/staff");
  await page.getByText("Открыть панель сотрудника").click();
  await page.getByRole("button", { name: "Меню", exact: true }).click();
  await page.getByRole("button", { name: /Vanilla Protein/ }).click();
  await expect(page.getByLabel("Цена, ₽")).toBeVisible();
  await page.screenshot({ path: shots + "/tablet-staff.png" });
});
for (const width of [360, 390, 430])
  test("filled checkout and order view " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/menu/choco-banana");
    await page.locator(".buy .cta").click();
    await page.getByRole("button", { name: "В корзину", exact: true }).click();
    await page.screenshot({ path: shots + "/" + width + "-cart-filled.png" });
    await page.getByText("К оформлению").click();
    await page.getByRole("button", { name: "Ко времени", exact: true }).click();
    await page.getByRole("button", { name: "Подтвердить заказ" }).waitFor();
    await page.screenshot({ path: shots + "/" + width + "-checkout.png" });
    await page.getByText("Подтвердить заказ").click();
    await expect(page).toHaveURL(/orders\/.+/);
    await page.getByText("Ход заказа").waitFor();
    await page.locator(".widget-preview summary").click();
    const widget = page.frameLocator(".widget-preview iframe");
    await expect(widget.locator("#number")).toContainText("BB-");
    const dimensions = await widget.locator("body").evaluate((body) => ({
      width: body.scrollWidth, viewport: window.innerWidth, height: body.scrollHeight,
    }));
    expect(dimensions.width).toBeLessThanOrEqual(dimensions.viewport);
    expect(dimensions.height).toBeLessThanOrEqual(510);
    await page.locator(".widget-preview iframe").screenshot({ path: shots + "/" + width + "-widget.png" });
    await page.screenshot({ path: shots + "/" + width + "-tracking.png" });
  });
