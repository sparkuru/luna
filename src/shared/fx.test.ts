import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeFinanceAccount, decodeFinanceTransaction } from './finance';
import { convertBalance, feeInBase, validateFxEntry } from './fx';

const base = { id: 'book', currency: 'CNY', precision: 2, name: 'Book', createdAt: '2026-01-01T00:00:00Z' };
const date = '2026-02-01';
const bank = decodeFinanceAccount({ id: 'bank', kind: 'asset', currency: 'CNY', precision: 2,
  name: 'Bank', archived: false, openingDate: date, openingMinor: '0' }, base);
const wallet = { ...bank, id: 'wallet', currency: 'SGD' };
const accounts = new Map([[bank.id, bank], [wallet.id, wallet]]);
const transaction = { id: 'tx', date, notes: '', merchant: '', paymentMethod: '', attachments: [], deletedAt: null };
const check = (input: unknown) => validateFxEntry(decodeFinanceTransaction(input, base, true), accounts, base);

test('dated rates keep zero-decimal balances exact, including negative half units', () => {
  const input = { ...wallet, currency: 'JPY', precision: 0, valuations: [
    { date: '2026-03-01', rate: '0.06' }, { date, rate: '0.055' },
  ] };
  assert.throws(() => decodeFinanceAccount(input, base));
  const yen = decodeFinanceAccount(input, base, true);
  assert.equal(convertBalance(yen, '1', 2, '2026-01-31'), null);
  assert.equal(convertBalance(yen, '-1', 2, date), '-6');
  assert.equal(convertBalance(yen, '9007199254740993', 2, '2026-03-05'), '54043195528445958');
  for (const rate of ['0', '1e3', '-1', '0.0000000000001']) {
    assert.throws(() => decodeFinanceAccount({ ...input, valuations: [{ date, rate }] }, base, true));
  }
  assert.throws(() => decodeFinanceAccount({ ...input, valuations: [...input.valuations, { date, rate: '1' }] }, base, true));
});

test('exchange fee uses actual principal ratio and both legs are verified', () => {
  const exchange = { ...transaction, movements: [{ accountId: 'wallet', amountMinor: '-100300' },
    { accountId: 'bank', amountMinor: '538000' }], splits: [{ category: 'fee', amountMinor: '-1614' }],
    fx: { kind: 'exchange', sourceMinor: '100000', feeMinor: '300', baseMinor: '538000' } };
  check(exchange);
  assert.throws(() => decodeFinanceTransaction(exchange, base));
  assert.throws(() => check({ ...exchange, fx: { ...exchange.fx, baseMinor: '538001' } }));
  assert.throws(() => check({ ...exchange, splits: [{ category: 'fee', amountMinor: '-300' }] }));
  assert.throws(() => feeInBase('3', '1', '1'));
  assert.equal(feeInBase('2', '1', '1'), '1');
});

test('original currency purchase preserves the actual base debit', () => {
  const purchase = { ...transaction, movements: [{ accountId: 'bank', amountMinor: '-14560' }],
    splits: [{ category: 'software', amountMinor: '-14560' }],
    fx: { kind: 'expense', originalCurrency: 'USD', originalPrecision: 2, originalMinor: '2000', baseMinor: '14560' } };
  check(purchase);
  assert.throws(() => check({ ...purchase, movements: [{ accountId: 'bank', amountMinor: '-2000' }] }));
  assert.throws(() => check({ ...purchase, fx: { ...purchase.fx, originalCurrency: 'CNY' } }));
  assert.throws(() => check({ ...purchase, fx: { ...purchase.fx, kind: 'income' } }));
});
