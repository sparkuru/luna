import { projectAccountBook } from './account-book';
import {
  createTransaction, decodeTransactionDraft, DomainError, tombstoneTransaction,
  type Transaction, type TransactionDraft,
} from './domain';
import { storedTransactionFromTransaction } from './ledger-record';
import { decodeLedgerDocument, projectLedgerDocument, type LedgerDocument } from './ledger-sync';
import { secureRandomUuid } from './secure-random';

export const MAX_IMPORT_ROWS = 500;
export interface ImportBatchInput {
  drafts: TransactionDraft[];
  approvedDuplicateIndices: number[];
}

// Keep membership in the stable ID so older graphs, backups and sync preserve it.
const importedId = /^import:([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}):([1-9]\d{0,2}):([1-9]\d{0,2})$/;

export function importBatchId(transactionId: string): string | null {
  return importedId.exec(transactionId)?.[1] ?? null;
}

export function importDuplicateKey(row: Pick<TransactionDraft, 'date' | 'type' | 'amountMinor'>): string {
  return [row.date, row.type, BigInt(row.amountMinor).toString().replace(/^-/, '')].join(':');
}

export function decodeImportBatch(value: unknown): ImportBatchInput {
  if (!value || typeof value !== 'object' || !('drafts' in value) ||
      !Array.isArray(value.drafts) || !value.drafts.length || value.drafts.length > MAX_IMPORT_ROWS ||
      !('approvedDuplicateIndices' in value) || !Array.isArray(value.approvedDuplicateIndices) ||
      value.approvedDuplicateIndices.length > value.drafts.length) {
    throw new DomainError('import-invalid', 'Invalid import batch.');
  }
  const drafts = Array.from(value.drafts, row => {
    const draft = decodeTransactionDraft(row);
    if (draft.attachments?.length) throw new DomainError('import-invalid', 'Images cannot be imported from text.');
    return draft;
  });
  const approvedDuplicateIndices = Array.from(value.approvedDuplicateIndices, index => {
    if (!Number.isInteger(index) || index < 0 || index >= drafts.length)
      throw new DomainError('import-invalid', 'Invalid duplicate approval.');
    return index as number;
  });
  return { drafts, approvedDuplicateIndices };
}

export function prepareImport(graph: LedgerDocument, input: ImportBatchInput) {
  const { drafts, approvedDuplicateIndices } = decodeImportBatch(input);
  const approved = new Set(approvedDuplicateIndices);
  const projection = projectLedgerDocument(graph);
  const categories = new Map(projection.categories.map(item => [item.id, item]));
  const keys = new Set(projection.transactions.filter(row => !row.deletedAt).map(importDuplicateKey));
  if (graph.schemaVersion === 4) {
    for (const row of projectAccountBook(graph).transactions) keys.add(importDuplicateKey(row));
  }
  for (const conflict of projection.conflicts) {
    if (conflict.kind === 'finance') {
      for (const { value } of conflict.heads) {
        if (value.deletedAt || !value.splits.length) continue;
        const total = value.splits.reduce((n, split) => n + BigInt(split.amountMinor), 0n);
        keys.add(importDuplicateKey({ date: value.date, type: total < 0n ? 'expense' : 'income', amountMinor: String(total) }));
      }
    }
    if (conflict.kind === 'transaction') {
      for (const { value } of conflict.heads) if (!value.deletedAt) keys.add(importDuplicateKey(value));
    }
  }
  const now = new Date().toISOString();
  const batchId = secureRandomUuid();
  const rows = drafts.map((draft, index) => {
    const id = `import:${batchId}:${drafts.length}:${index + 1}`;
    const row = createTransaction(id, draft, graph.workspace.precision, now);
    for (const split of row.splits) {
      const category = categories.get(split.category);
      if (!category?.enabled || category.deletedAt !== null || category.type !== row.type)
        throw new DomainError('invalid-category', 'Choose an enabled category.');
    }
    const key = importDuplicateKey(row);
    if (!approved.has(index) && keys.has(key)) throw new DomainError('import-duplicate', 'Review potential duplicates.');
    keys.add(key);
    return row;
  });
  const candidate = appendBatch(graph, rows, false);
  // An import must leave space for its immediate undo, even at graph limits.
  prepareUndoImport(candidate, batchId);
  return { batchId, rows, graph: candidate };
}

export function prepareUndoImport(graph: LedgerDocument, batchId: string) {
  const stale = () => new DomainError('import-stale', 'The imported batch changed.');
  if (typeof batchId !== 'string' || batchId.length !== 36) throw stale();
  const members = graph.revisions.filter(row => row.kind === 'transaction' && importBatchId(row.entityId) === batchId);
  if (!members.length || members.length > MAX_IMPORT_ROWS) throw stale();
  const seen = new Set<string>();
  const now = new Date().toISOString();
  const rows = members.map(revision => {
    const match = importedId.exec(revision.entityId);
    if (!match || Number(match[2]) !== members.length || Number(match[3]) > members.length ||
        seen.has(revision.entityId) || revision.id !== 'create:' + revision.entityId ||
        revision.kind !== 'transaction' || revision.parents.length || revision.value.revision !== 1 ||
        revision.value.deletedAt || revision.value.attachments?.length) throw stale();
    seen.add(revision.entityId);
    const { attachments, ...row } = revision.value;
    return tombstoneTransaction(row, now);
  });
  return { rows, graph: appendBatch(graph, rows, true) };
}

// Decode the complete candidate once, including revision, link and byte limits.
function appendBatch(graph: LedgerDocument, rows: Transaction[], undo: boolean) {
  const revisions = rows.map(row => ({
    kind: 'transaction', entityId: row.id, value: storedTransactionFromTransaction(row),
    id: undo ? secureRandomUuid() : 'create:' + row.id,
    parents: undo ? ['create:' + row.id] : [],
  }));
  return decodeLedgerDocument({ ...graph, revisions: [...graph.revisions, ...revisions] });
}
