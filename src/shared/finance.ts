import { canonicalMinorUnits, decodeId, isLocalDate, type Split, type Workspace } from './domain';
import {
  toAttachmentMetadata, validateAttachmentDescriptor, MAX_ATTACHMENTS_PER_TRANSACTION,
  type AttachmentMetadata, type StoredAttachmentDescriptor,
} from './attachment-contract';

export interface FinanceAccount {
  id: string;
  name: string;
  kind: 'asset' | 'liability' | 'receivable';
  currency: string;
  precision: number;
  openingDate: string;
  openingMinor: string;
  archived: boolean;
  valuations?: { date: string; rate: string }[];
}

export interface AccountMovement {
  accountId: string;
  /** Signed change in net assets, including negative balances for liabilities. */
  amountMinor: string;
}

export type FxDetails =
  | { kind: 'exchange'; sourceMinor: string; feeMinor: string; baseMinor: string }
  | { kind: 'income' | 'expense'; originalCurrency: string; originalPrecision: number; originalMinor: string; baseMinor: string };

export interface FinanceTransaction {
  fx?: FxDetails;
  id: string;
  date: string;
  notes: string;
  merchant: string;
  paymentMethod: string;
  deletedAt: string | null;
  movements: AccountMovement[];
  splits: Split[];
  attachments: StoredAttachmentDescriptor[];
}

export type PublicFinanceTransaction = Omit<FinanceTransaction, 'attachments' | 'movements'> & {
  movements: (AccountMovement & { accountName?: string })[];
  attachments: AttachmentMetadata[];
};

export function projectFinanceTransaction(value: FinanceTransaction): PublicFinanceTransaction {
  return {
    ...value,
    ...(value.fx && { fx: { ...value.fx } }),
    movements: value.movements.map(item => ({ ...item })),
    splits: value.splits.map(item => ({ ...item })),
    attachments: value.attachments.map(item => toAttachmentMetadata(item)),
  };
}

function invalid(): never {
  throw new Error('Invalid finance record');
}

function fields(value: unknown, keys: string[]): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).length !== keys.length || !keys.every(key => Object.hasOwn(value, key))) invalid();
  return value as Record<string, unknown>;
}

function amount(value: unknown, allowZero = false): string {
  if (typeof value !== 'string' || canonicalMinorUnits(value) !== value || (!allowZero && value === '0')) invalid();
  return value;
}

function date(value: unknown): string {
  if (typeof value !== 'string' || !isLocalDate(value)) invalid();
  return value;
}

function currency(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Z]{3}$/.test(value)) invalid();
  return value;
}

function precision(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 4) invalid();
  return value;
}

function magnitude(value: unknown, zero = false): string {
  const result = amount(value, zero);
  if (result.startsWith('-')) invalid();
  return result;
}

function hasField(input: unknown, key: string): boolean {
  return input !== null && typeof input === 'object' && Object.hasOwn(input, key);
}

function decodeFx(input: unknown): FxDetails {
  if (!input || typeof input !== 'object' || !('kind' in input)) invalid();
  if (input.kind === 'exchange') {
    const row = fields(input, ['kind', 'sourceMinor', 'feeMinor', 'baseMinor']);
    return { kind: 'exchange', sourceMinor: magnitude(row.sourceMinor),
      feeMinor: magnitude(row.feeMinor, true), baseMinor: magnitude(row.baseMinor) };
  }
  if (input.kind !== 'income' && input.kind !== 'expense') invalid();
  const row = fields(input, ['kind', 'originalCurrency', 'originalPrecision', 'originalMinor', 'baseMinor']);
  return { kind: input.kind, originalCurrency: currency(row.originalCurrency),
    originalPrecision: precision(row.originalPrecision), originalMinor: magnitude(row.originalMinor),
    baseMinor: magnitude(row.baseMinor) };
}

