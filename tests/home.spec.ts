import { expect, test } from "@playwright/test";

for (const width of [360, 390, 430]) {
  test(`home identity, order time and hero label at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.route("**/api/auth/demo", async (route) => {
      const response = await route.fetch();
      const user = await response.json();
      await route.fulfill({ response, json: { ...user, name: "Максим", username: "manath", photoUrl: "https://example.test/avatar.png" } });
    });
    await page.route("https://example.test/avatar.png", (route) => route.abort());
    await page.route("**/api/orders", (route) => route.fulfill({ json: [{
      id: "test-order", num: 3, status: "pending", eta: Date.now() + 600000,
    }] }));
    await page.goto("/");
    await expect(page.getByRole("link", { name: "Профиль: manath" })).toBeVisible();
    await expect(page.locator(".profile-avatar")).toHaveText("М");
    await expect(page.locator(".greeting, .homehead .location")).toHaveCount(0);
    const sizes = await page.evaluate(() => {
      const time = document.querySelector(".active-order-time")!;
      const hero = document.querySelector(".hero")!.getBoundingClientRect();
      const label = document.querySelector(".herofoot")!;
      const range = document.createRange();
      range.selectNodeContents(label);
      const text = range.getBoundingClientRect();
      return {
        timeHeight: time.getBoundingClientRect().height,
        italic: getComputedStyle(document.querySelector(".brand i")!).fontStyle,
        leftInset: text.left - hero.left,
        bottomInset: hero.bottom - text.bottom,
        overflow: document.documentElement.scrollWidth > window.innerWidth,
      };
    });
    expect(sizes.timeHeight).toBeLessThan(30);
    expect(sizes.italic).toBe("normal");
    expect(sizes.leftInset).toBeGreaterThanOrEqual(19);
    expect(sizes.bottomInset).toBeGreaterThanOrEqual(9);
    expect(sizes.overflow).toBe(false);
    await page.screenshot({ path: `test-results/mobile/${width}-home-identity.png` });
    await page.getByRole("link", { name: "Профиль: manath" }).click();
    await expect(page).toHaveURL("/profile");
  });
}
