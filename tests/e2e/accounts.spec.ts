import { expect, test } from "@playwright/test";

test("accounts preserve net balance across transfers and keep archived history", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("#workspace-form")).toBeVisible();
  await page.evaluate(async () => {
    await window.lunaLedger.createWorkspace({
      name: "Synthetic",
      currency: "CNY",
      precision: 2,
      monthlyBudgetMinor: null,
    });
  });
  await page.goto("/luna");
  await page.locator("#ledger-funds").click();
  await expect(page).toHaveURL(/settings\/funds/);
  await expect(page.locator("#ledger-directory-title")).toHaveCount(0);
  await expect(page.locator("#funding-guide")).toContainText("advance");
  await expect(page.locator("#exchange-guide")).toContainText("different currencies");
  const amount = page.locator("#account-amount");
  const save = page.locator("#account-save");
  const net = page.locator("#account-net");
  const rows = page.locator("[data-account]");
  for (const [name, value] of [
    ["Bank", "70200"],
    ["Cash", "0"],
  ] as const) {
    await page.locator("#account-open").click();
    await page.locator("#account-name").fill(name);
    await amount.fill(value);
    await save.click();
    await expect(rows.filter({ hasText: name })).toBeVisible();
  }
  await page.locator("#prepare-advance").click();
  await expect(page.getByRole("textbox", { name: "Type", exact: true })).toHaveValue("Receivable");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(rows).toHaveCount(2);
  await page.evaluate(async () => {
    const api = window.lunaLedger;
    const { accounts } = (await api.getSnapshot("2026-01")).finance!;
    for (const [name, value, category] of [
      ["Bank", "1500000", "income:0"],
      ["Cash", "-10000", "expense:0"],
    ] as const) {
      const a = accounts.find((a) => a.name === name)!;
      await api.saveFinance({
        kind: "post",
        date: a.openingDate,
        notes: name === "Bank" ? "Salary" : "Dinner",
        movements: [{ accountId: a.id, amountMinor: value }],
        splits: [{ category, amountMinor: value }],
      });
    }
  });
  await page.reload();
  await expect(net).toContainText("85,100.00");
  await page.locator("#account-transfer").click();
  await amount.fill("10800");
  await page.locator("#account-notes").fill("Move funds");
  await save.click();
  await expect(save).toHaveCount(0);
  await expect(net).toContainText("85,100.00");
  const bank = rows.filter({ hasText: "Bank" });
  await bank.getByRole("button", { name: "History" }).click();
  await expect(bank).toContainText("10,800.00");
  await bank.getByRole("button", { name: "Edit transfer" }).click();
  await expect(amount).toHaveValue("10800.00");
  await amount.fill("9000");
  await save.click();
  await expect(bank).toContainText("9,000.00");
  page.on("dialog", (dialog) => dialog.accept());
  await bank.getByRole("button", { name: "Delete" }).click();
  await expect(bank).not.toContainText("Move funds");
  await page.locator("#account-adjust").click();
  await amount.fill("-10");
  await page.locator("#account-notes").fill("Recount");
  await save.click();
  await expect(net).toContainText("85,090.00");
  await bank.getByRole("button", { name: "Archive" }).click();
  await expect(bank).toContainText("Archived");
  await page.reload();
  await bank.getByRole("button", { name: "History" }).click();
  await expect(bank).toContainText("Recount");
  await expect(bank).toContainText("Salary");
  await bank.getByRole("button", { name: "Reopen account" }).click();
  await expect(bank).not.toContainText("Archived");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
