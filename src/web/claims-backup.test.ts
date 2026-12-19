import assert from 'node:assert/strict';
import test from 'node:test';
import { IDBFactory } from 'fake-indexeddb';
import { BrowserStateStore } from './browser-state-store';
import { WebLedgerApi, decodeStoredState } from './web-api';
import { calculateLedgerStatistics } from '../shared/ledger-statistics';

test('restoring a linked repayment counts only interest in the repayment month', async () => {
  const open = () => new WebLedgerApi(new BrowserStateStore(new IDBFactory(), null, decodeStoredState, { importLegacy: false }));
  const original = open();
  await original.createWorkspace({ name: 'Synthetic', currency: 'CNY', precision: 2, monthlyBudgetMinor: null });
  const date = '2026-01-31';
  for (const accountKind of ['asset', 'liability'] as const) {
    await original.saveFinance({ kind: 'open', accountKind, name: accountKind, openingDate: date, openingMinor: '0' });
  }
  const accounts = (await original.getSnapshot('2026-01')).finance!.accounts;
  const cashAccountId = accounts.find(a => a.kind === 'asset')!.id;
  const accountId = accounts.find(a => a.kind === 'liability')!.id;
  await original.saveFinance({ kind: 'post', date, notes: 'Borrow', splits: [], movements: [
    { accountId, amountMinor: '-100000' }, { accountId: cashAccountId, amountMinor: '100000' },
  ] });
  const originId = (await original.getSnapshot('2026-01')).finance!.entries[0]!.id;
  await original.saveFinance({ kind: 'settle', date: '2026-02-01', notes: 'Partial repayment',
    originId, accountId, cashAccountId, principalMinor: '40000', interestMinor: '125', category: 'expense:0' });
  const password = 'synthetic-roundtrip';
  const restored = open();
  await restored.importLedgerBackup(await original.exportLedgerBackup(password), password);
  const { finance, transactions } = await restored.getSnapshot('2026-02');
  assert.equal(finance!.netMinor, '-125');
  assert.equal(finance!.claims.find(c => c.originId === originId)!.remainingMinor, '60000');
  const stats = calculateLedgerStatistics({ transactions, period: 'month', anchor: '2026-02-01',
    today: '2026-03-01', type: 'expense' });
  assert.equal(stats.totalMinor, '125');
  assert.deepEqual(stats.categories, [{ category: 'expense:0', amountMinor: '125' }]);
});
