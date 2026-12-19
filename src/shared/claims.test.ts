import assert from 'node:assert/strict';
import test from 'node:test';
import { applyFinance, projectAccountBook } from './account-book';
import { type LedgerDocument, mergeLedgerDocuments, seedLedgerDocument, upgradeLocalLedger } from './ledger-sync';

const date = '2026-02-01';
let graph: LedgerDocument = upgradeLocalLedger(seedLedgerDocument({
  id: 'book', name: 'Book', currency: 'CNY', precision: 2, createdAt: '2026-01-01T00:00:00.000Z',
}, [], {}));
for (const accountKind of ['asset', 'liability', 'receivable']) {
  graph = applyFinance(graph, { kind: 'open', accountKind, openingDate: date, openingMinor: '0', name: accountKind });
}
const accounts = projectAccountBook(graph).accounts;
const cashAccountId = accounts.find(row => row.kind === 'asset')!.id;
const liability = accounts.find(row => row.kind === 'liability')!.id;
const receivable = accounts.find(row => row.kind === 'receivable')!.id;
const category = 'expense:0';

function fixture(accountId: string, principal: number, personal = 0) {
  const movements = [{ accountId, amountMinor: String(principal) }];
  if (principal + personal) movements.push({ accountId: cashAccountId, amountMinor: String(-principal - personal) });
  const original = applyFinance(graph, { kind: 'post', date, notes: '', movements,
    splits: personal ? [{ category, amountMinor: String(-personal) }] : [] });
  const originId = projectAccountBook(original).claims[0]!.originId;
  return { original, command: { kind: 'settle', originId, accountId, date: '2026-03-01', notes: '', cashAccountId } };
}

test('card repayment does not repeat spending and a loan splits off only interest', () => {
  const card = fixture(liability, -570000, 570000);
  const book = projectAccountBook(applyFinance(card.original, { ...card.command, principalMinor: '570000' }));
  assert.deepEqual(book.transactions.map(row => [row.date, row.amountMinor]), [[date, '-570000']]);
  assert.equal(book.claims[0]!.remainingMinor, '0');
  const loan = fixture(liability, -300000);
  const repaid = projectAccountBook(applyFinance(loan.original, {
    ...loan.command, principalMinor: '100000', interestMinor: '1500', category,
  }));
  assert.equal(repaid.claims[0]!.remainingMinor, '200000');
  assert.equal(repaid.netMinor, '-1500');
  assert.deepEqual(repaid.transactions.map(row => row.amountMinor), ['-1500']);
});

test('travel recovery, personal write-off and shared dinner separate principal from costs', () => {
  const trip = fixture(receivable, 228000);
  const recovered = applyFinance(trip.original, { ...trip.command, principalMinor: '198000' });
  const closed = projectAccountBook(applyFinance(recovered, {
    ...trip.command, cashAccountId: undefined, principalMinor: '30000', category,
  }));
  assert.equal(closed.claims[0]!.remainingMinor, '0');
  assert.deepEqual(closed.transactions.map(row => row.amountMinor), ['-30000']);
  const dinner = projectAccountBook(fixture(receivable, 60000, 20000).original);
  assert.equal(dinner.netMinor, '-20000');
  assert.equal(dinner.claims[0]!.remainingMinor, '60000');
  assert.equal(dinner.accounts.find(row => row.id === cashAccountId)!.balanceMinor, '-80000');
});

test('partial recovery prevents overpayment, linked deletion and archive, concurrent excess can be undone', () => {
  const { original, command } = fixture(receivable, 300000);
  const first = applyFinance(original, { ...command, principalMinor: '100000' });
  const book = projectAccountBook(first);
  assert.equal(book.claims[0]!.remainingMinor, '200000');
  const row = book.entries.find(entry => entry.id === command.originId)!;
  const account = accounts.find(item => item.id === receivable)!;
  assert.throws(() => applyFinance(first, { ...command, principalMinor: '200001' }));
  assert.throws(() => applyFinance(first, { ...command, date: '2026-01-01', principalMinor: '1' }));
  assert.throws(() => applyFinance(first, { kind: 'delete', id: row.id, headId: row.headId }));
  assert.throws(() => applyFinance(first, { kind: 'archive', accountId: receivable, headId: account.headId }));
  const other = applyFinance(original, { ...command, principalMinor: '250000' });
  const merged = mergeLedgerDocuments(first, other);
  assert.equal(projectAccountBook(merged).incomplete, true);
  assert.equal(projectAccountBook(merged).claims[0]!.invalid, true);
  const undo = projectAccountBook(other).entries.find(entry => entry.id !== row.id)!;
  const restored = applyFinance(merged, { kind: 'delete', id: undo.id, headId: undo.headId });
  assert.deepEqual(projectAccountBook(restored).claims, book.claims);
});

test('undo cannot reopen a completed claim on an archived account', () => {
  const { original, command } = fixture(receivable, 300000);
  const closed = applyFinance(original, { ...command, principalMinor: '300000' });
  const payment = projectAccountBook(closed).entries.find(row => row.id !== command.originId)!;
  const headId = accounts.find(item => item.id === receivable)!.headId;
  const archived = applyFinance(closed, { kind: 'archive', accountId: receivable, headId });
  assert.throws(() => applyFinance(archived, { kind: 'delete', id: payment.id, headId: payment.headId }));
});

test('a card archived offline can be reopened to pay a concurrent purchase', () => {
  const card = fixture(liability, -570000, 570000);
  const headId = accounts.find(a => a.id === liability)!.headId;
  const merged = mergeLedgerDocuments(card.original, applyFinance(graph, { kind: 'archive', accountId: liability, headId }));
  const archived = projectAccountBook(merged).accounts.find(a => a.id === liability)!;
  const reopen = { kind: 'reopen', accountId: liability, headId: archived.headId };
  assert.throws(() => applyFinance(merged, { ...reopen, headId }));
  const restored = applyFinance(merged, reopen);
  const repaid = applyFinance(restored, { ...card.command, principalMinor: '570000' });
  assert.equal(projectAccountBook(repaid).claims[0]!.remainingMinor, '0');
});
