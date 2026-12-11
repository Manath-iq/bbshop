import { test, expect } from "./fixtures";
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
  await expect(page.locator("iframe")).toHaveCount(0);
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
  }
  await page.reload();
  await page.getByRole("button", { name: "Состав и дневник", exact: true }).click();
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
  for (let step = 0; step < 4; step++) await page.getByRole("button", { name: "Далее", exact: true }).click();
  await page.getByText("Предпочтения и свои ориентиры").click();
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
    await expect(page.locator(".checkout-page .ticket")).toHaveCount(0);
    await page.getByPlaceholder("Пожелания к заказу").fill("Пожелание для бармена");
    const positions = await page.evaluate(() => ({
      time: document.querySelector(".checkout-time")!.getBoundingClientRect().top,
      note: document.querySelector(".checkout-note")!.getBoundingClientRect().top,
      submit: document.querySelector(".checkout-page > .cta")!.getBoundingClientRect().top,
    }));
    expect(positions.time).toBeLessThan(positions.note);
    expect(positions.note).toBeLessThan(positions.submit);
    await page.getByRole("button", { name: "Ко времени", exact: true }).click();
    await expect(page.getByRole("button", { name: "Подтвердить заказ" })).toBeEnabled();
    await page.screenshot({ path: shots + "/" + width + "-checkout.png" });
    await page.getByText("Подтвердить заказ").click();
    await expect(page).toHaveURL(/orders\/.+/);
    await page.getByRole("list", { name: "Ход заказа" }).waitFor();
    await page.evaluate(() => {
      document.documentElement.style.setProperty("--tg-top", "90px");
      document.documentElement.style.setProperty("--tg-bottom", "20px");
    });
    const scroll = await page.locator(".screen").evaluate((screen) => ({ height: screen.clientHeight, content: screen.scrollHeight }));
    expect(scroll.content).toBeLessThanOrEqual(scroll.height + 1);
    await expect(page.getByRole("button", { name: "Отменить заказ", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Детали и история" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByRole("dialog").getByText("Состав заказа")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator("iframe")).toHaveCount(0);
    await page.screenshot({ path: shots + "/" + width + "-tracking.png" });
  });
