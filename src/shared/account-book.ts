import { convertBalance } from './fx';
import { fxPost, type FxCommand } from './fx-commands';
import { isSettlement, projectClaims, settlementPost, type Claim, type SettlementCommand } from './claims';
import { DomainError, currentLocalDate, decodeId, decodeMonth, type Split, type Transaction } from './domain';
import {
  decodeFinanceAccount, decodeFinanceTransaction, type AccountMovement, type FinanceAccount,
  type PublicFinanceTransaction,
} from './finance';
import { appendLedgerRevision, projectLedgerDocument, upgradeLocalLedger, type LedgerDocument } from './ledger-sync';
import { secureRandomUuid } from './secure-random';

export const ADJUSTMENT_ID = 'system:opening-equity';

export type FinanceCommand =
  | SettlementCommand
  | FxCommand
  | { kind: 'value'; accountId: string; headId: string; date: string; rate: string }
  | { kind: 'category-budget'; category: string; month: string; limitMinor: string | null; headIds: string[] }
  | { kind: 'open'; currency?: string; precision?: number; name: string; accountKind: FinanceAccount['kind']; openingDate: string; openingMinor: string }
  | { kind: 'reopen'; accountId: string; headId: string }
  | { kind: 'archive'; accountId: string; headId: string }
  | { kind: 'post'; date: string; notes: string; movements: AccountMovement[]; splits: Split[];
      merchant?: string; paymentMethod?: string; id?: string; headId?: string }
  | { kind: 'adjust'; date: string; notes: string; accountId: string; amountMinor: string }
  | { kind: 'delete'; id: string; headId: string };

export interface FinanceSnapshot {
  claims: Claim[];
  accounts: (FinanceAccount & { balanceMinor: string; baseBalanceMinor: string | null; headId: string })[];
  entries: (PublicFinanceTransaction & { headId: string })[];
  netMinor: string;
  transactions: Transaction[];
  incomplete: boolean;
}

export function projectAccountBook(graph: LedgerDocument): FinanceSnapshot {
  const { accounts, financeTransactions, conflicts } = projectLedgerDocument(graph);
  const parents = new Set(graph.revisions.flatMap(row => row.parents));
  const heads = new Map(graph.revisions.filter(row => !parents.has(row.id)).map(row => [row.kind + ':' + row.entityId, row.id]));
  const visible = accounts.filter(row => row.id !== ADJUSTMENT_ID);
  const balances = new Map(visible.map(row => [row.id, BigInt(row.openingMinor)]));
  const byId = new Map(accounts.map(row => [row.id, row]));
  const entries: FinanceSnapshot['entries'] = [];
  const transactions: Transaction[] = [];
  let incomplete = conflicts.some(row => row.kind === 'account' || row.kind === 'finance');
  for (const entry of financeTransactions) {
    // Withhold the entire transaction if either side is unresolved.
    if (entry.movements.some(item => {
      const account = byId.get(item.accountId);
      return !account || account.openingDate > entry.date;
    })) {
      incomplete = true;
      continue;
    }
    const headId = heads.get('finance:' + entry.id)!;
    entries.push({ ...entry, headId, movements: entry.movements.map(item => ({
      ...item, accountName: byId.get(item.accountId)!.name,
    })) });
    for (const { accountId, amountMinor } of entry.movements) {
      if (accountId !== ADJUSTMENT_ID) balances.set(accountId, balances.get(accountId)! + BigInt(amountMinor));
    }
    if (entry.splits.length) {
      const total = entry.splits.reduce((sum, split) => sum + BigInt(split.amountMinor), 0n);
      const timestamp = entry.date + 'T00:00:00.000Z';
      transactions.push({
        id: entry.id, date: entry.date, revision: 1, financeHeadId: headId,
        type: total < 0n ? 'expense' : 'income', amountMinor: String(total), splits: entry.splits,
        merchant: entry.merchant, notes: entry.notes, paymentMethod: entry.paymentMethod,
        attachments: entry.attachments, createdAt: timestamp, updatedAt: timestamp, deletedAt: null,
      });
    }
  }
  const today = currentLocalDate();
  let net = 0n;
  const projected = visible.map(row => {
    const balanceMinor = String(balances.get(row.id)!);
    const baseBalanceMinor = row.currency === graph.workspace.currency ? balanceMinor :
      convertBalance(row, balanceMinor, graph.workspace.precision, today);
    if (baseBalanceMinor === null) incomplete = true;
    else net += BigInt(baseBalanceMinor);
    return { ...row, headId: heads.get('account:' + row.id)!, balanceMinor, baseBalanceMinor };
  });
  const linked = projectClaims(visible, entries, ADJUSTMENT_ID);
  return {
    claims: linked.claims,
    accounts: projected, netMinor: String(net),
    entries, transactions, incomplete: incomplete || linked.incomplete,
  };
}

