import { defaultCategoryCatalog } from "../shared/category-catalog";
import { createTransaction, localMonthFromTimestamp } from "../shared/domain";
import {
  storedTransactionFromTransaction,
  type StoredTransaction,
} from "../shared/ledger-record";
import { seedLedgerDocumentV3 } from "../shared/ledger-sync";
import { secureRandomId } from "../shared/secure-random";
import type { AppLocale } from "../shared/settings";

/** Use the same validated graph as ordinary local ledgers, committed in one write. */
export function createTrialLedger(locale: AppLocale, today = new Date()) {
  const zh = locale === "zh-CN";
  const createdAt = today.toISOString();
  const workspace = {
    id: secureRandomId("trial"),
    name: zh ? "示例账本" : "Demo ledger",
    currency: zh ? "CNY" : "USD",
    precision: 2,
    createdAt,
  };
  const transactions: StoredTransaction[] = [];
  const budgets: Record<string, string> = {};
  for (const offset of [2, 1, 0]) {
    const start = new Date(today.getFullYear(), today.getMonth() - offset, 1);
    const month = localMonthFromTimestamp(start.toISOString());
    const last =
      offset === 0
        ? today.getDate()
        : new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
    budgets[month] = offset === 1 ? "300000" : "520000";
    function add(
      day: number,
      merchant: string,
      category: string,
      amountMinor: string,
      notes = "",
      split = false,
    ) {
      const transaction = createTransaction(
        secureRandomId("transaction"),
        {
          type: category.startsWith("income:") ? "income" : "expense",
          date: month + "-" + String(Math.min(day, last)).padStart(2, "0"),
          merchant,
          amountMinor,
          notes,
          paymentMethod: zh ? "银行卡" : "Card",
          splits: split
            ? [
                { category, amountMinor: "6800" },
                { category: "expense:4", amountMinor: "2900" },
              ]
            : [{ category, amountMinor }],
        },
        workspace.precision,
        createdAt,
      );
      transactions.push(storedTransactionFromTransaction(transaction));
    }
    add(1, zh ? "工资到账" : "Payroll", "income:0", "1286050");
    add(2, zh ? "公寓租金" : "Rent", "expense:3", "280000");
    add(4, zh ? "地铁卡" : "Metro pass", "expense:1", "10000");
    add(6, zh ? "桥边书店" : "Bridge Books", "expense:7", "5600");
    add(9, zh ? "周末影院" : "Cinema", "expense:5", "7800");
    add(12, zh ? "设计稿费" : "Design commission", "income:2", "85000");
    add(
      Math.max(1, last - 1),
      zh ? "邻里超市" : "Local market",
      "expense:0",
      "9700",
      zh ? "食材与日用品" : "Food and household goods",
      true,
    );
    add(
      last,
      zh ? "街角面馆" : "Noodle bar",
      "expense:0",
      "2450",
      zh ? "午餐" : "Lunch",
    );
    if (offset === 2)
      add(20, zh ? "年度奖金" : "Annual bonus", "income:1", "12345678");
  }
  return seedLedgerDocumentV3(
    workspace,
    transactions,
    budgets,
    defaultCategoryCatalog(locale),
  );
}
