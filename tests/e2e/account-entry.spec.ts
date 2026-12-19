import { expect, test } from '@playwright/test';

test('optional account tracks a purchase through edit and deletion separately from payment method', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Ledger name').fill('Account fixture');
  await page.getByRole('button', { name: 'Create local ledger' }).click();
  await page.locator('#primary-record').waitFor();
  await page.evaluate(() => window.lunaLedger.saveFinance({
    kind: 'open', name: 'Cash', accountKind: 'asset', openingDate: '2020-01-01', openingMinor: '20000',
  }));
  await page.reload();
  await page.locator('#primary-record').click();
  const account = page.locator('#transaction-account');
  await expect(account).toHaveValue('');
  await account.selectOption({ label: 'Cash' });
  await page.locator('#transaction-amount').fill('100');
  await page.locator('#choose-category').click();
  await page.locator('.category-option').first().click();
  await page.locator('#transaction-advanced-toggle').click();
  await page.locator('#transaction-merchant').fill('Dinner');
  await page.locator('#transaction-payment').fill('QR');
  const save = page.locator('#save-transaction');
  await save.click();
  const row = page.locator('.transaction-item');
  await expect(row).toHaveCount(1);
  const balance = () => page.evaluate(async () =>
    (await window.lunaLedger.getSnapshot('2026-02')).finance?.netMinor);
  expect(await balance()).toBe('10000');
  const actions = row.locator('.transaction-actions-trigger');
  if (await actions.isVisible()) await actions.click();
  await row.getByRole('button', { name: 'Edit Dinner', exact: true }).click();
  await expect(account.locator('option:checked')).toHaveText('Cash');
  await expect(page.locator('#transaction-payment')).toHaveValue('QR');
  await page.locator('#transaction-amount').fill('90');
  await save.click();
  await expect(page.locator('#transaction-dialog')).toBeHidden();
  expect(await balance()).toBe('11000');
  await expect(row).toContainText("90.00");
  if (await actions.isVisible()) await actions.click();
  page.once('dialog', dialog => dialog.accept());
  await row.getByRole('button', { name: 'Delete Dinner', exact: true }).click();
  await expect(row).toHaveCount(0);
  expect(await balance()).toBe('20000');
});
