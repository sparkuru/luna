import { expect, test, type Page } from "@playwright/test";

async function snapshot(page: Page) {
  await page.waitForFunction(() => !!window.lunaLedger);
  return page.evaluate(() => window.lunaLedger.getSnapshot("2026-12"));
}

test("simultaneous trial opens share one ledger; offline edits and deleting all survive reload", async ({
  page,
  context,
}) => {
  const other = await context.newPage();
  await Promise.all([page.goto("/"), other.goto("/")]);
  const [first, second] = await Promise.all([snapshot(page), snapshot(other)]);
  expect(first.workspace?.name).toBe("Demo ledger");
  expect(second.workspace?.id).toBe(first.workspace?.id);
  expect(first.transactions).toEqual(second.transactions);
  expect(new Set(first.transactions.map((t) => t.date.slice(0, 7))).size).toBe(
    3,
  );
  expect(first.transactions.some((t) => t.splits.length > 1)).toBe(true);
  await other.close();
  await expect(page.locator("#transactions-title")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute(
    "data-offline-shell",
    "ready",
  );
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await context.setOffline(true);
  await page.evaluate(async (t) => {
    await window.lunaLedger.updateTransaction(
      t.id,
      {
        type: "expense",
        date: t.date,
        merchant: "Offline change",
        amountMinor: "1500",
        splits: [{ category: "expense:0", amountMinor: "1500" }],
      },
      t.revision,
    );
  }, first.transactions[0]!);
  await page.reload();
  const edited = await snapshot(page);
  expect(edited.transactions.some((t) => t.merchant === "Offline change")).toBe(
    true,
  );
  await page.evaluate(async (rows) => {
    for (const t of rows)
      await window.lunaLedger.deleteTransaction(t.id, t.revision);
  }, edited.transactions);
  await page.reload();
  const empty = await snapshot(page);
  expect(empty.workspace?.id).toBe(first.workspace?.id);
  expect(empty.transactions.filter((t) => t.deletedAt === null)).toHaveLength(
    0,
  );
});

test("setup, existing workspaces and new local copies are never auto-populated", async ({
  page,
}) => {
  await page.goto("/setup");
  await page.locator("#workspace-name").fill("My ledger");
  await page.locator("#workspace-form button[type=submit]").click();
  await expect
    .poll(async () => (await snapshot(page)).workspace?.name)
    .toBe("My ledger");
  await page.goto("/");
  const existing = await snapshot(page);
  expect(existing.workspace?.name).toBe("My ledger");
  expect(existing.transactions).toHaveLength(0);
  const backup = await page.evaluate(() =>
    window.lunaLedger.exportLedgerBackup("Synthetic12345"),
  );
  await page.evaluate(() => window.lunaLedger.server!.createLocalProfile());
  await page.goto("/");
  expect((await snapshot(page)).workspace).toBeNull();
  await page.evaluate(
    (raw) => window.lunaLedger.importLedgerBackup(raw, "Synthetic12345"),
    backup,
  );
  await page.goto("/");
  const restored = await snapshot(page);
  expect(restored.workspace).toEqual(existing.workspace);
  expect(restored.transactions).toHaveLength(0);
});

test("direct recovery link does not initialize demo data", async ({ page }) => {
  await page.goto("/settings/backup");
  expect((await snapshot(page)).workspace).toBeNull();
});

test.describe("Chinese trial", () => {
  test.use({ locale: "zh-CN", viewport: { width: 375, height: 812 } });

  test("marks the editable sample and keeps a newly created ledger separate", async ({ page }) => {
    await page.goto("/");
    const sample = await snapshot(page);
    expect(sample.workspace).toMatchObject({ name: "示例账本", currency: "CNY" });
    await expect(page.locator(".web-sidebar").getByText("示例", { exact: true })).toBeVisible();
    await page.locator("#open-secondary-menu").click();
    await page.locator('[data-settings-area="ledgers"]').click();
    await page.locator("#create-local-ledger").click();
    await expect(page.locator("#workspace-name")).toBeVisible();
    expect((await snapshot(page)).transactions).toHaveLength(0);
  });
});
