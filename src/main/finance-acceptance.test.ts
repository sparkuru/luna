import assert from 'node:assert/strict';
import test from 'node:test';
import { IDBFactory } from 'fake-indexeddb';
import samples from '../../tests/fixtures/legacy-recovery.json';
import { sha256Hex } from '../shared/attachment-contract';
import { decodeFullBackup } from '../shared/full-backup';
import { BrowserStateStore } from '../web/browser-state-store';
import { WebLedgerApi, decodeStoredState } from '../web/web-api';
import { SQLiteLocalStore } from './store';

test('frozen v3 images and totals survive v6 restore and a cross-host transfer dispute', async t => {
  const key = 'synthetic legacy recovery';
  const db = new IDBFactory();
  const open = () => new WebLedgerApi(new BrowserStateStore(db, null, decodeStoredState, { importLegacy: false }));
  const web = open();
  const bytes = Buffer.from(samples.v3, 'base64');
  const input = await web.beginBackupImport(bytes.length, key);
  await web.appendBackupChunk(input.jobId, 0, bytes);
  assert.equal((await web.finishBackupImport(input.jobId)).attachmentCount, 1);
  const original = await web.getSnapshot('2026-01');
  assert.equal(original.categories?.find(c => c.id === 'expense:0')?.name, '餐饮');
  const date = '2026-02-20';
  for (const [name, openingMinor, currency] of [
    ['Cash', '1000', 'CNY'], ['Bank', '0', 'CNY'], ['Foreign', '100', 'SGD'],
  ] as const) {
    await web.saveFinance({ kind: 'open', accountKind: 'asset', openingDate: date, openingMinor, name, currency, precision: 2 });
  }
  const accounts = (await web.getSnapshot('2026-02')).finance!.accounts;
  const account = (name: string) => accounts.find(a => a.name === name)!;
  await web.saveFinance({ kind: 'value', accountId: account('Foreign').id, headId: account('Foreign').headId, date, rate: '5.38' });
  const move = (amount: string) => ({
    kind: 'post' as const, date, notes: 'Synthetic transfer', splits: [],
    movements: [{ accountId: account('Cash').id, amountMinor: '-' + amount },
      { accountId: account('Bank').id, amountMinor: amount }],
  });
  await web.saveFinance(move('100'));
  const { id, headId } = (await web.getSnapshot('2026-02')).finance!.entries[0]!;
  const output = await web.beginBackupExport(key);
  const chunks: Uint8Array[] = [];
  for (;;) {
    const chunk = await web.readBackupChunk(output.jobId, chunks.length);
    chunks.push(chunk.bytes);
    if (chunk.eof) break;
  }
  await web.finishBackupExport(output.jobId);
  const archive = await decodeFullBackup(Buffer.concat(chunks), key);
  assert.equal(archive.graph.schemaVersion, 6);
  const native = new SQLiteLocalStore(':memory:');
  t.after(() => native.close());
  await native.restoreFullBackup(archive);
  native.saveFinance({ ...move('250'), id, headId });
  const edited = native.getSnapshot('2026-02').finance!.entries[0]!;
  await web.saveFinance({ kind: 'delete', id, headId });
  const left = native.getLedgerDocument()!;
  const right = (await web.getLedgerDocument())!;
  assert.deepEqual(native.mergeLedgerDocument(right), await web.mergeLedgerDocument(left));
  for (const host of [native, web]) {
    const disputed = await host.getSnapshot('2026-02');
    assert.equal(disputed.conflictCount, 1);
    assert.equal(disputed.finance!.entries.length, 0);
    assert.equal(disputed.finance!.accounts.find(a => a.name === 'Cash')!.balanceMinor, '1000');
    assert.equal(disputed.finance!.accounts.find(a => a.name === 'Bank')!.balanceMinor, '0');
  }
  const [conflict] = await web.getLedgerConflicts();
  assert.equal(conflict?.kind, 'finance');
  await web.resolveLedgerConflict({ kind: 'finance', entityId: id, selectedHeadId: edited.headId,
    expectedHeadIds: conflict.heads.map(head => head.id) });
  const reopened = open();
  const resolved = (await reopened.getLedgerDocument())!;
  assert.deepEqual(native.mergeLedgerDocument(resolved), resolved);
  for (const host of [native, reopened]) {
    const january = await host.getSnapshot('2026-01');
    const february = await host.getSnapshot('2026-02');
    assert.equal(february.conflictCount, 0);
    assert.deepEqual(january.categories, original.categories);
    assert.deepEqual(january.summary, original.summary);
    assert.equal(january.summary!.totalExpenseMinor, '123');
    assert.equal(february.summary!.totalIncomeMinor, '9007199254740993');
    assert.equal(february.summary!.totalExpenseMinor, '0');
    assert.equal(february.finance!.netMinor, '1538');
    assert.deepEqual(Object.fromEntries(february.finance!.accounts.map(a => [a.name, a.balanceMinor])),
      { Cash: '750', Bank: '250', Foreign: '100' });
    const image = await host.readTransactionImage('meal', 'bc90d628-5e12-49b3-9039-f2df73116c6e');
    assert.equal(await sha256Hex(image.bytes), '431ced6916a2a21a156e38701afe55bbd7f88969fbbfc56d7fe099d47f265460');
  }
});
