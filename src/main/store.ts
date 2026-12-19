import { reassignFinanceCategories } from "../shared/finance-category";
import { applyFinance, projectAccountBook, type FinanceCommand } from "../shared/account-book";
import { prepareImport, prepareUndoImport, type ImportBatchInput } from "../shared/import-batch";
import { readRecordHead } from "../shared/ledger-head";
import Database from "better-sqlite3";
import { decodeBinding, type ServerBinding } from "../shared/server-api";
import { randomUUID } from "node:crypto";
import {
  AppSnapshot,
  DomainError,
  Transaction,
  TransactionDraft,
  Workspace,
  WorkspaceSetupInput,
  calculateMonthlySummary,
  assertExpectedRevision,
  canonicalMinorUnits,
  createTransaction,
  decodeId,
  decodeMonth,
  decodeTransactionDraft,
  localMonthFromTimestamp,
  normalizeWorkspaceSetup,
  parseMinorUnits,
  reviseTransaction,
  tombstoneTransaction,
} from "../shared/domain";
import {
  decodeMigrationLease,
  validateMigrationLeaseId,
  validateMigrationLease as validateMigrationLeaseValue,
  type LocalStore,
  type MigrationLease,
} from "../shared/ports";
import {
  appendLedgerRevision,
  assertBudgetHeads,
  attachmentInventory,
  budgetHeadIds,
  categoryHeadIds,
  decodeLedgerDocument,
  decodeLedgerHeadIds,
  mergeLedgerDocuments,
  categoryBudgetsForMonth,
  projectLedgerDocument,
  seedLedgerDocument,
  seedLedgerDocumentV3,
  upgradeLocalLedger,
  LedgerSyncError,
  type LedgerConflict,
  type LedgerDocument,
  type LedgerDocumentSchemaVersion,
  type LedgerRevisionInput,
} from "../shared/ledger-sync";
import {
  categoryDefinitionById,
  defaultCategoryCatalog,
  decodeCategoryCreateInput,
  decodeCategoryReassignmentInput,
  decodeCategoryUpdateInput,
  normalizeCategoryName,
  validateCategoryCatalog,
  type CategoryCatalog,
  type CategoryCreateInput,
  type CategoryDefinition,
  type CategoryReassignmentInput,
  type CategoryUpdateInput,
  type CategoryUsage,
} from "../shared/category-catalog";
import type { AppLocale } from "../shared/settings";
import {
  resolveLedgerChoice,
  type LedgerConflictChoice,
} from "../shared/ledger-data";
import {
  createEncryptedAttachment,
  decryptAttachmentBytes,
  AttachmentContractError,
  MAX_ATTACHMENTS_PER_TRANSACTION,
  MAX_LEDGER_ATTACHMENT_BYTES,
  MAX_LEDGER_ATTACHMENT_COUNT,
  toAttachmentMetadata,
  validateAttachmentInventoryQuota,
  validateAttachmentDescriptor,
  type AttachmentRef,
  type AttachmentMetadata,
  type StoredAttachmentDescriptor,
} from "../shared/attachment-contract";
import {
  isStoredTransaction,
  storedTransactionFromTransaction,
  storedTransactionToTransaction,
  type StoredTransaction,
} from "../shared/ledger-record";
import {
  FullBackupError,
  type FullBackupArchive,
  type FullBackupAttachment,
  type FullBackupRestoreSink,
} from "../shared/full-backup";
import type {
  AttachmentBytes,
  AttachmentUsage,
  StagedAttachment,
} from "../shared/api";

const SCHEMA_VERSION = 5;

interface WorkspaceRow {
  id: string;
  name: string;
  currency: string;
  precision: number;
  created_at: string;
}

interface TransactionRow {
  id: string;
  revision: number;
  type: "income" | "expense";
  amount_minor: string;
  local_date: string;
  merchant: string;
  payment_method: string;
  notes: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

interface SplitRow {
  transaction_id: string;
  position: number;
  category: string;
  amount_minor: string;
}

interface BudgetRow {
  month: string;
  budget_minor: string | null;
}

interface AttachmentRow {
  attachment_id: string;
  draft_token: string | null;
  draft_session_id: string | null;
  descriptor_json: string;
  ciphertext: Buffer;
  state: "staged" | "committed";
  created_at: string;
}

interface BackupStagingRow {
  session_id: string;
  attachment_id: string;
  descriptor_json: string;
  ciphertext: Buffer;
  created_at: string;
}

interface MigrationLeaseRow {
  lease_id: string;
  snapshot_version: string;
  acquired_at: string;
  expires_at: string;
}

/**
 * SQLite implementation of the local-only checkpoint.
 *
 * The schema is private to this adapter. Renderer code receives only domain
 * DTOs and never receives a database path, statement, or native object.
 */
export class SQLiteLocalStore implements LocalStore {
  private readonly database: Database.Database;

  constructor(filePath: string, profile = false) {
    this.database = new Database(filePath);
    this.database.pragma("foreign_keys = ON");
    this.database.pragma("busy_timeout = 5000");
    if (filePath !== ":memory:") {
      this.database.pragma("journal_mode = WAL");
    }
    this.migrate();
    this.migrateTargetPayloadVersions();
    this.upgradeLegacyLedgerIfNeeded();
    if (profile)
      this.database
        .transaction(() => {
          this.database.exec(
            "CREATE TABLE IF NOT EXISTS profile_metadata(singleton INTEGER PRIMARY KEY CHECK(singleton=1), binding_json TEXT NOT NULL)",
          );
          this.database.pragma(`user_version = ${SCHEMA_VERSION}`);
        })
        .immediate();
  }

  getProfileBinding(): ServerBinding | null {
    if (
      !this.database
        .prepare(
          "SELECT 1 FROM sqlite_master WHERE type='table' AND name='profile_metadata'",
        )
        .get()
    )
      return null;
    const row = this.database
      .prepare("SELECT binding_json FROM profile_metadata WHERE singleton=1")
      .get() as { binding_json: string } | undefined;
    return row ? decodeBinding(JSON.parse(row.binding_json)) : null;
  }

  getMigrationLease(): MigrationLease | null {
    const row = this.database
      .prepare(
        `SELECT lease_id, snapshot_version, acquired_at, expires_at
         FROM migration_lease WHERE singleton = 1`,
      )
      .get() as MigrationLeaseRow | undefined;
    if (row === undefined) return null;
    return decodeMigrationLease({
      id: row.lease_id,
      snapshotVersion: row.snapshot_version,
      acquiredAt: row.acquired_at,
      expiresAt: row.expires_at,
    });
  }

  acquireMigrationLease(lease: MigrationLease): void {
    validateMigrationLeaseValue(lease);
    this.database
      .transaction(() => {
        const current = this.getMigrationLease();
        if (
          current !== null &&
          Date.parse(current.expiresAt) > Date.now() &&
          current.id !== lease.id
        )
          throw new Error("LUNA_ERROR:migration-busy");
        this.database
          .prepare(
            `INSERT INTO migration_lease
              (singleton, lease_id, snapshot_version, acquired_at, expires_at)
             VALUES (1, @lease_id, @snapshot_version, @acquired_at, @expires_at)
             ON CONFLICT(singleton) DO UPDATE SET
               lease_id = excluded.lease_id,
               snapshot_version = excluded.snapshot_version,
               acquired_at = excluded.acquired_at,
               expires_at = excluded.expires_at`,
          )
          .run({
            lease_id: lease.id,
            snapshot_version: lease.snapshotVersion,
            acquired_at: lease.acquiredAt,
            expires_at: lease.expiresAt,
          });
      })
      .immediate();
  }

  renewMigrationLease(leaseId: string, expiresAt: string): void {
    validateMigrationLeaseId(leaseId);
    validateMigrationExpiry(expiresAt);
    this.database
      .transaction(() => {
        const current = this.getMigrationLease();
        if (
          current === null ||
          current.id !== leaseId ||
          Date.parse(current.expiresAt) <= Date.now()
        )
          throw new Error("LUNA_ERROR:migration-not-owner");
        if (Date.parse(expiresAt) <= Date.parse(current.acquiredAt))
          throw new Error("LUNA_ERROR:invalid-input");
        this.database
          .prepare(
            `UPDATE migration_lease
             SET expires_at = @expires_at
             WHERE singleton = 1 AND lease_id = @lease_id`,
          )
          .run({ lease_id: leaseId, expires_at: expiresAt });
      })
      .immediate();
  }

  releaseMigrationLease(leaseId: string): void {
    validateMigrationLeaseId(leaseId);
    this.database
      .transaction(() => {
        const current = this.getMigrationLease();
        if (current === null) return;
        if (current.id !== leaseId)
          throw new Error("LUNA_ERROR:migration-not-owner");
        this.database
          .prepare("DELETE FROM migration_lease WHERE singleton = 1")
          .run();
      })
      .immediate();
  }

