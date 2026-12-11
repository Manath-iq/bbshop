import { expect, test } from "@playwright/test";

test("onboarding state is private and skip never creates a nutrition profile", async ({
  request,
  playwright,
  baseURL,
}) => {
  await request.post("/api/auth/demo");
  const other = await playwright.request.newContext({ baseURL });
  try {
    await other.post("/api/auth/demo");
    expect(await (await request.get("/api/profile/onboarding")).json()).toEqual(
      { dismissed: false },
    );
    await request.post("/api/profile/onboarding/skip");
    expect(await (await request.get("/api/profile/onboarding")).json()).toEqual(
      { dismissed: true },
    );
    expect(await (await other.get("/api/profile/onboarding")).json()).toEqual({
      dismissed: false,
    });
    expect(await (await request.get("/api/profile")).json()).toBeNull();
    const invalid = await other.put("/api/profile", {
      data: {
        adult: true,
        consent: false,
        height: 180,
        weight: 75,
        formula: "+5",
        activity: "1.5",
        goal: "Поддерживать форму",
        exclude: "",
        favorite: "",
      },
    });
    expect(invalid.status()).toBe(422);
    expect(await (await other.get("/api/profile/onboarding")).json()).toEqual({
      dismissed: false,
    });
  } finally {
    await other.dispose();
  }
});

test("first visit can skip, re-open, complete and edit without losing values", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/auth/demo", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: {
        ...(await response.json()),
        name: "Максим Тест",
        username: "manath",
      },
    });
  });
  await page.goto("/");
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Какая у тебя цель?" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Пропустить", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("Выбор бара")).toBeVisible();
  await expect
    .poll(async () =>
      page.evaluate(() =>
        fetch("/api/profile/onboarding").then((r) => r.json()),
      ),
    )
    .toEqual({ dismissed: true });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(
    await page.evaluate(() => fetch("/api/profile").then((r) => r.json())),
  ).toBeNull();
  await page.goto("/profile");
  await expect(
    page.getByRole("heading", { name: "Максим Тест" }),
  ).toBeVisible();
  await expect(page.getByText("@manath", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Настроить профиль" }).click();
  await page.getByRole("radio", { name: "Набрать мышечную массу" }).check();
  await page.getByRole("button", { name: "Далее", exact: true }).click();
  await page.getByLabel("Рост, см").fill("20");
  await page.getByRole("button", { name: "Далее", exact: true }).click();
  await expect(page.getByLabel("Рост, см")).toBeVisible();
  await page.getByLabel("Рост, см").fill("180");
  await page.getByLabel("Вес, кг").fill("75.5");
  await page.getByLabel("Мне есть 18 лет").check();
  await page.getByText("Возраст для расчёта · необязательно").click();
  await page.getByLabel("Возраст, лет").fill("28");
  await page.getByRole("button", { name: "Далее", exact: true }).click();
  await page.getByRole("radio", { name: "Мужской", exact: true }).check();
  await page.getByRole("button", { name: "Назад", exact: true }).click();
  await expect(page.getByLabel("Рост, см")).toHaveValue("180");
  await expect(page.getByLabel("Вес, кг")).toHaveValue("75.5");
  await page.getByRole("button", { name: "Далее", exact: true }).click();
  await expect(
    page.getByRole("radio", { name: "Мужской", exact: true }),
  ).toBeChecked();
  await page.getByRole("button", { name: "Далее", exact: true }).click();
  await page.getByRole("radio", { name: /Умеренная/ }).check();
  await page.getByRole("button", { name: "Далее", exact: true }).click();
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Подтвердите сохранение");
  expect(
    await page.evaluate(() => fetch("/api/profile").then((r) => r.json())),
  ).toBeNull();
  await page.getByLabel("Согласен сохранить профиль").check();
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(
    await page.evaluate(() => fetch("/api/profile").then((r) => r.json())),
  ).toMatchObject({
    height: 180,
    weight: 75.5,
    age: 28,
    adult: true,
    formula: "+5",
    activity: "1.5",
    goal: "Набрать мышечную массу",
  });
  await page.reload();
  await page.getByRole("button", { name: "Редактировать" }).click();
  await expect(
    page.getByRole("radio", { name: "Набрать мышечную массу" }),
  ).toBeChecked();
  await page.getByRole("button", { name: "Далее", exact: true }).click();
  await expect(page.getByLabel("Вес, кг")).toHaveValue("75.5");
  await page.getByRole("button", { name: "Пропустить", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.screenshot({ path: "test-results/mobile/profile-complete.png" });
});

for (const width of [360, 390, 430]) {
  test(`onboarding steps fit at ${width}px and a keyboard-sized viewport`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    for (let step = 0; step < 5; step++) {
      await expect(page.locator(".wizard-progress [aria-current]")).toHaveCount(
        1,
      );
      expect(
        await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
      await page.screenshot({
        path: `test-results/mobile/onboarding-${width}-${step}.png`,
      });
      if (step < 4)
        await page.getByRole("button", { name: "Далее", exact: true }).click();
    }
    await page.setViewportSize({ width, height: 470 });
    await page.getByLabel("Согласен сохранить профиль").check();
    await page.getByRole("button", { name: "Сохранить", exact: true }).click();
    await expect(dialog).toHaveCount(0);
  });
}