export function decodeFinanceAccount(input: unknown, workspace: Workspace, allowFx = false): FinanceAccount {
  const prices = allowFx && hasField(input, 'valuations');
  const row = fields(input, ['id', 'name', 'kind', 'currency', 'precision', 'openingDate', 'openingMinor',
    'archived', ...(prices ? ['valuations'] : [])]);
  const foreign = row.currency !== workspace.currency;
  if ((row.kind !== 'asset' && row.kind !== 'liability' && row.kind !== 'receivable') ||
      (foreign ? !allowFx || row.kind !== 'asset' : prices || row.precision !== workspace.precision) ||
      typeof row.archived !== 'boolean') invalid();
  const account: FinanceAccount = {
    id: decodeId(row.id), name: decodeId(row.name), kind: row.kind,
    currency: currency(row.currency), precision: precision(row.precision),
    openingDate: date(row.openingDate), openingMinor: amount(row.openingMinor, true), archived: row.archived,
  };
  if (prices) {
    if (!Array.isArray(row.valuations)) invalid();
    const seen = new Set<string>();
    account.valuations = row.valuations.map(item => {
      const quote = fields(item, ['date', 'rate']);
      const day = date(quote.date);
      if (seen.has(day) || typeof quote.rate !== 'string' ||
          !/^(0|[1-9]\d*)(\.\d{1,12})?$/.test(quote.rate) || !/[1-9]/.test(quote.rate)) invalid();
      seen.add(day);
      return { date: day, rate: quote.rate };
    });
  }
  return account;
}

export function decodeFinanceTransaction(input: unknown, workspace: Workspace, allowFx = false): FinanceTransaction {
  const hasFx = allowFx && hasField(input, 'fx');
  const row = fields(input, ['id', 'date', 'notes', 'merchant', 'paymentMethod', 'deletedAt', 'movements',
    'splits', 'attachments', ...(hasFx ? ['fx'] : [])]);
  const fx = hasFx ? decodeFx(row.fx) : undefined;
  if (typeof row.notes !== 'string' || typeof row.merchant !== 'string' || typeof row.paymentMethod !== 'string' ||
      (row.deletedAt !== null && (typeof row.deletedAt !== 'string' || new Date(row.deletedAt).toISOString() !== row.deletedAt)) ||
      !Array.isArray(row.movements) || row.movements.length === 0 || row.movements.length > 20 ||
      !Array.isArray(row.splits) || row.splits.length > 20 ||
      !Array.isArray(row.attachments) || row.attachments.length > MAX_ATTACHMENTS_PER_TRANSACTION) invalid();
  const movements = row.movements.map(item => {
    const movement = fields(item, ['accountId', 'amountMinor']);
    return { accountId: decodeId(movement.accountId), amountMinor: amount(movement.amountMinor) };
  });
  const splits = row.splits.map(item => {
    const split = fields(item, ['category', 'amountMinor']);
    return { category: decodeId(split.category), amountMinor: amount(split.amountMinor) };
  });
  const attachments = row.attachments.map(item => {
    validateAttachmentDescriptor(item);
    if (item.workspaceId !== workspace.id) invalid();
    return { ...item };
  });
  const sum = (items: { amountMinor: string }[]) => items.reduce((n, item) => n + BigInt(item.amountMinor), 0n);
  if (new Set(movements.map(item => item.accountId)).size !== movements.length ||
      new Set(attachments.map(item => item.id)).size !== attachments.length ||
      new Set(splits.map(item => item.amountMinor.startsWith('-'))).size > 1 ||
      (!fx && sum(movements) !== sum(splits))) invalid();
  if (fx?.kind === 'exchange') {
    if (movements.length !== 2 || BigInt(movements[0]!.amountMinor) !== -BigInt(fx.sourceMinor) - BigInt(fx.feeMinor) ||
        BigInt(movements[1]!.amountMinor) <= 0n || splits.length !== (fx.feeMinor === '0' ? 0 : 1)) invalid();
  } else if (fx) {
    const sign = fx.kind === 'income' ? 1n : -1n;
    if (movements.length !== 1 || sum(movements) * sign <= 0n || sum(splits) !== sign * BigInt(fx.baseMinor)) invalid();
  }
  return {
    id: decodeId(row.id), date: date(row.date), notes: row.notes, merchant: row.merchant,
    ...(fx && { fx }),
    paymentMethod: row.paymentMethod, deletedAt: row.deletedAt, movements, splits, attachments,
  };
}
