import test from "node:test";
import assert from "node:assert/strict";
import { defaultCategoryCatalog } from "../shared/category-catalog";
import { createTransaction, type AppSnapshot } from "../shared/domain";
import { previewRows, readSheet, summarize } from "./history-import";

const snapshot: AppSnapshot = {
  workspace: {
    id: "fixture",
    name: "Fixture",
    currency: "CNY",
    precision: 2,
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  transactions: [],
  categories: defaultCategoryCatalog("en").categories,
  summary: null,
  sync: {
    mode: "local-only",
    remoteSyncEnabled: false,
    pendingChanges: 0,
    lastSyncedAt: null,
    lastError: null,
  },
};
test("history import maps quoted records, marks possible repeats and reconciles exact values by month", () => {
  const sheet = readSheet(
    '\uFEFFdate,type,amount,category,notes\r\n2026-01-02,expense,5.60,Food,"one, ""two""\nthree"\r\n2026-01-02,expense,5.60,Transport,other\r\n2026-02-01,income,90071992547409.93,Salary,salary',
  );
  const rows = previewRows(sheet, snapshot);
  assert.deepEqual(
    rows.map((r) => ("draft" in r ? r.duplicate : r.error)),
    [false, true, false],
  );
  const drafts = rows.flatMap((r) => ("draft" in r ? [r.draft] : []));
  assert.equal(drafts[0]?.notes, 'one, "two"\nthree');
  const [jan, feb] = summarize(drafts);
  assert.equal(jan?.[1].expense, 1120n);
  assert.equal(jan?.[1].categories.get("expense:1"), 560n);
  assert.equal(feb?.[1].income, 9007199254740993n);
  const previous = createTransaction(
    "original",
    drafts[0]!,
    2,
    "2026-01-02T00:00:00.000Z",
  );
  const repeat = previewRows(sheet, {
    ...snapshot,
    transactions: [previous],
  })[0]!;
  assert.ok("draft" in repeat && repeat.duplicate);
});
test("malformed imports block the batch and identify offending fields", () => {
  const sheet = readSheet(
    "日期\t收支\t金额\t分类\n2026-02-29\t支出\t1\tFood\n2026-02-01\t支出\t0.123\tFood\n2026-02-01\t收入\t2\tFood\n2026-02-01",
  );
  assert.deepEqual(previewRows(sheet, snapshot), [
    { error: "date" },
    { error: "amount" },
    { error: "category" },
    { error: "width" },
  ]);
  assert.throws(() => readSheet('date,amount\n"unterminated,1'));
  assert.throws(() =>
    readSheet("date,amount\n" + "2026-01-01,1\n".repeat(501)),
  );
});
