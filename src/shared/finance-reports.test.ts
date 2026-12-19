import assert from 'node:assert/strict';
import test from 'node:test';
import { applyFinance, projectAccountBook } from './account-book';
import { createTransaction, type AppSnapshot } from './domain';
import { financeReports } from './finance-reports';
import { seedLedgerDocument, upgradeLocalLedger, type LedgerDocument } from './ledger-sync';

const workspace = { id: 'book', name: 'Synthetic', currency: 'CNY', precision: 2, createdAt: '2026-01-01T00:00:00.000Z' };
const empty: AppSnapshot = {
  workspace, transactions: [], summary: null,
  sync: { mode: 'local-only', remoteSyncEnabled: false, pendingChanges: 0, lastSyncedAt: null, lastError: null },
};

test('split spending is counted once and historical categories remain visible', () => {
  const purchase = createTransaction('purchase', {
    date: '2026-02-28', type: 'expense', amountMinor: '58600',
    splits: ['23600', '18000', '17000'].map((amountMinor, i) => ({ amountMinor, category: 'c' + i })),
  }, 2, workspace.createdAt);
  const { categories, months } = financeReports({
    ...empty, transactions: [purchase, { ...purchase, id: 'void', deletedAt: workspace.createdAt }],
    categoryBudgets: [{ category: 'c1', limitMinor: '20000', headIds: ['h'], conflict: false }],
  }, '2026-02');
  assert.deepEqual(categories.map(c => c.spentMinor), ['23600', '18000', '17000']);
  assert.equal(categories[1]!.limitMinor, '20000');
  assert.equal(months.at(-1)!.expenseMinor, '58600');
  assert.equal(months[0]!.month, '2025-09');
  assert.equal(financeReports(empty, '1900-01').months.length, 1);
});

test('monthly closing balances include receivables once, separate cash movements and follow backdated changes', () => {
  let graph: LedgerDocument = upgradeLocalLedger(seedLedgerDocument(workspace, [], {}));
  for (const [accountKind, openingMinor] of [['asset', '9060000'], ['receivable', '60000'], ['liability', '-860000']]) {
    graph = applyFinance(graph, { kind: 'open', name: accountKind, accountKind, openingMinor, openingDate: '2026-01-31' });
  }
  const accounts = projectAccountBook(graph).accounts;
  const id = (kind: string) => accounts.find(a => a.kind === kind)!.id;
  const close = () => financeReports({ ...empty, finance: projectAccountBook(graph) }, '2026-03').months;
  graph = applyFinance(graph, { kind: 'post', date: '2026-02-01', notes: '', splits: [], movements: [
    { accountId: id('asset'), amountMinor: '60000' }, { accountId: id('receivable'), amountMinor: '-60000' },
  ] });
  const months = close();
  assert.equal(months[2]!.netMinor, '0');
  assert.equal(months[3]!.assetsMinor, '9120000');
  assert.equal(months[3]!.receivableMinor, '60000');
  assert.equal(months[3]!.liabilitiesMinor, '860000');
  assert.equal(months[4]!.netMinor, '8260000');
  assert.equal(months[4]!.inflowMinor, '60000');
  assert.equal(months[4]!.outflowMinor, '60000');
  assert.equal(months[4]!.expenseMinor, '0');
  graph = applyFinance(graph, { kind: 'adjust', accountId: id('asset'), amountMinor: '-1', date: '2026-01-31', notes: 'Count' });
  const corrected = close();
  assert.equal(corrected[3]!.outflowMinor, '0');
  assert.equal(corrected[5]!.netMinor, '8259999');
});
