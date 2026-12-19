import {
  Button,
  Divider,
  Group,
  NativeSelect,
  SimpleGrid,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { useEffect, useState } from "react";
import { decimalToMinorUnits, formatMinorMagnitude } from "../../shared/domain";
import type { financeReports } from "../../shared/finance-reports";
import { useApp, useLocalWrite } from "../data/local";
import { formatMoney, formatMonth } from "../i18n";
import { labelCategory } from "../category-display";
import styles from "./finance-reports.module.css";

export function FinanceReports({ report, navigate }: {
  report: ReturnType<typeof financeReports>;
  navigate(to: string): void;
}) {
  const app = useApp();
  const { snapshot, month, locale, message: m } = app;
  const t = (en: string, zh: string) => (locale === "zh-CN" ? zh : en);
  const { currency, precision } = snapshot.workspace!;
  const money = (amount: string) =>
    formatMoney(locale, amount, currency, precision);
  const { categories, months } = report;
  const [view, setView] = useState("balance");
  const choices = (snapshot.categories ?? []).filter(
    (c) => c.type === "expense" && ((c.enabled && !c.deletedAt) ||
      categories.some(row => row.category === c.id && row.limitMinor !== null)),
  );
  const [selected, setSelected] = useState("");
  const [draftCategory, setDraftCategory] = useState("");
  const category = draftCategory || choices.find(c => c.id === selected)?.id || choices[0]?.id || "";
  const removalOnly = !choices.some(c => c.id === category && c.enabled && !c.deletedAt);
  const current = categories.find((c) => c.category === category);
  const [draft, setDraft] = useState<{ value: string; heads: string[] } | null>(
    null,
  );
  const [error, setError] = useState("");
  const mutation = useLocalWrite();
  const initial =
    current?.limitMinor == null
      ? ""
      : formatMinorMagnitude(current.limitMinor, precision).replaceAll(",", "");
  const display = categories.filter(
    (c) => c.spentMinor !== "0" || c.limitMinor !== null || c.conflict,
  );
  useEffect(() => () => app.setDirty("category-budget", false), []);
  function reset() {
    setError("");
    setDraft(null);
    setDraftCategory("");
    app.setDirty("category-budget", false);
  }
  async function save() {
    if (!draft || mutation.isPending) return;
    try {
      const limitMinor = draft.value.trim()
        ? decimalToMinorUnits(draft.value, precision)
        : null;
      const refreshed = await mutation.mutateAsync({
        write: () =>
          window.lunaLedger.saveFinance({
            kind: "category-budget",
            month,
            category,
            limitMinor,
            headIds: draft.heads,
          }),
        saved: reset,
      });
      if (refreshed)
        app.announce(limitMinor === null
          ? t("Category limit removed.", "已移除分类预算。")
          : t("Category limit saved.", "已保存分类预算。"));
    } catch (e) {
      setError(app.errorMessage(e));
    }
  }
  return (
    <Stack mt="xl" gap="sm" className={styles.report!}>
      <Divider />
      <Title order={2}>{t("Category budgets", "分类预算")}</Title>
      <Text size="sm">
        {formatMonth(locale, month)} ·{" "}
        {t(
          "These limits apply only this month. Leave a limit blank to remove it.",
          "仅本月生效。清空金额后保存可移除分类预算。",
        )}
      </Text>
      {choices.length > 0 && (
        <>
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <NativeSelect
              id="category-budget-select"
              label={t("Expense category", "支出分类")}
              value={category}
              disabled={!!draft || mutation.isPending}
              onChange={(e) => setSelected(e.currentTarget.value)}
              data={choices.map((c) => ({ value: c.id, label: c.name }))}
            />
            <TextInput
              id="category-budget-input"
              label={t("Category limit", "分类限额") + " · " + currency}
              inputMode="decimal"
              description={removalOnly ? t("Inactive category. Clear the limit to remove it.", "分类已停用，可清空限额后移除。") : null}
              placeholder={m("noLimit")}
              value={draft?.value ?? initial}
              disabled={mutation.isPending || !!current?.conflict}
              onChange={(e) => {
                setDraftCategory(category);
                setDraft({
                  value: e.currentTarget.value,
                  heads: draft?.heads ?? [...(current?.headIds ?? [])],
                });
                setError("");
                app.setDirty("category-budget", true);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing)
                  void save();
              }}
            />
          </SimpleGrid>
          <Group>
            <Button
              id="category-budget-save"
              disabled={!draft || !!current?.conflict || (removalOnly && !!draft.value.trim())}
              loading={mutation.isPending}
              onClick={() => void save()}
            >
              {t("Save category limit", "保存分类限额")}
            </Button>
            {draft && (
              <Button
                variant="outline"
                disabled={mutation.isPending}
                onClick={reset}
              >
                {t("Cancel", "取消")}
              </Button>
            )}
          </Group>
          {error && <Text role="alert">{error}</Text>}
        </>
      )}
      {!display.length && (
        <Text size="sm">
          {t(
            "No spending or limits for this month.",
            "本月暂无分类支出或限额。",
          )}
        </Text>
      )}
      {display.map((c) => (
        <Group
          justify="space-between"
          key={c.category}
          data-budget-category={c.category}
        >
          <Text fw={600}>{labelCategory(snapshot.categories, c.category)}</Text>
          <Text>
            {money(c.spentMinor)} /{" "}
            {c.conflict
              ? t("Resolve budget conflict in settings", "请到设置处理预算冲突")
              : c.limitMinor === null
                ? m("noLimit")
                : money(c.limitMinor)}
            {c.limitMinor !== null &&
              BigInt(c.spentMinor) > BigInt(c.limitMinor) &&
              " · " + m("budgetOver")}
          </Text>
        </Group>
      ))}
      <Divider mt="md" />
      <Title id="finance-trend" order={2}>
        {t("Six-month overview", "近六个月概览")}
      </Title>
      <Text size="sm">
        {t(
          "Month-end assets include receivables. Transfers affect account flows only.",
          "月末资产包含应收款。内部转账只影响账户流水。",
        )}
      </Text>
      <SegmentedControl
        fullWidth
        value={view}
        onChange={setView}
        data={[
          { value: "balance", label: t("Month-end", "月末资产") },
          { value: "flow", label: t("Monthly flows", "月内收支") },
        ]}
      />
      {view === "balance" && months.some((row) => row.missingRates.length > 0) && (
        <Button id="trend-accounts" variant="light" onClick={() => navigate("/settings/funds")}>
          {t("Review account rates", "查看账户估值")}
        </Button>
      )}
      {!!snapshot.conflictCount && (
        <Text role="status">
          {t(
            "Some records are unresolved. Totals may be incomplete.",
            "部分记录待处理，汇总可能不完整。",
          )}
        </Text>
      )}
      {[...months].reverse().map((row) => (
        <Stack key={row.month} gap={4} data-finance-month={row.month}>
          <Divider />
          <Group justify="space-between">
            <Text fw={600}>{formatMonth(locale, row.month)}</Text>
            {view === "balance" && (
              <Text fw={600}>{t("Net worth", "净资产")} {money(row.netMinor)}</Text>
            )}
          </Group>
          {view === "balance" ? (
            <>
              <Text size="sm">
                {t("Assets", "资产")} {money(row.assetsMinor)} · {t("Debt", "负债")} {money(row.liabilitiesMinor)}
              </Text>
              <Text size="sm">{t("Including receivables", "其中应收")} {money(row.receivableMinor)}</Text>
              {row.missingRates.length > 0 && (
                <Text size="sm">{t("Excluded from net worth without a rate", "缺少汇率，未计入净资产")} · {row.missingRates.join("、")}</Text>
              )}
            </>
          ) : (
            <>
              <Text>{t("Income", "收入")} {money(row.incomeMinor)} · {t("Spending", "支出")} {money(row.expenseMinor)}</Text>
              <Text size="sm">{t("Inflow", "账户流入")} {money(row.inflowMinor)} · {t("Outflow", "账户流出")} {money(row.outflowMinor)}</Text>
            </>
          )}
        </Stack>
      ))}
    </Stack>
  );
}
