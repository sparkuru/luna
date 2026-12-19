import {
  decimalToMinorUnits,
  isLocalDate,
  normalizeTransactionDraft,
  type AppSnapshot,
  type TransactionDraft,
} from "../shared/domain";
import { importDuplicateKey, MAX_IMPORT_ROWS } from "../shared/import-batch";

export const fields = {
  date: ["date", "日期"],
  type: ["type", "收支", "类型"],
  amount: ["amount", "金额"],
  category: ["category", "分类"],
  merchant: ["merchant", "商户"],
  notes: ["notes", "备注"],
};
export type Field = keyof typeof fields;
export const columns = Object.keys(fields) as Field[];
export type Mapping = Partial<Record<Field, number>>;
export interface Sheet {
  headers: string[];
  rows: string[][];
  mapping: Mapping;
}

export const maxBytes = 1024 * 1024;

/** Strict quoted CSV or tab-separated input. Never silently discard malformed records. */
export function readSheet(source: string): Sheet {
  if (new TextEncoder().encode(source).length > maxBytes) throw Error("size");
  const text = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const separator = text.split("\n", 1)[0]!.includes("\t") ? "\t" : ",";
  const records: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let closed = false;
  for (let i = 0; i <= text.length; i++) {
    const char = text[i] ?? "\n";
    if (quoted) {
      if (char !== '"') field += char;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (char === separator || char === "\n") {
      row.push(field.trim());
      if (row.length > 64) throw Error("columns");
      if (char === "\n") {
        if (row.length > 1 || row[0] !== "") records.push(row);
        if (records.length > MAX_IMPORT_ROWS + 1) throw Error("rows");
        row = [];
      }
      field = "";
      closed = false;
    } else if (closed || (char === '"' && field)) throw Error("quotes");
    else if (char === '"') quoted = true;
    else field += char;
  }
  const headers = records.shift();
  if (
    quoted ||
    !headers ||
    !records.length ||
    headers.some((h) => !h || h.length > 120)
  )
    throw Error("format");
  const mapping: Mapping = {};
  for (const key of columns) {
    const index = headers.findIndex((h) =>
      fields[key].includes(h.toLowerCase()),
    );
    if (index >= 0) mapping[key] = index;
  }
  return { headers, rows: records, mapping };
}

export type PreviewRow =
  { error: Field | "width" } | { draft: TransactionDraft; duplicate: boolean };
export function previewRows(sheet: Sheet, snapshot: AppSnapshot): PreviewRow[] {
  const { mapping } = sheet;
  const seen = new Set(
    snapshot.transactions.filter((t) => !t.deletedAt).map(importDuplicateKey),
  );
  const precision = snapshot.workspace!.precision;
  return sheet.rows.map((row): PreviewRow => {
    if (row.length !== sheet.headers.length) return { error: "width" };
    const get = (key: Field) => row[mapping[key] ?? -1] ?? "";
    const date = get("date");
    if (!isLocalDate(date)) return { error: "date" };
    const raw = get("type").toLowerCase();
    const type = ["expense", "支出"].includes(raw)
      ? "expense"
      : ["income", "收入"].includes(raw)
        ? "income"
        : null;
    if (!type) return { error: "type" };
    if (get("merchant").length > 160) return { error: "merchant" };
    if (get("notes").length > 2000) return { error: "notes" };
    const matches = snapshot.categories?.filter(
      (c) =>
        c.enabled &&
        !c.deletedAt &&
        c.type === type &&
        (c.id === get("category") || c.name === get("category")),
    );
    if (matches?.length !== 1) return { error: "category" };
    try {
      const amountMinor = decimalToMinorUnits(get("amount"), precision);
      const draft: TransactionDraft = {
        date,
        type,
        amountMinor,
        splits: [{ category: matches[0]!.id, amountMinor }],
        merchant: get("merchant"),
        notes: get("notes"),
      };
      normalizeTransactionDraft(draft, precision);
      const key = importDuplicateKey(draft);
      const duplicate = seen.has(key);
      seen.add(key);
      return { draft, duplicate };
    } catch {
      return { error: "amount" };
    }
  });
}

type SummaryRow = Pick<
  TransactionDraft,
  "date" | "type" | "amountMinor" | "splits"
>;
export function summarize(rows: SummaryRow[]) {
  const months = new Map<
    string,
    {
      count: number;
      income: bigint;
      expense: bigint;
      categories: Map<string, bigint>;
    }
  >();
  const magnitude = (value: string) => BigInt(value.replace(/^-/, ""));
  for (const row of rows) {
    const key = row.date.slice(0, 7);
    const month = months.get(key) ?? {
      count: 0,
      income: 0n,
      expense: 0n,
      categories: new Map<string, bigint>(),
    };
    month.count++;
    month[row.type] += magnitude(row.amountMinor);
    for (const split of row.splits)
      month.categories.set(
        split.category,
        (month.categories.get(split.category) ?? 0n) +
          magnitude(split.amountMinor),
      );
    months.set(key, month);
  }
  return [...months].sort(([a], [b]) => a.localeCompare(b));
}
