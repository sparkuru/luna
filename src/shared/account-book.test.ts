import assert from 'node:assert/strict';
import test from 'node:test';
import { applyFinance, projectAccountBook } from './account-book';
import { mergeLedgerDocuments, projectLedgerDocument, seedLedgerDocument, upgradeLocalLedger } from './ledger-sync';

const date = '2026-02-01';
const legacy = upgradeLocalLedger(seedLedgerDocument({
  id: 'book', name: 'Book', currency: 'CNY', precision: 2, createdAt: '2026-01-01T00:00:00.000Z',
}, [], {}));
const open = { kind: 'open', accountKind: 'asset', openingDate: date, openingMinor: '7020000', name: 'Cash' };
const base = applyFinance(applyFinance(legacy, open), { ...open, name: 'Bank', openingMinor: '0' });
const accountId = (name: string) => projectAccountBook(base).accounts.find(row => row.name === name)!.id;
const cash = accountId('Cash');
const bank = accountId('Bank');
const post = { kind: 'post', date, notes: '', splits: [] };
const transfer = { ...post, movements: [
  { accountId: cash, amountMinor: '-1080000' }, { accountId: bank, amountMinor: '1080000' },
] };
function categorized(type: string, amountMinor: string) {
  const category = projectLedgerDocument(base).categories.find(row => row.type === type)!.id;
  return { ...post, movements: [{ accountId: cash, amountMinor }], splits: [{ category, amountMinor }] };
}

test('opening day, salary, transfer, expense and separate calibration retain archived history', () => {
  assert.throws(() => applyFinance(base, { ...transfer, date: '2026-01-31' }));
  const salary = applyFinance(base, categorized('income', '1500000'));
  const dinner = applyFinance(applyFinance(salary, transfer), categorized('expense', '-10000'));
  const book = projectAccountBook(dinner);
  assert.equal(book.netMinor, '8510000');
  assert.deepEqual(book.transactions.map(row => row.amountMinor).sort(), ['-10000', '1500000']);
  assert.throws(() => applyFinance(dinner, { kind: 'adjust', accountId: cash, amountMinor: '-10', date, notes: ' ' }));
  const calibrated = applyFinance(dinner, { kind: 'adjust', accountId: cash, amountMinor: '-10', date, notes: 'Count' });
  const archived = applyFinance(calibrated, { kind: 'archive', accountId: cash,
    headId: book.accounts.find(row => row.id === cash)!.headId });
  const after = projectAccountBook(archived);
  assert.equal(after.accounts.length, 2);
  assert.equal(after.entries.length, 4);
  assert.equal(after.transactions.length, 2);
  assert.equal(after.netMinor, '8509990');
  assert.throws(() => applyFinance(archived, transfer));
});

test('stale updates and concurrent transfer edits cannot leak one side', () => {
  const graph = applyFinance(base, transfer);
  const { id, headId } = projectAccountBook(graph).entries[0]!;
  const edit = applyFinance(graph, { ...transfer, id, headId, notes: 'updated' });
  const remove = { kind: 'delete', id, headId };
  assert.throws(() => applyFinance(edit, remove));
  const deleted = applyFinance(graph, remove);
  assert.equal(projectAccountBook(deleted).entries.length, 0);
  const merged = projectAccountBook(mergeLedgerDocuments(edit, deleted));
  assert.equal(merged.incomplete, true);
  assert.equal(merged.entries.length, 0);
  assert.equal(merged.accounts.find(row => row.id === bank)!.balanceMinor, '0');
  assert.equal(merged.netMinor, '7020000');
});
