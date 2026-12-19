import assert from 'node:assert/strict';
import test from 'node:test';
import { IDBFactory } from 'fake-indexeddb';
import { BrowserStateStore } from '../web/browser-state-store';
import { WebLedgerApi, decodeStoredState } from '../web/web-api';
import { SQLiteLocalStore } from './store';

const setup = { name: 'Synthetic accounts', currency: 'CNY', precision: 2, monthlyBudgetMinor: null };
const date = '2026-02-01';

for (const host of ['IndexedDB', 'SQLite']) {
  test(host + ' counts linked spending once and preserves movements on category reassignment', async t => {
    const db = new IDBFactory();
    const api = host === 'SQLite' ? new SQLiteLocalStore(':memory:')
      : new WebLedgerApi(new BrowserStateStore(db, null, decodeStoredState, { importLegacy: false }));
    if (api instanceof SQLiteLocalStore) {
      t.after(() => api.close());
      api.createWorkspace(setup, 'book', date + 'T00:00:00.000Z');
    } else await api.createWorkspace(setup);
    const snapshot = () => api.getSnapshot('2026-02');
    await api.saveFinance({ kind: 'open', accountKind: 'asset', name: 'Cash', openingDate: date, openingMinor: '10000' });
    const accountId = (await snapshot()).finance!.accounts[0]!.id;
    await api.saveFinance({ kind: 'post', date, notes: '', movements: [{ accountId, amountMinor: '-500' }],
      splits: [{ category: 'expense:0', amountMinor: '-500' }] });
    const before = await snapshot();
    assert.equal(before.summary?.totalExpenseMinor, '500');
    const usage = (await api.getCategoryUsage('expense:0'))[0]!;
    const id = usage.transactionId;
    const change = { sourceCategoryId: 'expense:0', targetCategoryId: 'expense:1',
      transactionIds: [id], expectedRevisions: { [id]: usage.revision }, expectedHeadIds: before.categoryHeadIds! };
    await assert.rejects(async () => api.reassignCategory(change));
    await api.reassignCategory({ ...change, financeHeads: { [id]: usage.financeHeadId! } });
    const after = await snapshot();
    assert.equal(after.transactions.length, 1);
    assert.equal(after.transactions[0]!.splits[0]!.category, 'expense:1');
    assert.equal(after.finance!.netMinor, '9500');
    await assert.rejects(async () => api.importTransactions({ approvedDuplicateIndices: [],
      drafts: [{ date, type: 'expense', amountMinor: '500', splits: [{ category: 'expense:0', amountMinor: '500' }] }],
    }), { code: 'import-duplicate' });
  });
}
