import {
  Button,
  Checkbox,
  FileButton,
  Select,
  SimpleGrid,
  Stack,
  Textarea,
} from "@mantine/core";
import { useEffect, useMemo, useState, useRef } from "react";
import type { Transaction } from "../../shared/domain";
import { importBatchId, MAX_IMPORT_ROWS } from "../../shared/import-batch";
import { useApp, useLocalWrite, errorCode } from "../data/local";
import {
  columns,
  maxBytes,
  previewRows,
  readSheet,
  summarize,
  type Field,
  type Sheet,
} from "../history-import";
import { formatMoney } from "../i18n";
import styles from "./history-import.module.css";

export function HistoryImport() {
  const app = useApp();
  const { snapshot, locale } = app;
  const zh = locale === "zh-CN";
  const t = (en: string, cn: string) => (zh ? cn : en);
  const labels: Record<Field, string> = zh
    ? {
        date: "日期",
        amount: "金额",
        type: "收支",
        category: "分类",
        merchant: "商户",
        notes: "备注",
      }
    : {
        date: "Date",
        amount: "Amount",
        type: "Type",
        category: "Category",
        merchant: "Merchant",
        notes: "Notes",
      };
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState("");
  const [sheet, setSheet] = useState<Sheet | null>(null);

  const [undo, setUndo] = useState("");
  const [problem, setProblem] = useState("");
  const [loading, setLoading] = useState(false);
  const write = useLocalWrite();
  const busy = write.isPending || loading;
  const dirty = source.length > 0;
  const markDirty = useRef(app.setDirty);
  useEffect(() => {
    markDirty.current("history-import", dirty);
    return () => markDirty.current("history-import", false);
  }, [dirty]);
  const batches = useMemo(() => {
    const result = new Map<string, Transaction[]>();
    if (open)
      for (const row of snapshot.transactions) {
        const id = importBatchId(row.id);
        if (!id || row.deletedAt) continue;
        const batch = result.get(id) ?? [];
        batch.push(row);
        result.set(id, batch);
      }
    return [...result].sort(([, a], [, b]) =>
      b[0]!.createdAt.localeCompare(a[0]!.createdAt),
    );
  }, [snapshot.transactions, open]);
  const mapping = sheet?.mapping ?? {};
  const mapped = Object.values(mapping);
  const ready =
    sheet &&
    ["date", "amount", "type", "category"].every(
      (key) => mapping[key as Field] !== undefined,
    ) &&
    new Set(mapped).size === mapped.length;
  const rows = useMemo(
    () => (ready && sheet ? previewRows(sheet, snapshot) : []),
    [ready, sheet, snapshot],
  );
  // A refresh may change the set of matching transactions while reviewing.
  const [allowedRows, setAllow] = useState<typeof rows | null>(null);
  const [confirmedRows, setConfirmed] = useState<typeof rows | null>(null);
  const allow = rows === allowedRows;
  const confirmed = rows === confirmedRows;
  const duplicateCount = rows.filter((row) => "draft" in row && row.duplicate).length;
  const duplicates = duplicateCount > 0;
  const selected = rows.flatMap((row) =>
    "draft" in row && (!row.duplicate || allow) ? [row] : [],
  );
  const drafts = selected.map((row) => row.draft);
  const rejected = rows.filter((row) => "error" in row).length;
  const invalid = rejected > 0;
  const workspace = snapshot.workspace;
  if (!workspace) return null;
  const money = (amount: string | bigint) =>
    formatMoney(
      locale,
      String(amount),
      workspace.currency,
      workspace.precision,
    );
  const category = (id: string) =>
    snapshot.categories?.find((c) => c.id === id)?.name ?? id;
  const totals = (items: Parameters<typeof summarize>[0]) =>
    summarize(items).map(([month, summary]) => (
      <div key={month} className={styles.summary}>
        <strong>
          {month} · {summary.count} {t("records", "笔")}
        </strong>
        <div>
          {t("Income", "收入")} {money(summary.income)} ·{" "}
          {t("Expenses", "支出")} {money(summary.expense)}
        </div>
        <div>
          {[...summary.categories]
            .map(([id, value]) => category(id) + " " + money(value))
            .join(" · ")}
        </div>
      </div>
    ));
  function reset(next: Sheet | null) {
    setSheet(next);
    setAllow(null);
    setConfirmed(null);
    setProblem("");
  }
  function update(text: string) {
    setSource(text);
    reset(null);
  }
  async function load(file: File | null) {
    if (!file) return;
    reset(null);
    setLoading(true);
    try {
      if (file.size > maxBytes) throw Error();
      update(
        new TextDecoder("utf-8", { fatal: true }).decode(
          await file.arrayBuffer(),
        ),
      );
    } catch {
      setProblem(
        t(
          "Choose a UTF-8 text file up to 1 MiB.",
          "请选择不超过 1 MiB 的 UTF-8 文本文件。",
        ),
      );
    } finally {
      setLoading(false);
    }
  }
  function preview() {
    try {
      reset(readSheet(source));
    } catch {
      reset(null);
      setProblem(
        t(
          "Check the header, quotes and limits (64 columns, 500 records, 1 MiB).",
          "请检查表头、引号与容量限制（64 列、500 笔、1 MiB）。",
        ),
      );
    }
  }
  function save(batch?: string) {
    if (busy) return;
    setProblem("");
    write.mutate(
      {
        write: async () => {
          if (batch) await window.lunaLedger.undoImport(batch);
          else
            await window.lunaLedger.importTransactions({
              drafts,
              approvedDuplicateIndices: selected.flatMap((row, index) =>
                row.duplicate ? [index] : [],
              ),
            });
        },
        saved: () => {
          if (!batch) update("");
          setUndo("");
          app.announce(
            batch
              ? t("Batch undone.", "已撤回该批次。")
              : t(
                  "Import saved. Review the monthly totals below.",
                  "已导入，请核对下方月度合计。",
                ),
          );
        },
      },
      {
        onError: (error) => {
          const code = errorCode(error);
          setConfirmed(null);
          setProblem(
            code === "import-duplicate"
              ? t(
                  "Possible duplicates changed. Refresh before retrying.",
                  "疑似重复记录已变化，请刷新后重试。",
                )
              : code === "import-stale"
                ? t(
                    "This batch has changed. Nothing was removed.",
                    "该批次已变更，未移除任何记录。",
                  )
                : code === "import-invalid"
                  ? t("Check the amounts and categories.", "请检查金额和分类。")
                  : app.errorMessage(error),
          );
        },
      },
    );
  }
  return (
    <section
      className={styles.panel}
      aria-label={t("Historical records", "历史流水")}
    >
      <Button
        id="history-open"
        type="button"
        variant="light"
        aria-expanded={open}
        disabled={busy}
        onClick={() => setOpen(!open)}
      >
        {t("Import CSV / TSV & review batches", "导入表格流水与批次对账")}
      </Button>
      {open && (
        <Stack gap="sm">
          <p>
            {t(
              "Preview records before adding them to this ledger. Suspected duplicates are skipped by default. Undo a batch under Imported batches below.",
              "预览后再添加到当前账本。默认跳过疑似重复行，可在下方「已导入批次」撤回整批。",
            )}
          </p>
          <p>
            {t(
              "Paste CSV or tab-separated text with headers. Use YYYY-MM-DD, income or expense, positive amounts and existing category names.",
              "粘贴带表头的 CSV 或制表符文本。日期用 YYYY-MM-DD，收支填收入或支出，金额填正数，分类填已有分类名。",
            )}{" "}
            {workspace.currency} · {MAX_IMPORT_ROWS}{" "}
            {t("records max", "笔上限")}
          </p>
          <FileButton
            onChange={load}
            accept=".csv,.tsv,.txt"
            disabled={busy || dirty}
          >
            {(props) => (
              <Button
                {...props}
                type="button"
                variant="outline"
                loading={loading}
                disabled={busy || dirty}
              >
                {t("Choose UTF-8 file", "选择 UTF-8 文件")}
              </Button>
            )}
          </FileButton>
          <Textarea
            id="history-text"
            label={t("Source table", "原始表格")}
            value={source}
            disabled={busy}
            minRows={4}
            placeholder={t(
              "date,type,amount,category,merchant,notes",
              "日期,收支,金额,分类,商户,备注",
            )}
            onChange={(e) => update(e.currentTarget.value)}
          />
          <Button
            variant="outline"
            id="history-preview"
            type="button"
            disabled={!dirty || busy}
            onClick={preview}
          >
            {t("Preview records", "预览流水")}
          </Button>
          {sheet && (
            <>
              <h3>{t("Match columns", "对应列")}</h3>
              <SimpleGrid cols={{ base: 1, sm: 2 }}>
                {columns.map((key) => {
                  const optional = key === "merchant" || key === "notes";
                  return (
                    <Select
                      key={key}
                      label={labels[key]}
                      required={!optional}
                      clearable={optional}
                      disabled={busy}
                      value={
                        mapping[key] === undefined ? null : String(mapping[key])
                      }
                      data={sheet.headers.map((h, i) => ({
                        value: String(i),
                        label: i + 1 + " · " + h,
                      }))}
                      onChange={(value) => {
                        const next = { ...mapping };
                        if (value === null) delete next[key];
                        else next[key] = Number(value);
                        reset({ ...sheet, mapping: next });
                      }}
                    />
                  );
                })}
              </SimpleGrid>
              {!ready && (
                <p role="alert">
                  {t(
                    "Match each required field to a different column.",
                    "请为各必填字段指定不同的列。",
                  )}
                </p>
              )}
              {rows.length > 0 && (
                <>
                  <p id="history-counts" role="status">
                    {t("New", "新增")} {rows.length - duplicateCount - rejected} ·{" "}
                    {t("Possible duplicates", "疑似重复")} {duplicateCount} ·{" "}
                    {t("Invalid", "无效")} {rejected}
                  </p>
                  <ol className={styles.rows} aria-label={t("Preview", "预览")}>
                    {rows.map((row, i) => (
                      <li key={i}>
                        {"error" in row ? (
                          <strong>
                            {t("Check", "请检查")}{" "}
                            {row.error === "width"
                              ? t("column count", "列数")
                              : row.error === "merchant"
                                ? t(
                                    "merchant (160 characters max)",
                                    "商户（最多 160 字符）",
                                  )
                                : row.error === "notes"
                                  ? t(
                                      "notes (2,000 characters max)",
                                      "备注（最多 2000 字符）",
                                    )
                                  : labels[row.error]}{" "}
                            · {sheet.rows[i]?.join(" · ")}
                          </strong>
                        ) : (
                          <>
                            {row.duplicate && (
                              <strong>
                                {t("Possible duplicate", "疑似重复")} ·{" "}
                              </strong>
                            )}
                            {row.draft.date} ·{" "}
                            {row.draft.type === "income"
                              ? t("Income", "收入")
                              : t("Expense", "支出")}{" "}
                            {money(row.draft.amountMinor)} ·{" "}
                            {category(row.draft.splits[0]!.category)}{" "}
                            {row.draft.merchant} {row.draft.notes}
                          </>
                        )}
                      </li>
                    ))}
                  </ol>
                  {invalid && (
                    <p role="alert">
                      {t(
                        "Correct the flagged rows in the source before importing.",
                        "请先在原始表格中修正以上异常行。",
                      )}
                    </p>
                  )}
                  {duplicates && (
                    <Checkbox
                      id="history-duplicates"
                      disabled={busy}
                      checked={allow}
                      label={t(
                        "Include flagged rows with the same date, direction and amount (skipped by default)",
                        "也导入同日、同方向、同额的疑似重复行（默认跳过）",
                      )}
                      onChange={(e) => {
                        setAllow(e.currentTarget.checked ? rows : null);
                        setConfirmed(null);
                      }}
                    />
                  )}
                  {totals(drafts)}
                  <Checkbox
                    id="history-confirm"
                    disabled={busy || invalid || !drafts.length}
                    checked={confirmed}
                    onChange={(e) =>
                      setConfirmed(e.currentTarget.checked ? rows : null)
                    }
                    label={
                      t("Confirm import of", "确认导入") +
                      " " +
                      drafts.length +
                      " " +
                      t("records", "笔")
                    }
                  />
                  <Button
                    id="history-submit"
                    type="button"
                    disabled={!confirmed || invalid || !drafts.length || busy}
                    onClick={() => save()}
                  >
                    {t("Import records", "导入流水")}
                  </Button>
                </>
              )}
            </>
          )}
          {problem && <p role="alert">{problem}</p>}
          <h3>{t("Imported batches", "已导入批次")}</h3>
          {!batches.length && (
            <p>{t("No active batches.", "暂无有效批次。")}</p>
          )}
          {batches.map(([id, batch]) => (
            <Stack key={id} data-import-batch={id} gap="xs">
              <strong>
                {batch[0]!.createdAt.slice(0, 10)} · {id.slice(-8)}
              </strong>
              {totals(batch)}
              <Checkbox
                checked={undo === id}
                disabled={busy}
                label={
                  t("Remove all records in this batch", "撤回本批次全部流水") +
                  " (" +
                  batch.length +
                  ")"
                }
                onChange={(e) => setUndo(e.currentTarget.checked ? id : "")}
              />
              <Button
                type="button"
                color="red"
                variant="outline"
                disabled={busy || undo !== id}
                onClick={() => save(id)}
              >
                {t("Undo batch", "撤回批次")}
              </Button>
            </Stack>
          ))}
        </Stack>
      )}
    </section>
  );
}
