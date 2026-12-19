import { test, expect } from "@playwright/test";

test("foreign balances require dated valuation and exchange fees stay fixed after repricing", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#workspace-form").waitFor();
  await page.evaluate(async () => {
    const api = window.lunaLedger;
    await api.createWorkspace({
      name: "Synthetic FX",
      currency: "CNY",
      precision: 2,
      monthlyBudgetMinor: null,
    });
    await api.saveFinance({
      kind: "open",
      name: "Bank",
      accountKind: "asset",
      openingDate: "2020-01-01",
      openingMinor: "0",
    });
  });
  await page.goto("/settings/funds");
  const action = (id: string) => page.locator("#fx-" + id);
  const save = async () => {
    await action("save").click();
    await expect(action("save")).toHaveCount(0);
  };
  await action("open").click();
  await action("name").fill("Singapore");
  await action("amount").fill("2000");
  await save();
  const account = page
    .locator("[data-account]")
    .filter({ hasText: "Singapore" });
  await expect(account).toContainText("Missing rate");
  await action("exchange").click();
  await action("amount").fill("1000");
  await action("received").fill("5380");
  await action("fee").fill("3");
  await expect(action("preview")).toContainText(/1,003.00.*5,380.00.*16.14/);
  await expect(action("preview")).not.toContainText(/SGD\s+SGD/);
  await save();
  await expect(account).toContainText("997.00");
  await action("foreign").click();
  await action("from").selectOption({ label: "Bank · CNY" });
  await action("original").fill("20");
  await action("amount").fill("145.60");
  await save();
  for (const rate of ["5.38", "5.5"]) {
    await action("value").click();
    await action("rate").fill(rate);
    await save();
    await expect(account).toContainText("= " + rate + " CNY");
  }
  await page.reload();
  await expect(page.locator("#account-net")).toContainText("10,717.90");
  await account.getByRole("button", { name: "History" }).click();
  await expect(account).toContainText("Fee");
  const amounts = await page.evaluate(async () =>
    (await window.lunaLedger.getSnapshot("2026-01")).transactions
      .map((r) => r.amountMinor)
      .sort(),
  );
  expect(amounts).toEqual(["-14560", "-1614"]);
  await page.goto("/");
  const row = page.locator(".transaction-item").filter({ hasText: "16.14" });
  const menu = row.locator(".transaction-actions-trigger");
  await expect(row).toBeVisible();
  if (await menu.isVisible()) await menu.click();
  await expect(row.getByRole("button", { name: /^Delete/ })).toBeDisabled();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
});
