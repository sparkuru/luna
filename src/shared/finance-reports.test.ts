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

test('foreign transaction prices survive revaluation and category budget writes', () => {
  const date = '2026-02-01';
  let graph: LedgerDocument = upgradeLocalLedger(seedLedgerDocument(workspace, [], {}));
  for (const currency of ['SGD', 'CNY']) {
    graph = applyFinance(graph, { kind: 'open', name: currency, currency, precision: 2, accountKind: 'asset',
      openingMinor: currency === 'SGD' ? '200000' : '0', openingDate: date });
  }
  const account = (currency: string) => projectAccountBook(graph).accounts.find(a => a.currency === currency)!;
  const fromId = account('SGD').id;
  const toId = account('CNY').id;
  assert.equal(account('SGD').baseBalanceMinor, null);
  const swap = { kind: 'exchange', fromId, toId, date, notes: '', sourceMinor: '100000', receivedMinor: '538000',
    feeMinor: '300', baseMinor: '538000', category: 'expense:0' };
  assert.throws(() => applyFinance(graph, { ...swap, baseMinor: '538001' }));
  graph = applyFinance(graph, swap);
  graph = applyFinance(graph, { kind: 'foreign', type: 'expense', accountId: toId, date, notes: 'Subscription',
    originalCurrency: 'USD', originalPrecision: 2, originalMinor: '2000', actualMinor: '14560', baseMinor: '14560', category: 'expense:1' });
  const quote = { kind: 'value', accountId: fromId, date, headId: account('SGD').headId, rate: '5.4' };
  graph = applyFinance(graph, quote);
  assert.throws(() => applyFinance(graph, quote));
  graph = applyFinance(graph, { ...quote, headId: account('SGD').headId, date: '2026-03-01', rate: '5' });
  graph = applyFinance(graph, { kind: 'category-budget', month: '2026-02', category: 'expense:1', headIds: [], limitMinor: '20000' });
  assert.equal(graph.schemaVersion, 6);
  const finance = projectAccountBook(graph);
  const months = financeReports({ ...empty, finance, transactions: finance.transactions }, '2026-03').months;
  assert.equal(months[4]!.netMinor, '1061820');
  assert.equal(months[5]!.netMinor, '1021940');
  assert.equal(months[4]!.expenseMinor, '16174');
  assert.equal(months[4]!.outflowMinor, '554174');
  assert.equal(months[4]!.inflowMinor, '538000');
  assert.equal(account('SGD').balanceMinor, '99700');
});
