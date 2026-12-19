# Database Guidelines

> Executable persistence contracts for the Electron local checkpoint.

## Overview

`src/main/store.ts` is the only owner of the SQLite schema. It uses
`better-sqlite3` synchronously in the main process and implements the shared
`LocalStore` port. The renderer receives domain DTOs through preload/IPC and
must never see a database handle, SQL statement, file path, or row shape.

The database is created as `luna.sqlite` directly in the resolved active local
data directory. On Linux the default active directory is
`~/.config/luna`; a user-selected local directory can be active instead.
The adapter enables foreign keys and a five-second busy timeout; file-backed
databases use WAL. Amounts are stored as decimal strings representing integer
minor units, never JavaScript floating-point numbers.

The shared persistence contract is `LocalStore`, not a requirement that every
host expose identical physical tables. Electron's native adapter currently
uses normalized domain tables plus `ledger_graph`; Web and Android use the
same domain document, migration/version rules, compare-and-swap semantics, and
SQLite-backed `LocalStore` behavior in the SQLite-WASM/OPFS worker. The
`BrowserStateStore` adapter is test-only compatibility infrastructure and is
never selected by the production Web/Android host.

## Scenario: Local transaction persistence

### 1. Scope / Trigger

- Trigger: a feature changes the local SQLite schema, persistence operation, or
  data crossing the main/preload/renderer boundary.
- Scope: the local SQLite ledger. Portable-settings crypto/object storage is a
  separate main-process path and must not acknowledge or upload ledger pending
  operations.

### 2. Signatures

```typescript
interface LocalStore {
  getSnapshot(month: string): AppSnapshot;
  createWorkspace(input: WorkspaceSetupInput, id: string, now: string): Workspace;
  createTransaction(input: TransactionDraft, id: string, now: string): Transaction;
  updateTransaction(id: string, input: TransactionDraft, now: string): Transaction;
  deleteTransaction(id: string, now: string): Transaction;
  setMonthlyBudget(month: string, budgetMinor: string | null, expectedHeadIds?: string[]): void;
  close(): void;
}
```

The public renderer API is asynchronous, while the native adapter may remain
synchronous internally. The current native schema5 contains `workspace`,
`monthly_budgets`, `transactions`, `splits`, `revisions`, `tombstones`,
`pending_operations`, `conflicts`, `ledger_graph`, attachment/blob staging,
per-target remote version checkpoints, and a durable migration lease.
See ledger-sync-guidelines.md for the authoritative graph and v1 migration.

### 3. Contracts

- `month`: exact `YYYY-MM` string; dates are exact `YYYY-MM-DD` strings.
- `amountMinor` and split amounts: canonical integer strings. Input fields use
  non-negative decimal text and are converted exactly according to workspace
  precision before storage.
- A transaction has `type` (`income` or `expense`), one to twenty category
  splits whose sum equals the magnitude, and merchant/payment/notes strings.
- Create/update/delete each write the current transaction, a revision, and a
  pending operation in one database transaction. Delete additionally writes a
  tombstone and sets `deleted_at`.
- UI edits/deletes carry an expected revision; validate and read current state
  inside the same immediate write transaction. A mismatch is `stale-revision`
  and must not change rows, revision history, tombstones, or pending operations.
- Budget edits carry the observed `snapshot.budgetHeadIds` (including inherited
  month heads or an empty set). Compare inside the same write transaction;
  `ledger-stale-budget` rejects without changing history/projections.
- Snapshots exclude tombstones and conflicted transactions from active totals.
  Legacy `sync.remoteSyncEnabled`/pending rows are not the new session status;
  `getLedgerSyncStatus` owns actual encrypted ledger acknowledgement. Settings
  sync must never acknowledge ledger mutations.
- An active source-profile migration lease blocks every financial, graph,
  attachment, restore, binding, and remote-checkpoint write transaction with
  `LUNA_ERROR:migration-locked`; reads remain available. Lease expiry is
  recoverable and must be compared by parsed timestamps, not string ordering.

### 4. Validation & Error Matrix

| Condition | Result |
|---|---|
| Invalid month, date, amount, precision, currency, or split sum | `DomainError`; no write is committed |
| Transaction before workspace creation | `DomainError('invalid-workspace')` |
| Second workspace creation | `DomainError('already-configured')` |
| Missing or already deleted transaction | `DomainError('not-found')` or invalid-transaction error |
| Negative budget | `DomainError('invalid-amount')`; prior value remains |
| Database migration failure or unsupported newer schema | generic persistence error; do not expose SQL/path to renderer |

### 5. Good/Base/Bad Cases

- Good: store `"9007199254740993"` as text and return the identical string;
  use a short transaction for the row, split, revision, and pending operation.
- Base: store one income or expense with one split and read it after reopening
  a new `SQLiteLocalStore` against the same file.
- Bad: call `Number(amountMinor)`, write into the packaged app/resources
  directory, or update `transactions` without its revision/tombstone record.

### 6. Tests Required

- Domain tests assert exact decimal conversion, split equality, date/month
  validation, summary exclusion, and filters without importing SQLite/Electron.
- Store tests assert first/repeated migration, close/reopen recovery, values
  above `Number.MAX_SAFE_INTEGER`, rollback after invalid writes, budget
  inheritance/override, tombstone exclusion, pending-operation counts, and
  durable cross-connection migration-lease blocking/recovery.
