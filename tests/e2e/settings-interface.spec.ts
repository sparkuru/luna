import { expect, test } from "@playwright/test";

async function createWorkspace(page: import("@playwright/test").Page) {
  await page.goto("/");
  await expect(page.locator("#workspace-form")).toBeVisible();
  await page.locator("#workspace-name").fill("Settings navigation household");
  await page.getByRole("button", { name: "Create local ledger" }).click();
  await expect(page.locator("#transaction-list-region")).toBeVisible();
}

async function expectNoHorizontalOverflow(
  page: import("@playwright/test").Page,
  viewportWidth: number,
) {
  const dimensions = await page.evaluate(() => ({
    content: document.documentElement.scrollWidth,
    viewport: document.documentElement.clientWidth,
  }));
  expect(
    dimensions.content,
    `${viewportWidth}px settings surface should not overflow horizontally`,
  ).toBeLessThanOrEqual(dimensions.viewport);
}

test("settings overview owns the Web entry cards and subpages own secondary navigation", async ({
  page,
}) => {
  await createWorkspace(page);

  for (const viewportWidth of [375, 768, 1024, 1440]) {
    await page.setViewportSize({ width: viewportWidth, height: 800 });
    await page.goto("/settings");
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByRole("navigation", { name: "Settings" })).toHaveCount(0);
    await expect(page.locator("#settings-group-workspace")).toBeVisible();
    await expect(page.locator("#settings-group-access")).toBeVisible();
    await expect(page.locator("#settings-group-data")).toBeVisible();
    await expect(page.locator('[data-settings-area="budget"]')).toBeVisible();
    await expectNoHorizontalOverflow(page, viewportWidth);
  }

  await page.setViewportSize({ width: 375, height: 800 });
  await page.getByRole("link", { name: /Preferences/ }).click();
  await expect(page).toHaveURL(/\/settings\/preferences$/);
  const settingsNavigation = page.getByRole("navigation", { name: "Settings" });
  await expect(settingsNavigation).toBeVisible();
  await expect(settingsNavigation.getByRole("button")).toHaveCount(1);
  await expect(page.locator("#settings-language")).toBeVisible();
  await expectNoHorizontalOverflow(page, 375);

  await settingsNavigation.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.locator('[data-settings-area="preferences"]')).toBeFocused();
});

test("settings overview cards preserve modified link clicks", async ({ page }) => {
  await createWorkspace(page);
  await page.goto("/settings");

  const openedPage = page.context().waitForEvent("page");
  await page.locator('[data-settings-area="preferences"]').click({ modifiers: ["Control"] });
  const newPage = await openedPage;

  await expect(page).toHaveURL(/\/settings$/);
  await expect(newPage).toHaveURL(/\/settings\/preferences$/);
});

test("backup drafts survive mode changes and cancelling a return to settings", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 568 });
  await createWorkspace(page);
  await page.goto("/settings");
  const backup = page.locator('[data-settings-area="backup"]');
  await backup.evaluate((link) => link.scrollIntoView({ block: "center" }));
  const scroll = await page.evaluate(() => window.scrollY);
  expect(scroll).toBeGreaterThan(0);
  await backup.click();
  const password = page.locator("#ledger-export-password");
  await password.fill("draft");
  await page.locator("#ledger-export-submit").click();
  await expect(page.locator("#ledger-tools-alert")).not.toBeEmpty();
  await page.getByText("Merge backup", { exact: true }).click();
  await expect(page.getByRole("radio", { name: "Merge backup" })).toBeChecked();
  await expect(page.locator("#ledger-tools-alert")).toBeEmpty();
  await expect(page.locator("#ledger-backup-details")).toContainText("Settings navigation household");
  const back = page.locator(".settings-navigation-mobile > button");
  page.once("dialog", (dialog) => void dialog.dismiss());
  await back.click();
  await expect(page.locator("#ledger-import-choose")).toBeVisible();
  await page.getByText("Export backup", { exact: true }).click();
  await expect(password).toHaveValue("draft");
  page.once("dialog", (dialog) => void dialog.accept());
  await back.click();
  await expect(backup).toBeFocused();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scroll);
});
