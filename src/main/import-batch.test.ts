import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import Database from 'better-sqlite3';
import { IDBFactory } from 'fake-indexeddb';
import { type TransactionDraft } from '../shared/domain';
import { importBatchId, prepareImport } from '../shared/import-batch';
import { MAX_LEDGER_REVISIONS } from '../shared/ledger-sync';
import { WebLedgerApi, decodeStoredState } from '../web/web-api';
import { BrowserStateStore } from '../web/browser-state-store';
import { SQLiteLocalStore } from './store';

const setup = { name: 'Batch test', currency: 'CNY', precision: 2, monthlyBudgetMinor: null };
const now = '2026-01-01T00:00:00.000Z';
const row: TransactionDraft = {
  type: 'expense', date: '2026-01-01', amountMinor: '123',
  splits: [{ category: 'expense:0', amountMinor: '123' }],
};
const batch = { drafts: [row, { ...row, date: '2026-02-01' }], approvedDuplicateIndices: [] };

test('SQLite batch survives reopen and rolls back rows, graph and tombstones together', t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'luna-import-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'ledger.sqlite');
  const first = new SQLiteLocalStore(file);
  const db = new Database(file);
  t.after(() => db.close());
  let id: string;
  try {
    first.createWorkspace(setup, 'book', now);
    const before = first.getLedgerDocument();
    db.exec(`CREATE TRIGGER reject_second BEFORE INSERT ON transactions WHEN NEW.local_date='2026-02-01'
      BEGIN SELECT RAISE(ABORT,'second failed'); END`);
    assert.throws(() => first.importTransactions(batch), /second failed/);
    assert.deepEqual(first.getLedgerDocument(), before);
    assert.equal(db.prepare('SELECT count(*) FROM transactions').pluck().get(), 0);
    db.exec('DROP TRIGGER reject_second');
    id = first.importTransactions(batch);
    assert.equal(first.getSnapshot('2026-01').summary?.totalExpenseMinor, '123');
    assert.equal(first.getSnapshot('2026-02').summary?.totalExpenseMinor, '123');
    assert.throws(() => first.importTransactions(batch), { code: 'import-duplicate' });
  } finally { first.close(); }
  const store = new SQLiteLocalStore(file);
  t.after(() => store.close());
  const beforeUndo = store.getLedgerDocument();
  db.exec(`CREATE TRIGGER reject_undo BEFORE INSERT ON tombstones
    BEGIN SELECT RAISE(ABORT,'undo failed'); END`);
  assert.throws(() => store.undoImport(id), /undo failed/);
  assert.deepEqual(store.getLedgerDocument(), beforeUndo);
  db.exec('DROP TRIGGER reject_undo');
  store.undoImport(id);
  assert.equal(store.getSnapshot('2026-01').transactions.length, 0);
  assert.equal(db.prepare('SELECT count(*) FROM tombstones').pluck().get(), 2);
  assert.throws(() => store.undoImport(id), { code: 'import-stale' });
});

test('Web rechecks duplicates, preserves exceptions and rejects undo of an edited batch', async () => {
  const db = new IDBFactory();
  const openWeb = () => new WebLedgerApi(new BrowserStateStore(db, null, decodeStoredState, { importLegacy: false }));
  const web = openWeb();
  await web.createWorkspace(setup);
  const repeated = { drafts: [row, { ...row, notes: 'different purchase' }], approvedDuplicateIndices: [] };
  await assert.rejects(web.importTransactions(repeated), { code: 'import-duplicate' });
  assert.equal((await web.getSnapshot('2026-01')).transactions.length, 0);
  const id = await web.importTransactions({ ...repeated, approvedDuplicateIndices: [1] });
  const reopened = openWeb();
  const snapshot = await reopened.getSnapshot('2026-01');
  assert.equal(snapshot.transactions.length, 2);
  assert.ok(snapshot.transactions.every(item => importBatchId(item.id) === id));
  const extra = await reopened.importTransactions({ drafts: [row], approvedDuplicateIndices: [0] });
  await reopened.undoImport(extra);
  await reopened.updateTransaction(snapshot.transactions[0]!.id, { ...row, notes: 'updated' }, 1);
  const edited = await reopened.getLedgerDocument();
  await assert.rejects(reopened.undoImport(id), { code: 'import-stale' });
  assert.deepEqual(await web.getLedgerDocument(), edited);
  const final = await web.getSnapshot('2026-01');
  assert.equal(final.transactions.filter(item => !item.deletedAt).length, 2);
  assert.equal(final.summary?.totalExpenseMinor, '246');
});

test('approval for one previewed duplicate cannot admit a second concurrent duplicate', () => {
  const store = new SQLiteLocalStore(':memory:');
  try {
    store.createWorkspace(setup, 'book', now);
    store.importTransactions({ drafts: [row], approvedDuplicateIndices: [] });
    const reviewed = { ...batch, approvedDuplicateIndices: [0] };
    assert.equal(prepareImport(store.getLedgerDocument()!, reviewed).rows.length, 2);
    store.importTransactions({ drafts: [batch.drafts[1]!], approvedDuplicateIndices: [] });
    const before = store.getLedgerDocument();
    assert.throws(() => store.importTransactions(reviewed), { code: 'import-duplicate' });
    assert.deepEqual(store.getLedgerDocument(), before);
  } finally { store.close(); }
});

test('batch reserves graph capacity for immediate undo', () => {
  const store = new SQLiteLocalStore(':memory:');
  try {
    store.createWorkspace(setup, 'book', now);
    const graph = store.getLedgerDocument()!;
    const count = MAX_LEDGER_REVISIONS - graph.revisions.length - batch.drafts.length;
    for (let i = 0; i < count; i++) graph.revisions.push({
      kind: 'budget', entityId: '2026-02', id: 'r' + i,
      value: String(i), parents: i === 0 ? [] : ['r' + (i - 1)],
    });
    assert.throws(() => prepareImport(graph, batch), /ledger-too-large/);
  } finally { store.close(); }
});