- Packaged smoke asserts the made executable starts, uses isolated `userData`,
  saves through preload/IPC, closes, and reopens with both records intact.

### 7. Wrong vs Correct

#### Wrong

```typescript
database.prepare('UPDATE transactions SET amount_minor = ?').run(Number(input.amount));
```

#### Correct

```typescript
const transaction = reviseTransaction(current, input, workspace.precision, now);
database.transaction(() => {
  replaceTransaction(transaction);
  insertRevision(transaction, 'update');
  insertPendingOperation(transaction, 'update');
})();
```

## Query Patterns

- Use prepared statements with named parameters and explicit row interfaces.
- Keep writes short and grouped in `database.transaction(...)` when multiple
  tables must change together.
- Convert rows to shared domain objects in the adapter; do not leak SQLite
  `null`, column names, or native types through IPC.

## Migrations

Migration is an idempotent, transactional `CREATE TABLE IF NOT EXISTS` block
guarded by `PRAGMA user_version`. A database with a newer schema version is
rejected. Any migration error is wrapped without returning the database path
or SQL payload. Future schema changes must add a versioned migration and a
reopen/rollback test before changing the schema version.

The server metadata database has its own versioned migration sequence; its
current schema is v3. The v3 attachment orphan table records exact physical
generations for delayed cleanup and must be covered by first-run, repeated-open,
identity-preservation and old-schema migration tests. Do not conflate this
server metadata version with the Native/Web `LocalStore` schema versions above.

## Naming Conventions

- Tables and columns use lowercase `snake_case`; TypeScript fields use
  `camelCase`.
- Primary identifiers are `id`; dates/times are named `local_date`,
  `created_at`, `updated_at`, and `deleted_at` at the SQL boundary.
- Indexes use `idx_<table>_<purpose>`, for example
  `idx_transactions_local_date`.

## Common Mistakes

- Do not add browser/OPFS, crypto, or object storage to this adapter;
  those concerns have separate modules. Financial graph/projection writes
  remain atomic here, including remote graph merge and conflict resolution.
- Do not use UTC date slicing for user-visible transaction dates; the renderer
  supplies a local calendar date and the domain validates its shape.
- Do not mark pending operations acknowledged without a sync protocol and a
  tested remote contract.
- When a migration resets normalized ledger rows with `foreign_keys = ON`,
  delete referencing rows before their parent rows, inside the same immediate
  transaction. For example, `revisions` and `splits` must be cleared before
  `transactions`; otherwise a valid legacy reset fails with a foreign-key
  constraint error.

```sql
DELETE FROM revisions;
DELETE FROM splits;
DELETE FROM transactions;
```

## Scenario: importing a batch of ordinary transactions

### 1. Scope / trigger

Local text imports and subsequent batch undo use the existing transaction graph
and the selected profile. No service receives the original source table.

### 2. Signatures

`LunaLedgerApi.importTransactions({drafts, approvedDuplicateIndices}): Promise<string>`
returns the batch UUID. `undoImport(batchId): Promise<void>` writes tombstones.
The host resolves creation time, IDs and current category validity.

### 3. Contracts

Validate 1–500 image-free drafts against committed state, including potential
duplicates within the batch. The duplicate hint uses local date, direction and
absolute minor amount. The host rechecks inside the write, including unresolved
transaction candidates. Stable transaction IDs encode the UUID, original batch
size and one-based ordinal so membership survives encrypted backup and sync.
Reserve revision and byte capacity for immediate undo. Ordinary subsequent
edits may consume capacity and invalidate undo.

### 4. Validation and errors

Malformed batches reject with `import-invalid` or a domain validation error.
Only zero-based indices of reviewed duplicates may pass. Newly detected duplicates raise `import-duplicate`. `import-stale` protects a changed or partial
batch. On any persistence failure retain the prior graph and projection.

### 5. Examples

Equal purchases on the same day can both be real. Default to skipping flagged
rows in the preview and allow explicit inclusion. Never delete an existing row
to resolve a possible duplicate.

### 6. Required tests

Inject a failure during a later SQLite row, compare graph and rows on reopen,
verify duplicate review, all-or-nothing undo, stale edits and capacity limits.
Check month, category and count against committed data on Web and native hosts.

### 7. Write boundary

Build one validated candidate. Calling the single-row create operation in a
renderer loop would publish partial results and complicate lossless retry.

## Account operations and derived spending

- `LunaLedgerApi.saveFinance(command: FinanceCommand): Promise<void>` accepts open,
  archive, post, adjust and delete. Validate against the graph inside the same
  SQLite transaction or browser store mutation. Check the head ID for edits,
  deletes and archiving. A stale command must fail without changing either side.
- Opening balances apply before the first day’s activity. Reject earlier entries
  and new use of archived accounts. An adjustment requires a reason and a signed
  nonzero delta. Use the deterministic equity account only for its counter-entry.
- Exclude unresolved movements as a whole and expose incomplete totals. Never
  persist derived spending rows to the ordinary transaction table. For example,
  a transfer changes two balances and creates no monthly expense.
- Category replacement of linked entries requires the observed finance head,
  preserves movements and attachment descriptors, and runs atomically with
  ordinary edits. Include linked spending in duplicate detection.
- Exercise opening dates, archival, offline conflicts, stale changes, exact
  balance sums and category reassignment on SQLite and IndexedDB.
