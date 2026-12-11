import { expect, test } from "./fixtures";

test("Telegram haptics respond once to taps and stay silent during background work", async ({ page }) => {
  await page.addInitScript(() => {
    const calls: string[] = [];
    Object.assign(window, { hapticCalls: calls });
    window.Telegram = { WebApp: {
      initData: "", ready() {}, expand() {}, isVersionAtLeast: () => true,
      BackButton: { show() {}, hide() {}, onClick() {}, offClick() {} },
      HapticFeedback: {
        selectionChanged: () => calls.push("selection"),
        impactOccurred: (style) => calls.push(style),
        notificationOccurred: (kind) => calls.push(kind),
      },
    } };
  });
  const calls = () => page.evaluate(() => (window as unknown as { hapticCalls: string[] }).hapticCalls);
  const clear = () => page.evaluate(() => { (window as unknown as { hapticCalls: string[] }).hapticCalls.length = 0; });
  await page.goto("/");
  await page.getByText("Выбор бара").waitFor();
  expect(await calls()).toEqual([]);
  await page.locator('.dock a[href="/menu"]').click();
  await expect(page).toHaveURL("/menu");
  expect(await calls()).toEqual(["selection"]);
  await clear();
  await page.getByRole("button", { name: "Добавить Vanilla Protein", exact: true }).click();
  expect(await calls()).toEqual(["light"]);
  await clear();
  await page.evaluate(() => document.querySelector<HTMLButtonElement>(".foodcard button")?.click());
  expect(await calls()).toEqual([]);
  await page.goto("/checkout");
  await page.getByLabel("Сообщить в Telegram о заказе").uncheck();
  expect(await calls()).toEqual(["selection"]);
  await page.getByRole("button", { name: "Ко времени", exact: true }).click();
  await expect(page.getByRole("button", { name: "Подтвердить заказ" })).toBeEnabled();
  await clear();
  await page.getByRole("button", { name: "Подтвердить заказ" }).click();
  await expect(page).toHaveURL(/\/orders\/.+/);
  expect(await calls()).toContain("success");
  await clear();
  await page.reload();
  await page.getByRole("list", { name: "Ход заказа" }).waitFor();
  expect(await calls()).toEqual([]);
});

test("an unsupported haptic bridge cannot break navigation", async ({ page }) => {
  await page.addInitScript(() => {
    window.Telegram = { WebApp: {
      initData: "", ready() {}, expand() {}, isVersionAtLeast: () => true,
      BackButton: { show() {}, hide() {}, onClick() {}, offClick() {} },
      HapticFeedback: { selectionChanged() { throw Error("unsupported"); }, impactOccurred() { throw Error("unsupported"); } },
    } };
  });
  await page.goto("/");
  await page.getByText("Выбор бара").waitFor();
  await page.locator('.dock a[href="/menu"]').click();
  await expect(page).toHaveURL("/menu");
  await expect(page.locator(".foodcard")).toHaveCount(16);
});
