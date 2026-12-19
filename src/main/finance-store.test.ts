import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import Database from 'better-sqlite3';
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import samples from '../../tests/fixtures/legacy-recovery.json';
import { sha256Hex } from '../shared/attachment-contract';
import { decodeFullBackup, encodeFullBackup } from '../shared/full-backup';
import { appendLedgerRevision, projectLedgerDocument, type LedgerDocument } from '../shared/ledger-sync';
import { WebLedgerApi, decodeStoredState } from '../web/web-api';
import { BrowserStateStore } from '../web/browser-state-store';
import { SQLiteLocalStore } from './store';

function temporaryLedger(t: TestContext) {
  const directory = mkdtempSync(path.join(tmpdir(), 'luna-finance-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return path.join(directory, 'ledger.sqlite');
}

for (const version of [3, 5] as const) test(`SQLite v${version} checkpoint table migrates without forgetting the target or allowing rollback`, (t) => {
  const file = temporaryLedger(t);
  const db = new Database(file);
  db.exec(`CREATE TABLE ledger_target_versions (
    target_id TEXT PRIMARY KEY NOT NULL,
    payload_version INTEGER NOT NULL CHECK (payload_version IN (${[1, 2, 3, 4, 5].slice(0, version).join(', ')}))
  );
  INSERT INTO ledger_target_versions VALUES ('s3:old', ${version});`);
  db.close();
  const first = new SQLiteLocalStore(file);
  try {
    assert.equal(first.getRemotePayloadVersion('s3:old'), version);
    first.setRemotePayloadVersion('s3:old', 6);
    first.setRemotePayloadVersion('s3:old', version);
  } finally { first.close(); }
  const reopened = new SQLiteLocalStore(file);
  t.after(() => reopened.close());
  assert.equal(reopened.getRemotePayloadVersion('s3:old'), 6);
});

function withAccounts(graph: LedgerDocument) {
  for (const id of ['cash', 'bank']) {
    graph = appendLedgerRevision(graph, {
      kind: 'account', id: 'open-' + id, entityId: id,
      value: { id, name: id, currency: 'CNY', precision: 2, kind: 'asset',
        openingDate: '2026-01-01', openingMinor: '0', archived: false },
    });
  }
  return graph;
}

test('both hosts commit a whole transfer, roll back failed writes, and preserve disputed heads and images', async (t) => {
  const password = 'synthetic legacy recovery';
  const { graph, attachments } = await decodeFullBackup(Buffer.from(samples.v3, 'base64'), password);
  const image = attachments[0]!.descriptor;
  const accounts = withAccounts(graph);
  const transfer = {
    id: 'transfer', date: '2026-02-20', merchant: '', paymentMethod: '', notes: 'cash deposit',
    movements: [{ accountId: 'cash', amountMinor: '-100' }, { accountId: 'bank', amountMinor: '100' }],
    splits: [], deletedAt: null, attachments: [image],
  };
  const initial = appendLedgerRevision(accounts, { kind: 'finance', id: 'sent', entityId: transfer.id, value: transfer });
  const changed = appendLedgerRevision(initial, { kind: 'finance', id: 'edited', entityId: transfer.id,
    value: { ...transfer, movements: [{ accountId: 'cash', amountMinor: '-250' }, { accountId: 'bank', amountMinor: '250' }] } });
  const deleted = appendLedgerRevision(initial, { kind: 'finance', id: 'removed', entityId: transfer.id,
    value: { ...transfer, deletedAt: '2026-02-21T00:00:00.000Z' } });
  const file = temporaryLedger(t);
  const first = new SQLiteLocalStore(file);
  const probe = new Database(file);
  try {
    await first.restoreFullBackup({ graph: accounts, attachments });
    probe.exec(`CREATE TRIGGER reject_projection BEFORE INSERT ON monthly_budgets
      BEGIN SELECT RAISE(ABORT, 'synthetic projection failure'); END`);
    assert.throws(() => first.mergeLedgerDocument(initial), /synthetic projection failure/);
    assert.deepEqual(first.getLedgerDocument(), accounts);
    probe.exec('DROP TRIGGER reject_projection');
    first.mergeLedgerDocument(initial);
  } finally { probe.close(); first.close(); }
  const reopened = new SQLiteLocalStore(file);
  t.after(() => reopened.close());
  assert.deepEqual(reopened.getLedgerDocument(), initial);
  const bytes = await encodeFullBackup(initial, attachments, password);
  const database = new IDBFactory();
  const openWeb = () => new WebLedgerApi(new BrowserStateStore(database, null, decodeStoredState, { importLegacy: false }));
  const api = openWeb();
  const { jobId } = await api.beginBackupImport(bytes.length, password);
  await api.appendBackupChunk(jobId, 0, bytes);
  await api.finishBackupImport(jobId);
  const put = t.mock.method(IDBObjectStore.prototype, 'put', () => { throw new DOMException('Quota', 'QuotaExceededError'); });
  await assert.rejects(api.mergeLedgerDocument(changed), /web-storage-write-failed/);
  put.mock.restore();
  const web = openWeb();
  assert.deepEqual(await web.getLedgerDocument(), initial);
  reopened.mergeLedgerDocument(changed);
  await web.mergeLedgerDocument(deleted);
  const conflict = reopened.mergeLedgerDocument(deleted);
  assert.deepEqual(await web.mergeLedgerDocument(changed), conflict);
  assert.deepEqual(projectLedgerDocument(conflict).financeTransactions, []);
  const [candidate] = await web.getLedgerConflicts();
  assert.equal(candidate?.kind, 'finance');
  for (const host of [web, reopened]) {
    await assert.rejects(host.readTransactionImage(transfer.id, image.id), /ledger-conflict/);
    const loaded = await host.readTransactionImage(transfer.id, image.id, 'edited');
    assert.equal(await sha256Hex(loaded.bytes), '431ced6916a2a21a156e38701afe55bbd7f88969fbbfc56d7fe099d47f265460');
  }
  const resolved = reopened.resolveLedgerConflict({
    kind: 'finance', entityId: transfer.id, selectedHeadId: 'edited', expectedHeadIds: ['edited', 'removed'],
  });
  await web.mergeLedgerDocument(resolved);
  const after = await openWeb().getLedgerDocument();
  assert.deepEqual(after, resolved);
  assert.deepEqual(projectLedgerDocument(resolved).financeTransactions[0]?.movements,
    [{ accountId: 'cash', amountMinor: '-250' }, { accountId: 'bank', amountMinor: '250' }]);
});
