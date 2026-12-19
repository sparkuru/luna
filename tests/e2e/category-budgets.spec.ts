import { expect, test } from "@playwright/test";

test("category limits track each split while month-end wealth excludes unlinked expenses", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#workspace-form").waitFor();
  const month = await page.evaluate(async () => {
    const api = window.lunaLedger;
    await api.createWorkspace({
      name: "Synthetic",
      currency: "CNY",
      precision: 2,
      monthlyBudgetMinor: "100000",
    });
    const now = new Date();
    const month =
      now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0");
    const date = month + "-01";
    await api.createTransaction({
      date,
      type: "expense",
      amountMinor: "58600",
      splits: ["23600", "18000", "17000"].map((amountMinor, i) => ({
        amountMinor,
        category: "expense:" + i,
      })),
    });
    for (const accountKind of ["asset", "liability"] as const) {
      await api.saveFinance({
        kind: "open",
        accountKind,
        name: accountKind,
        openingMinor: accountKind === "asset" ? "9120000" : "-860000",
        openingDate: date,
      });
    }
    return month;
  });
  await page.goto("/budget");
  await expect(page.locator("#budget-status")).toContainText("586.00");
  await expect(page.locator("[data-finance-month]")).toHaveCount(6);
  await expect(
    page.locator('[data-finance-month="' + month + '"]'),
  ).toContainText("82,600.00");
  await expect(page.locator("#budget-remaining")).toContainText("414.00");
  await page.getByText("Monthly flows", { exact: true }).click();
  await expect(page.locator("[data-finance-month]").first()).toContainText("586.00");
  await page.locator("#budget-statistics").click();
  await page.locator("#statistics-budget").click();
  await expect(page.locator("[data-finance-month]").first()).toHaveAttribute("data-finance-month", month);
  const select = page.locator("#category-budget-select");
  const input = page.locator("#category-budget-input");
  const first = page.locator('[data-budget-category="expense:0"]');
  await select.selectOption("expense:0");
  await input.fill("200");
  await page.locator("#category-budget-save").click();
  await expect(page.locator('[data-over-limit="expense:0"]')).toContainText("36.00");
  await input.fill("250");
  await page.locator("#category-budget-save").click();
  await expect(first).toContainText("250.00");
  await page.reload();
  await expect(first).toContainText("236.00");
  await expect(first).toContainText("250.00");
  await expect(
    page.locator('[data-budget-category="expense:1"]'),
  ).toContainText("180.00");
  await expect(
    page.locator('[data-budget-category="expense:2"]'),
  ).toContainText("170.00");
  await select.selectOption("expense:0");
  await page.evaluate(async () => {
    await window.lunaLedger.updateCategory("expense:0", { enabled: false });
  });
  await page.reload();
  await select.selectOption("expense:0");
  await input.fill("");
  await page.locator("#category-budget-save").click();
  await expect(first).not.toContainText("250.00");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
