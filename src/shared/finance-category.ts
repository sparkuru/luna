import type { CategoryReassignmentInput } from './category-catalog';
import { DomainError } from './domain';
import { projectAccountBook } from './account-book';
import { appendLedgerRevision, type LedgerDocument } from './ledger-sync';
import { secureRandomUuid } from './secure-random';

/** Only replace split labels. Preserve original movements, descriptors and all other fields. */
export function reassignFinanceCategories(graph: LedgerDocument, input: CategoryReassignmentInput) {
  const ordinary: string[] = [];
  const entries = new Map(graph.schemaVersion === 4
    ? projectAccountBook(graph).entries.map(entry => [entry.id, entry]) : []);
  for (const id of input.transactionIds) {
    const entry = entries.get(id);
    if (!entry) {
      ordinary.push(id);
      continue;
    }
    const head = graph.revisions.find(row => row.id === entry.headId);
    if (head?.kind !== 'finance' || input.financeHeads?.[id] !== head.id)
      throw new DomainError('stale-revision', 'Account entry changed.');
    if (!head.value.splits.some(split => split.category === input.sourceCategoryId))
      throw new DomainError('invalid-category', 'Missing source category.');
    const splits = head.value.splits.map(split => split.category === input.sourceCategoryId
      ? { ...split, category: input.targetCategoryId } : split);
    graph = appendLedgerRevision(graph, {
      kind: 'finance', id: secureRandomUuid(), entityId: id, value: { ...head.value, splits },
    }, [head.id]);
  }
  return { graph, ordinary };
}
