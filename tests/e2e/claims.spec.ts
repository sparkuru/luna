import { expect, test, type Page } from "@playwright/test";

async function startAdvance(page: Page) {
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
  await page.goto("/settings/funds");
}

test("an advance supports partial collection, undo and a personal write-off", async ({
  page,
}) => {
  await startAdvance(page);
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
  await page.goto("/luna");
  await page
    .getByRole("button", { name: /Transaction details:/ })
    .first()
    .click();
  const detail = page.locator("#transaction-detail-dialog");
  await expect(detail.getByText("Collected").locator("+ dd")).toContainText(
    "1,980.00",
  );
  await expect(detail.getByText("Written off").locator("+ dd")).toContainText(
    "300.00",
  );
  await expect(detail.getByText("Settled", { exact: true })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("expense details trace the payment and distinguish collections from write-offs", async ({
  page,
}) => {
  await startAdvance(page);
  await page.locator("#claim-advance").click();
  await page.locator("#claim-amount").fill("2280");
  await page.locator("#claim-extra").fill("2280");
  await expect(page.locator("#claim-preview")).toBeEmpty();
  await page.locator("#claim-extra").fill("300");
  await expect(page.locator("#claim-preview")).toContainText(/2,280.00.*300.00.*1,980.00/);
  await page.getByLabel("Expense category").first().click();
  await page.getByRole("option").first().click();
  await page.locator("#claim-notes").fill("Trip");
  await page.locator("#claim-save").click();
  const claim = page.locator("[data-claim]");
  await expect(claim).toContainText("1,980.00");
  await claim.getByRole("button", { name: "Collect" }).click();
  await page.locator("#claim-amount").fill("1000");
  await page.locator("#claim-save").click();
  await expect(
    claim.getByRole("button", { name: "Undo settlement" }),
  ).toBeVisible();
  await page.goto("/luna");
  const row = page.getByRole("button", { name: /Transaction details: Trip/ });
  await row.click();
  const detail = page.locator("#transaction-detail-dialog");
  for (const [label, value] of [
    ["Personal expense", "300.00"],
    ["asset paid", "2,280.00"],
    ["Original receivable", "1,980.00"],
    ["Collected", "1,000.00"],
    ["Awaiting collection", "980.00"],
  ] as const) {
    await expect(
      detail.locator("dt").filter({ hasText: label }).locator("+ dd"),
    ).toContainText(value);
  }
  await expect(detail.locator("#transaction-detail-edit")).toBeDisabled();
  await expect(detail.locator("#transaction-detail-delete")).toBeDisabled();
  const history = detail.getByRole("button", { name: "Full transaction" });
  await history.click();
  await expect(
    detail
      .getByText("CNY", { exact: false })
      .filter({ hasText: "2,280.00" })
      .first(),
  ).toBeVisible();
  await expect(detail.getByText(/· Settlement/)).toBeVisible();
  await history.click();
  await expect(history).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(row).toBeFocused();
});
