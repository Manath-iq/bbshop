import { expect, test } from "@playwright/test";

test("Mix Lab controls fit the safe area and catalog scrolling stays inside the app", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/mix");
  await page.locator(".ingredientrail button").first().waitFor();
  await page.evaluate(() => {
    document.documentElement.style.setProperty("--safe-top", "72px");
    document.documentElement.style.setProperty("--safe-bottom", "25px");
  });
  const stage = page.locator(".mixstage");
  expect(await stage.evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(
    0,
  );
  const tops = await page
    .locator(".ingredientrail button")
    .evaluateAll((buttons) =>
      buttons.map((button) => button.getBoundingClientRect().top),
    );
  expect(tops).toHaveLength(4);
  expect(new Set(tops).size).toBe(1);
  const buy = await page.locator(".buy").boundingBox();
  expect(buy!.y + buy!.height).toBeLessThanOrEqual(568 - 25);
  await page.getByRole("button", { name: "Закрыть конструктор" }).click();
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Меню" })
    .click();
  await page.locator(".foodcard").first().waitFor();
  const list = page.locator(".screen");
  await list.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  expect(await list.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test("product photo and purchase controls fit above the home indicator", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/menu/vanilla-pro");
  const scene = page.locator(".productstage");
  await scene.waitFor();
  await page.evaluate(() => {
    document.documentElement.style.setProperty("--safe-top", "100px");
    document.documentElement.style.setProperty("--safe-bottom", "32px");
  });
  const image = await page
    .getByRole("img", { name: "Vanilla Protein" })
    .boundingBox();
  const bar = await page.locator(".buy").boundingBox();
  expect(image!.height).toBeGreaterThan(100);
  expect(bar!.y + bar!.height).toBeLessThanOrEqual(568 - 32);
  expect(await scene.evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(
    0,
  );
  await page.getByRole("button", { name: "Порция и количество" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
});
