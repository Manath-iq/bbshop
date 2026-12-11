import { expect, test } from "@playwright/test";

for (const width of [360, 390, 430]) {
  test(`photos stay fixed during navigation at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await page.locator(".foodcard").first().waitFor();
    for (const target of ["/menu", "/", "/menu"]) {
      await page.locator(`.dock a[href="${target}"]`).click();
      await expect(page).toHaveURL(target);
      await expect(page.locator(".minihead")).toHaveCount(target === "/" ? 0 : 1);
      await page.locator(".foodcard").first().waitFor();
      const positions = await page.evaluate(async () => {
        const samples: { y: number; height: number; transform: string }[] = [];
        for (let frame = 0; frame < 24; frame++) {
          await new Promise(requestAnimationFrame);
          const image = document.querySelector(".foodcard img")!;
          const rect = image.getBoundingClientRect();
          samples.push({ y: rect.y, height: rect.height, transform: getComputedStyle(image).transform });
        }
        return samples;
      });
      expect(positions.map((p) => p.transform)).toEqual(Array(24).fill("none"));
      expect(Math.max(...positions.map((p) => p.y)) - Math.min(...positions.map((p) => p.y))).toBeLessThan(1);
      expect(Math.max(...positions.map((p) => p.height)) - Math.min(...positions.map((p) => p.height))).toBeLessThan(1);
    }
    await page.locator('.foodcard a[href="/menu/vanilla-pro"]').click();
    await expect(page.locator(".product-shot img")).toBeVisible();
    expect(await page.locator(".product-shot img").evaluate((image) => getComputedStyle(image).transform)).toBe("none");
    await page.screenshot({ path: `test-results/mobile/${width}-stable-product.png` });
    await page.getByRole("button", { name: "Закрыть", exact: true }).click();
    await expect(page.locator(".foodcard")).toHaveCount(16);
    await page.screenshot({ path: `test-results/mobile/${width}-stable-menu.png` });
    await page.goto("/checkout");
    await expect(page.locator("body")).not.toContainText(/DDX|ДДХ/i);
  });
}
