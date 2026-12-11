import { test as base, expect } from "@playwright/test";

// Existing flow suites model a returning visitor. First-visit coverage lives
// in onboarding.spec.ts and uses the real onboarding endpoints.
export const test = base.extend({
  page: async ({ page }, use) => {
    await page.route("**/api/profile/onboarding", (route) => route.fulfill({ json: { dismissed: true } }));
    await use(page);
  },
});
export { expect };
