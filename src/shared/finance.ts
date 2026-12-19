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
}

export interface AccountMovement {
  accountId: string;
  /** Signed change in net assets, including negative balances for liabilities. */
  amountMinor: string;
}

export interface FinanceTransaction {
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

export function decodeFinanceAccount(input: unknown, workspace: Workspace): FinanceAccount {
  const row = fields(input, ['id', 'name', 'kind', 'currency', 'precision', 'openingDate', 'openingMinor', 'archived']);
  if ((row.kind !== 'asset' && row.kind !== 'liability' && row.kind !== 'receivable') ||
      row.currency !== workspace.currency || row.precision !== workspace.precision ||
      typeof row.archived !== 'boolean') invalid();
  return {
    id: decodeId(row.id), name: decodeId(row.name), kind: row.kind,
    currency: workspace.currency, precision: workspace.precision,
    openingDate: date(row.openingDate), openingMinor: amount(row.openingMinor, true), archived: row.archived,
  };
}

export function decodeFinanceTransaction(input: unknown, workspace: Workspace): FinanceTransaction {
  const row = fields(input, ['id', 'date', 'notes', 'merchant', 'paymentMethod', 'deletedAt', 'movements', 'splits', 'attachments']);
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
      sum(movements) !== sum(splits)) invalid();
  return {
    id: decodeId(row.id), date: date(row.date), notes: row.notes, merchant: row.merchant,
    paymentMethod: row.paymentMethod, deletedAt: row.deletedAt, movements, splits, attachments,
  };
}
