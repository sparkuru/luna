import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import Database from 'better-sqlite3';
import samples from '../../tests/fixtures/legacy-recovery.json';
import { sha256Hex } from '../shared/attachment-contract';
import { decodeFullBackup } from '../shared/full-backup';
import { FullBackupSessionManager } from '../shared/full-backup-session';
import { decryptLedgerDocument } from '../shared/ledger-crypto';
import { SQLiteLocalStore } from './store';

// Frozen before the finance schema changes. Never regenerate these with the
// decoder under test. Only the synthetic credentials below unlock the samples.
const password = 'synthetic legacy recovery';
const imageId = 'bc90d628-5e12-49b3-9039-f2df73116c6e';

function databasePath(t: TestContext) {
  const directory = mkdtempSync(path.join(tmpdir(), 'luna-legacy-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return path.join(directory, 'ledger.sqlite');
}

async function restore(store: SQLiteLocalStore, bytes: Uint8Array, key = password) {
  const manager = new FullBackupSessionManager({
    getLedgerDocument: () => store.getLedgerDocument(),
    readAttachmentCiphertext: (id) => store.readAttachmentCiphertext(id),
    beginFullBackupRestore: (graph) => store.beginFullBackupRestore(graph),
    restoreFullBackup: (archive) => store.restoreFullBackup(archive),
  });
  const { jobId } = await manager.beginBackupImport(null, key);
  await manager.appendBackupChunk(jobId, 0, bytes);
  return manager.finishBackupImport(jobId);
}

for (const version of [1, 2, 3] as const) {
  test(`frozen encrypted v${version} ledger survives independent SQLite restore and reopen`, async (t) => {
    const file = databasePath(t);
    const target = new SQLiteLocalStore(file);
    try {
      if (version === 1) {
        target.mergeLedgerDocument(await decryptLedgerDocument(samples.v1, password));
      } else {
        const bytes = Buffer.from(version === 2 ? samples.v2 : samples.v3, 'base64');
        assert.equal((await restore(target, bytes)).attachmentCount, 1);
      }
      assert.equal(target.getLedgerDocument()?.schemaVersion, 3);
    } finally { target.close(); }

    const reopened = new SQLiteLocalStore(file);
    t.after(() => reopened.close());
    const upgraded = reopened.getLedgerDocument();
    assert.equal(upgraded?.schemaVersion, 3);
    const january = reopened.getSnapshot('2026-01');
    const february = reopened.getSnapshot('2026-02');
    assert.deepEqual([january.summary?.totalExpenseMinor, january.summary?.totalIncomeMinor], ['123', '0']);
    assert.deepEqual([february.summary?.totalExpenseMinor, february.summary?.totalIncomeMinor], ['0', '9007199254740993']);
    assert.deepEqual(january.transactions.map(({ id, notes, splits }) => ({ id, notes, splits }))
      .sort((a, b) => a.id.localeCompare(b.id)), [
      { id: 'meal', notes: '午餐', splits: [
        { category: 'expense:0', amountMinor: '-100' },
        { category: 'expense:1', amountMinor: '-23' },
      ] },
      { id: 'salary', notes: '工资', splits: [{ category: 'income:0', amountMinor: '9007199254740993' }] },
    ]);
    if (version === 1) {
      assert.equal(january.conflictCount, 1);
      const conflict = reopened.getLedgerConflicts()[0];
      assert.ok(conflict?.kind === 'transaction');
      assert.deepEqual(conflict.heads.map(({ id, value }) => [id, value.notes]), [['left', 'left'], ['right', 'right']]);
    } else {
      const image = await reopened.readTransactionImage('meal', imageId);
      assert.equal(await sha256Hex(image.bytes), '431ced6916a2a21a156e38701afe55bbd7f88969fbbfc56d7fe099d47f265460');
      if (version === 3) assert.equal(january.categories?.find((item) => item.id === 'expense:0')?.name, '餐饮');
    }
    if (version === 1) {
      reopened.mergeLedgerDocument(await decryptLedgerDocument(samples.v1, password));
    } else {
      await restore(reopened, Buffer.from(version === 2 ? samples.v2 : samples.v3, 'base64'));
    }
    assert.deepEqual(reopened.getLedgerDocument(), upgraded);
  });
}

test('existing v2 SQLite history and ciphertext survive catalog migration', async (t) => {
  const file = databasePath(t);
  const target = new SQLiteLocalStore(file);
  const bytes = Buffer.from(samples.v2, 'base64');
  const { graph } = await decodeFullBackup(bytes, password);
  assert.equal(graph.schemaVersion, 2);
  try {
    await restore(target, bytes);
  } finally { target.close(); }
  // Reconstruct a database last written before the v3 catalog existed.
  const db = new Database(file);
  try {
    db.prepare('UPDATE ledger_graph SET document_json = ?').run(JSON.stringify(graph));
  } finally { db.close(); }
  const reopened = new SQLiteLocalStore(file);
  t.after(() => reopened.close());
  const upgraded = reopened.getLedgerDocument();
  assert.equal(upgraded?.schemaVersion, 3);
  assert.deepEqual(upgraded?.revisions.filter(({ kind }) => kind !== 'category-catalog'), graph.revisions);
  const image = await reopened.readTransactionImage('meal', imageId);
  assert.equal(await sha256Hex(image.bytes), '431ced6916a2a21a156e38701afe55bbd7f88969fbbfc56d7fe099d47f265460');
});

test('failed streaming restores retain the live ledger through rollback and reopen', async (t) => {
  const file = databasePath(t);
  const store = new SQLiteLocalStore(file);
  const db = new Database(file);
  const bytes = Buffer.from(samples.v3, 'base64');
  const future = Uint8Array.from(bytes);
  new DataView(future.buffer).setUint16(8, 99);
  const now = '2026-01-01T00:00:00.000Z';
  store.createWorkspace({ name: 'Fixture', currency: 'CNY', precision: 2, monthlyBudgetMinor: '800' }, 'legacy', now);
  store.createTransaction({ type: 'income', date: '2026-01-02', amountMinor: '55',
    splits: [{ category: 'income:0', amountMinor: '55' }] }, 'local', now);
  const before = store.getLedgerDocument();
  const snapshot = store.getSnapshot('2026-01');
  try {
    const unchanged = () => {
      assert.deepEqual(store.getLedgerDocument(), before);
      assert.deepEqual(store.getSnapshot('2026-01'), snapshot);
      for (const table of ['backup_restore_staging', 'attachment_blobs']) {
        assert.equal(db.prepare(`SELECT COUNT(*) FROM ${table}`).pluck().get(), 0);
      }
    };
    await assert.rejects(restore(store, bytes, 'invalid synthetic password'), /backup-wrong-password-or-tampered/);
    unchanged();
    await assert.rejects(restore(store, bytes.subarray(0, -1)), /backup-invalid-container/);
    unchanged();
    await assert.rejects(restore(store, future), /backup-unsupported-container/);
    unchanged();
    // Promotion follows persistGraph inside the same immediate transaction.
    db.exec(`CREATE TRIGGER fail_promotion BEFORE INSERT ON attachment_blobs
      BEGIN SELECT RAISE(ABORT, 'synthetic promotion failure'); END`);
    await assert.rejects(restore(store, bytes), /synthetic promotion failure/);
    unchanged();
  } finally {
    db.close();
    store.close();
  }
  const reopened = new SQLiteLocalStore(file);
  t.after(() => reopened.close());
  assert.deepEqual(reopened.getLedgerDocument(), before);
  assert.deepEqual(reopened.getSnapshot('2026-01'), snapshot);
});
