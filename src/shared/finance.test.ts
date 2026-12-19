import assert from 'node:assert/strict';
import test from 'node:test';
import type { FinanceAccount, FinanceTransaction } from './finance';
import { resolveLedgerChoice } from './ledger-data';
import { projectLedgerConflicts } from './ledger-public';
import {
  appendLedgerRevision, decodeLedgerDocument, mergeLedgerDocuments, projectLedgerDocument,
  seedLedgerDocument, upgradeLocalLedger, type LedgerDocument,
} from './ledger-sync';

const legacy = upgradeLocalLedger(seedLedgerDocument({
  id: 'book', name: 'Book', currency: 'CNY', precision: 2, createdAt: '2026-01-01T00:00:00.000Z',
}, [], { '2026-01': '200' }));
const cash: FinanceAccount = {
  id: 'cash', name: 'Cash', kind: 'asset', currency: 'CNY', precision: 2,
  openingDate: '2026-01-01', openingMinor: '9007199254740993', archived: false,
};
function open(graph: LedgerDocument, value: FinanceAccount) {
  return appendLedgerRevision(graph, { kind: 'account', id: 'open-' + value.id, entityId: value.id, value });
}
const base = open(open(legacy, cash), { ...cash, name: 'Bank', id: 'bank', openingMinor: '0' });
const transfer: FinanceTransaction = {
  id: 'transfer', date: '2026-02-02', notes: '', merchant: '', paymentMethod: '', deletedAt: null,
  movements: [{ accountId: 'cash', amountMinor: '-9007199254740993' }, { accountId: 'bank', amountMinor: '9007199254740993' }],
  splits: [], attachments: [],
};

function post(graph: LedgerDocument, id: string, value: FinanceTransaction) {
  return appendLedgerRevision(graph, { kind: 'finance', id, entityId: value.id, value });
}

test('v4 promotion retains legacy rows and rejects malformed or incomplete movements', () => {
  assert.equal(legacy.schemaVersion, 3);
  assert.equal(base.schemaVersion, 4);
  assert.deepEqual(mergeLedgerDocuments(legacy, base), base);
  assert.throws(() => decodeLedgerDocument({ ...base, schemaVersion: 3 }), /ledger-invalid-document/);
  assert.throws(() => open(legacy, { ...cash, currency: 'USD' }), /ledger-invalid-document/);
  assert.throws(() => open(legacy, { ...cash, precision: 0 }), /ledger-invalid-document/);
  for (const movements of [
    [], transfer.movements.slice(0, 1),
    [{ accountId: 'cash', amountMinor: '-1' }, { accountId: 'cash', amountMinor: '1' }],
    [{ accountId: 'cash', amountMinor: '-1' }, { accountId: 'unknown', amountMinor: '1' }],
    [{ accountId: 'cash', amountMinor: '-9007199254740992' }, { accountId: 'bank', amountMinor: '9007199254740993' }],
  ]) assert.throws(() => post(base, 'bad', { ...transfer, movements }), /ledger-invalid-document/);
  const fee = { ...transfer,
    movements: [{ accountId: 'cash', amountMinor: '-1003' }, { accountId: 'bank', amountMinor: '1000' }],
    splits: [{ category: 'expense:0', amountMinor: '-3' }],
  };
  assert.deepEqual(projectLedgerDocument(post(base, 'fee', fee)).financeTransactions, [fee]);
  assert.throws(() => post(base, 'missing-fee', { ...fee, splits: [] }), /ledger-invalid-document/);
});

test('edit versus deletion excludes both sides until a whole transfer is selected', () => {
  const original = post(base, 'initial', transfer);
  const edited = { ...transfer, movements: [
    { accountId: 'cash', amountMinor: '-50' }, { accountId: 'bank', amountMinor: '50' },
  ] };
  const left = post(original, 'edit', edited);
  const now = '2026-02-03T00:00:00.000Z';
  const right = post(original, 'delete', { ...transfer, deletedAt: now });
  const merged = mergeLedgerDocuments(left, right);
  assert.deepEqual(mergeLedgerDocuments(right, left), merged);
  const projection = projectLedgerDocument(merged);
  assert.deepEqual(projection.financeTransactions, []);
  const conflict = projectLedgerConflicts(projection.conflicts, projection.accounts)[0];
  assert.ok(conflict?.kind === 'finance');
  assert.deepEqual(conflict.heads[0]?.value.movements.map(item => item.accountName), ['Cash', 'Bank']);
  const choice = { kind: 'finance' as const, entityId: transfer.id, expectedHeadIds: ['edit', 'delete'], selectedHeadId: 'edit' };
  const restored = resolveLedgerChoice(merged, choice, 'resolved', now);
  assert.deepEqual(projectLedgerDocument(restored).financeTransactions, [edited]);
  assert.throws(() => resolveLedgerChoice(restored, choice, 'again', now), /ledger-stale-heads/);
  const deleted = resolveLedgerChoice(merged, { ...choice, selectedHeadId: 'delete' }, 'resolved', now);
  assert.deepEqual(projectLedgerDocument(mergeLedgerDocuments(deleted, original)).financeTransactions, []);
});
