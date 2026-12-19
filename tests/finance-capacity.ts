// Run with ./hako npx tsx tests/finance-capacity.ts. Timings are observations only.
import assert from 'node:assert/strict';
import { SQLiteLocalStore } from '../src/main/store';
import { applyFinance } from '../src/shared/account-book';
import { createTransaction } from '../src/shared/domain';
import { decodeFullBackup, encodeFullBackup } from '../src/shared/full-backup';
import { queryLedger } from '../src/shared/ledger-query';
import {
  MAX_LEDGER_DOCUMENT_BYTES, MAX_LEDGER_REVISIONS, decodeLedgerDocument,
  mergeLedgerDocuments, seedLedgerDocument, type LedgerRevision,
} from '../src/shared/ledger-sync';

async function main() {
  const workspace = { id: 'capacity', name: 'Synthetic', currency: 'CNY', precision: 2, createdAt: '2016-01-01T00:00:00.000Z' };
  const transactions = Array.from({ length: 3600 }, (_, i) => {
    const date = new Date(Date.UTC(2016, Math.floor(i / 30), 1 + i % 28)).toISOString().slice(0, 10);
    return createTransaction('expense-' + i, {
      date, type: 'expense', amountMinor: '123', notes: 'Synthetic',
      splits: [{ category: 'expense:0', amountMinor: '123' }],
    }, 2, workspace.createdAt);
  });
  const graph = applyFinance(seedLedgerDocument(workspace, transactions, {}), {
    kind: 'open', name: 'Singapore', accountKind: 'asset', currency: 'SGD', precision: 2,
    openingDate: '2016-01-01', openingMinor: '10000',
  });
  const raw = JSON.stringify(graph);
  const elapsedMs: Record<string, number> = {};
  async function measure<T>(label: string, run: () => T | Promise<T>) {
    const start = performance.now();
    const result = await run();
    elapsedMs[label] = Math.round((performance.now() - start) * 100) / 100;
    return result;
  }
  const decoded = await measure('decode', () => decodeLedgerDocument(JSON.parse(raw)));
  const branch = (month: string) => applyFinance(decoded, {
    kind: 'category-budget', category: 'expense:0', month, limitMinor: '5000', headIds: [],
  });
  const left = branch('2025-11');
  const right = branch('2025-12');
  const merged = await measure('merge', () => mergeLedgerDocuments(left, right));
  assert.equal(merged.revisions.length, graph.revisions.length + 2);
  const bytes = await measure('export', () => encodeFullBackup(merged, [], 'synthetic-capacity'));
  const store = new SQLiteLocalStore(':memory:');
  try {
    await measure('restore', async () => store.restoreFullBackup(await decodeFullBackup(bytes, 'synthetic-capacity')));
    const snapshot = await measure('load', () => store.getSnapshot('2025-12'));
    assert.equal(snapshot.transactions.length, 3600);
    assert.equal(snapshot.categoryBudgets?.[0]?.limitMinor, '5000');
    assert.equal(snapshot.finance?.accounts[0]?.balanceMinor, '10000');
    const query = await measure('query', () => queryLedger(snapshot.transactions, {
      type: 'expense', mode: 'text', query: 'Synthetic', categories: ['expense:0'],
      dateFrom: '2025-01-01', dateTo: '2025-12-31',
    }));
    assert.equal(query.count, 360);
    assert.equal(query.totalExpenseMinor, '44280');
    const before = store.getLedgerDocument();
    assert.deepEqual(before, merged);
    const budgets = Array.from({ length: MAX_LEDGER_REVISIONS + 1 }, (_, i): LedgerRevision => ({
      kind: 'budget', entityId: '2025-01', value: '1', id: 'r' + i, parents: i ? ['r' + (i - 1)] : [],
    }));
    const oversized = merged.revisions.map(row => row.kind === 'transaction'
      ? { ...row, value: { ...row.value, notes: 'x'.repeat(2500) } } : row);
    assert.ok(Buffer.byteLength(JSON.stringify(oversized)) > MAX_LEDGER_DOCUMENT_BYTES);
    for (const revisions of [budgets, oversized]) {
      assert.throws(() => store.mergeLedgerDocument({ ...merged, revisions }), /ledger-too-large/);
      assert.deepEqual(store.getLedgerDocument(), before);
    }
    console.log({ node: process.version, schema: merged.schemaVersion, transactions: transactions.length,
      revisions: merged.revisions.length, backupBytes: bytes.length, elapsedMs });
  } finally {
    store.close();
  }
}

void main();
