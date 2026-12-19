import type { FinanceSnapshot } from './account-book';
import { DomainError, type Split } from './domain';
import type { FinanceAccount, PublicFinanceTransaction } from './finance';

export interface Claim {
  originId: string;
  accountId: string;
  principalMinor: string;
  remainingMinor: string;
  settlementIds: string[];
  invalid: boolean;
}

export interface SettlementCommand {
  kind: 'settle';
  originId: string;
  accountId: string;
  date: string;
  notes: string;
  principalMinor: string;
  cashAccountId?: string;
  interestMinor?: string;
  category?: string;
}

// The entity ID survives edits, backup and offline merge without overloading notes.
const settlement = /^settle:(.+):[0-9a-f-]{36}$/;
export function isSettlement(id: string): boolean {
  return settlement.test(id);
}

export function projectClaims(accounts: FinanceAccount[], entries: PublicFinanceTransaction[], equity: string) {
  const kinds = new Map(accounts.map(account => [account.id, account.kind]));
  const origins = new Map<string, Claim>();
  const dates = new Map<string, string>();
  for (const entry of entries) {
    if (isSettlement(entry.id) || entry.movements.some(row => row.accountId === equity)) continue;
    const candidates = entry.movements.filter(row =>
      (kinds.get(row.accountId) === 'liability' && BigInt(row.amountMinor) < 0n) ||
      (kinds.get(row.accountId) === 'receivable' && BigInt(row.amountMinor) > 0n));
    if (candidates.length !== 1) continue;
    const { accountId, amountMinor } = candidates[0]!;
    const principalMinor = amountMinor.replace(/^-/, '');
    origins.set(entry.id, { originId: entry.id, accountId, principalMinor,
      remainingMinor: principalMinor, settlementIds: [], invalid: false });
    dates.set(entry.id, entry.date);
  }
  let incomplete = false;
  for (const entry of entries) {
    const originId = settlement.exec(entry.id)?.[1];
    if (!originId) continue;
    const claim = origins.get(originId);
    if (!claim) {
      incomplete = true;
      continue;
    }
    claim.settlementIds.push(entry.id);
    const movement = entry.movements.find(row => row.accountId === claim.accountId);
    const paid = BigInt(movement?.amountMinor ?? '0') * (kinds.get(claim.accountId) === 'liability' ? 1n : -1n);
    const remaining = BigInt(claim.remainingMinor) - paid;
    if (entry.date < dates.get(originId)! || paid <= 0n || remaining < 0n) {
      claim.invalid = true;
      incomplete = true;
    }
    claim.remainingMinor = String(remaining > 0n ? remaining : 0n);
  }
  return { claims: [...origins.values()], incomplete };
}

function invalid(): never {
  throw new DomainError('invalid-input', 'Invalid claim settlement.');
}

export function settlementPost(book: FinanceSnapshot, input: SettlementCommand) {
  const { originId, accountId, date, notes, principalMinor, cashAccountId, interestMinor = '0', category } = input;
  const claim = book.claims.find(row => row.originId === originId && row.accountId === accountId);
  const original = book.entries.find(row => row.id === originId);
  if (!claim || claim.invalid || !original || date < original.date ||
      typeof principalMinor !== 'string' || !/^[1-9]\d*$/.test(principalMinor) ||
      typeof interestMinor !== 'string' || !/^(0|[1-9]\d*)$/.test(interestMinor) ||
      BigInt(principalMinor) > BigInt(claim.remainingMinor)) invalid();
  const liability = book.accounts.find(row => row.id === accountId)?.kind === 'liability';
  if ((liability && !cashAccountId) || (!liability && interestMinor !== '0')) invalid();
  const movements = [{ accountId, amountMinor: liability ? principalMinor : '-' + principalMinor }];
  if (cashAccountId !== undefined) {
    if (!book.accounts.some(row => row.id === cashAccountId && row.kind === 'asset')) invalid();
    movements.push({ accountId: cashAccountId,
      amountMinor: liability ? String(-BigInt(principalMinor) - BigInt(interestMinor)) : principalMinor });
  }
  const cost = cashAccountId ? interestMinor : principalMinor;
  const splits: Split[] = [];
  if (cost !== '0') {
    if (!category) invalid();
    splits.push({ category, amountMinor: '-' + cost });
  }
  return { kind: 'post' as const, date, notes, movements, splits };
}
