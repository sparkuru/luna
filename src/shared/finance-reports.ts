import { convertBalance, feeInBase } from './fx';
import { ADJUSTMENT_ID } from './account-book';
import { calculateMonthlySummary, decodeMonth, previousMonth, type AppSnapshot } from './domain';

/** Rebuild each closing balance from effective entries, including archived accounts. */
function closingBalances(snapshot: AppSnapshot, month: string) {
  const accounts = snapshot.finance?.accounts.filter(a => a.openingDate.slice(0, 7) <= month) ?? [];
  const balances = new Map(accounts.map(a => [a.id, BigInt(a.openingMinor)]));
  let inflow = 0n;
  let outflow = 0n;
  for (const entry of snapshot.finance?.entries ?? []) {
    const posted = entry.date.slice(0, 7);
    if (entry.deletedAt || posted > month) continue;
    const adjustment = entry.movements.some(m => m.accountId === ADJUSTMENT_ID);
    for (const movement of entry.movements) {
      const balance = balances.get(movement.accountId);
      if (balance === undefined) continue;
      const delta = BigInt(movement.amountMinor);
      balances.set(movement.accountId, balance + delta);
      if (posted === month && !adjustment) {
        // Record flows at transaction value, independent of later valuation quotes.
        const fx = entry.fx;
        const fee = fx?.kind === 'exchange' && delta < 0n
          ? BigInt(feeInBase(fx.sourceMinor, fx.feeMinor, fx.baseMinor)) : 0n;
        if (delta > 0n) inflow += fx ? BigInt(fx.baseMinor) : delta;
        else outflow += fx ? BigInt(fx.baseMinor) + fee : -delta;
      }
    }
  }
  let assets = 0n;
  let liabilities = 0n;
  let receivable = 0n;
  const missingRates: string[] = [];
  for (const account of accounts) {
    const native = balances.get(account.id)!;
    const converted = snapshot.workspace && account.currency !== snapshot.workspace.currency
      ? convertBalance(account, String(native), snapshot.workspace.precision, month + '-31') : String(native);
    if (converted === null) {
      missingRates.push(account.name);
      continue;
    }
    const balance = BigInt(converted);
    if (balance < 0n) liabilities -= balance;
    else {
      assets += balance;
      if (account.kind === 'receivable') receivable += balance;
    }
  }
  return {
    assetsMinor: String(assets), liabilitiesMinor: String(liabilities), receivableMinor: String(receivable),
    netMinor: String(assets - liabilities), inflowMinor: String(inflow), outflowMinor: String(outflow),
    missingRates, incomplete: missingRates.length > 0 || !!snapshot.conflictCount,
  };
}

/** The snapshot supplies only the selected month's category limits. */
export function financeReports(snapshot: AppSnapshot, month: string) {
  const periods = [decodeMonth(month)];
  while (periods.length < 6 && periods[0] !== '1900-01') periods.unshift(previousMonth(periods[0]!));
  const selected = calculateMonthlySummary(snapshot.transactions, month, null);
  const spent = new Map(selected.categoryTotals.filter(row => row.expenseMinor !== '0')
    .map(row => [row.category, row.expenseMinor]));
  const limits = new Map(snapshot.categoryBudgets?.map(row => [row.category, row]));
  const enabled = snapshot.categories?.filter(row => row.type === 'expense' && row.enabled && !row.deletedAt)
    .map(row => row.id) ?? [];
  const ids = new Set([...enabled, ...spent.keys(), ...limits.keys()]);
  const categories = [...ids].map(category => {
    const limit = limits.get(category);
    return {
      category, spentMinor: spent.get(category) ?? '0', limitMinor: limit?.limitMinor ?? null,
      headIds: [...(limit?.headIds ?? [])], conflict: limit?.conflict ?? false,
    };
  });
  const months = periods.map(period => {
    const summary = period === month ? selected : calculateMonthlySummary(snapshot.transactions, period, null);
    return {
      month: period, incomeMinor: summary.totalIncomeMinor, expenseMinor: summary.totalExpenseMinor,
      ...closingBalances(snapshot, period),
    };
  });
  return { categories, months };
}
