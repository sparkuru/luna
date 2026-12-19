import type { Workspace } from './domain';
import type { FinanceAccount, FinanceTransaction } from './finance';

function invalid(): never {
  throw new Error('Invalid foreign currency entry');
}

/** Round exactly once, with half units away from zero. */
function rounded(numerator: bigint, denominator: bigint): string {
  const magnitude = numerator < 0n ? -numerator : numerator;
  const units = (magnitude + denominator / 2n) / denominator;
  return String(numerator < 0n ? -units : units);
}

export function convertBalance(account: FinanceAccount, balanceMinor: string, basePrecision: number, date: string): string | null {
  let latest: { date: string; rate: string } | undefined;
  for (const quote of account.valuations ?? []) {
    if (quote.date <= date && (!latest || quote.date > latest.date)) latest = quote;
  }
  if (!latest) return null;
  const [whole, fraction = ''] = latest.rate.split('.');
  return rounded(BigInt(balanceMinor) * BigInt(whole + fraction) * 10n ** BigInt(basePrecision),
    10n ** BigInt(account.precision + fraction.length));
}

export function feeInBase(sourceMinor: string, feeMinor: string, baseMinor: string): string {
  if (BigInt(sourceMinor) <= 0n || BigInt(feeMinor) < 0n || BigInt(baseMinor) <= 0n) invalid();
  const result = rounded(BigInt(feeMinor) * BigInt(baseMinor), BigInt(sourceMinor));
  if (result === '0' && BigInt(feeMinor) !== 0n) invalid();
  return result;
}

/** Validate decoded movement units against immutable account currencies. */
export function validateFxEntry(entry: FinanceTransaction, accounts: Map<string, FinanceAccount>, workspace: Workspace): void {
  const { fx, movements, splits } = entry;
  const legs = movements.map(movement => {
    const account = accounts.get(movement.accountId);
    if (!account || (fx && account.kind !== 'asset') || (!fx && account.currency !== workspace.currency)) invalid();
    return account;
  });
  if (!fx) return;
  const source = legs[0]!;
  if (fx.kind === 'exchange') {
    const target = legs[1]!;
    const fee = feeInBase(fx.sourceMinor, fx.feeMinor, fx.baseMinor);
    if (source.currency === target.currency ||
        (source.currency === workspace.currency && fx.sourceMinor !== fx.baseMinor) ||
        (target.currency === workspace.currency && movements[1]!.amountMinor !== fx.baseMinor) ||
        (fee !== '0' && splits[0]?.amountMinor !== '-' + fee)) invalid();
    return;
  }
  const actual = movements[0]!.amountMinor.replace(/^-/, '');
  if ((source.currency === workspace.currency && actual !== fx.baseMinor) ||
      (source.currency === fx.originalCurrency && (actual !== fx.originalMinor || source.precision !== fx.originalPrecision)) ||
      (fx.originalCurrency === workspace.currency &&
        (fx.originalMinor !== fx.baseMinor || fx.originalPrecision !== workspace.precision))) invalid();
}
