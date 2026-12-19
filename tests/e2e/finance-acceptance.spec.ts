import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test('six finance scenarios survive complete backup merge and reload', async ({ page }) => {
  const script = await readFile('tests/fixtures/finance-acceptance.js', 'utf8');
  await page.goto('/');
  await page.locator('#workspace-form').waitFor();
  await page.evaluate(() => window.lunaLedger.createWorkspace({
    name: 'P7 Synthetic', currency: 'CNY', precision: 2, monthlyBudgetMinor: null,
  }));
  const written = await page.evaluate<Record<string, unknown>>('(' + script + ')()');
  expect(written).toMatchObject({ accounts: 11, entries: 17, records: 16, months: 7, net: '11081790' });
  await page.reload();
  await page.locator('#primary-record').waitFor();
  expect(await page.evaluate('(' + script + ')(true)')).toEqual({ ...written, backupBytes: 0 });
  await page.evaluate(() => {
    window.lunaLedger.createTransaction = async () => { throw new Error('LUNA_ERROR:ledger-too-large'); };
  });
  await page.locator('#primary-record').click();
  await page.locator('#transaction-amount').fill('1');
  await page.locator('#choose-category').click();
  await page.locator('.category-option').first().click();
  await page.locator('#save-transaction').click();
  await expect(page.getByText(/Ledger history exceeds a limit of 8 MiB/)).toBeVisible();
  await expect(page.locator('#transaction-amount')).toHaveValue('1');
});