  getRemotePayloadVersion(targetId: string): LedgerDocumentSchemaVersion | null {
    validateRemoteTargetId(targetId);
    const row = this.database
      .prepare(
        "SELECT payload_version FROM ledger_target_versions WHERE target_id = @target_id",
      )
      .get({ target_id: targetId }) as { payload_version: number } | undefined;
    return row?.payload_version === 1 || row?.payload_version === 2 || row?.payload_version === 3 || row?.payload_version === 4 || row?.payload_version === 5 || row?.payload_version === 6
      ? row.payload_version
      : null;
  }
  setRemotePayloadVersion(targetId: string, version: LedgerDocumentSchemaVersion): void {
    validateRemoteTargetId(targetId);
    this.database
      .transaction(() => {
        this.assertMigrationWritable();
        this.database
          .prepare(
            `INSERT INTO ledger_target_versions(target_id, payload_version)
             VALUES (@target_id, @payload_version)
             ON CONFLICT(target_id) DO UPDATE SET
               payload_version = MAX(ledger_target_versions.payload_version, excluded.payload_version)`,
          )
          .run({ target_id: targetId, payload_version: version });
      })
      .immediate();
  }
  bindProfile(
    document: LedgerDocument,
    binding: ServerBinding,
    signal: AbortSignal,
  ): void {
    const incoming = decodeLedgerDocument(document);
    const valid = decodeBinding(binding);
    signal.throwIfAborted();
    this.database
      .transaction(() => {
        signal.throwIfAborted();
        this.assertMigrationWritable();
        const old = this.getProfileBinding();
        if (old && JSON.stringify(old) !== JSON.stringify(valid))
          throw new Error("LUNA_ERROR:server-binding-mismatch");
        const current = this.getLedgerDocument();
        this.persistGraph(
          current ? mergeLedgerDocuments(current, incoming) : upgradeLocalLedger(incoming),
        );
        this.database
          .prepare(
            "INSERT INTO profile_metadata(singleton,binding_json) VALUES(1,?) ON CONFLICT(singleton) DO UPDATE SET binding_json=excluded.binding_json",
          )
          .run(JSON.stringify(valid));
        signal.throwIfAborted();
      })
      .immediate();
  }

  getSnapshot(month: string): AppSnapshot {
    decodeMonth(month);
    const document = this.getLedgerDocument();
    const projection =
      document === null ? null : projectLedgerDocument(document);
    const workspace = projection?.workspace ?? null;
    const finance = document && document.schemaVersion >= 4 ? projectAccountBook(document) : undefined;
    const transactions = [...(projection?.transactions ?? []), ...(finance?.transactions ?? [])].filter(
      (item) => item.deletedAt === null,
    );
    const budgetMonth = Object.keys(projection?.budgets ?? {})
      .filter((candidate) => candidate <= month)
      .sort()
      .at(-1);
    const budgetMinor =
      budgetMonth === undefined
        ? null
        : (projection?.budgets[budgetMonth] ?? null);

    return {
      workspace,
      ...(finance && { finance }),
      ...(document && document.schemaVersion >= 5 && {
        categoryBudgets: categoryBudgetsForMonth(document, month),
      }),
      conflictCount: projection?.conflicts.length ?? 0,
      budgetHeadIds: document === null ? [] : budgetHeadIds(document, month),
      categories: projection?.categories ?? [],
      categoryHeadIds: document === null ? [] : categoryHeadIds(document),
      transactions,
      summary:
        workspace === null
          ? null
          : calculateMonthlySummary(transactions, month, budgetMinor),
      sync: {
        mode: "local-only",
        remoteSyncEnabled: false,
        pendingChanges: this.readPendingCount(),
        lastSyncedAt: null,
        lastError: null,
      },
    };
  }

  async stageTransactionImage(
    draftSessionId: string,
    bytes: Uint8Array,
    mime: string,
    width: number,
    height: number,
  ): Promise<StagedAttachment> {
    const workspace = this.requireWorkspace();
    if (
      typeof draftSessionId !== "string" ||
      draftSessionId.trim().length === 0 ||
      draftSessionId.length > 256
    )
      throw new Error("LUNA_ERROR:attachment-invalid-reference");
    const encrypted = await createEncryptedAttachment(
      new Uint8Array(bytes),
      workspace.id,
      mime,
      width,
      height,
    );
    const draftToken = `draft-${randomUUID()}`;
    const write = this.database.transaction(() => {
      this.assertMigrationWritable();
      const usage = this.getAttachmentUsage();
      if (
        usage.usedBytes + usage.reservedBytes + encrypted.ciphertext.byteLength > usage.maxBytes ||
        usage.count + usage.pendingCount + 1 > usage.maxCount
      ) {
        throw new AttachmentContractError("attachment-quota-exceeded");
      }
      this.database
        .prepare(
          `INSERT INTO attachment_blobs
            (attachment_id, draft_token, draft_session_id, descriptor_json, ciphertext, state, created_at)
           VALUES (@attachment_id, @draft_token, @draft_session_id, @descriptor_json, @ciphertext, 'staged', @created_at)`,
        )
        .run({
          attachment_id: encrypted.descriptor.id,
          draft_token: draftToken,
          draft_session_id: draftSessionId,
          descriptor_json: JSON.stringify(encrypted.descriptor),
          ciphertext: Buffer.from(encrypted.ciphertext),
          created_at: new Date().toISOString(),
        });
    });
    write.immediate();
    return {
      draftToken,
      metadata: toAttachmentMetadata(encrypted.descriptor),
    };
  }

  async readDraftImage(draftToken: string): Promise<AttachmentBytes> {
    const row = this.readAttachmentRowByToken(draftToken);
    if (row === null) throw new Error("LUNA_ERROR:attachment-not-found");
    const descriptor = this.readAttachmentDescriptor(row);
    const bytes = await decryptAttachmentBytes(
      new Uint8Array(row.ciphertext),
      descriptor,
    );
    return {
      bytes,
      mime: descriptor.mime,
      width: descriptor.width,
      height: descriptor.height,
    };
  }

  discardDraftImage(draftToken: string): Promise<void> {
    if (typeof draftToken !== "string" || draftToken.length > 256)
      throw new Error("LUNA_ERROR:attachment-invalid-reference");
    this.database
      .transaction(() => {
        this.assertMigrationWritable();
        this.database
          .prepare(
            "DELETE FROM attachment_blobs WHERE state = 'staged' AND draft_token = @draft_token",
          )
          .run({ draft_token: draftToken });
      })
      .immediate();
    return Promise.resolve();
  }

  async readTransactionImage(
    transactionId: string,
    attachmentId: string,
    conflictHeadId?: string,
  ): Promise<AttachmentBytes> {
    const record = readRecordHead(this.getLedgerDocument(), transactionId, conflictHeadId);
    const descriptor = record.attachments.find((item) => item.id === attachmentId);
    if (descriptor === undefined)
      throw new Error("LUNA_ERROR:attachment-not-found");
    const row = this.database
      .prepare(
        "SELECT attachment_id, draft_token, draft_session_id, descriptor_json, ciphertext, state, created_at FROM attachment_blobs WHERE attachment_id = @attachment_id AND state = 'committed'",
      )
      .get({ attachment_id: descriptor.id }) as AttachmentRow | undefined;
    if (row === undefined) throw new Error("LUNA_ERROR:attachment-unavailable");
    const stored = this.readAttachmentDescriptor(row);
    if (JSON.stringify(stored) !== JSON.stringify(descriptor))
      throw new Error("LUNA_ERROR:attachment-digest-mismatch");
    const bytes = await decryptAttachmentBytes(
      new Uint8Array(row.ciphertext),
      stored,
    );
    return {
      bytes,
      mime: stored.mime,
      width: stored.width,
      height: stored.height,
    };
  }

  async readAttachmentCiphertext(
    attachmentId: string,
  ): Promise<{ descriptor: StoredAttachmentDescriptor; ciphertext: Uint8Array } | null> {
    const row = this.database
      .prepare(
        `SELECT attachment_id, draft_token, draft_session_id, descriptor_json,
                ciphertext, state, created_at
         FROM attachment_blobs
         WHERE attachment_id = @attachment_id AND state = 'committed'`,
      )
      .get({ attachment_id: attachmentId }) as AttachmentRow | undefined;
    if (row === undefined) return null;
    const descriptor = this.readAttachmentDescriptor(row);
    await decryptAttachmentBytes(new Uint8Array(row.ciphertext), descriptor);
    return { descriptor, ciphertext: new Uint8Array(row.ciphertext) };
  }

