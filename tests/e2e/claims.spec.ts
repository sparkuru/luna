import { expect, test } from "@playwright/test";

test("an advance supports partial collection, undo and a personal write-off", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#workspace-form").waitFor();
  await page.evaluate(async () => {
    const api = window.lunaLedger;
    await api.createWorkspace({
      name: "Synthetic",
      currency: "CNY",
      precision: 2,
      monthlyBudgetMinor: null,
    });
    for (const accountKind of ["asset", "receivable"] as const)
      await api.saveFinance({
        kind: "open",
        accountKind,
        name: accountKind,
        openingDate: "2020-01-01",
        openingMinor: "0",
      });
  });
  await page.goto("/settings/ledgers");
  const amount = page.locator("#claim-amount");
  const save = page.locator("#claim-save");
  const claim = page.locator("[data-claim]");
  await page.locator("#claim-advance").click();
  await amount.fill("2280");
  await page.locator("#claim-notes").fill("Trip");
  await save.click();
  await expect(claim).toContainText("2,280.00");
  const collect = async () => {
    await claim.getByRole("button", { name: "Collect" }).click();
    await amount.fill("1980");
    await save.click();
    await expect(claim).toContainText("300.00");
  };
  await collect();
  page.once("dialog", (dialog) => dialog.accept());
  await claim.getByRole("button", { name: "Undo settlement" }).click();
  await expect(
    claim.getByRole("button", { name: "Undo settlement" }),
  ).toHaveCount(0);
  await collect();
  await claim.getByRole("button", { name: "Pay personally" }).click();
  await page.getByLabel("Expense category").first().click();
  await page.getByRole("option").first().click();
  await save.click();
  await expect(
    claim.getByRole("button", { name: "Undo settlement" }),
  ).toHaveCount(2);
  await page.reload();
  await expect(
    claim.getByRole("button", { name: "Undo settlement" }),
  ).toHaveCount(2);
  const final = await page.evaluate(async () => {
    const { finance } = await window.lunaLedger.getSnapshot("2026-02");
    return [
      finance!.claims[0]!.remainingMinor,
      finance!.netMinor,
      finance!.transactions.map((row) => row.amountMinor),
    ];
  });
  expect(final).toEqual(["0", "-30000", ["-30000"]]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
