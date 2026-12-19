import { HistoryImport } from "./history-import";
import { settingsCopy } from "./settings-copy";
import { useDisclosure } from "@mantine/hooks";
import { serverMessage } from "./server-i18n";
import { Fragment, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { LedgerSessionStatus } from "../../shared/ledger-session";
import type { ConfigureConfigSyncInput } from "../../shared/settings";
import { MAX_LEDGER_ENVELOPE_BYTES } from "../../shared/ledger-crypto";
import {
  MAX_ATTACHMENT_BRIDGE_CHUNK_BYTES,
  MAX_BACKUP_FILE_BYTES,
} from "../../shared/attachment-contract";
import { validateLedgerPassword } from "../../shared/ledger-crypto";
import { FULL_BACKUP_MAGIC } from "../../shared/full-backup";
import { secureRandomUuid } from "../../shared/secure-random";
import { formatDate, formatMoney, formatMonth } from "../i18n";
import {
  ledgerToolsMessage,
  type LedgerToolsMessageKey,
} from "../ledger-tools-i18n";
import {
  useApp,
  localKeys,
  scopedRead,
  queryClient,
  formString,
  formChecked,
  errorCode,
} from "../data/local";
import {
  Button,
  Checkbox,
  FileButton,
  SegmentedControl,
  TextInput,
} from "@mantine/core";
import styles from "./tools.module.css";
import { getClientSurface } from "../client-surface";
export type ToolsPage = "all" | "sync" | "backup" | "conflicts";

type BackupWriteChunk = Parameters<FileSystemWritableFileStream["write"]>[0];
type BackupWriter = {
  write(chunk: BackupWriteChunk): Promise<void>;
  close(): Promise<void>;
  abort?(): Promise<void>;
};
type TrackedDownload = {
  timer: number;
  cleanup(): void;
};

export function LedgerTools({
  page = "all",
  active = true,
  navigate,
}: {
  page?: ToolsPage;
  active?: boolean;
  navigate?: (path: string) => void;
}) {
  const app = useApp();
  const mobile = getClientSurface() === "mobile";
  const webBackup = getClientSurface() === "web" && page === "backup";
  const splitBackup = mobile || webBackup;
  const copy = settingsCopy(app.locale);
  const Title = getClientSurface() === "web" ? "h1" : "h2";
  const [connectionOpen, connection] = useDisclosure(page === "sync");
  const [backupOpen, backup] = useDisclosure(page === "backup");
  const [advancedOpen, advanced] = useDisclosure();
  const api = window.lunaLedger;
  const serverBacked = api.server !== undefined;
  const m = (key: LedgerToolsMessageKey) => ledgerToolsMessage(app.locale, key);
  const statusQuery = useQuery({
    queryKey: [...localKeys(app.scope).root, "sync-status"],
    queryFn: () => scopedRead(app.scope, () => api.getLedgerSyncStatus()),
    enabled: active && (page === "all" || page === "sync"),
  });
  const conflictsQuery = useQuery({
    queryKey: [...localKeys(app.scope).root, "conflicts"],
    queryFn: () => scopedRead(app.scope, () => api.getLedgerConflicts()),
    enabled: active && (page === "all" || page === "conflicts"),
  });
  useEffect(() => {
    if (active) {
      if (page === "all" || page === "sync") void statusQuery.refetch();
      if (page === "all" || page === "conflicts") void conflictsQuery.refetch();
    }
  }, [active, page]);
  const session = statusQuery.data ?? {
    enabled: false,
    configured: false,
    code: "disabled",
    lastSyncedAt: null,
  };
  const syncLedger = async (): Promise<LedgerSessionStatus> => {
    if (serverBacked) {
      await api.server!.sync();
      return api.getLedgerSyncStatus();
    }
    return api.syncLedgerNow();
  };
  const [busy, setBusy] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [announcement, setAnnouncement] =
    useState<LedgerToolsMessageKey | null>(null);
  const [error, setError] = useState<unknown>();
  const [passwordError, setPasswordError] = useState<{
    field: string;
    message: string;
  } | null>(null);
  const [backupAction, setBackupAction] = useState<"save" | "import" | null>(
    app.snapshot.workspace ? (webBackup ? "save" : null) : "import",
  );
  const setBackupDirty = (action: "save" | "import", dirty: boolean) =>
    app.setDirty(splitBackup ? `tools-${action}` : "tools", dirty);
  const checkPassword = (form: HTMLFormElement, field: string): boolean => {
    const password = formString(form, "password");
    try {
      validateLedgerPassword(password);
      setPasswordError(null);
      return true;
    } catch {
      const message =
        Array.from(password).length < 12
          ? m("passwordError")
          : password.length > 1024 ||
              new TextEncoder().encode(password).length > 1024
            ? m("passwordTooLong")
            : m("passwordUnsupported");
      setPasswordError({ field, message });
      setError(undefined);
      setAnnouncement(null);
      document.getElementById(field)?.focus();
      return false;
    }
  };
  const clearPasswordError = (field: string) => {
    if (passwordError?.field === field) {
      setPasswordError(null);
      setError(undefined);
    }
  };
  const generation = useRef(0);
  const running = useRef(false);
  const mounted = useRef(true);
  const connectionRef = useRef<HTMLFormElement>(null);
  const exportRef = useRef<HTMLFormElement>(null);
  const [fileName, setFileName] = useState("");
  const isZip = /\.zip$/i.test(fileName);
  const downloads = useRef(new Map<string, TrackedDownload>());
  const trackDownload = (
    url: string,
    removeTemporary?: () => void,
  ): (() => void) => {
    let timer = 0;
    const cleanup = () => {
      window.clearTimeout(timer);
      URL.revokeObjectURL(url);
      removeTemporary?.();
      downloads.current.delete(url);
    };
    timer = window.setTimeout(cleanup, 60_000);
    downloads.current.set(url, { timer, cleanup });
    return cleanup;
  };
  const completeBackup =
    typeof api.beginBackupExport === "function" &&
    typeof api.readBackupChunk === "function" &&
    typeof api.finishBackupExport === "function" &&
    typeof api.beginBackupImport === "function" &&
    typeof api.appendBackupChunk === "function" &&
    typeof api.finishBackupImport === "function" &&
    typeof api.cancelBackupJob === "function";
  useEffect(
    () => () => {
      mounted.current = false;
      generation.current++;
      for (const download of downloads.current.values()) download.cleanup();
      downloads.current.clear();
      app.setDirty("tools", false);
      app.setDirty("tools-save", false);
      app.setDirty("tools-import", false);
    },
    [],
  );
  const clearSecrets = () => {
    connectionRef.current
      ?.querySelectorAll<HTMLInputElement>('input[type="password"]')
      .forEach((input) => {
        input.value = "";
      });
    app.setDirty("tools", false);
  };
  async function perform(
    action: (current: () => boolean) => Promise<LedgerSessionStatus | void>,
    success: LedgerToolsMessageKey,
    changes = false,
    cancel = false,
    passwordField?: string,
  ) {
    if ((running.current && (!cancel || !syncing)) || clearing) return;
    const currentGeneration = ++generation.current;
    const current = () =>
      mounted.current && generation.current === currentGeneration;
    running.current = true;
    setBusy(true);
    setClearing(cancel);
    setSyncing(success === "synced" && !cancel);
    setError(undefined);
    setPasswordError(null);
    setAnnouncement("working");
    let failure: unknown;
    let result: LedgerSessionStatus | void;
    try {
      result = await action(current);
      if (current() && result)
        queryClient.setQueryData(
          [...localKeys(app.scope).root, "sync-status"],
          result,
        );
    } catch (cause) {
      failure = cause;
    }
    if (!current()) return;
    if (changes) {
      try {
        await app.refresh();
      } catch (cause) {
        failure ??= cause;
      }
    }
    if (!current()) return;
    try {
      const [status] = await Promise.all([
        page === "all" || page === "sync"
          ? statusQuery.refetch({ throwOnError: true })
          : undefined,
        page === "all" || page === "conflicts"
          ? conflictsQuery.refetch({ throwOnError: true })
          : undefined,
      ]);
      if (!failure && success === "synced")
        success = status?.data?.code ?? "synced";
    } catch (cause) {
      failure ??= cause;
    }
    if (!current()) return;
    running.current = false;
    setBusy(false);
    setClearing(false);
    setSyncing(false);
    setError(failure);
    setAnnouncement(failure ? null : success);
    if (failure) {
      if (passwordField && errorCode(failure).includes("password")) {
        setPasswordError({
          field: passwordField,
          message: app.errorMessage(failure),
        });
        requestAnimationFrame(() => {
          if (mounted.current) document.getElementById(passwordField)?.focus();
        });
      } else document.getElementById("ledger-tools-alert")?.focus();
    }
  }
  useEffect(() => {
    const online = () => {
      const automatic =
        !serverBacked || app.serverStatus?.syncMode === "automatic";
      if (automatic && session.enabled && session.configured)
        void perform(syncLedger, "synced", true);
    };
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, [
    app.serverStatus?.syncMode,
    clearing,
    serverBacked,
    session.configured,
    session.enabled,
    syncing,
  ]);
  async function connect(form: HTMLFormElement, current: () => boolean) {
    const token = formString(form, "token");
    const value: ConfigureConfigSyncInput = {
      connection: {
        endpoint: formString(form, "endpoint"),
        region: formString(form, "region"),
        bucket: formString(form, "bucket"),
        prefix: formString(form, "prefix"),
        forcePathStyle: formChecked(form, "pathStyle"),
      },
      credentials: {
        accessKeyId: formString(form, "access"),
        secretAccessKey: formString(form, "secret"),
        passphrase: formString(form, "password"),
        ...(token ? { sessionToken: token } : {}),
      },
      rememberSecrets: false,
    };
    const configured = await api.configureLedgerSync(value);
    if (!current()) return;
    queryClient.setQueryData(
      [...localKeys(app.scope).root, "sync-status"],
      configured,
    );
    clearSecrets();
    return api.syncLedgerNow();
  }
  async function exportBackup(form: HTMLFormElement) {
    const password = formString(form, "password");
    if (api.saveLedgerBackup) {
      try {
        await api.saveLedgerBackup(password);
      } finally {
        form.reset();
      }
      setBackupDirty("save", false);
      return;
    }
    if (completeBackup) {
      const start = await api.beginBackupExport!(password);
      let finished = false;
      let writer: BackupWriter | null = null;
      let temporaryRoot: FileSystemDirectoryHandle | null = null;
      let temporaryName: string | null = null;
      let cleanupDownload: (() => void) | null = null;
      try {
        if (
          typeof start.jobId !== "string" ||
          start.jobId.length === 0 ||
          !Number.isSafeInteger(start.totalBytes) ||
          start.totalBytes < 1 ||
          start.totalBytes > MAX_BACKUP_FILE_BYTES
        )
          throw new Error("LUNA_ERROR:backup-invalid-container");
        // Browser downloads use OPFS as a bounded temporary sink. A native
        // file picker can be exposed by Chromium, but invoking it here would
        // bypass the download contract and makes headless/browser automation
        // dependent on an OS dialog. Native hosts expose saveLedgerBackup.
        if (writer === null) {
          const storage = navigator.storage as StorageManager & {
            getDirectory?: () => Promise<FileSystemDirectoryHandle>;
          };
          if (typeof storage.getDirectory !== "function")
            throw new Error("LUNA_ERROR:backup-unsupported-container");
          temporaryRoot = await storage.getDirectory();
          temporaryName = `.luna-backup-${secureRandomUuid()}`;
          const fileHandle = await temporaryRoot.getFileHandle(temporaryName, {
            create: true,
          });
          writer = await fileHandle.createWritable();
        }
        const outputWriter = writer;
        if (outputWriter === null)
          throw new Error("LUNA_ERROR:backup-unsupported-container");
        let writtenBytes = 0;
        let reachedEof = false;
        for (
          let sequence = 0;
          sequence <= MAX_BACKUP_FILE_BYTES / MAX_ATTACHMENT_BRIDGE_CHUNK_BYTES;
          sequence += 1
        ) {
          const chunk = await api.readBackupChunk!(start.jobId, sequence);
          if (chunk.bytes.byteLength > MAX_ATTACHMENT_BRIDGE_CHUNK_BYTES)
            throw new Error("LUNA_ERROR:backup-too-large");
          const nextWrittenBytes = writtenBytes + chunk.bytes.byteLength;
          if (
            nextWrittenBytes > start.totalBytes ||
            nextWrittenBytes > MAX_BACKUP_FILE_BYTES
          )
            throw new Error("LUNA_ERROR:backup-invalid-container");
          await outputWriter.write(Uint8Array.from(chunk.bytes));
          writtenBytes = nextWrittenBytes;
          if (chunk.eof) {
            reachedEof = true;
            break;
          }
          if (
            sequence ===
            Math.floor(
              MAX_BACKUP_FILE_BYTES / MAX_ATTACHMENT_BRIDGE_CHUNK_BYTES,
            )
          )
            throw new Error("LUNA_ERROR:backup-invalid-container");
        }
        if (!reachedEof || writtenBytes !== start.totalBytes)
          throw new Error("LUNA_ERROR:backup-invalid-container");
        await outputWriter.close();
        if (temporaryRoot !== null && temporaryName !== null) {
          const file = await temporaryRoot
            .getFileHandle(temporaryName)
            .then((handle) => handle.getFile());
          const url = URL.createObjectURL(file);
          const anchor = document.createElement("a");
          anchor.href = url;
          anchor.download = `luna-ledger-${new Date().toISOString().slice(0, 10)}.luna-backup`;
          document.body.append(anchor);
          try {
            anchor.click();
          } finally {
            anchor.remove();
            const root = temporaryRoot;
            const name = temporaryName;
            cleanupDownload = trackDownload(url, () => {
              if (root !== null && name !== null)
                void root.removeEntry(name).catch(() => undefined);
            });
          }
        }
        await api.finishBackupExport!(start.jobId);
        finished = true;
      } finally {
        if (!finished)
          await api.cancelBackupJob!(start.jobId).catch(() => undefined);
        if (!finished && writer?.abort)
          await writer.abort().catch(() => undefined);
        if (!finished && cleanupDownload !== null) {
          cleanupDownload();
          cleanupDownload = null;
        }
        if (
          temporaryRoot !== null &&
          temporaryName !== null &&
          cleanupDownload === null
        )
          await temporaryRoot.removeEntry(temporaryName).catch(() => undefined);
        form.reset();
      }
      setBackupDirty("save", false);
      return;
    }
    const raw = await api.exportLedgerBackup(password);
    const url = URL.createObjectURL(
      new Blob([raw], { type: "application/json" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `luna-ledger-${new Date().toISOString().slice(0, 10)}.encrypted.json`;
    document.body.append(anchor);
    try {
      anchor.click();
    } finally {
      anchor.remove();
      trackDownload(url);
    }
    form.reset();
    setBackupDirty("save", false);
  }
  async function importBackup(form: HTMLFormElement) {
    const password = formString(form, "password");
    const file = new FormData(form).get("file");
    if (
      !formChecked(form, "confirm") ||
      !(file instanceof File) ||
      file.size === 0 ||
      file.size > MAX_BACKUP_FILE_BYTES
    )
      throw new Error("LUNA_ERROR:ledger-file-invalid");
    const prefix = new TextDecoder().decode(
      new Uint8Array(
        await file.slice(0, FULL_BACKUP_MAGIC.length).arrayBuffer(),
      ),
    );
    if (prefix === FULL_BACKUP_MAGIC) {
      if (!completeBackup)
        throw new Error("LUNA_ERROR:backup-unsupported-container");
      const { jobId } = await api.beginBackupImport!(file.size, password);
      let finished = false;
      let pending = new Uint8Array(0);
      let receivedBytes = 0;
      try {
        const reader = file.stream().getReader();
        const append = async (bytes: Uint8Array, sequence: number) => {
          const nextReceivedBytes = receivedBytes + bytes.byteLength;
          if (
            nextReceivedBytes > file.size ||
            nextReceivedBytes > MAX_BACKUP_FILE_BYTES
          )
            throw new Error("LUNA_ERROR:backup-too-large");
          const receipt = await api.appendBackupChunk!(jobId, sequence, bytes);
          if (
            !Number.isSafeInteger(receipt.receivedBytes) ||
            receipt.receivedBytes !== nextReceivedBytes
          )
            throw new Error("LUNA_ERROR:backup-invalid-container");
          receivedBytes = nextReceivedBytes;
        };
        let sequence = 0;
        try {
          for (;;) {
            const next = await reader.read();
            if (next.done) break;
            const chunk = new Uint8Array(next.value);
            let offset = 0;
            while (offset < chunk.byteLength) {
              const remaining = chunk.byteLength - offset;
              const capacity =
                MAX_ATTACHMENT_BRIDGE_CHUNK_BYTES - pending.byteLength;
              const take = Math.min(remaining, capacity);
              const joined = new Uint8Array(pending.byteLength + take);
              joined.set(pending);
              joined.set(
                chunk.subarray(offset, offset + take),
                pending.byteLength,
              );
              pending = joined;
              offset += take;
              if (pending.byteLength === MAX_ATTACHMENT_BRIDGE_CHUNK_BYTES) {
                await append(pending, sequence);
                sequence += 1;
                pending = new Uint8Array(0);
              }
            }
          }
          if (pending.byteLength > 0) await append(pending, sequence);
          if (receivedBytes !== file.size)
            throw new Error("LUNA_ERROR:backup-invalid-container");
          await api.finishBackupImport!(jobId);
          finished = true;
        } finally {
          await reader.cancel().catch(() => undefined);
          reader.releaseLock();
        }
      } finally {
        if (!finished) await api.cancelBackupJob!(jobId).catch(() => undefined);
      }
    } else {
      if (file.size > MAX_LEDGER_ENVELOPE_BYTES)
        throw new Error("LUNA_ERROR:ledger-file-invalid");
      await api.importLedgerBackup(await file.text(), password);
    }
    form.reset();
    setBackupDirty("import", false);
  }
  const fields: {
    id: string;
    name: string;
    key: LedgerToolsMessageKey;
    type?: string;
    value?: string;
    optional?: boolean;
  }[] = [
    { id: "endpoint", name: "endpoint", key: "endpoint", type: "url" },
    { id: "region", name: "region", key: "region", value: "us-east-1" },
    { id: "bucket", name: "bucket", key: "bucket" },
    {
      id: "prefix",
      name: "prefix",
      key: "prefix",
      value: "luna",
      optional: true,
    },
    { id: "access-key", name: "access", key: "accessKey", type: "password" },
    { id: "secret-key", name: "secret", key: "secretKey", type: "password" },
    {
      id: "session-token",
      name: "token",
      key: "token",
      type: "password",
      optional: true,
    },
    {
      id: "sync-password",
      name: "password",
      key: "syncPassword",
      type: "password",
    },
  ];
  const lastError =
    error ??
    (page === "all" || page === "sync" ? statusQuery.error : null) ??
    (page === "all" || page === "conflicts" ? conflictsQuery.error : null);
  const workspace = app.snapshot.workspace;
  const money = (v: string) =>
    workspace
      ? formatMoney(app.locale, v, workspace.currency, workspace.precision)
      : v;
  const visible = (name: ToolsPage) => page === "all" || page === name;
  // ServerHost owns this flow. Keeping the legacy local-S3 controls visible
  // here would expose a misleading disconnect action beside the server panel.
  const showSyncTools = !serverBacked && visible("sync");
  if (serverBacked && page === "sync") return null;
  return (
    <section
      className={styles.panel}
      data-web-backup={webBackup}
      aria-labelledby="ledger-tools-title"
      aria-busy={busy}
    >
      <Title id="ledger-tools-title">
        {page === "backup" && workspace ? app.message("backupNav") : m(
          page === "backup"
            ? "backupTitle"
            : page === "conflicts"
              ? "conflictTitle"
              : page === "sync"
                ? "syncTitle"
                : "title",
        )}
      </Title>
      {!mobile && (
        <p className={styles.help}>
          {page === "backup"
            ? m("backupOfflineHelp")
            : page === "conflicts"
              ? m("conflictsHelp")
              : serverBacked
                ? serverMessage(app.locale, "syncHelp")
                : m("help")}
        </p>
      )}
      {visible("sync") && (
        <p id="ledger-session-status">
          {m(session.code)}
          {session.lastSyncedAt &&
          Number.isFinite(new Date(session.lastSyncedAt).getTime())
            ? ` ${m("lastSync")}: ${new Intl.DateTimeFormat(app.locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(session.lastSyncedAt))}`
            : ""}
        </p>
      )}
      <p
        id="ledger-tools-alert"
        tabIndex={-1}
        className={styles.feedback}
        role={lastError || passwordError ? "alert" : "status"}
        aria-live={lastError || passwordError ? "assertive" : "polite"}
        aria-atomic="true"
      >
        {passwordError
          ? passwordError.message
          : lastError
            ? app.errorMessage(lastError)
            : announcement
              ? m(announcement)
              : ""}
      </p>
      {showSyncTools && (
        <>
          <div className={styles.actions}>
            <Button
              id="ledger-sync-now"
              variant="outline"
              disabled={busy || !session.configured || !session.enabled}
              onClick={() => void perform(syncLedger, "synced", true)}
            >
              {m("syncNow")}
            </Button>
            <Button
              id="ledger-sync-clear"
              variant="outline"
              disabled={
                clearing ||
                (busy && !syncing) ||
                (!session.configured && !syncing)
              }
              onClick={() =>
                void perform(
                  async () => {
                    const status = await api.clearLedgerSync();
                    clearSecrets();
                    return status;
                  },
                  "disconnected",
                  true,
                  true,
                )
              }
            >
              {m("disconnect")}
            </Button>
          </div>
          {!serverBacked && (
            <div id="ledger-connection-details" className={styles.stack}>
              <Button
                type="button"
                variant="subtle"
                aria-expanded={connectionOpen}
                aria-controls="ledger-connection-details-content"
                onClick={connection.toggle}
              >
                {m("connection")}
              </Button>
              <div
                id="ledger-connection-details-content"
                hidden={!connectionOpen}
                className={styles.stack}
              >
                <p className={styles.help}>{m("connectionHelp")}</p>
                <form
                  ref={connectionRef}
                  id="ledger-connection-form"
                  className={styles.stack}
                  aria-describedby="ledger-tools-alert"
                  onChange={() => app.setDirty("tools", true)}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    void perform(
                      (current) => connect(form, current),
                      "synced",
                      true,
                    );
                  }}
                >
                  {fields.map((f) => (
                    <TextInput
                      key={f.id}
                      id={`ledger-${f.id}`}
                      name={f.name}
                      label={m(f.key)}
                      type={f.type ?? "text"}
                      defaultValue={f.value ?? ""}
                      autoComplete="off"
                      required={!f.optional}
                      disabled={busy}
                      maxLength={f.type === "password" ? 1024 : undefined}
                    />
                  ))}
                  <Checkbox
                    size="lg"
                    label={m("pathStyle")}
                    id="ledger-path-style"
                    name="pathStyle"
                    defaultChecked
                    disabled={busy}
                  />
                  <p className={styles.help} id="ledger-password-help">
                    {m("passwordHelp")}
                  </p>
                  <Button
                    id="ledger-connect-submit"
                    type="submit"
                    disabled={busy}
                  >
                    {m("configure")}
                  </Button>
                </form>
              </div>
            </div>
          )}
        </>
      )}
      {page === "backup" && workspace && <HistoryImport key={workspace.id} />}
      {visible("backup") && (
        <div id="ledger-backup-details" className={styles.stack}>
          {!splitBackup && (
            <Button
              type="button"
              variant="subtle"
              aria-expanded={backupOpen}
              aria-controls="ledger-backup-details-content"
              onClick={backup.toggle}
            >
              {m("backup")}
            </Button>
          )}
          <div
            id="ledger-backup-details-content"
            hidden={!splitBackup && !backupOpen}
            className={styles.stack}
          >
            {webBackup && workspace && (
              <>
                <SegmentedControl
                  aria-label={m("backupTitle")}
                  size="md"
                  fullWidth
                  classNames={{ label: styles.mode! }}
                  value={backupAction ?? "save"}
                  disabled={busy}
                  onChange={(action) => {
                    if (action !== "save" && action !== "import") return;
                    setPasswordError(null);
                    setError(undefined);
                    setAnnouncement(null);
                    setBackupAction(action);
                  }}
                  data={[
                    { value: "save", label: copy.export },
                    { value: "import", label: copy.merge },
                  ]}
                />
                <p className={styles.context}>
                  {backupAction === "import" ? copy.target : copy.current}
                  <strong>{workspace.name}</strong>
                </p>
              </>
            )}
            {mobile && (
              <div
                className={styles.actions}
                role="group"
                aria-label={m("backupTitle")}
              >
                {workspace && (
                  <Button
                    id="backup-choose-save"
                    type="button"
                    variant={backupAction === "save" ? "filled" : "outline"}
                    aria-pressed={backupAction === "save"}
                    disabled={busy}
                    onClick={() => setBackupAction("save")}
                  >
                    {m("saveBackup")}
                  </Button>
                )}
                <Button
                  id="backup-choose-import"
                  type="button"
                  variant={backupAction === "import" ? "filled" : "outline"}
                  aria-pressed={backupAction === "import"}
                  disabled={busy}
                  onClick={() => setBackupAction("import")}
                >
                  {m(workspace ? "importBackup" : "restoreBackup")}
                </Button>
              </div>
            )}
            {(!splitBackup || backupAction === "import") && (
              <p className={styles.help}>
                {m(workspace ? "mergeHelp" : "restoreHelp")}
              </p>
            )}
            {workspace && (
              <form
                ref={exportRef}
                id="ledger-export-form"
                hidden={splitBackup && backupAction !== "save"}
                className={styles.stack}
                aria-describedby="ledger-tools-alert"
                onChange={() => setBackupDirty("save", true)}
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  if (!checkPassword(form, "ledger-export-password")) return;
                  void perform(
                    () => exportBackup(form),
                    api.saveLedgerBackup ? "saved" : "exported",
                    false,
                    false,
                    "ledger-export-password",
                  );
                }}
              >
                <TextInput
                  id="ledger-export-password"
                  error={passwordError?.field === "ledger-export-password"}
                  onChange={() => clearPasswordError("ledger-export-password")}
                  name="password"
                  label={m("exportPassword")}
                  type="password"
                  autoComplete="off"
                  maxLength={1024}
                  required
                  disabled={busy || !workspace}
                  attributes={{
                    input: {
                      "aria-describedby":
                        "ledger-export-password-help ledger-tools-alert",
                    },
                  }}
                />
                <p className={styles.help} id="ledger-export-password-help">
                  {m("passwordHelp")}
                </p>
                <Button
                  className={styles.submit!}
                  id="ledger-export-submit"
                  type="submit"
                  disabled={busy || !workspace}
                >
                  {m(api.saveLedgerBackup ? "saveBackup" : "exportBackup")}
                </Button>
              </form>
            )}
            <form
              onReset={() => setFileName("")}
              id="ledger-import-form"
              hidden={splitBackup && backupAction !== "import"}
              className={styles.stack}
              aria-describedby="ledger-tools-alert"
              onChange={() => setBackupDirty("import", true)}
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                if (isZip || !checkPassword(form, "ledger-import-password")) return;
                void perform(
                  () => importBackup(form),
                  workspace ? "imported" : "restored",
                  true,
                  false,
                  "ledger-import-password",
                );
              }}
            >
              <FileButton
                name="file"
                accept=".luna-backup,.json,application/octet-stream,application/json"
                disabled={busy}
                inputProps={{
                  id: "ledger-import-file",
                  required: true,
                  disabled: busy,
                  onInvalid: (event) => {
                    event.preventDefault();
                    setError(new Error("LUNA_ERROR:ledger-file-invalid"));
                    document.getElementById("ledger-import-choose")?.focus();
                  },
                }}
                onChange={(file) => {
                  setFileName(file?.name ?? "");
                  setError(undefined);
                  clearPasswordError("ledger-import-password");
                }}
              >
                {(props) => (
                  <Button
                    {...props}
                    type="button"
                    variant="outline"
                    disabled={busy}
                    id="ledger-import-choose"
                    aria-describedby={
                      webBackup
                        ? "ledger-import-name ledger-file-help"
                        : "ledger-import-name"
                    }
                  >
                    {webBackup
                      ? copy.choose
                      : m(mobile ? "importFileCompact" : "importFile")}
                  </Button>
                )}
              </FileButton>
              {webBackup && (
                <p id="ledger-file-help" className={styles.help}>
                  {m("importFile")}
                </p>
              )}
              <span id="ledger-import-name" role="status">
                {fileName}
              </span>
              {isZip && (
                <p role="alert" id="backup-zip-help" className="form-alert">
                  {m("zipHelp")}
                </p>
              )}
              <TextInput
                id="ledger-import-password"
                error={passwordError?.field === "ledger-import-password"}
                onChange={() => clearPasswordError("ledger-import-password")}
                name="password"
                label={m("importPassword")}
                type="password"
                autoComplete="off"
                maxLength={1024}
                required
                disabled={busy}
                attributes={{
                  input: {
                    "aria-describedby":
                      "ledger-import-password-help ledger-tools-alert",
                  },
                }}
              />
              <p className={styles.help} id="ledger-import-password-help">
                {m("passwordHelp")}
              </p>
              <Checkbox
                size="lg"
                label={m(workspace ? "confirmImport" : "confirmRestore")}
                id="ledger-import-confirm"
                name="confirm"
                required
                disabled={busy}
              />
              <Button
                className={styles.submit!}
                id="ledger-import-submit"
                type="submit"
                disabled={busy || isZip}
              >
                {m(workspace ? "importBackup" : "restoreBackup")}
              </Button>
            </form>
          </div>
        </div>
      )}
      {mobile && showSyncTools && (
        <div id="ledger-sync-advanced" className={styles.stack}>
          <Button
            type="button"
            variant="subtle"
            aria-expanded={advancedOpen}
            aria-controls="ledger-sync-advanced-content"
            onClick={advanced.toggle}
          >
            {app.message("advancedSettingsTitle")}
          </Button>
          <div
            id="ledger-sync-advanced-content"
            hidden={!advancedOpen}
            className={styles.stack}
          >
            <p className={styles.help}>{app.message("advancedSettingsHelp")}</p>
            <Button
              component="a"
              variant="outline"
              href="/settings/sync/advanced"
              onClick={(event) => {
                if (
                  navigate &&
                  !event.ctrlKey &&
                  !event.metaKey &&
                  !event.shiftKey &&
                  !event.altKey &&
                  event.button === 0
                ) {
                  event.preventDefault();
                  navigate("/settings/sync/advanced");
                }
              }}
            >
              {app.message("configSyncTitle")}
            </Button>
          </div>
        </div>
      )}
      {visible("conflicts") && (
        <>
          {conflictsQuery.isFetching ? (
            <p id="ledger-conflicts-loading" role="status">
              {m("loadingConflicts")}
            </p>
          ) : conflictsQuery.isError ? (
            <Button
              id="ledger-conflicts-retry"
              variant="outline"
              onClick={() => void conflictsQuery.refetch()}
            >
              {m("retry")}
            </Button>
          ) : conflictsQuery.isSuccess && conflictsQuery.data.length === 0 ? (
            <p id="ledger-conflicts-empty" role="status">
              {m("noConflicts")}
            </p>
          ) : null}
          <section
            id="ledger-conflict-inbox"
            className={styles.stack}
            aria-labelledby="ledger-conflicts-title"
            hidden={
              conflictsQuery.isFetching ||
              conflictsQuery.isError ||
              !conflictsQuery.data?.length
            }
          >
            <h3 id="ledger-conflicts-title">{m("conflictTitle")}</h3>
            <p className={styles.stack}>{m("conflictWarning")}</p>
            <div className={styles.stack}>
              {workspace &&
                conflictsQuery.data?.map((conflict) => (
                  <fieldset
                    key={`${conflict.kind}:${conflict.entityId}`}
                    className={`ledger-conflict ${styles.item}`}
                  >
                    <legend>
                      {conflict.kind === "budget"
                        ? `${m("budgetConflict")} · ${conflict.entityId.startsWith("category:")
                            ? formatMonth(app.locale, conflict.entityId.slice(9, 16)) + " · " +
                              (app.snapshot.categories?.find(c => c.id === conflict.entityId.slice(17))?.name ?? conflict.entityId.slice(17))
                            : formatMonth(app.locale, conflict.entityId)}`
                        : conflict.kind === "category-catalog"
                          ? m("categoryConflict")
                          : conflict.kind === "account" ? m("accountConflict") : m("transactionConflict")}
                    </legend>
                    <div className={styles.columns}>
                      {conflict.heads.map((head, index) => {
                        const details: [LedgerToolsMessageKey, string][] =
                          head.kind === "budget"
                            ? [
                                [
                                  "amount",
                                  head.value === null
                                    ? m("noLimit")
                                    : money(head.value),
                                ],
                              ]
                            : head.kind === "category-catalog"
                              ? [
                                  [
                                    "amount",
                                    String(head.value.categories.length),
                                  ],
                                ]
                              : head.kind === "account"
                                ? [
                                    ["accountName", [head.value.name, ...(head.value.valuations ?? []).map(v =>
                                      v.date + " · 1 " + head.value.currency + " = " + v.rate + " " + workspace.currency)].join("\n")],
                                    ["type", m(head.value.kind)],
                                    ["date", formatDate(app.locale, head.value.openingDate)],
                                    ["opening", formatMoney(app.locale, head.value.openingMinor, head.value.currency, head.value.precision)],
                                    ["accountStatus", m(head.value.archived ? "archived" : "inUse")],
                                  ]
                                : head.kind === "finance"
                                  ? [
                                      ["date", formatDate(app.locale, head.value.date)],
                                      ["movements", head.value.movements.map(row => {
                                        const account = app.snapshot.finance?.accounts.find(a => a.id === row.accountId);
                                        const amount = account
                                          ? formatMoney(app.locale, row.amountMinor, account.currency, account.precision)
                                          : row.amountMinor + (app.locale === "zh-CN" ? "（最小单位）" : " (minor units)");
                                        return (row.accountName ?? row.accountId) + " · " + amount;
                                      }).join("\n")],
                                      ["splits", head.value.splits.map(row =>
                                        `${row.category} · ${money(row.amountMinor)}`
                                      ).join("\n")],
                                      ["merchant", head.value.merchant],
                                      ["payment", head.value.paymentMethod],
                                      ["notes", head.value.notes],
                                      ["deletion", m(head.value.deletedAt === null ? "active" : "deleted")],
                                    ]
                              : [
                                  [
                                    "date",
                                    formatDate(app.locale, head.value.date),
                                  ],
                                  ["type", m(head.value.type)],
                                  ["amount", money(head.value.amountMinor)],
                                  [
                                    "splits",
                                    head.value.splits
                                      .map(
                                        (s) =>
                                          `${s.category}: ${money(s.amountMinor)}`,
                                      )
                                      .join("\n"),
                                  ],
                                  ["merchant", head.value.merchant],
                                  ["payment", head.value.paymentMethod],
                                  ["notes", head.value.notes],
                                  [
                                    "deletion",
                                    m(
                                      head.value.deletedAt === null
                                        ? "active"
                                        : "deleted",
                                    ),
                                  ],
                                ];
                        return (
                          <article
                            key={head.id}
                            className={`ledger-conflict-candidate ${styles.item}`}
                          >
                            <h4>
                              {m("candidate")} {index + 1}
                            </h4>
                            <dl className={styles.data}>
                              {details.map(([key, value]) => (
                                <Fragment key={key}>
                                  <dt>{m(key)}</dt>
                                  <dd>{value || m("emptyValue")}</dd>
                                </Fragment>
                              ))}
                            </dl>
                            <Button
                              variant="outline"
                              disabled={busy}
                              color={
                                (head.kind === "transaction" || head.kind === "finance") &&
                                head.value.deletedAt !== null
                                  ? "red.8"
                                  : "indigo"
                              }
                              onClick={() => {
                                const expectedHeadIds = conflict.heads.map(
                                  (h) => h.id,
                                );
                                void perform(
                                  async () => {
                                    await api.resolveLedgerConflict({
                                      kind: conflict.kind,
                                      entityId: conflict.entityId,
                                      selectedHeadId: head.id,
                                      expectedHeadIds,
                                    });
                                  },
                                  "resolved",
                                  true,
                                );
                              }}
                            >
                              {m("choose")} {index + 1}
                            </Button>
                          </article>
                        );
                      })}
                    </div>
                  </fieldset>
                ))}
            </div>
          </section>
        </>
      )}
    </section>
  );
}