  async saveDownloadedAttachment(
    descriptor: StoredAttachmentDescriptor,
    ciphertext: Uint8Array,
  ): Promise<void> {
    validateAttachmentDescriptor(descriptor);
    const workspace = this.requireWorkspace();
    if (descriptor.workspaceId !== workspace.id)
      throw new Error("LUNA_ERROR:attachment-invalid-reference");
    const verified = new Uint8Array(ciphertext);
    await decryptAttachmentBytes(verified, descriptor);
    this.database
      .transaction(() => {
        this.assertMigrationWritable();
        const existing = this.database
          .prepare(
            `SELECT attachment_id, draft_token, draft_session_id, descriptor_json,
                    ciphertext, state, created_at
             FROM attachment_blobs WHERE attachment_id = @attachment_id`,
          )
          .get({ attachment_id: descriptor.id }) as AttachmentRow | undefined;
        if (existing !== undefined) {
          const current = this.readAttachmentDescriptor(existing);
          if (
            JSON.stringify(current) !== JSON.stringify(descriptor) ||
            !existing.ciphertext.equals(Buffer.from(verified))
          )
            throw new Error("LUNA_ERROR:attachment-digest-mismatch");
          if (existing.state === "staged")
            this.database
              .prepare(
                `UPDATE attachment_blobs
                 SET state = 'committed', draft_token = NULL, draft_session_id = NULL
                 WHERE attachment_id = @attachment_id`,
              )
              .run({ attachment_id: descriptor.id });
          return;
        }
        const usage = this.getAttachmentUsage();
        if (
          usage.usedBytes + usage.reservedBytes + verified.byteLength > usage.maxBytes ||
          usage.count + usage.pendingCount + 1 > usage.maxCount
        )
          throw new AttachmentContractError("attachment-quota-exceeded");
        this.database
          .prepare(
            `INSERT INTO attachment_blobs
              (attachment_id, draft_token, draft_session_id, descriptor_json, ciphertext, state, created_at)
             VALUES (@attachment_id, NULL, NULL, @descriptor_json, @ciphertext, 'committed', @created_at)`,
          )
          .run({
            attachment_id: descriptor.id,
            descriptor_json: JSON.stringify(descriptor),
            ciphertext: Buffer.from(verified),
            created_at: new Date().toISOString(),
          });
      })
      .immediate();
  }

