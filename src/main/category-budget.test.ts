import assert from 'node:assert/strict';
import test from 'node:test';
import { SQLiteLocalStore } from './store';
import { applyFinance } from '../shared/account-book';
import { decodeFullBackup, encodeFullBackup } from '../shared/full-backup';
import { categoryBudgetsForMonth, decodeLedgerDocument, mergeLedgerDocuments, projectLedgerDocument } from '../shared/ledger-sync';

test('category budgets isolate monthly limits, guard stale heads and survive encrypted restore', async t => {
  const store = new SQLiteLocalStore(':memory:');
  t.after(() => store.close());
  store.createWorkspace({ name: 'Synthetic', currency: 'CNY', precision: 2, monthlyBudgetMinor: '100000' },
    'book', '2026-01-01T00:00:00.000Z');
  const prior = store.getLedgerDocument()!;
  const write = { kind: 'category-budget' as const, category: 'expense:0', month: '2026-02',
    limitMinor: '25000', headIds: [] };
  store.saveFinance(write);
  const next = store.getLedgerDocument()!;
  assert.equal(next.schemaVersion, 5);
  assert.throws(() => decodeLedgerDocument({ ...next, schemaVersion: 4 }));
  assert.throws(() => store.saveFinance(write));
  assert.deepEqual(store.getLedgerDocument(), next);
  assert.equal(store.getSnapshot('2026-02').categoryBudgets![0]!.limitMinor, '25000');
  assert.deepEqual(store.getSnapshot('2026-03').categoryBudgets, []);
  assert.equal(store.getSnapshot('2026-03').summary?.budgetMinor, '100000');
  const other = applyFinance(prior, { ...write, limitMinor: '28000' });
  const merged = mergeLedgerDocuments(next, other);
  const conflict = categoryBudgetsForMonth(merged, '2026-02')[0]!;
  assert.equal(conflict.conflict, true);
  assert.equal(conflict.limitMinor, null);
  assert.deepEqual(projectLedgerDocument(merged).budgets, projectLedgerDocument(prior).budgets);
  const password = 'synthetic limits';
  const backup = await encodeFullBackup(merged, [], password);
  assert.deepEqual((await decodeFullBackup(backup, password)).graph, merged);
});
