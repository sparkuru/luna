import { expect, test } from "@playwright/test";

test("history import confirms suspected duplicates and undoes only the selected batch after reload", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("#workspace-form")).toBeVisible();
  await page.evaluate(async () => {
    await window.lunaLedger.createWorkspace({
      name: "History",
      currency: "CNY",
      precision: 2,
      monthlyBudgetMinor: null,
    });
    await window.lunaLedger.createTransaction({
      date: "2026-02-01",
      type: "expense",
      amountMinor: "58600",
      splits: [{ category: "expense:0", amountMinor: "58600" }],
      notes: "keep",
    });
  });
  await page.goto("/settings/backup");
  await page.locator("#history-open").click();
  const text = page.locator("#history-text");
  const preview = page.locator("#history-preview");
  const submit = page.locator("#history-submit");
  const csv =
    "date,type,amount,category,notes\n2026-02-01,expense,586,expense:0,second\n2026-03-01,income,8000,income:0,salary";
  await text.fill(csv.replace("8000", "0.001"));
  await preview.click();
  await expect(page.locator("#history-counts")).toContainText("Invalid 1");
  await expect(submit).toBeDisabled();
  await expect(page.locator("#history-confirm")).toBeDisabled();
  await text.fill(csv);
  await preview.click();
  await expect(page.locator("#history-counts")).toContainText("New 1 · Possible duplicates 1 · Invalid 0");
  await expect(page.locator("#history-duplicates")).not.toBeChecked();
  await page.locator("#history-duplicates").check();
  await page.locator("#history-confirm").check();
  await submit.click();
  const batch = page.locator("[data-import-batch]");
  await expect(batch).toContainText("586.00");
  await expect(batch).toContainText("8,000.00");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.reload();
  await page.locator("#history-open").click();
  await batch.getByRole("checkbox").check();
  await batch.getByRole("button").click();
  await expect(batch).toHaveCount(0);
  const notes = await page.evaluate(async () =>
    (await window.lunaLedger.getSnapshot("2026-02")).transactions
      .filter((t) => !t.deletedAt)
      .map((t) => t.notes),
  );
  expect(notes).toEqual(["keep"]);
});