  getAttachmentUsage(): AttachmentUsage {
    const row = this.database
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN state = 'committed' THEN length(ciphertext) ELSE 0 END), 0) AS used,
           COALESCE(SUM(CASE WHEN state = 'staged' THEN length(ciphertext) ELSE 0 END), 0) AS reserved,
           SUM(CASE WHEN state = 'committed' THEN 1 ELSE 0 END) AS committed_count,
           SUM(CASE WHEN state = 'staged' THEN 1 ELSE 0 END) AS staged_count
         FROM attachment_blobs`,
      )
      .get() as {
      used: number;
      reserved: number;
      committed_count: number | null;
      staged_count: number | null;
    };
    return {
      usedBytes: row.used,
      reservedBytes: row.reserved,
      maxBytes: MAX_LEDGER_ATTACHMENT_BYTES,
      count: row.committed_count ?? 0,
      maxCount: MAX_LEDGER_ATTACHMENT_COUNT,
      pendingCount: row.staged_count ?? 0,
    };
  }

  async retryAttachmentDownload(
    transactionId: string,
    attachmentId: string,
    conflictHeadId?: string,
  ): Promise<AttachmentMetadata> {
    const record = readRecordHead(this.getLedgerDocument(), transactionId, conflictHeadId);
    const descriptor = record.attachments.find((item) => item.id === attachmentId);
    if (descriptor === undefined)
      throw new Error("LUNA_ERROR:attachment-not-found");
    await this.readTransactionImage(transactionId, attachmentId, conflictHeadId);
    return toAttachmentMetadata(descriptor);
  }

  getLedgerDocument(): LedgerDocument | null {
    const row = this.database
      .prepare("SELECT document_json FROM ledger_graph WHERE singleton = 1")
      .get() as { document_json: string } | undefined;
    return row === undefined
      ? null
      : decodeLedgerDocument(JSON.parse(row.document_json));
  }

  getLedgerConflicts(): LedgerConflict[] {
    const document = this.getLedgerDocument();
    return document === null ? [] : projectLedgerDocument(document).conflicts;
  }

  mergeLedgerDocument(input: LedgerDocument): LedgerDocument {
    const incoming = decodeLedgerDocument(input);
    return this.database
      .transaction(() => {
        this.assertMigrationWritable();
        const current = this.getLedgerDocument();
        const merged =
          current === null ? upgradeLocalLedger(incoming) : mergeLedgerDocuments(current, incoming);
        validateAttachmentInventoryQuota(attachmentInventory(merged));
        this.persistGraph(merged);
        return merged;
      })
      .immediate();
  }

  async restoreFullBackup(archive: FullBackupArchive): Promise<void> {
    const incoming = decodeLedgerDocument(archive.graph);
    if (incoming.schemaVersion === 1)
      throw new FullBackupError("backup-invalid-container");
    const inventory = attachmentInventory(incoming);
    if (inventory.size !== archive.attachments.length)
      throw new FullBackupError("backup-attachment-mismatch");
    const verified = archive.attachments.map((item) => ({
      descriptor: { ...item.descriptor },
      ciphertext: new Uint8Array(item.ciphertext),
    }));
    const provided = new Set<string>();
    for (const item of verified) {
      const expected = inventory.get(item.descriptor.id);
      if (
        expected === undefined ||
        JSON.stringify(expected) !== JSON.stringify(item.descriptor) ||
        provided.has(item.descriptor.id) ||
        item.ciphertext.byteLength !== item.descriptor.cipherByteLength
      )
        throw new FullBackupError("backup-attachment-mismatch");
      provided.add(item.descriptor.id);
      try {
        await decryptAttachmentBytes(item.ciphertext, item.descriptor);
      } catch (error) {
        if (error instanceof AttachmentContractError)
          throw new FullBackupError("backup-attachment-mismatch");
        throw error;
      }
    }
    if (provided.size !== inventory.size)
      throw new FullBackupError("backup-attachment-missing");

    this.database
      .transaction(() => {
        this.assertMigrationWritable();
        const current = this.getLedgerDocument();
        if (
          current !== null &&
          current.workspace.id !== incoming.workspace.id
        )
          throw new FullBackupError("backup-workspace-mismatch");
        const merged =
          current === null ? upgradeLocalLedger(incoming) : mergeLedgerDocuments(current, incoming);
        try {
          validateAttachmentInventoryQuota(attachmentInventory(merged));
        } catch (error) {
          if (error instanceof AttachmentContractError)
            throw new FullBackupError("backup-too-large");
          throw error;
        }
        const existingRows = new Map<string, AttachmentRow>();
        for (const item of verified) {
          const row = this.database
            .prepare(
              `SELECT attachment_id, draft_token, draft_session_id,
                      descriptor_json, ciphertext, state, created_at
               FROM attachment_blobs WHERE attachment_id = @attachment_id`,
            )
            .get({ attachment_id: item.descriptor.id }) as
            | AttachmentRow
            | undefined;
          if (row !== undefined) existingRows.set(item.descriptor.id, row);
        }
        let addedBytes = 0;
        let addedCount = 0;
        for (const item of verified) {
          const existing = existingRows.get(item.descriptor.id);
          if (existing === undefined) {
            addedBytes += item.ciphertext.byteLength;
            addedCount += 1;
            continue;
          }
          const descriptor = this.readAttachmentDescriptor(existing);
          if (
            JSON.stringify(descriptor) !== JSON.stringify(item.descriptor) ||
            !existing.ciphertext.equals(Buffer.from(item.ciphertext))
          )
            throw new FullBackupError("backup-attachment-mismatch");
        }
        const usage = this.getAttachmentUsage();
        if (
          usage.usedBytes + usage.reservedBytes + addedBytes > usage.maxBytes ||
          usage.count + usage.pendingCount + addedCount > usage.maxCount
        )
          throw new FullBackupError("backup-too-large");
        // The graph and all new/previously staged ciphertexts commit together.
        this.persistGraph(merged);
        for (const item of verified) {
          const existing = existingRows.get(item.descriptor.id);
          if (existing !== undefined) {
            if (existing.state === "staged")
              this.database
                .prepare(
                  `UPDATE attachment_blobs
                   SET draft_token = NULL, draft_session_id = NULL,
                       state = 'committed'
                   WHERE attachment_id = @attachment_id`,
                )
                .run({ attachment_id: item.descriptor.id });
            continue;
          }
          this.database
            .prepare(
              `INSERT INTO attachment_blobs
                (attachment_id, draft_token, draft_session_id,
                 descriptor_json, ciphertext, state, created_at)
               VALUES (@attachment_id, NULL, NULL, @descriptor_json,
                       @ciphertext, 'committed', @created_at)`,
            )
            .run({
              attachment_id: item.descriptor.id,
              descriptor_json: JSON.stringify(item.descriptor),
              ciphertext: Buffer.from(item.ciphertext),
              created_at: new Date().toISOString(),
            });
        }
      })
      .immediate();
  }

  beginFullBackupRestore(
    _graph: import("../shared/ledger-sync").LedgerDocument,
  ): FullBackupRestoreSink {
    const sessionId = `backup-${randomUUID()}`;
    return {
      writeAttachment: (item) => {
        validateAttachmentDescriptor(item.descriptor);
        if (item.ciphertext.byteLength !== item.descriptor.cipherByteLength)
          throw new FullBackupError("backup-attachment-mismatch");
        this.database
          .transaction(() => {
            this.assertMigrationWritable();
            this.database
              .prepare(
                `INSERT INTO backup_restore_staging
                  (session_id, attachment_id, descriptor_json, ciphertext, created_at)
                 VALUES (@session_id, @attachment_id, @descriptor_json,
                         @ciphertext, @created_at)`,
              )
              .run({
                session_id: sessionId,
                attachment_id: item.descriptor.id,
                descriptor_json: JSON.stringify(item.descriptor),
                ciphertext: Buffer.from(item.ciphertext),
                created_at: new Date().toISOString(),
              });
          })
          .immediate();
      },
      commit: (graph) => this.commitStagedFullBackup(sessionId, graph),
      abort: () => {
        this.database
          .transaction(() => {
            this.assertMigrationWritable();
            this.database
              .prepare(
                "DELETE FROM backup_restore_staging WHERE session_id = @session_id",
              )
              .run({ session_id: sessionId });
          })
          .immediate();
      },
    };
  }

  private commitStagedFullBackup(
    sessionId: string,
    incoming: import("../shared/ledger-sync").LedgerDocument,
  ): void {
    const inventory = attachmentInventory(incoming);
    this.database
      .transaction(() => {
        this.assertMigrationWritable();
        const current = this.getLedgerDocument();
        if (
          current !== null &&
          current.workspace.id !== incoming.workspace.id
        )
          throw new FullBackupError("backup-workspace-mismatch");
        const stagedIds = this.database
          .prepare(
            `SELECT attachment_id
             FROM backup_restore_staging
             WHERE session_id = @session_id
             ORDER BY attachment_id`,
          )
          .all({ session_id: sessionId }) as Array<{ attachment_id: string }>;
        const staged = this.database.prepare(
          `SELECT session_id, attachment_id, descriptor_json,
                  ciphertext, created_at
           FROM backup_restore_staging
           WHERE session_id = @session_id AND attachment_id = @attachment_id`,
        );
        const seen = new Set<string>();
        let addedBytes = 0;
        let addedCount = 0;
        for (const { attachment_id: attachmentId } of stagedIds) {
          const row = staged.get({
            session_id: sessionId,
            attachment_id: attachmentId,
          }) as BackupStagingRow | undefined;
          if (row === undefined)
            throw new FullBackupError("backup-attachment-missing");
          const descriptor = this.decodeBackupStagingDescriptor(row);
          const expected = inventory.get(descriptor.id);
          if (
            expected === undefined ||
            JSON.stringify(expected) !== JSON.stringify(descriptor) ||
            seen.has(descriptor.id) ||
            row.ciphertext.byteLength !== descriptor.cipherByteLength
          )
            throw new FullBackupError("backup-attachment-mismatch");
          seen.add(descriptor.id);
          const existing = this.database
            .prepare(
              `SELECT attachment_id, draft_token, draft_session_id,
                      descriptor_json, ciphertext, state, created_at
               FROM attachment_blobs WHERE attachment_id = @attachment_id`,
            )
            .get({ attachment_id: descriptor.id }) as AttachmentRow | undefined;
          if (existing === undefined) {
            addedBytes += row.ciphertext.byteLength;
            addedCount += 1;
          } else {
            const existingDescriptor = this.readAttachmentDescriptor(existing);
            if (
              JSON.stringify(existingDescriptor) !== JSON.stringify(descriptor) ||
              !existing.ciphertext.equals(row.ciphertext)
            )
              throw new FullBackupError("backup-attachment-mismatch");
          }
        }
        if (seen.size !== inventory.size)
          throw new FullBackupError("backup-attachment-missing");
        const usage = this.getAttachmentUsage();
        if (
          usage.usedBytes + usage.reservedBytes + addedBytes > usage.maxBytes ||
          usage.count + usage.pendingCount + addedCount > usage.maxCount
        )
          throw new FullBackupError("backup-too-large");
        const merged =
          current === null ? upgradeLocalLedger(incoming) : mergeLedgerDocuments(current, incoming);
        try {
          validateAttachmentInventoryQuota(attachmentInventory(merged));
        } catch (error) {
          if (error instanceof AttachmentContractError)
            throw new FullBackupError("backup-too-large");
          throw error;
        }
        this.persistGraph(merged);
        for (const { attachment_id: attachmentId } of stagedIds) {
          const row = staged.get({
            session_id: sessionId,
            attachment_id: attachmentId,
          }) as BackupStagingRow | undefined;
          if (row === undefined)
            throw new FullBackupError("backup-attachment-missing");
          const descriptor = this.decodeBackupStagingDescriptor(row);
          const existing = this.database
            .prepare(
              `SELECT attachment_id, draft_token, draft_session_id,
                      descriptor_json, ciphertext, state, created_at
               FROM attachment_blobs WHERE attachment_id = @attachment_id`,
            )
            .get({ attachment_id: descriptor.id }) as AttachmentRow | undefined;
          if (existing !== undefined) {
            if (existing.state === "staged")
              this.database
                .prepare(
                  `UPDATE attachment_blobs
                   SET draft_token = NULL, draft_session_id = NULL,
                       state = 'committed'
                   WHERE attachment_id = @attachment_id`,
                )
                .run({ attachment_id: descriptor.id });
            continue;
          }
          this.database
            .prepare(
              `INSERT INTO attachment_blobs
                (attachment_id, draft_token, draft_session_id,
                 descriptor_json, ciphertext, state, created_at)
               VALUES (@attachment_id, NULL, NULL, @descriptor_json,
                       @ciphertext, 'committed', @created_at)`,
            )
            .run({
              attachment_id: descriptor.id,
              descriptor_json: JSON.stringify(descriptor),
              ciphertext: row.ciphertext,
              created_at: new Date().toISOString(),
            });
        }
        this.database
          .prepare(
            "DELETE FROM backup_restore_staging WHERE session_id = @session_id",
          )
          .run({ session_id: sessionId });
      })
      .immediate();
  }

  resolveLedgerConflict(input: LedgerConflictChoice): LedgerDocument {
    return this.database
      .transaction(() => {
        this.assertMigrationWritable();
        const current = this.getLedgerDocument();
        if (current === null) throw new LedgerSyncError("ledger-stale-heads");
        const resolved = resolveLedgerChoice(
          current,
          input,
          randomUUID(),
          new Date().toISOString(),
        );
        this.persistGraph(resolved);
        return resolved;
      })
      .immediate();
  }

  createWorkspace(
    input: WorkspaceSetupInput,
    id: string,
    now: string,
    locale: AppLocale = "zh-CN",
  ): Workspace {
    const normalized = normalizeWorkspaceSetup(input);
    const workspaceId = decodeId(id, "workspace id");
    const existing = this.readWorkspace();
    if (existing !== null) {
      throw new DomainError(
        "already-configured",
        "This local app already has a workspace.",
      );
    }

    const workspace: Workspace = {
      id: workspaceId,
      name: normalized.name,
      currency: normalized.currency,
      precision: normalized.precision,
      createdAt: now,
    };
    const currentMonth = localMonthFromTimestamp(now);

    const write = this.database.transaction(() => {
      this.assertMigrationWritable();
      this.database
        .prepare(
          `INSERT INTO workspace (id, name, currency, precision, created_at)
           VALUES (@id, @name, @currency, @precision, @created_at)`,
        )
        .run({
          id: workspace.id,
          name: workspace.name,
          currency: workspace.currency,
          precision: workspace.precision,
          created_at: workspace.createdAt,
        });
      this.database
        .prepare(
          `INSERT INTO monthly_budgets (month, budget_minor)
           VALUES (@month, @budget_minor)`,
        )
        .run({
          month: currentMonth,
          budget_minor: normalized.monthlyBudgetMinor,
        });
      this.persistGraph(
        seedLedgerDocumentV3(workspace, [], {
          [currentMonth]: normalized.monthlyBudgetMinor,
        }, defaultCategoryCatalog(locale)),
      );
    });
    write();
    return workspace;
  }

  saveFinance(command: FinanceCommand): void {
    this.database.transaction(() => {
      this.assertMigrationWritable();
      this.persistGraph(applyFinance(this.requireLedgerDocument(), command));
    }).immediate();
  }

  importTransactions(input: ImportBatchInput): string {
    return this.database.transaction(() => {
      this.assertMigrationWritable();
      const batch = prepareImport(this.requireLedgerDocument(), input);
      this.persistBatch(batch, "create");
      return batch.batchId;
    }).immediate();
  }

  undoImport(batchId: string): void {
    this.database.transaction(() => {
      this.assertMigrationWritable();
      this.persistBatch(prepareUndoImport(this.requireLedgerDocument(), batchId), "delete");
    }).immediate();
  }

  private persistBatch(batch: { graph: LedgerDocument; rows: Transaction[] }, action: "create" | "delete") {
    this.persistGraph(batch.graph);
    for (const row of batch.rows) {
      this.insertRevision(row, action);
      this.insertPendingOperation(row, action);
    }
  }

  createTransaction(
    input: TransactionDraft,
    id: string,
    now: string,
  ): Transaction {
    const workspace = this.requireWorkspace();
    const decodedInput = decodeTransactionDraft(input);
    const transaction = createTransaction(
      decodeId(id, "transaction id"),
      decodedInput,
      workspace.precision,
      now,
    );
    const resolved = this.resolveAttachmentRefs(decodedInput.attachments, workspace.id);
    const stored = storedTransactionFromTransaction(
      withoutAttachmentMetadata(transaction),
      resolved.descriptors,
    );

    const write = this.database.transaction(() => {
      this.assertMigrationWritable();
      this.assertTransactionCategories(transaction, true);
      this.insertTransaction(transaction);
      this.insertRevision(transaction, "create");
      this.insertPendingOperation(transaction, "create");
      this.appendGraph({
        id: randomUUID(),
        kind: "transaction",
        entityId: transaction.id,
        value: stored,
      });
      this.promoteAttachmentRows(resolved.tokens, stored);
    });
    write();
    return storedTransactionToTransaction(stored);
  }

  updateTransaction(
    id: string,
    input: TransactionDraft,
    now: string,
    expectedRevision?: number,
  ): Transaction {
    const workspace = this.requireWorkspace();
    const transactionId = decodeId(id, "transaction id");
    const decodedInput = decodeTransactionDraft(input);
    const write = this.database.transaction(() => {
      this.assertMigrationWritable();
      const current = this.readTransaction(transactionId);
      if (current === null)
        throw new DomainError("not-found", "Transaction was not found.");
      assertExpectedRevision(current, expectedRevision);
      const transaction = reviseTransaction(
        current,
        decodedInput,
        workspace.precision,
        now,
      );
      const currentStored = this.readStoredTransaction(transactionId);
      this.assertTransactionCategories(transaction, false);
      const resolved =
        decodedInput.attachments === undefined
          ? { descriptors: [...currentStored.attachments], tokens: [] as string[] }
          : this.resolveAttachmentRefs(
              decodedInput.attachments,
              workspace.id,
              currentStored.attachments,
            );
      const stored = storedTransactionFromTransaction(
        withoutAttachmentMetadata(transaction),
        resolved.descriptors,
      );
      this.replaceTransaction(transaction);
      this.insertRevision(transaction, "update");
      this.insertPendingOperation(transaction, "update");
      this.appendGraph({
        id: randomUUID(),
        kind: "transaction",
        entityId: transaction.id,
        value: stored,
      });
      this.promoteAttachmentRows(resolved.tokens, stored);
      return storedTransactionToTransaction(stored);
    });
    return write.immediate();
  }

  deleteTransaction(
    id: string,
    now: string,
    expectedRevision?: number,
  ): Transaction {
    this.requireWorkspace();
    const transactionId = decodeId(id, "transaction id");
    const write = this.database.transaction(() => {
      this.assertMigrationWritable();
      const current = this.readTransaction(transactionId);
      if (current === null)
        throw new DomainError("not-found", "Transaction was not found.");
      assertExpectedRevision(current, expectedRevision);
      const currentStored = this.readStoredTransaction(transactionId);
      const transaction = tombstoneTransaction(current, now);
      const stored = storedTransactionFromTransaction(
        withoutAttachmentMetadata(transaction),
        currentStored.attachments,
      );
      this.database
        .prepare(
          `UPDATE transactions
           SET revision = @revision, updated_at = @updated_at, deleted_at = @deleted_at
           WHERE id = @id`,
        )
        .run({
          id: transaction.id,
          revision: transaction.revision,
          updated_at: transaction.updatedAt,
          deleted_at: transaction.deletedAt,
        });
      this.database
        .prepare(
          `INSERT INTO tombstones (transaction_id, revision, deleted_at)
           VALUES (@transaction_id, @revision, @deleted_at)
           ON CONFLICT(transaction_id) DO UPDATE SET
             revision = excluded.revision,
             deleted_at = excluded.deleted_at`,
        )
        .run({
          transaction_id: transaction.id,
          revision: transaction.revision,
          deleted_at: transaction.deletedAt,
        });
      this.insertRevision(transaction, "delete");
      this.insertPendingOperation(transaction, "delete");
      this.appendGraph({
        id: randomUUID(),
        kind: "transaction",
        entityId: transaction.id,
        value: stored,
      });
      return storedTransactionToTransaction(stored);
    });
    return write.immediate();
  }

  createCategory(
    input: CategoryCreateInput,
    expectedHeadIds?: string[],
  ): CategoryDefinition {
    const decoded = decodeCategoryCreateInput(input);
    const write = this.database.transaction(() => {
      this.assertMigrationWritable();
      const document = this.requireLedgerDocument();
      const catalog = this.readCategoryCatalog(document);
      this.assertCategoryHeads(document, expectedHeadIds);
      const position = catalog.categories
        .filter((category) => category.type === decoded.type)
        .reduce((highest, category) => Math.max(highest, category.position), -1) + 1;
      const category: CategoryDefinition = {
        id: randomUUID(),
        type: decoded.type,
        name: normalizeCategoryName(decoded.name),
        enabled: true,
        position,
        deletedAt: null,
      };
      const next = validateCategoryCatalog({
        categories: [...catalog.categories, category],
      });
      this.appendCategoryCatalog(document, next, expectedHeadIds);
      return category;
    });
    return write.immediate();
  }

  updateCategory(
    id: string,
    input: CategoryUpdateInput,
    expectedHeadIds?: string[],
  ): CategoryDefinition {
    const categoryId = decodeId(id, "category id");
    const decoded = decodeCategoryUpdateInput(input);
    const write = this.database.transaction(() => {
      this.assertMigrationWritable();
      const document = this.requireLedgerDocument();
      const catalog = this.readCategoryCatalog(document);
      this.assertCategoryHeads(document, expectedHeadIds);
      const current = categoryDefinitionById(catalog, categoryId);
      if (current === undefined || current.deletedAt !== null)
        throw new DomainError("not-found", "Category was not found.");
      const nextCategory: CategoryDefinition = {
        ...current,
        ...(decoded.name === undefined ? {} : { name: decoded.name }),
        ...(decoded.enabled === undefined ? {} : { enabled: decoded.enabled }),
      };
      const next = validateCategoryCatalog({
        categories: catalog.categories.map((category) =>
          category.id === categoryId ? nextCategory : category,
        ),
      });
      this.appendCategoryCatalog(document, next, expectedHeadIds);
      return nextCategory;
    });
    return write.immediate();
  }

  deleteCategory(id: string, expectedHeadIds?: string[]): void {
    const categoryId = decodeId(id, "category id");
    this.database
      .transaction(() => {
        this.assertMigrationWritable();
        const document = this.requireLedgerDocument();
        const catalog = this.readCategoryCatalog(document);
        this.assertCategoryHeads(document, expectedHeadIds);
        const current = categoryDefinitionById(catalog, categoryId);
        if (current === undefined || current.deletedAt !== null)
          throw new DomainError("not-found", "Category was not found.");
        const usage = this.categoryUsageFromDocument(document, categoryId);
        if (usage.length > 0)
          throw new DomainError("category-in-use", "Category is still used by transactions.");
        const next = validateCategoryCatalog({
          categories: catalog.categories.map((category) =>
            category.id === categoryId
              ? { ...category, enabled: false, deletedAt: new Date().toISOString() }
              : category,
          ),
        });
        this.appendCategoryCatalog(document, next, expectedHeadIds);
      })
      .immediate();
  }

  getCategoryUsage(id: string): CategoryUsage[] {
    const categoryId = decodeId(id, "category id");
    const document = this.requireLedgerDocument();
    const catalog = this.readCategoryCatalog(document);
    if (categoryDefinitionById(catalog, categoryId) === undefined)
      throw new DomainError("not-found", "Category was not found.");
    return this.categoryUsageFromDocument(document, categoryId);
  }

  reassignCategory(input: CategoryReassignmentInput): void {
    const decoded = decodeCategoryReassignmentInput(input);
    const now = new Date().toISOString();
    this.database
      .transaction(() => {
        this.assertMigrationWritable();
        const document = this.requireLedgerDocument();
        const catalog = this.readCategoryCatalog(document);
        this.assertCategoryHeads(document, decoded.expectedHeadIds);
        const source = categoryDefinitionById(catalog, decoded.sourceCategoryId);
        const target = categoryDefinitionById(catalog, decoded.targetCategoryId);
        if (
          source === undefined || target === undefined ||
          source.deletedAt !== null || target.deletedAt !== null ||
          !target.enabled || source.type !== target.type || source.id === target.id
        )
          throw new DomainError("invalid-category", "Category reassignment target is invalid.");

        const projection = projectLedgerDocument(document);
        const updates: Array<{ next: Transaction; stored: StoredTransaction }> = [];
        const reassigned = reassignFinanceCategories(document, decoded);
        if (reassigned.graph !== document) this.persistGraph(reassigned.graph);
        for (const transactionId of reassigned.ordinary) {
          const transaction = projection.transactions.find(
            (item) => item.id === transactionId && item.deletedAt === null,
          );
          if (transaction === undefined)
            throw new DomainError("not-found", "Transaction was not found.");
          assertExpectedRevision(transaction, decoded.expectedRevisions[transactionId]);
          if (!transaction.splits.some((split) => split.category === source.id))
            throw new DomainError("invalid-category", "Transaction does not use the source category.");
          const next = reassignTransactionCategory(transaction, source.id, target.id, now);
          const currentStored = this.readStoredTransaction(transaction.id);
          updates.push({
            next,
            stored: storedTransactionFromTransaction(
              withoutAttachmentMetadata(next),
              currentStored.attachments,
            ),
          });
        }
        for (const { next, stored } of updates) {
          this.replaceTransaction(next);
          this.insertRevision(next, "update");
          this.insertPendingOperation(next, "update");
          this.appendGraph({
            id: randomUUID(),
            kind: "transaction",
            entityId: next.id,
            value: stored,
          });
        }
      })
      .immediate();
  }

  setMonthlyBudget(
    month: string,
    budgetMinor: string | null,
    expectedHeadIds?: string[],
  ): void {
    decodeMonth(month);
    this.requireWorkspace();
    const normalizedBudget =
      budgetMinor === null ? null : this.normalizeBudget(budgetMinor);

    this.database
      .transaction(() => {
        this.assertMigrationWritable();
        const document = this.getLedgerDocument();
        if (document === null)
          throw new DomainError(
            "invalid-workspace",
            "Create a workspace first.",
          );
        assertBudgetHeads(document, month, expectedHeadIds);
        this.appendGraph({
          id: randomUUID(),
          kind: "budget",
          entityId: month,
          value: normalizedBudget,
        });
      })
      .immediate();
  }

  close(): void {
    this.database.close();
  }

  private requireLedgerDocument(): LedgerDocument {
    const document = this.getLedgerDocument();
    if (document === null)
      throw new DomainError("invalid-workspace", "Create a workspace first.");
    return document;
  }

  private readCategoryCatalog(document: LedgerDocument): CategoryCatalog {
    if (document.schemaVersion < 3)
      throw new DomainError("invalid-category", "This ledger needs a fresh category catalog.");
    const projection = projectLedgerDocument(document);
    if (projection.conflicts.some((conflict) => conflict.kind === "category-catalog"))
      throw new DomainError("category-conflict", "Resolve the category catalog conflict first.");
    return validateCategoryCatalog({
      categories: projection.categories.map((category) => ({ ...category })),
    });
  }

  private assertCategoryHeads(document: LedgerDocument, expected: string[] | undefined): void {
    if (expected === undefined) return;
    let actual: string[];
    try {
      actual = categoryHeadIds(document);
      const decoded = decodeLedgerHeadIds(expected);
      if (JSON.stringify(decoded) !== JSON.stringify(actual))
        throw new DomainError("category-stale", "The category catalog changed. Refresh and try again.");
    } catch (error) {
      if (error instanceof DomainError) throw error;
      throw new DomainError("category-stale", "The category catalog changed. Refresh and try again.");
    }
  }

  private appendCategoryCatalog(
    document: LedgerDocument,
    catalog: CategoryCatalog,
    expectedHeadIds: string[] | undefined,
  ): void {
    try {
      const next = appendLedgerRevision(
        document,
        {
          id: randomUUID(),
          kind: "category-catalog",
          entityId: document.workspace.id,
          value: catalog,
        },
        expectedHeadIds,
      );
      this.persistGraph(next);
    } catch (error) {
      if (error instanceof LedgerSyncError && error.code === "ledger-stale-heads")
        throw new DomainError("category-stale", "The category catalog changed. Refresh and try again.");
      throw error;
    }
  }

  private assertTransactionCategories(transaction: Transaction, isCreate: boolean): void {
    const document = this.requireLedgerDocument();
    const catalog = this.readCategoryCatalog(document);
    for (const split of transaction.splits) {
      const category = categoryDefinitionById(catalog, split.category);
      if (category === undefined || category.type !== transaction.type ||
          (isCreate && (!category.enabled || category.deletedAt !== null)))
        throw new DomainError("invalid-category", "Choose an enabled category for this transaction type.");
    }
  }

  private categoryUsageFromDocument(
    document: LedgerDocument,
    categoryId: string,
  ): CategoryUsage[] {
    const projection = projectLedgerDocument(document);
    const linked = document.schemaVersion >= 4 ? projectAccountBook(document).transactions : [];
    return [...projection.transactions, ...linked]
      .filter((transaction) => transaction.deletedAt === null)
      .flatMap((transaction) => {
        const matching = transaction.splits.filter((split) => split.category === categoryId);
        if (matching.length === 0) return [];
        const sourceAmountMinor = matching
          .reduce((total, split) => total + parseMinorUnits(split.amountMinor), 0n)
          .toString();
        return [{
          transactionId: transaction.id,
          ...(transaction.financeHeadId && { financeHeadId: transaction.financeHeadId }),
          revision: transaction.revision,
          date: transaction.date,
          type: transaction.type,
          amountMinor: transaction.amountMinor,
          merchant: transaction.merchant,
          notes: transaction.notes,
          sourceAmountMinor,
        }];
      })
      .sort((left, right) =>
        right.date.localeCompare(left.date) || left.transactionId.localeCompare(right.transactionId),
      );
  }

  private upgradeLegacyLedgerIfNeeded(): void {
    this.database
      .transaction(() => {
        const workspace = this.readWorkspace();
        if (workspace === null) return;
        const current = this.getLedgerDocument();
        if (current !== null && current.schemaVersion >= 3) return;
        this.assertMigrationWritable();
        // Only pre-graph SQLite databases need a seed. Existing causal history,
        // including disputed and deleted revisions, always takes precedence.
        const legacy = current ?? seedLedgerDocument(
          workspace,
          this.readActiveTransactions(true),
          Object.fromEntries(
            (this.database.prepare("SELECT month, budget_minor FROM monthly_budgets")
              .all() as BudgetRow[]).map((row) => [row.month, row.budget_minor]),
          ),
        );
        this.persistGraph(upgradeLocalLedger(legacy));
      })
      .immediate();
  }

  private migrateTargetPayloadVersions(): void {
    const row = this.database
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'ledger_target_versions'")
      .get() as { sql?: string } | undefined;
    if (row?.sql === undefined || /payload_version[^)]*IN\s*\(\s*1\s*,\s*2\s*,\s*3\s*,\s*4\s*,\s*5\s*,\s*6\s*\)/i.test(row.sql)) return;

    try {
      this.database.transaction(() => {
        this.database.exec(`
          ALTER TABLE ledger_target_versions RENAME TO ledger_target_versions_legacy;
          CREATE TABLE ledger_target_versions (
            target_id TEXT PRIMARY KEY NOT NULL,
            payload_version INTEGER NOT NULL CHECK (payload_version IN (1, 2, 3, 4, 5, 6))
          );
          INSERT INTO ledger_target_versions(target_id, payload_version)
            SELECT target_id, payload_version FROM ledger_target_versions_legacy;
          DROP TABLE ledger_target_versions_legacy;
        `);
      }).immediate();
    } catch (error) {
      throw new Error(`Unable to migrate payload version checkpoints: ${errorMessage(error)}`);
    }
  }

  private migrate(): void {
    const currentVersion = Number(
      this.database.pragma("user_version", { simple: true }),
    );
    if (currentVersion > SCHEMA_VERSION) {
      throw new Error(
        `Database schema ${currentVersion} is newer than this app supports.`,
      );
    }
    if (currentVersion === SCHEMA_VERSION) return;

    try {
      const migrate = this.database.transaction(() => {
        this.database.exec(`
          CREATE TABLE IF NOT EXISTS workspace (
            id TEXT PRIMARY KEY NOT NULL,
            name TEXT NOT NULL,
            currency TEXT NOT NULL,
            precision INTEGER NOT NULL,
            created_at TEXT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS monthly_budgets (
            month TEXT PRIMARY KEY NOT NULL,
            budget_minor TEXT
          );

          CREATE TABLE IF NOT EXISTS transactions (
            id TEXT PRIMARY KEY NOT NULL,
            revision INTEGER NOT NULL,
            type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
            amount_minor TEXT NOT NULL,
            local_date TEXT NOT NULL,
            merchant TEXT NOT NULL DEFAULT '',
            payment_method TEXT NOT NULL DEFAULT '',
            notes TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            deleted_at TEXT
          );

          CREATE INDEX IF NOT EXISTS idx_transactions_local_date
            ON transactions (local_date, updated_at);

          CREATE TABLE IF NOT EXISTS splits (
            transaction_id TEXT NOT NULL REFERENCES transactions(id),
            position INTEGER NOT NULL,
            category TEXT NOT NULL,
            amount_minor TEXT NOT NULL,
            PRIMARY KEY (transaction_id, position)
          );

          CREATE TABLE IF NOT EXISTS revisions (
            revision_id INTEGER PRIMARY KEY AUTOINCREMENT,
            transaction_id TEXT NOT NULL REFERENCES transactions(id),
            revision INTEGER NOT NULL,
            operation TEXT NOT NULL CHECK (operation IN ('create', 'update', 'delete')),
            snapshot_json TEXT NOT NULL,
            changed_at TEXT NOT NULL
          );

          CREATE INDEX IF NOT EXISTS idx_revisions_transaction
            ON revisions (transaction_id, revision);

          CREATE TABLE IF NOT EXISTS tombstones (
            transaction_id TEXT PRIMARY KEY NOT NULL,
            revision INTEGER NOT NULL,
            deleted_at TEXT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS pending_operations (
            operation_id TEXT PRIMARY KEY NOT NULL,
            transaction_id TEXT NOT NULL,
            operation TEXT NOT NULL CHECK (operation IN ('create', 'update', 'delete')),
            created_at TEXT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS conflicts (
            transaction_id TEXT PRIMARY KEY NOT NULL,
            details_json TEXT NOT NULL,
            created_at TEXT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS ledger_graph (
            singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
            document_json TEXT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS attachment_blobs (
            attachment_id TEXT PRIMARY KEY NOT NULL,
            draft_token TEXT UNIQUE,
            draft_session_id TEXT,
            descriptor_json TEXT NOT NULL,
            ciphertext BLOB NOT NULL,
            state TEXT NOT NULL CHECK (state IN ('staged', 'committed')),
            created_at TEXT NOT NULL
          );

          CREATE INDEX IF NOT EXISTS idx_attachment_staging
            ON attachment_blobs (state, draft_session_id, created_at);

          CREATE TABLE IF NOT EXISTS backup_restore_staging (
            session_id TEXT NOT NULL,
            attachment_id TEXT NOT NULL,
            descriptor_json TEXT NOT NULL,
            ciphertext BLOB NOT NULL,
            created_at TEXT NOT NULL,
            PRIMARY KEY (session_id, attachment_id)
          );

          CREATE TABLE IF NOT EXISTS ledger_target_versions (
            target_id TEXT PRIMARY KEY NOT NULL,
            payload_version INTEGER NOT NULL CHECK (payload_version IN (1, 2, 3, 4, 5, 6))
          );

          CREATE TABLE IF NOT EXISTS migration_lease (
            singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
            lease_id TEXT NOT NULL,
            snapshot_version TEXT NOT NULL,
            acquired_at TEXT NOT NULL,
            expires_at TEXT NOT NULL
          );
        `);
        // A process cannot resume an in-flight restore safely after a crash;
        // orphaned ciphertext staging is therefore discarded on reopen.
        this.database.prepare("DELETE FROM backup_restore_staging").run();
        this.database.pragma(`user_version = ${SCHEMA_VERSION}`);
      });
      migrate();
    } catch (error) {
      throw new Error(
        `Unable to migrate local database: ${errorMessage(error)}`,
      );
    }
  }

  private readWorkspace(): Workspace | null {
    const row = this.database
      .prepare(
        "SELECT id, name, currency, precision, created_at FROM workspace LIMIT 1",
      )
      .get() as WorkspaceRow | undefined;
    if (row === undefined) return null;
    return {
      id: row.id,
      name: row.name,
      currency: row.currency,
      precision: row.precision,
      createdAt: row.created_at,
    };
  }

  private requireWorkspace(): Workspace {
    const workspace = this.readWorkspace();
    if (workspace === null) {
      throw new DomainError(
        "invalid-workspace",
        "Create a workspace before adding transactions.",
      );
    }
    return workspace;
  }

  private readActiveTransactions(includeDeleted = false): Transaction[] {
    const rows = this.database
      .prepare(
        `SELECT id, revision, type, amount_minor, local_date, merchant,
                payment_method, notes, created_at, updated_at, deleted_at
         FROM transactions
         WHERE @include_deleted = 1 OR deleted_at IS NULL
         ORDER BY local_date DESC, updated_at DESC, id DESC`,
      )
      .all({ include_deleted: includeDeleted ? 1 : 0 }) as TransactionRow[];
    const splitRows = this.database
      .prepare(
        `SELECT transaction_id, position, category, amount_minor
         FROM splits
         ORDER BY transaction_id, position`,
      )
      .all() as SplitRow[];
    const splitsByTransaction = new Map<string, SplitRow[]>();
    for (const split of splitRows) {
      const splits = splitsByTransaction.get(split.transaction_id) ?? [];
      splits.push(split);
      splitsByTransaction.set(split.transaction_id, splits);
    }

    return rows.map((row) => {
      const splits = splitsByTransaction.get(row.id) ?? [];
      if (splits.length === 0) {
        throw new Error(`Transaction ${row.id} has no category split.`);
      }
      return {
        id: row.id,
        revision: row.revision,
        type: row.type,
        amountMinor: row.amount_minor,
        date: row.local_date,
        splits: splits.map((split) => ({
          category: split.category,
          amountMinor: split.amount_minor,
        })),
        merchant: row.merchant,
        paymentMethod: row.payment_method,
        notes: row.notes,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        deletedAt: row.deleted_at,
      };
    });
  }

  private readTransaction(id: string): Transaction | null {
    try {
      const stored = this.readStoredTransaction(id);
      return stored.deletedAt === null ? storedTransactionToTransaction(stored) : null;
    } catch (error) {
      if (error instanceof DomainError && error.code === "not-found") return null;
      throw error;
    }
  }

  private readAttachmentRowByToken(token: string): AttachmentRow | null {
    if (typeof token !== "string" || token.trim().length === 0 || token.length > 256)
      throw new Error("LUNA_ERROR:attachment-invalid-reference");
    const row = this.database
      .prepare(
        `SELECT attachment_id, draft_token, draft_session_id, descriptor_json,
                ciphertext, state, created_at
         FROM attachment_blobs
         WHERE draft_token = @draft_token AND state = 'staged'`,
      )
      .get({ draft_token: token }) as AttachmentRow | undefined;
    return row ?? null;
  }

  private readAttachmentDescriptor(row: AttachmentRow): StoredAttachmentDescriptor {
    let value: unknown;
    try {
      value = JSON.parse(row.descriptor_json);
    } catch {
      throw new Error("LUNA_ERROR:attachment-invalid-descriptor");
    }
    validateAttachmentDescriptor(value);
    if (value.id !== row.attachment_id)
      throw new Error("LUNA_ERROR:attachment-invalid-descriptor");
    if (row.ciphertext.byteLength !== value.cipherByteLength)
      throw new Error("LUNA_ERROR:attachment-ciphertext-too-large");
    return { ...value };
  }

  private decodeBackupStagingDescriptor(
    row: BackupStagingRow,
  ): StoredAttachmentDescriptor {
    let value: unknown;
    try {
      value = JSON.parse(row.descriptor_json);
    } catch {
      throw new FullBackupError("backup-attachment-mismatch");
    }
    try {
      validateAttachmentDescriptor(value);
    } catch (error) {
      if (error instanceof AttachmentContractError)
        throw new FullBackupError("backup-attachment-mismatch");
      throw error;
    }
    if (value.id !== row.attachment_id)
      throw new FullBackupError("backup-attachment-mismatch");
    return { ...value };
  }

  private readStoredTransaction(id: string): StoredTransaction {
    const value = readRecordHead(this.getLedgerDocument(), id);
    if ("movements" in value) throw new DomainError("not-found", "Transaction was not found.");
    return value;
  }

  private resolveAttachmentRefs(
    refs: readonly AttachmentRef[] | undefined,
    workspaceId: string,
    current: readonly StoredAttachmentDescriptor[] = [],
  ): { descriptors: StoredAttachmentDescriptor[]; tokens: string[] } {
    if (refs === undefined) return { descriptors: [], tokens: [] };
    if (refs.length > MAX_ATTACHMENTS_PER_TRANSACTION)
      throw new Error("LUNA_ERROR:attachment-invalid-reference");
    const currentById = new Map(current.map((descriptor) => [descriptor.id, descriptor]));
    const descriptors: StoredAttachmentDescriptor[] = [];
    const tokens: string[] = [];
    const ids = new Set<string>();
    for (const ref of refs) {
      if (ref.attachmentId !== undefined) {
        const descriptor = currentById.get(ref.attachmentId);
        if (descriptor === undefined || descriptor.workspaceId !== workspaceId)
          throw new Error("LUNA_ERROR:attachment-invalid-reference");
        if (ids.has(descriptor.id)) throw new Error("LUNA_ERROR:attachment-invalid-reference");
        ids.add(descriptor.id);
        descriptors.push({ ...descriptor });
        continue;
      }
      if (ref.draftToken === undefined)
        throw new Error("LUNA_ERROR:attachment-invalid-reference");
      const row = this.readAttachmentRowByToken(ref.draftToken);
      if (row === null) throw new Error("LUNA_ERROR:attachment-not-found");
      const descriptor = this.readAttachmentDescriptor(row);
      if (descriptor.workspaceId !== workspaceId || ids.has(descriptor.id))
        throw new Error("LUNA_ERROR:attachment-invalid-reference");
      ids.add(descriptor.id);
      descriptors.push(descriptor);
      tokens.push(ref.draftToken);
    }
    return { descriptors, tokens };
  }

  private promoteAttachmentRows(
    tokens: readonly string[],
    transaction: StoredTransaction,
  ): void {
    if (tokens.length === 0) return;
    const descriptors = new Map(transaction.attachments.map((item) => [item.id, item]));
    for (const token of tokens) {
      const row = this.readAttachmentRowByToken(token);
      if (row === null) throw new Error("LUNA_ERROR:attachment-not-found");
      const stored = this.readAttachmentDescriptor(row);
      const expected = descriptors.get(stored.id);
      if (expected === undefined || JSON.stringify(expected) !== JSON.stringify(stored))
        throw new Error("LUNA_ERROR:attachment-invalid-reference");
      this.database
        .prepare(
          `UPDATE attachment_blobs
           SET draft_token = NULL, draft_session_id = NULL, state = 'committed'
           WHERE attachment_id = @attachment_id AND state = 'staged' AND draft_token = @draft_token`,
        )
        .run({ attachment_id: stored.id, draft_token: token });
    }
  }

  private readBudget(month: string): string | null {
    const exact = this.database
      .prepare(
        "SELECT month, budget_minor FROM monthly_budgets WHERE month = @month",
      )
      .get({ month }) as BudgetRow | undefined;
    if (exact !== undefined) return exact.budget_minor;

    const inherited = this.database
      .prepare(
        `SELECT month, budget_minor FROM monthly_budgets
         WHERE month < @month ORDER BY month DESC LIMIT 1`,
      )
      .get({ month }) as BudgetRow | undefined;
    return inherited?.budget_minor ?? null;
  }

  private readPendingCount(): number {
    const row = this.database
      .prepare("SELECT COUNT(*) AS count FROM pending_operations")
      .get() as { count: number };
    return row.count;
  }

  private appendGraph(input: LedgerRevisionInput): void {
    const current = this.getLedgerDocument();
    if (current === null)
      throw new DomainError("invalid-workspace", "Create a workspace first.");
    // Keep image-free ledgers on the legacy graph schema. A native write is
    // represented internally as StoredTransaction so it can share the same
    // promotion path as image writes, but an empty descriptor list must not
    // force every old profile through the v2 migration.
    const graphInput =
      current.schemaVersion === 1 &&
      input.kind === "transaction" &&
      isStoredTransaction(input.value) &&
      input.value.attachments.length === 0
        ? { ...input, value: storedTransactionToTransaction(input.value) }
        : input;
    this.persistGraph(appendLedgerRevision(current, graphInput));
  }

  /** Called only inside the same write transaction as local mutations or a merge. */
  private persistGraph(input: LedgerDocument): void {
    const document = decodeLedgerDocument(input);
    const projection = projectLedgerDocument(document);
    const workspace = projection.workspace;
    if (this.readWorkspace() === null) {
      this.database
        .prepare(
          `INSERT INTO workspace (id, name, currency, precision, created_at)
        VALUES (@id, @name, @currency, @precision, @created_at)`,
        )
        .run({ ...workspace, created_at: workspace.createdAt });
    }
    this.database
      .prepare(
        `INSERT INTO ledger_graph (singleton, document_json) VALUES (1, @document)
      ON CONFLICT(singleton) DO UPDATE SET document_json = excluded.document_json`,
      )
      .run({ document: JSON.stringify(document) });
    for (const transaction of projection.transactions) {
      const existing = this.database
        .prepare("SELECT id FROM transactions WHERE id = @id")
        .get({ id: transaction.id });
      if (existing === undefined) this.insertTransaction(transaction);
      else this.replaceTransaction(transaction);
      if (transaction.deletedAt !== null) {
        this.database
          .prepare(
            `INSERT INTO tombstones (transaction_id, revision, deleted_at)
          VALUES (@id, @revision, @deleted_at) ON CONFLICT(transaction_id) DO UPDATE SET
          revision = excluded.revision, deleted_at = excluded.deleted_at`,
          )
          .run({
            id: transaction.id,
            revision: transaction.revision,
            deleted_at: transaction.deletedAt,
          });
      } else {
        this.database
          .prepare("DELETE FROM tombstones WHERE transaction_id = @id")
          .run({ id: transaction.id });
      }
    }
    // Both tables are disposable projections; the full causal history remains in ledger_graph.
    this.database.prepare("DELETE FROM monthly_budgets").run();
    const insertBudget = this.database.prepare(
      "INSERT INTO monthly_budgets (month, budget_minor) VALUES (@month, @budget)",
    );
    for (const [month, budget] of Object.entries(projection.budgets))
      insertBudget.run({ month, budget });
    this.database.prepare("DELETE FROM conflicts").run();
    const insertConflict = this.database
      .prepare(`INSERT INTO conflicts (transaction_id, details_json, created_at)
      VALUES (@id, @details, @now)`);
    for (const conflict of projection.conflicts) {
      insertConflict.run({
        id: `${conflict.kind}:${conflict.entityId}`,
        details: JSON.stringify(conflict),
        now: workspace.createdAt,
      });
    }
  }

  private insertTransaction(transaction: Transaction): void {
    this.database
      .prepare(
        `INSERT INTO transactions
          (id, revision, type, amount_minor, local_date, merchant, payment_method,
           notes, created_at, updated_at, deleted_at)
         VALUES
          (@id, @revision, @type, @amount_minor, @local_date, @merchant, @payment_method,
           @notes, @created_at, @updated_at, @deleted_at)`,
      )
      .run(this.transactionParameters(transaction));
    this.insertSplits(transaction);
  }

  private replaceTransaction(transaction: Transaction): void {
    this.database
      .prepare(
        `UPDATE transactions
         SET revision = @revision, type = @type, amount_minor = @amount_minor,
             local_date = @local_date, merchant = @merchant,
             payment_method = @payment_method, notes = @notes,
             updated_at = @updated_at, deleted_at = @deleted_at
         WHERE id = @id`,
      )
      .run(this.transactionParameters(transaction));
    this.database
      .prepare("DELETE FROM splits WHERE transaction_id = @id")
      .run({ id: transaction.id });
    this.insertSplits(transaction);
  }

  private insertSplits(transaction: Transaction): void {
    const insert = this.database.prepare(
      `INSERT INTO splits (transaction_id, position, category, amount_minor)
       VALUES (@transaction_id, @position, @category, @amount_minor)`,
    );
    transaction.splits.forEach((split, position) => {
      insert.run({
        transaction_id: transaction.id,
        position,
        category: split.category,
        amount_minor: split.amountMinor,
      });
    });
  }

  private insertRevision(
    transaction: Transaction,
    operation: "create" | "update" | "delete",
  ): void {
    this.database
      .prepare(
        `INSERT INTO revisions
          (transaction_id, revision, operation, snapshot_json, changed_at)
         VALUES (@transaction_id, @revision, @operation, @snapshot_json, @changed_at)`,
      )
      .run({
        transaction_id: transaction.id,
        revision: transaction.revision,
        operation,
        snapshot_json: JSON.stringify(transaction),
        changed_at: transaction.updatedAt,
      });
  }

  private insertPendingOperation(
    transaction: Transaction,
    operation: "create" | "update" | "delete",
  ): void {
    this.database
      .prepare(
        `INSERT INTO pending_operations
          (operation_id, transaction_id, operation, created_at)
         VALUES (@operation_id, @transaction_id, @operation, @created_at)`,
      )
      .run({
        operation_id: `${transaction.id}:${transaction.revision}`,
        transaction_id: transaction.id,
        operation,
        created_at: transaction.updatedAt,
      });
  }

  private transactionParameters(
    transaction: Transaction,
  ): Record<string, string | number | null> {
    return {
      id: transaction.id,
      revision: transaction.revision,
      type: transaction.type,
      amount_minor: transaction.amountMinor,
      local_date: transaction.date,
      merchant: transaction.merchant,
      payment_method: transaction.paymentMethod,
      notes: transaction.notes,
      created_at: transaction.createdAt,
      updated_at: transaction.updatedAt,
      deleted_at: transaction.deletedAt,
    };
  }

  private assertMigrationWritable(): void {
    const lease = this.getMigrationLease();
    if (lease === null) return;
    if (Date.parse(lease.expiresAt) <= Date.now()) {
      this.database
        .prepare("DELETE FROM migration_lease WHERE singleton = 1")
        .run();
      return;
    }
    throw new Error("LUNA_ERROR:migration-locked");
  }

  private normalizeBudget(value: string): string {
    const amount = parseMinorUnits(value);
    if (amount < 0n) {
      throw new DomainError(
        "invalid-amount",
        "Monthly budget cannot be negative.",
      );
    }
    return canonicalMinorUnits(value);
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "unknown database error";
}

function validateRemoteTargetId(value: string): void {
  if (typeof value !== "string" || value.length === 0 || value.length > 2048)
    throw new Error("LUNA_ERROR:invalid-input");
}

function validateMigrationExpiry(value: string): void {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value)))
    throw new Error("LUNA_ERROR:invalid-input");
}

function withoutAttachmentMetadata(
  transaction: Transaction,
): Omit<Transaction, "attachments"> {
  const { attachments: _attachments, ...financial } = transaction;
  return financial;
}

function reassignTransactionCategory(
  transaction: Transaction,
  sourceCategoryId: string,
  targetCategoryId: string,
  now: string,
): Transaction {
  const sourceSplits = transaction.splits.filter((split) => split.category === sourceCategoryId);
  if (sourceSplits.length === 0)
    throw new DomainError("invalid-category", "Transaction does not use the source category.");
  const target = transaction.splits.find((split) => split.category === targetCategoryId);
  const sourceAmount = sourceSplits.reduce((total, split) => total + parseMinorUnits(split.amountMinor), 0n);
  const splits = target === undefined
    ? transaction.splits.reduce<Array<{ category: string; amountMinor: string }>>((result, split) => {
        if (split.category !== sourceCategoryId) {
          result.push({ ...split });
        } else if (!result.some((candidate) => candidate.category === targetCategoryId)) {
          result.push({ ...split, category: targetCategoryId, amountMinor: canonicalMinorUnits(sourceAmount.toString()) });
        }
        return result;
      }, [])
    : transaction.splits
        .filter((split) => split.category !== sourceCategoryId)
        .map((split) =>
          split.category === targetCategoryId
            ? { ...split, amountMinor: canonicalMinorUnits((parseMinorUnits(split.amountMinor) + sourceAmount).toString()) }
            : { ...split },
        );
  return {
    ...transaction,
    revision: transaction.revision + 1,
    updatedAt: now,
    splits,
  };
}
