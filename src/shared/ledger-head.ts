import { decodeId, DomainError } from "./domain";
import { isStoredTransaction, storedTransactionFromTransaction } from "./ledger-record";
import { LedgerSyncError, type LedgerDocument } from "./ledger-sync";

/** Image access is scoped to one effective record or an explicitly selected live conflict head. */
export function readRecordHead(document: LedgerDocument | null, id: string, conflictHeadId?: string) {
  const entityId = decodeId(id, "transaction id");
  const parents = new Set(document?.revisions.flatMap((revision) => revision.parents));
  const heads = document?.revisions.filter(
    (revision) =>
      (revision.kind === "transaction" || revision.kind === "finance") &&
      revision.entityId === entityId &&
      !parents.has(revision.id),
  ) ?? [];
  if (conflictHeadId === undefined && heads.length > 1)
    throw new LedgerSyncError("ledger-conflict");
  const selected = conflictHeadId === undefined ? heads[0] : heads.find((head) => head.id === conflictHeadId);
  if (selected === undefined || (selected.kind !== "transaction" && selected.kind !== "finance")) {
    if (conflictHeadId !== undefined) throw new LedgerSyncError("ledger-stale-heads");
    throw new DomainError("not-found", "Transaction was not found.");
  }
  const value = selected.kind === "finance"
    ? selected.value
    : isStoredTransaction(selected.value)
      ? selected.value
      : storedTransactionFromTransaction(selected.value);
  if (value.attachments.some((attachment) => attachment.workspaceId !== document?.workspace.id))
    throw new Error("LUNA_ERROR:attachment-invalid-descriptor");
  return value;
}