function invalid(): never {
  throw new DomainError('invalid-input', 'Invalid account operation.');
}

function stale(): never {
  throw new DomainError('stale-revision', 'Account or entry changed.');
}

export function applyFinance(graph: LedgerDocument, input: unknown): LedgerDocument {
  const request = input as FinanceCommand;
  if (!request || typeof request !== 'object' || 'attachments' in request) invalid();
  if (request.kind === 'category-budget') {
    const category = projectLedgerDocument(graph).categories.find(row => row.id === request.category);
    if (!category || category.type !== 'expense' || !Array.isArray(request.headIds) ||
        (request.limitMinor !== null && (!category.enabled || category.deletedAt ||
          typeof request.limitMinor !== 'string' || !/^[1-9]\d*$/.test(request.limitMinor)))) invalid();
    return appendLedgerRevision({ ...upgradeLocalLedger(graph), schemaVersion: graph.schemaVersion === 6 ? 6 : 5 }, {
      id: secureRandomUuid(), kind: 'budget', entityId: 'category:' + decodeMonth(request.month) + ':' + category.id,
      value: request.limitMinor,
    }, request.headIds);
  }
  const book = projectAccountBook(graph);
  const exchange = request.kind === 'exchange' || request.kind === 'foreign' ? fxPost(request) : null;
  const command: Exclude<FinanceCommand, SettlementCommand | FxCommand> = request.kind === 'settle' ? settlementPost(book, request)
    : request.kind === 'exchange' || request.kind === 'foreign' ? exchange! : request;
  if (exchange || (command.kind === 'open' && command.currency !== undefined && command.currency !== graph.workspace.currency))
    graph = { ...upgradeLocalLedger(graph), schemaVersion: 6 };
  const { currency, precision } = graph.workspace;
  const revisionId = secureRandomUuid();
  if (command.kind === 'open') {
    const entityId = secureRandomUuid();
    const value = decodeFinanceAccount({
      id: entityId, name: decodeId(command.name).trim(), kind: command.accountKind,
      currency: command.currency ?? currency, precision: command.precision ?? precision,
      ...(command.currency && command.currency !== currency ? { valuations: [] } : {}),
      openingDate: command.openingDate, openingMinor: command.openingMinor, archived: false,
    }, graph.workspace, graph.schemaVersion === 6);
    return appendLedgerRevision(graph, { kind: 'account', id: revisionId, entityId, value }, []);
  }

  const { accounts, entries, claims } = book;
  const byId = new Map(accounts.map(row => [row.id, row]));
  if (command.kind === 'value') {
    const account = byId.get(command.accountId);
    if (!account || account.headId !== command.headId) stale();
    if (account.currency === currency || command.date < account.openingDate) invalid();
    const { headId, balanceMinor, baseBalanceMinor, ...value } = account;
    const valuations = (account.valuations ?? []).filter(v => v.date !== command.date);
    valuations.push({ date: command.date, rate: command.rate });
    valuations.sort((a, b) => a.date.localeCompare(b.date));
    return appendLedgerRevision(graph, {
      kind: 'account', id: revisionId, entityId: account.id, value: { ...value, valuations },
    }, [headId]);
  }
  if (command.kind === 'archive' || command.kind === 'reopen') {
    const archived = command.kind === 'archive';
    const account = byId.get(command.accountId);
    if (!account || account.archived === archived || account.headId !== command.headId) stale();
    if (archived && claims.some(row => row.accountId === account.id && (row.invalid || row.remainingMinor !== '0'))) invalid();
    const { headId, balanceMinor, baseBalanceMinor, ...value } = account;
    return appendLedgerRevision(graph, {
      kind: 'account', id: revisionId, entityId: account.id, value: { ...value, archived },
    }, [headId]);
  }
  if (command.kind !== 'post' && command.kind !== 'adjust' && command.kind !== 'delete') invalid();
  const editing = command.kind === 'delete' || (command.kind === 'post' &&
    (command.id !== undefined || command.headId !== undefined));
  const prior = editing ? entries.find(row => row.id === command.id) : undefined;
  if (editing && (!prior || prior.headId !== command.headId)) stale();
  if (prior?.attachments.length || (prior && (
    ((prior.fx || isSettlement(prior.id)) && command.kind !== 'delete') ||
    claims.some(row => row.originId === prior.id && row.settlementIds.length)
  ))) invalid();
  if (command.kind === 'delete') {
    const linked = claims.find(row => row.settlementIds.includes(command.id));
    if (linked && !linked.invalid && byId.get(linked.accountId)?.archived) invalid();
    const source = graph.revisions.find(row => row.id === command.headId);
    if (source?.kind !== 'finance') stale();
    return appendLedgerRevision(graph, {
      kind: 'finance', id: revisionId, entityId: command.id,
      value: { ...source.value, deletedAt: new Date().toISOString() },
    }, [command.headId]);
  }

  const adjustment = command.kind === 'adjust';
  if (adjustment && (typeof command.notes !== 'string' || !command.notes.trim() ||
      typeof command.amountMinor !== 'string' || command.accountId === ADJUSTMENT_ID)) invalid();
  const entityId = request.kind === 'settle' ? 'settle:' + request.originId + ':' + secureRandomUuid()
    : prior?.id ?? secureRandomUuid();
  const value = decodeFinanceTransaction({
    id: entityId, date: command.date, notes: command.notes, attachments: [], deletedAt: null,
    merchant: adjustment ? '' : command.merchant ?? '', paymentMethod: adjustment ? '' : command.paymentMethod ?? '',
    ...(exchange && { fx: exchange.fx }),
    splits: adjustment ? [] : command.splits,
    movements: adjustment ? [
      { accountId: command.accountId, amountMinor: command.amountMinor },
      { accountId: ADJUSTMENT_ID, amountMinor: String(-BigInt(command.amountMinor)) },
    ] : command.movements,
  }, graph.workspace, graph.schemaVersion === 6);
  for (const item of value.movements) {
    if (adjustment && item.accountId === ADJUSTMENT_ID) continue;
    const account = byId.get(item.accountId);
    if (!account || account.archived || account.openingDate > value.date) invalid();
  }
  if (prior?.movements.some(item => !byId.has(item.accountId) || byId.get(item.accountId)?.archived)) invalid();
  const projection = projectLedgerDocument(graph);
  for (const split of value.splits) {
    const category = projection.categories.find(row => row.id === split.category);
    if (!category?.enabled || category.deletedAt || category.type !== (BigInt(split.amountMinor) < 0n ? 'expense' : 'income'))
      throw new DomainError('invalid-category', 'Choose an enabled category.');
  }
  if (adjustment && !projection.accounts.some(row => row.id === ADJUSTMENT_ID)) {
    // A deterministic genesis lets two offline first adjustments merge cleanly.
    graph = appendLedgerRevision(graph, {
      kind: 'account', id: 'open:' + ADJUSTMENT_ID, entityId: ADJUSTMENT_ID,
      value: { id: ADJUSTMENT_ID, name: 'Equity', currency, precision, kind: 'asset',
        archived: false, openingDate: '1900-01-01', openingMinor: '0' },
    }, []);
  }
  return appendLedgerRevision(graph, { kind: 'finance', id: revisionId, entityId, value }, prior ? [prior.headId] : []);
}
