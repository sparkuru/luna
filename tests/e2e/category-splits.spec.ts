import { expect, test } from '@playwright/test';

test('split entry validates totals, filters once and preserves every category through edits', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Ledger name').fill('Split fixture');
  await page.getByRole('button', { name: 'Create local ledger' }).click();
  await page.locator('#primary-record').click();
  await page.locator('#transaction-amount').fill('586');
  await page.locator('#transaction-advanced-toggle').click();
  await page.locator('#transaction-merchant').fill('Grocer');
  await page.locator('#split-entry').click();
  await page.locator('#add-split').click();
  for (const [index, amount] of ['236', '180', '170'].entries()) {
    await page.locator(`#split-category-${index}`).selectOption(`expense:${index}`);
    await page.locator(`#split-amount-${index}`).fill(amount);
  }
  const save = page.locator('#save-transaction');
  for (const amount of ['169.99', '170.01']) {
    await page.locator('#split-amount-2').fill(amount);
    await save.click();
    await expect(page.locator('#transaction-alert')).toContainText('add up exactly');
    await expect(page.locator('#transaction-dialog')).toBeVisible();
  }
  await page.locator('#split-amount-2').fill('170');
  await save.click();
  const row = page.locator('.transaction-item');
  await expect(row).toHaveCount(1);
  await page.reload();
  await expect(row).toContainText('Grocer');
  await page.locator('#filter-details-trigger').click();
  await page.locator('#filter-category-options input[value="expense:2"]').check();
  await page.locator('#filter-category-options input[value="expense:1"]').check();
  const apply = page.locator('#apply-filters');
  if (await apply.isVisible()) await apply.click();
  else await page.locator('#filter-details-trigger').click();
  await expect(row).toHaveCount(1);
  const trigger = row.locator('.transaction-actions-trigger');
  if (await trigger.isVisible()) await trigger.click();
  await row.getByRole('button', { name: 'Edit Grocer', exact: true }).click();
  await expect(page.locator('#split-amount-2')).toHaveValue('170.00');
  await page.locator('#split-amount-0').fill('235');
  await page.locator('#split-amount-1').fill('181');
  await save.click();
  await expect(page.locator('#transaction-dialog')).toBeHidden();
  await page.reload();
  await expect(row).toHaveCount(1);
  const rows = await page.evaluate(async () => {
    const month = document.querySelector('#month-picker')!.getAttribute('data-month')!;
    return (await window.lunaLedger.getSnapshot(month)).transactions;
  });
  expect(rows).toHaveLength(1);
  expect(rows[0]?.splits).toEqual([
    { category: 'expense:0', amountMinor: '-23500' },
    { category: 'expense:1', amountMinor: '-18100' },
    { category: 'expense:2', amountMinor: '-17000' },
  ]);
});
