import { expect, test } from '@playwright/test';

test('split entry derives totals, filters once and preserves every category through edits', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Ledger name').fill('Split fixture');
  await page.getByRole('button', { name: 'Create local ledger' }).click();
  await page.locator('#primary-record').click();
  await page.locator('#transaction-amount').fill('236');
  await page.locator('#split-entry').click();
  await expect(page.locator('#split-amount-0')).toHaveValue(/^236(?:\.00)?$/);
  await page.locator('#transaction-advanced-toggle').click();
  await page.locator('#transaction-merchant').fill('Grocer');
  await page.locator('#add-split').click();
  for (const [index, amount] of ['236', '180', '170'].entries()) {
    await page.locator(`#split-category-${index}`).selectOption(`expense:${index}`);
    await page.locator(`#split-amount-${index}`).fill(amount);
  }
  const save = page.locator('#save-transaction');
  const total = page.locator('#transaction-dialog').getByRole('status').filter({ hasText: 'Split total' });
  for (const [amount, sum] of [['169.99', '585.99'], ['170.01', '586.01']] as const) {
    await page.locator('#split-amount-2').fill(amount);
    await expect(total).toContainText(sum);
  }
  for (const amount of ['0', '-1', 'oops']) {
    await page.locator('#split-amount-2').fill(amount);
    await save.click();
    await expect(page.locator('#split-amount-2')).toBeFocused();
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
  await page.locator('#split-amount-1').fill('182');
  await expect(total).toContainText('587.00');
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
    { category: 'expense:1', amountMinor: '-18200' },
    { category: 'expense:2', amountMinor: '-17000' },
  ]);
});

test('split without a master amount debits the linked account once and survives reload', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Ledger name').fill('Account splits');
  await page.getByRole('button', { name: 'Create local ledger' }).click();
  await page.locator('#primary-record').waitFor();
  await page.evaluate(() => window.lunaLedger.saveFinance({
    kind: 'open', name: 'Cash', accountKind: 'asset', openingDate: '2020-01-01', openingMinor: '20000',
  }));
  await page.reload();
  await page.locator('#primary-record').click();
  await page.locator('#split-entry').click();
  await expect(page.locator('#transaction-amount')).toBeHidden();
  await page.locator('#transaction-account').selectOption({ label: 'Cash' });
  await page.locator('#split-category-0').selectOption('expense:0');
  await page.locator('#split-amount-0').fill('12');
  await page.locator('#split-amount-1').fill('1');
  await page.locator('#save-transaction').click();
  await expect(page.locator('#split-category-1')).toBeFocused();
  await page.locator('#split-category-1').selectOption('expense:1');
  await expect(page.locator('#transaction-dialog')).toContainText('13.00');
  await page.locator('#save-transaction').click();
  await expect(page.locator('.transaction-item')).toHaveCount(1);
  await page.reload();
  await expect(page.locator('.transaction-item')).toContainText('13.00');
  const result = await page.evaluate(async () => {
    const month = document.querySelector('#month-picker')!.getAttribute('data-month')!;
    const snapshot = await window.lunaLedger.getSnapshot(month);
    return { balance: snapshot.finance?.netMinor, splits: snapshot.transactions[0]?.splits };
  });
  expect(result).toEqual({
    balance: '18700',
    splits: [
      { category: 'expense:0', amountMinor: '-1200' },
      { category: 'expense:1', amountMinor: '-100' },
    ],
  });
});

test('removing a split keeps the remaining amount and category in single entry', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Ledger name').fill('Single entry');
  await page.getByRole('button', { name: 'Create local ledger' }).click();
  await page.locator('#primary-record').click();
  await page.locator('#transaction-amount').fill('42');
  await page.locator('#split-entry').click();
  await page.locator('#split-category-1').selectOption('expense:1');
  await page.locator('#split-amount-1').fill('3.75');
  await page.getByRole('button', { name: 'Remove split 1' }).click();
  await expect(page.locator('#transaction-amount')).toHaveValue('3.75');
  await page.locator('#split-entry').click();
  await expect(page.locator('#split-category-0')).toHaveValue('expense:1');
  await expect(page.locator('#split-amount-0')).toHaveValue('3.75');
});

test('switching entry modes preserves drafts and calculator edits only the active split', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Ledger name').fill('Entry modes');
  await page.getByRole('button', { name: 'Create local ledger' }).click();
  await page.locator('#primary-record').click();
  const single = page.locator('#single-entry');
  const split = page.locator('#split-entry');
  await page.locator('#transaction-amount').fill('45');
  await split.click();
  await page.locator('#split-category-0').selectOption('expense:0');
  await page.locator('#split-category-1').selectOption('expense:1');
  const first = page.locator('#split-amount-0');
  const second = page.locator('#split-amount-1');
  await first.fill('12');
  await second.focus();
  await page.locator('.calculator-title').click();
  const keys = page.locator('.calculator-grid');
  for (const name of ['1', '0', '÷', '3']) {
    await keys.getByRole('button', { name, exact: true }).click();
  }
  await expect(second).toHaveValue('');
  await keys.getByRole('button', { name: 'Evaluate' }).click();
  await expect(page.locator('.calculator-display')).toHaveText('3.33(3)');
  await expect(second).toHaveValue('3.33');
  for (const name of ['Clear calculator', '6', '+', '3', 'Evaluate']) {
    await keys.getByRole('button', { name, exact: true }).click();
  }
  await expect(first).toHaveValue('12');
  await expect(second).toHaveValue(/^9(?:\.00)?$/);
  await expect(page.locator('#transaction-dialog')).toContainText('21.00');
  await single.click();
  await expect(page.locator('#transaction-amount')).toHaveValue('45');
  await split.click();
  await expect(page.locator('#split-category-1')).toHaveValue('expense:1');
  await expect(second).toHaveValue(/^9(?:\.00)?$/);
  await page.locator('#save-transaction').click();
  await expect(page.locator('#transaction-dialog')).toBeHidden();
  await page.reload();
  await expect(page.locator('.transaction-item')).toHaveCount(1);
  await expect(page.locator('.transaction-item')).toContainText('21.00');
});

test('save remains reachable while scrolling a narrow single or split entry', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/');
  await page.getByLabel('Ledger name').fill('Quick entry');
  await page.getByRole('button', { name: 'Create local ledger' }).click();
  await page.locator('#primary-record').click();
  const save = page.locator('#save-transaction');
  await expect(save).toBeInViewport({ ratio: 1 });
  await page.locator('#split-entry').click();
  await expect(save).toBeInViewport({ ratio: 1 });
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#close-transaction').click();
  await page.evaluate(() => window.lunaLedger.saveFinance({
    kind: 'open', name: 'Wallet', accountKind: 'asset', openingDate: '2020-01-01', openingMinor: '20000',
  }));
  await page.reload();
  await page.locator('#primary-record').click();
  await page.locator('#transaction-account').selectOption({ label: 'Wallet' });
  await expect(save).toBeInViewport({ ratio: 1 });
  await page.locator('#split-entry').click();
  await expect(save).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 320, height: 640 });
  await page.locator('#transaction-advanced-toggle').click();
  await page.locator('#transaction-notes').fill('Last field');
  await expect(page.locator('#transaction-notes')).toBeInViewport();
  await expect(save).toBeInViewport({ ratio: 1 });
});
