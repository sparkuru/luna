import { financeReports } from "../../shared/finance-reports";
import { FinanceReports } from "./finance-reports";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  decimalToMinorUnits,
  formatMinorMagnitude,
  parseMinorUnits,
  currentLocalDate,
  nextMonth,
  previousMonth,
} from "../../shared/domain";
import {
  calculateLedgerStatistics,
  type StatisticsPeriod,
} from "../../shared/ledger-statistics";
import { formatDate, formatMonth, formatMoney } from "../i18n";
import {
  useApp,
  useLocalWrite,
  queryClient,
  snapshotOptions,
} from "../data/local";
import {
  ActionIcon,
  Group,
  Text,
  Button,
  NativeSelect,
  Progress,
  TextInput,
} from "@mantine/core";
import styles from "./reports.module.css";
import { WebStatisticsPeriod } from "./statistics-period";
import {
  NativePeriodNavigator,
  WebMonthPicker,
} from "../components/month-picker";
import { labelCategories, labelCategory } from "../category-display";
import { getClientSurface } from "../client-surface";
export function BudgetEditor({
  navigate,
  web = false,
  changeMonth,
}: {
  navigate(to: string): void;
  web?: boolean;
  changeMonth(month: string): void;
}) {
  const app = useApp();
  const { snapshot, month, locale, message: m } = app;
  const mobile = getClientSurface() === "mobile";
  const workspace = snapshot.workspace!;
  const summary = snapshot.summary!;
  const initial =
    summary.budgetMinor === null
      ? ""
      : formatMinorMagnitude(
          summary.budgetMinor,
          workspace.precision,
        ).replaceAll(",", "");
  const [value, setValue] = useState(initial);
  const observed = useRef([...(snapshot.budgetHeadIds ?? [])]);
  const [error, setError] = useState<{ message: string } | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const mutation = useLocalWrite();
  useEffect(() => {
    // Each failed attempt requests focus, even for identical synchronous errors;
    // a failed write must first release the field's pending/disabled state.
    if (error && !mutation.isPending)
      document.getElementById("budget-input")?.focus();
  }, [error, mutation.isPending]);
  const dirty = useRef(false);
  useEffect(() => {
    return () => app.setDirty("budget", false);
  }, []);
  const money = (value: string) =>
    formatMoney(locale, value, workspace.currency, workspace.precision);
  const budget =
    summary.budgetMinor === null ? 0n : parseMinorUnits(summary.budgetMinor);
  const used = parseMinorUnits(summary.budgetUsedMinor);
  const progress =
    budget <= 0n
      ? used > 0n
        ? 100
        : 0
      : Number(((used > budget ? budget : used) * 10000n) / budget) / 100;
  const budgetProgress = summary.budgetMinor !== null && (
    <Progress.Root size="md" mt="xs">
      <Progress.Section
        id="budget-progress"
        value={progress}
        color={used > budget ? "red" : "indigo"}
        withAria={false}
        role="progressbar"
        aria-label={m("budgetUsed")}
        aria-valuenow={progress}
        aria-valuetext={m("budgetPercentUsed", { percent: progress })}
      />
    </Progress.Root>
  );
  async function save() {
    if (mutation.isPending) return;
    setError(null);
    try {
      const amount = value.trim()
        ? decimalToMinorUnits(value, workspace.precision)
        : null;
      const refreshed = await mutation.mutateAsync({
        write: () =>
          window.lunaLedger.setMonthlyBudget(month, amount, [
            ...observed.current,
          ]),
        saved: () => {
          dirty.current = false;
          app.setDirty("budget", false);
          if (mobile) setEditorOpen(false);
        },
      });
      if (refreshed) {
        const fresh = queryClient.getQueryData(
          snapshotOptions(month, app.scope).queryKey,
        );
        observed.current = [...(fresh?.budgetHeadIds ?? [])];
        app.announce(m(amount === null ? "budgetRemoved" : "budgetSaved"));
      }
    } catch (e) {
      setError({ message: app.errorMessage(e) });
    }
  }
  const report = useMemo(() => financeReports(snapshot, month), [snapshot, month]);
  const overview = (
    <>
      <Group justify="space-between">
        {!mobile && summary.budgetRemainingMinor !== null && (
          <Text id="budget-remaining" fw={700} c={parseMinorUnits(summary.budgetRemainingMinor) < 0n ? "red" : "inherit"}>
            {m(parseMinorUnits(summary.budgetRemainingMinor) < 0n ? "budgetOver" : "budgetRemaining")} · {money(absoluteMinor(summary.budgetRemainingMinor).toString())}
          </Text>
        )}
        <Button id="budget-statistics" variant="subtle" onClick={() => navigate("/statistics")}>
          {m("statisticsNav")}
        </Button>
      </Group>
      {report.categories.map((row) => {
        if (row.conflict || row.limitMinor === null) return null;
        const over = BigInt(row.spentMinor) - BigInt(row.limitMinor);
        return over > 0n && (
          <Group key={row.category} justify="space-between" data-over-limit={row.category}>
            <Text fw={600}>{labelCategory(snapshot.categories, row.category)}</Text>
            <Text c="red">{m("budgetOver")} · {money(String(over))}</Text>
          </Group>
        );
      })}
    </>
  );
  return (
    <section
      className="panel budget-panel"
      aria-labelledby="budget-editor-title"
    >
      <div
        className={`section-heading${mobile ? " mobile-period-heading" : ""}`}
      >
        <div>
          {mobile ? (
            <h1 id="budget-editor-title" className="visually-hidden">
              {m("budgetNav")}
            </h1>
          ) : web ? (
            <h1 id="budget-editor-title">{m("monthlyLimit")}</h1>
          ) : (
            <h2 id="budget-editor-title">{m("monthlyLimit")}</h2>
          )}
          <p
            id="budget-month-label"
            className={mobile || web ? "visually-hidden" : "helper"}
          >
            {formatMonth(locale, month)}
          </p>
          {!mobile && (
            <>
              <p
                id="budget-status"
                className={`budget-status ${summary.budgetRemainingMinor !== null && parseMinorUnits(summary.budgetRemainingMinor) < 0n ? "over-budget" : ""}`}
              >
                {summary.budgetMinor === null
                  ? m("budgetNotSet")
                  : m("budgetUsedOf", {
                      used: money(summary.budgetUsedMinor),
                      budget: money(summary.budgetMinor),
                    })}
              </p>
              {budgetProgress}
            </>
          )}
        </div>
        {web && (
          <fieldset
            className="budget-month-control"
            disabled={mutation.isPending}
          >
            <legend className="visually-hidden">{m("monthNavigation")}</legend>
            <WebMonthPicker
              month={month}
              locale={locale}
              message={m}
              changeMonth={changeMonth}
            />
          </fieldset>
        )}
      </div>
      {!mobile && overview}
      {mobile && (
        <>
          <fieldset
            className="budget-month-control"
            disabled={mutation.isPending}
          >
            <legend className="visually-hidden">{m("monthNavigation")}</legend>
            <NativePeriodNavigator
              id="month-picker"
              type="month"
              value={month}
              displayValue={formatMonth(locale, month)}
              label={m("selectedMonth")}
              previousId="previous-month"
              nextId="next-month"
              previousLabel={m("previousMonth")}
              nextLabel={m("nextMonth")}
              onPrevious={() => changeMonth(previousMonth(month))}
              onNext={() => changeMonth(nextMonth(month))}
              onChange={(event) => {
                if (event.currentTarget.value)
                  changeMonth(event.currentTarget.value);
              }}
            />
          </fieldset>
          <div className="mobile-budget-summary">
            <p className="mobile-budget-label">{m("spending")}</p>
            <p className="mobile-budget-amount">
              {money(summary.budgetUsedMinor)}
            </p>
            <p id="budget-status" className="budget-status">
              {summary.budgetMinor === null
                ? m("budgetNotSet")
                : m("budgetUsedOf", {
                    used: money(summary.budgetUsedMinor),
                    budget: money(summary.budgetMinor),
                  })}
            </p>
            {summary.budgetRemainingMinor !== null && (
              <>
                <p
                  className={`mobile-budget-remaining${parseMinorUnits(summary.budgetRemainingMinor) < 0n ? " over-budget" : ""}`}
                >
                  <span>
                    {m(
                      parseMinorUnits(summary.budgetRemainingMinor) < 0n
                        ? "budgetOver"
                        : "budgetRemaining",
                    )}
                  </span>
                  <strong>
                    {money(
                      absoluteMinor(summary.budgetRemainingMinor).toString(),
                    )}
                  </strong>
                </p>
                {budgetProgress}
              </>
            )}
            {overview}
            {!editorOpen && (
              <Button
                id="open-budget-editor"
                type="button"
                disabled={mutation.isPending}
                onClick={() => {
                  // Opening a new edit observes the displayed budget. Refreshes during
                  // that edit must never replace these heads or its financial draft.
                  if (!dirty.current) {
                    setValue(initial);
                    observed.current = [...(snapshot.budgetHeadIds ?? [])];
                  }
                  setEditorOpen(true);
                  requestAnimationFrame(() =>
                    document
                      .getElementById("budget-input")
                      ?.focus({ preventScroll: true }),
                  );
                }}
              >
                {m(summary.budgetMinor === null ? "budgetSet" : "budgetEdit")}
              </Button>
            )}
          </div>
        </>
      )}
      <div
        className={mobile ? "mobile-budget-editor" : styles.limitEditor}
        hidden={mobile && !editorOpen}
      >
        <form
          id="budget-form"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div className="field">
            <label
              htmlFor="budget-input"
            >
              {m("monthlyLimit")}
            </label>
            <TextInput
              id="budget-input"
              name="budget"
              inputMode="decimal"
              value={value}
              disabled={mutation.isPending}
              onChange={(e) => {
                setValue(e.target.value);
                dirty.current = true;
                app.setDirty("budget", true);
              }}
              placeholder={m("noLimit")}
              aria-invalid={!!error}
              aria-describedby="budget-alert budget-help"
            />
          </div>
          <Button id="save-budget" type="submit" loading={mutation.isPending}>
            {m(mutation.isPending ? "saving" : "saveLimit")}
          </Button>
        </form>
        <p className="form-alert" id="budget-alert" role="alert">
          {error?.message}
        </p>
        <span className="helper" id="budget-help">
          {m("removeLimitHelp")}
        </span>
      </div>
      <FinanceReports key={month} report={report} navigate={navigate} />
    </section>
  );
}

type CategoryDrilldownRecord = {
  id: string;
  date: string;
  title: string;
  categories: readonly string[];
  amountMinor: string;
};

function adjacentStatisticsDate(
  anchor: string,
  period: "week" | "year",
  direction: -1 | 1,
): string {
  const date = new Date(`${anchor}T00:00:00.000Z`);
  if (period === "week") {
    date.setUTCDate(date.getUTCDate() + direction * 7);
  } else {
    const month = date.getUTCMonth();
    date.setUTCFullYear(date.getUTCFullYear() + direction);
    // February 29 rolls into March in a non-leap year; keep the same month.
    if (date.getUTCMonth() !== month) date.setUTCDate(0);
  }
  return date.toISOString().slice(0, 10);
}

const choiceLayout = {
  size: "md",
  px: 2,
  h: "auto",
  mih: 48,
  miw: 44,
  flex: "1 1 auto",
  fz: "sm",
  classNames: { label: styles.choiceText! },
} as const;

export function Statistics({
  period,
  anchor,
  type,
  navigate,
  web = false,
  onPeriodChange,
  onAnchorChange,
  onMonthChange,
  onTypeChange,
}: {
  period: StatisticsPeriod;
  anchor: string;
  type: "income" | "expense";
  navigate(to: string): void;
  web?: boolean;
  onPeriodChange(period: StatisticsPeriod): void;
  onAnchorChange(anchor: string): void;
  onMonthChange(month: string): void;
  onTypeChange(type: "income" | "expense"): void;
}) {
  const { snapshot, locale, message: m } = useApp();
  const mobile = getClientSurface() === "mobile";
  const compactTrend = web || mobile;
  const workspace = snapshot.workspace!;
  const [categoryView, setCategoryView] = useState<"bars" | "ring">(() =>
    web ? "ring" : "bars",
  );
  const [selectedBucketKey, setSelectedBucketKey] = useState<string | null>(
    null,
  );
  const [inlineBucket, setInlineBucket] = useState(false);
  const [allRecords, setAllRecords] = useState(false);
  const expandedRow = useRef<HTMLButtonElement>(null);
  const selectBucket = (key: string | null) => {
    setAllRecords(false);
    setInlineBucket(false);
    setSelectedBucketKey(key);
  };
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [categorySort, setCategorySort] = useState<"amount" | "date">("amount");
  const [showAllCategories, setShowAllCategories] = useState(false);
  const [showAllLargestExpenses, setShowAllLargestExpenses] = useState(false);
  useEffect(() => {
    setAllRecords(false);
    setInlineBucket(false);
    setSelectedBucketKey(null);
    setSelectedCategory(null);
    setShowAllLargestExpenses(false);
    setShowAllCategories(false);
  }, [anchor, period, type]);
  const statistics = calculateLedgerStatistics({
    transactions: snapshot.transactions,
    period,
    anchor,
    today: currentLocalDate(),
    type,
  });
  const money = (value: string) =>
    formatMoney(locale, value, workspace.currency, workspace.precision);
  const categoryName = (id: string) => labelCategory(snapshot.categories, id);
  const categoryNames = (ids: readonly string[]) =>
    labelCategories(snapshot.categories, ids);
  const maxBucket = statistics.buckets.reduce(
    (maximum, bucket) =>
      bucket.amountMinor === null
        ? maximum
        : (() => {
            const amount = parseMinorUnits(bucket.amountMinor);
            return amount > maximum ? amount : maximum;
          })(),
    0n,
  );
  const barWidth = (value: string | null): number => {
    if (value === null || maxBucket === 0n) return 0;
    const amount = parseMinorUnits(value);
    return Number((amount * 100n) / maxBucket);
  };
  const categoryTotal = statistics.categories.reduce(
    (total, category) => total + parseMinorUnits(category.amountMinor),
    0n,
  );
  const donutCategories = (() => {
    if (statistics.categories.length <= 5) return statistics.categories;
    const visible = statistics.categories.slice(0, 5);
    const visibleTotal = visible.reduce(
      (total, category) => total + parseMinorUnits(category.amountMinor),
      0n,
    );
    return [
      ...visible,
      {
        category: m("statOther"),
        amountMinor: (categoryTotal - visibleTotal).toString(),
      },
    ];
  })();
  const donutCircumference = 2 * Math.PI * 40;
  const donutSegments = (() => {
    if (categoryTotal === 0n) return [];
    let consumed = 0;
    return donutCategories.map((category, index) => {
      const share =
        Number(
          (parseMinorUnits(category.amountMinor) * 1_000_000n) / categoryTotal,
        ) / 1_000_000;
      const length = donutCircumference * share;
      const segment = { index, length, offset: consumed };
      consumed += length;
      return segment;
    });
  })();
  const selectedBucket =
    statistics.buckets.find((bucket) => bucket.key === selectedBucketKey) ??
    null;
  const selectedBucketIndex = statistics.buckets.findIndex(
    (bucket) => bucket.key === selectedBucketKey,
  );
  const bucketTransactions =
    selectedBucket === null
      ? []
      : snapshot.transactions
          .filter((transaction) =>
            selectedBucket.transactionIds.includes(transaction.id),
          )
          .sort((left, right) =>
            absoluteMinor(right.amountMinor) - absoluteMinor(left.amountMinor) >
            0n
              ? 1
              : absoluteMinor(right.amountMinor) -
                    absoluteMinor(left.amountMinor) <
                  0n
                ? -1
                : right.date.localeCompare(left.date) ||
                  left.id.localeCompare(right.id),
          );
  const categoryRecords = useMemo((): CategoryDrilldownRecord[] => {
    if (selectedCategory === null) return [];
    return snapshot.transactions
      .flatMap((transaction) => {
        if (
          transaction.deletedAt !== null ||
          transaction.type !== type ||
          transaction.date < statistics.start ||
          transaction.date > statistics.end
        )
          return [];
        const amount = transaction.splits
          .filter((split) => split.category === selectedCategory)
          .reduce(
            (total, split) => total + absoluteMinor(split.amountMinor),
            0n,
          );
        if (amount === 0n) return [];
        return [
          {
            id: transaction.id,
            date: transaction.date,
            title:
              transaction.merchant ||
              transaction.notes ||
              categoryNames(transaction.splits.map((split) => split.category)),
            categories: transaction.splits.map((split) =>
              categoryName(split.category),
            ),
            amountMinor: amount.toString(),
          },
        ];
      })
      .sort((left, right) => {
        if (categorySort === "date") {
          return (
            right.date.localeCompare(left.date) ||
            compareMinorDescending(left.amountMinor, right.amountMinor) ||
            left.id.localeCompare(right.id)
          );
        }
        return (
          compareMinorDescending(left.amountMinor, right.amountMinor) ||
          right.date.localeCompare(left.date) ||
          left.id.localeCompare(right.id)
        );
      });
  }, [
    categorySort,
    selectedCategory,
    snapshot.categories,
    snapshot.transactions,
    statistics.end,
    statistics.start,
    type,
  ]);
  const selectedBucketLabel =
    selectedBucket === null
      ? ""
      : period === "year"
        ? formatMonth(locale, selectedBucket.start.slice(0, 7))
        : formatDate(locale, selectedBucket.start);
  const visibleLargestExpenses = showAllLargestExpenses
    ? statistics.largestExpenses
    : statistics.largestExpenses.slice(0, 5);
  const visibleCategories = showAllCategories
    ? statistics.categories
    : statistics.categories.slice(0, 5);
  const shortPeriodDate = useMemo(() => new Intl.DateTimeFormat(locale, {
    month: "short",
    ...(period === "year" ? {} : { day: "numeric" }),
    timeZone: "UTC",
  }), [locale, period]);
  const emptyWebPeriod = web && statistics.categories.length === 0;
  const hasTrend =
    !emptyWebPeriod && (mobile || statistics.buckets.some((bucket) => bucket.amountMinor !== null));
  const [trendOpen, setTrendOpen] = useState(false);
  const [methodOpen, setMethodOpen] = useState(false);
  const showInline = web && trendOpen && inlineBucket;
  useLayoutEffect(() => {
    const row = expandedRow.current;
    if (!row || !showInline) return;
    // Closing an earlier long day can move the newly selected row offscreen.
    const box = row.getBoundingClientRect();
    if (box.top < 0 || box.bottom > window.innerHeight * 0.6)
      row.scrollIntoView({ block: "center" });
  }, [showInline, selectedBucketKey]);
  const bucketDetail = selectedBucket !== null && (
    <section
      id="statistics-bucket-detail"
      className="statistics-bucket-detail"
      aria-labelledby="statistics-bucket-detail-title"
    >
      <h3 id="statistics-bucket-detail-title">
        {m("statBucketDetails")}
      </h3>
      <p>
        {m("statBucketHelp", {
          date: selectedBucketLabel,
          amount:
            selectedBucket.amountMinor === null
              ? m("statFuture")
              : money(selectedBucket.amountMinor),
        })}
      </p>
      {bucketTransactions.length === 0 ? (
        <p className="helper">{m("statNoTransactions")}</p>
      ) : (
        <ul className="statistics-bucket-transactions">
          {bucketTransactions.slice(0, web && allRecords ? undefined : 3).map((transaction) => (
            <li key={transaction.id}>
              <span>
                <strong>
                  {transaction.merchant ||
                    transaction.notes ||
                    categoryNames(
                      transaction.splits.map((split) => split.category),
                    )}
                </strong>
                <span>{formatDate(locale, transaction.date)}</span>
              </span>
              <strong>
                {money(
                  absoluteMinor(transaction.amountMinor).toString(),
                )}
              </strong>
            </li>
          ))}
        </ul>
      )}
      {web && bucketTransactions.length > 3 && (
        <Button
          type="button"
          variant="subtle"
          aria-expanded={allRecords}
          onClick={() => setAllRecords(!allRecords)}
        >
          {allRecords
            ? m("statCollapseRecords")
            : m("statAllRecords", { count: bucketTransactions.length })}
        </Button>
      )}
    </section>
  );
  const changePeriod = (direction: -1 | 1) => {
    if (period === "month") {
      onMonthChange(
        direction === -1
          ? previousMonth(anchor.slice(0, 7))
          : nextMonth(anchor.slice(0, 7)),
      );
    } else {
      onAnchorChange(adjacentStatisticsDate(anchor, period, direction));
    }
  };
  const categoryViewControls = (
    <div
      className={styles.choices}
      role="group"
      aria-label={m("statCategories")}
    >
      {(["bars", "ring"] as const).map((value) => (
        <Button
          {...choiceLayout}
          variant={categoryView === value ? "filled" : "light"}
          key={value}
          id={`statistics-category-view-${value}`}
          type="button"
          aria-pressed={categoryView === value}
          onClick={() => setCategoryView(value)}
        >
          {m(value === "bars" ? "statViewBars" : "statViewRing")}
        </Button>
      ))}
    </div>
  );
  return (
    <section
      className="panel category-panel statistics-page"
      aria-labelledby="category-title"
    >
      <div
        className={`section-heading${mobile ? " mobile-period-heading mobile-statistics-period" : ""}`}
      >
        <div className={web ? "compact-page-title" : undefined}>
          <h1
            id="category-title"
            className={mobile ? "visually-hidden" : undefined}
          >
            {m(mobile ? "statisticsNav" : "categoryBreakdown")}
          </h1>
          {!mobile && !web && <p>{m("splitCountHelp")}</p>}
        </div>
        {mobile ? (
          <NativePeriodNavigator
            id="statistics-anchor"
            type={period === "month" ? "month" : "date"}
            value={period === "month" ? anchor.slice(0, 7) : anchor}
            displayValue={
              period === "month"
                ? formatMonth(locale, anchor.slice(0, 7))
                : formatDate(locale, anchor)
            }
            label={m(
              period === "month"
                ? "selectedMonth"
                : period === "week"
                  ? "statWeekDate"
                  : "statYearDate",
            )}
            previousId="statistics-previous-period"
            nextId="statistics-next-period"
            previousLabel={m(
              period === "month"
                ? "previousMonth"
                : period === "week"
                  ? "previousWeek"
                  : "previousYear",
            )}
            nextLabel={m(
              period === "month"
                ? "nextMonth"
                : period === "week"
                  ? "nextWeek"
                  : "nextYear",
            )}
            onPrevious={() => changePeriod(-1)}
            onNext={() => changePeriod(1)}
            onChange={(event) => {
              if (event.currentTarget.value) {
                if (period === "month")
                  onMonthChange(event.currentTarget.value);
                else onAnchorChange(event.currentTarget.value);
              }
            }}
          />
        ) : web && period === "month" ? (
          <WebMonthPicker
            month={anchor.slice(0, 7)}
            locale={locale}
            message={m}
            changeMonth={onMonthChange}
          />
        ) : web && period !== "month" ? (
          <WebStatisticsPeriod
            key={period}
            period={period}
            anchor={anchor}
            start={statistics.start}
            end={statistics.end}
            move={changePeriod}
            select={onAnchorChange}
          />
        ) : (
          <div className="compact-field">
            <label htmlFor="statistics-anchor">
              {m(
                period === "month"
                  ? "selectedMonth"
                  : period === "week"
                    ? "statWeekDate"
                    : "statYearDate",
              )}
            </label>
            <TextInput
              id="statistics-anchor"
              type="date"
              value={anchor}
              onChange={(event) => {
                if (event.currentTarget.value)
                  onAnchorChange(event.currentTarget.value);
              }}
            />
          </div>
        )}
      </div>
      <Group justify="flex-end">
        <Button id="statistics-budget" variant="subtle" onClick={() => navigate("/budget")}>
          {m("budgetNav")} · {formatMonth(locale, anchor.slice(0, 7))}
        </Button>
      </Group>
      <div className="statistics-toolbar">
        <div
          className={styles.choices}
          role="group"
          aria-label={m("statTrend")}
        >
          {(["week", "month", "year"] as const).map((value) => (
            <Button
              {...choiceLayout}
              variant={period === value ? "filled" : "light"}
              key={value}
              id={`statistics-period-${value}`}
              type="button"
              aria-pressed={period === value}
              onClick={() => onPeriodChange(value)}
            >
              {m(
                value === "week"
                  ? "periodWeek"
                  : value === "month"
                    ? "periodMonth"
                    : "periodYear",
              )}
            </Button>
          ))}
        </div>
        <div className={styles.choices} role="group" aria-label={m("type")}>
          {(["expense", "income"] as const).map((value) => (
            <Button
              {...choiceLayout}
              variant={type === value ? "filled" : "light"}
              key={value}
              id={`statistics-type-${value}`}
              type="button"
              aria-pressed={type === value}
              onClick={() => onTypeChange(value)}
            >
              {m(value === "expense" ? "statExpense" : "statIncome")}
            </Button>
          ))}
        </div>
        {!mobile && !web && categoryViewControls}
      </div>
      <div className="statistics-grid" id="category-breakdown" data-empty={emptyWebPeriod}>
        <article
          className="statistics-card"
          aria-labelledby="statistics-trend-title"
        >
          <h2 id="statistics-trend-title">
            {m(mobile || web ? (type === "income" ? "statIncome" : "statExpense") : "statTrend")}
          </h2>
          <div className={web ? "statistics-summary-line" : undefined}>
            <p className="statistics-total">{money(statistics.totalMinor)}</p>
            {!emptyWebPeriod && (!mobile || statistics.categories.length > 0) && (
              <p className="statistics-average">
                {statistics.averageMinor === null
                  ? m("statNoTransactions")
                  : `${m(period === "year" ? "statAverageMonth" : "statAverage")}${web ? " " : ": "}${money(statistics.averageMinor)}`}
              </p>
            )}
          </div>
          {!mobile && !web && <p className="helper">{m("statAverageHelp")}</p>}
          {!hasTrend ? (
            <p className="empty-state">{m("statNoTransactions")}</p>
          ) : compactTrend ? (
            <>
              {mobile && statistics.categories.length === 0 ? (
                <p className="empty-state">{m("statNoTransactions")}</p>
              ) : (
                <>
                  <div
                    className={`statistics-chart statistics-chart-${period}`}
                    role="group"
                    aria-label={`${m("statTrend")}: ${statistics.buckets
                      .map(
                        (bucket) =>
                          `${period === "year" ? formatMonth(locale, bucket.key) : formatDate(locale, bucket.start)} ${bucket.amountMinor === null ? m("statFuture") : money(bucket.amountMinor)}`,
                      )
                      .join(", ")}`}
                  >
                    {statistics.buckets.map((bucket) => (
                      <ActionIcon
                        w="100%"
                        h="100%"
                        miw={0}
                        mih={0}
                        variant={
                          selectedBucketKey === bucket.key ? "light" : "subtle"
                        }
                        key={bucket.key}
                        type="button"
                        className={`statistics-chart-button${selectedBucketKey === bucket.key ? " is-selected" : ""}`}
                        aria-label={`${period === "year" ? formatMonth(locale, bucket.key) : formatDate(locale, bucket.start)} · ${bucket.amountMinor === null ? m("statFuture") : money(bucket.amountMinor)}`}
                        aria-pressed={selectedBucketKey === bucket.key}
                        onClick={() => selectBucket(bucket.key)}
                      >
                        <svg
                          width="100%"
                          height="100%"
                          viewBox="0 0 1 100"
                          preserveAspectRatio="none"
                          aria-hidden="true"
                        >
                          <rect
                            className="statistics-chart-bar"
                            width="1"
                            y={100 - barWidth(bucket.amountMinor)}
                            height={barWidth(bucket.amountMinor)}
                            fill="currentColor"
                          />
                        </svg>
                      </ActionIcon>
                    ))}
                  </div>
                  <div className="statistics-chart-axis" aria-hidden="true">
                    <span>
                      {web ? shortPeriodDate.format(new Date(statistics.start)) : period === "year"
                        ? formatMonth(
                            locale,
                            statistics.buckets[0]?.key ??
                              statistics.start.slice(0, 7),
                          )
                        : formatDate(locale, statistics.start)}
                    </span>
                    <span>
                      {web ? shortPeriodDate.format(new Date(statistics.end)) : period === "year"
                        ? formatMonth(
                            locale,
                            statistics.buckets.at(-1)?.key ??
                              statistics.end.slice(0, 7),
                          )
                        : formatDate(locale, statistics.end)}
                    </span>
                  </div>
                </>
              )}
              <div className="statistics-bucket-picker">
                <ActionIcon
                  size={48}
                  id="statistics-bucket-previous"
                  variant="outline"
                  aria-label={m("statPreviousBucket")}
                  disabled={selectedBucketIndex <= 0}
                  onClick={() =>
                    selectBucket(
                      statistics.buckets[selectedBucketIndex - 1]!.key,
                    )
                  }
                >
                  <ChevronLeft aria-hidden="true" />
                </ActionIcon>
                <div className="field">
                  <label className={web ? "visually-hidden" : undefined} htmlFor="statistics-bucket-select">
                    {m("statSelectBucket")}
                  </label>
                  <NativeSelect
                    size="lg"
                    id="statistics-bucket-select"
                    value={selectedBucketKey ?? ""}
                    onChange={(event) =>
                      selectBucket(event.target.value || null)
                    }
                  >
                    <option value="">{m(web ? (period === "year" ? "statChooseMonth" : "statChooseDay") : "statSelectBucket")}</option>
                    {statistics.buckets.map((bucket) => (
                      <option key={bucket.key} value={bucket.key}>
                        {web
                          ? shortPeriodDate.format(new Date(bucket.start))
                          : `${period === "year" ? formatMonth(locale, bucket.key) : formatDate(locale, bucket.start)} · ${bucket.amountMinor === null ? m("statFuture") : money(bucket.amountMinor)}`}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
                <ActionIcon
                  size={48}
                  id="statistics-bucket-next"
                  variant="outline"
                  aria-label={m("statNextBucket")}
                  disabled={
                    selectedBucketIndex >= statistics.buckets.length - 1
                  }
                  onClick={() =>
                    selectBucket(
                      statistics.buckets[selectedBucketIndex + 1]!.key,
                    )
                  }
                >
                  <ChevronRight aria-hidden="true" />
                </ActionIcon>
              </div>
              <Button
                id="statistics-trend-toggle"
                variant="subtle"
                fullWidth
                aria-expanded={trendOpen}
                aria-controls="statistics-trend-details"
                onClick={() => {
                  if (showInline) selectBucket(null);
                  setTrendOpen(!trendOpen);
                }}
              >
                {m(web && trendOpen ? "statCollapseDetails" : "statViewDetails")}
              </Button>
            </>
          ) : null}
          {web && !showInline && bucketDetail}
          {hasTrend && (
            <div
              id="statistics-trend-details"
              hidden={compactTrend && !trendOpen}
            >
              <ul
                className={`statistics-bars statistics-bars-${period} ${styles.periods}`}
                aria-label={m("statTrend")}
              >
                {statistics.buckets.map((bucket) => (
                  <li key={bucket.key}>
                    <Button
                      type="button"
                      className="statistics-bar-row"
                      fullWidth
                      h="auto"
                      mih={48}
                      px="xs"
                      py={4}
                      classNames={{ label: styles.bucket! }}
                      variant={
                        selectedBucketKey === bucket.key ? "light" : "subtle"
                      }
                      aria-pressed={selectedBucketKey === bucket.key}
                      aria-label={`${period === "year" ? formatMonth(locale, bucket.key) : formatDate(locale, bucket.start)} · ${bucket.amountMinor === null ? m("statFuture") : money(bucket.amountMinor)}`}
                      ref={
                        showInline && selectedBucketKey === bucket.key
                          ? expandedRow
                          : null
                      }
                      aria-expanded={
                        web ? showInline && selectedBucketKey === bucket.key : undefined
                      }
                      aria-controls={
                        showInline && selectedBucketKey === bucket.key
                          ? "statistics-bucket-detail"
                          : undefined
                      }
                      onClick={() => {
                        if (showInline && selectedBucketKey === bucket.key) {
                          selectBucket(null);
                        } else {
                          setAllRecords(false);
                          setInlineBucket(web);
                          setSelectedBucketKey(bucket.key);
                        }
                      }}
                    >
                      <span className={styles.date} data-period-date="">
                        {period === "year"
                          ? formatMonth(locale, bucket.key)
                          : formatDate(locale, bucket.start)}
                      </span>
                      {(!web ||
                        (bucket.amountMinor !== null && bucket.amountMinor !== "0")) && (
                        <Progress
                          className={`statistics-bar-track ${styles.periodTrack}`}
                          size="sm"
                          value={barWidth(bucket.amountMinor)}
                          aria-hidden="true"
                        />
                      )}
                      <span
                        className={styles.amount}
                        data-period-amount=""
                        data-muted={
                          web && (bucket.amountMinor === null || bucket.amountMinor === "0")
                        }
                      >
                        {bucket.amountMinor === null
                          ? m("statFuture")
                          : money(bucket.amountMinor)}
                      </span>
                    </Button>
                    {showInline && selectedBucketKey === bucket.key && bucketDetail}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {!web && bucketDetail}
          {!mobile && !web && (
            <p className="statistics-legend">
              {formatDate(locale, statistics.start)} –{" "}
              {formatDate(locale, statistics.end)}
            </p>
          )}
        </article>
        <article
          className="statistics-card"
          hidden={emptyWebPeriod}
          aria-labelledby="statistics-categories-title"
        >
          <div className="statistics-card-heading">
            <h2 id="statistics-categories-title">{m("statCategories")}</h2>
            {(mobile || web) && categoryViewControls}
          </div>
          {statistics.categories.length === 0 ? (
            <p className="empty-state">
              {m(mobile ? "statNoTransactions" : "noCategories")}
            </p>
          ) : (
            <>
              {categoryView === "ring" && (
                <div
                  className="statistics-donut"
                  role="img"
                  aria-label={`${m("statCategories")}: ${donutCategories.map((category) => `${categoryName(category.category)} ${money(category.amountMinor)}`).join(", ")}`}
                >
                  <svg
                    viewBox="0 0 100 100"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <circle
                      className="statistics-donut-track"
                      cx="50"
                      cy="50"
                      r="40"
                    />
                    {donutSegments.map((segment) => (
                      <circle
                        key={segment.index}
                        className={`statistics-donut-segment statistics-donut-segment-${segment.index}`}
                        cx="50"
                        cy="50"
                        r="40"
                        strokeDasharray={`${segment.length} ${donutCircumference - segment.length}`}
                        strokeDashoffset={-segment.offset}
                      />
                    ))}
                  </svg>
                  <span>{money(statistics.totalMinor)}</span>
                </div>
              )}
              <ul className="statistics-categories">
                {visibleCategories.map((category) => (
                  <li
                    className="statistics-category-row"
                    key={category.category}
                  >
                    <Button
                      type="button"
                      className="statistics-category-button"
                      fullWidth
                      h="auto"
                      mih={48}
                      px={4}
                      py={4}
                      classNames={{ label: styles.category! }}
                      variant={
                        selectedCategory === category.category
                          ? "light"
                          : "subtle"
                      }
                      aria-pressed={selectedCategory === category.category}
                      onClick={() => setSelectedCategory(category.category)}
                    >
                      <strong>{categoryName(category.category)}</strong>
                      <span className={styles.amount}>
                        {money(category.amountMinor)}
                      </span>
                      {(mobile || web) && categoryView === "bars" && (
                        <Progress
                          className={`statistics-category-track ${styles.track}`}
                          size="sm"
                          value={
                            categoryTotal === 0n
                              ? 0
                              : Number(
                                  (parseMinorUnits(category.amountMinor) *
                                    10000n) /
                                    categoryTotal,
                                ) / 100
                          }
                          aria-hidden="true"
                        />
                      )}
                    </Button>
                  </li>
                ))}
              </ul>
              {statistics.categories.length > 5 && (
                <Button
                  id="statistics-categories-toggle"
                  type="button"
                  variant="outline"
                  aria-expanded={showAllCategories}
                  onClick={() => setShowAllCategories((current) => !current)}
                >
                  {m(showAllCategories ? "statViewTop" : "statViewAll")}
                </Button>
              )}
              {selectedCategory !== null && (
                <section
                  id="statistics-drilldown"
                  className="statistics-drilldown"
                  aria-labelledby="statistics-drilldown-title"
                >
                  <div className="statistics-drilldown-heading">
                    <div>
                      <h3 id="statistics-drilldown-title">
                        {m("statDrilldown")}
                      </h3>
                      <p>
                        {m("statDrilldownHelp", {
                          category: categoryName(selectedCategory),
                        })}
                      </p>
                    </div>
                    <div
                      className={styles.choices}
                      role="group"
                      aria-label={m("statDrilldown")}
                    >
                      <Button
                        {...choiceLayout}
                        variant={categorySort === "amount" ? "filled" : "light"}
                        id="statistics-sort-amount"
                        type="button"
                        aria-pressed={categorySort === "amount"}
                        onClick={() => setCategorySort("amount")}
                      >
                        {m("statSortAmount")}
                      </Button>
                      <Button
                        {...choiceLayout}
                        variant={categorySort === "date" ? "filled" : "light"}
                        id="statistics-sort-date"
                        type="button"
                        aria-pressed={categorySort === "date"}
                        onClick={() => setCategorySort("date")}
                      >
                        {m("statSortDate")}
                      </Button>
                    </div>
                  </div>
                  {categoryRecords.length === 0 ? (
                    <p className="helper">{m("statNoCategoryTransactions")}</p>
                  ) : (
                    <ul className="statistics-drilldown-list">
                      {categoryRecords.map((record) => (
                        <li
                          className="statistics-drilldown-row"
                          key={record.id}
                        >
                          <span>
                            <strong>{record.title}</strong>
                            <span>
                              {formatDate(locale, record.date)} ·{" "}
                              {record.categories.join(" · ")}
                            </span>
                          </span>
                          <span className="statistics-drilldown-amount">
                            <strong>{money(record.amountMinor)}</strong>
                            <span>{m("statCategoryAmount")}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}
            </>
          )}
        </article>
      </div>
      <article
        className="statistics-card statistics-largest-card"
        hidden={web && (type === "income" || statistics.largestExpenses.length === 0)}
        aria-labelledby="statistics-largest-title"
      >
        <div className="statistics-card-heading">
          <h2 id="statistics-largest-title">{m("statLargestExpenses")}</h2>
          {statistics.largestExpenses.length > 5 && (
            <Button
              id="statistics-largest-toggle"
              type="button"
              variant="outline"
              aria-controls="largest-expense-list"
              aria-expanded={showAllLargestExpenses}
              onClick={() => setShowAllLargestExpenses((current) => !current)}
            >
              {m(showAllLargestExpenses ? "statViewTop" : "statViewAll")}
            </Button>
          )}
        </div>
        {statistics.largestExpenses.length === 0 ? (
          <p className="empty-state">{m("statNoTransactions")}</p>
        ) : (
          <ol id="largest-expense-list" className="largest-expense-list">
            {visibleLargestExpenses.map((expense, index) => (
              <li className="largest-expense-row" key={expense.id}>
                <span className="largest-expense-rank">{index + 1}</span>
                <span className="largest-expense-copy">
                  <strong>
                    {expense.merchant ||
                      expense.notes ||
                      expense.categories
                        .map((id) => categoryName(id))
                        .join(" · ")}
                  </strong>
                  <span>
                    {formatDate(locale, expense.date)} ·{" "}
                    {expense.categories
                      .map((id) => categoryName(id))
                      .join(" · ")}
                  </span>
                </span>
                <strong>{money(expense.amountMinor)}</strong>
              </li>
            ))}
          </ol>
        )}
      </article>
      {(mobile || web) && (
        <section className="statistics-method">
          <Button
            variant="subtle"
            fullWidth
            aria-expanded={methodOpen}
            aria-controls="statistics-method-copy"
            onClick={() => setMethodOpen(!methodOpen)}
          >
            {m("statMethod")}
          </Button>
          <div hidden={!methodOpen} id="statistics-method-copy">
            <p className="helper">{m("statAverageHelp")}</p>
            <p className="helper">{m("splitCountHelp")}</p>
          </div>
        </section>
      )}
    </section>
  );
}

function absoluteMinor(value: string): bigint {
  const amount = parseMinorUnits(value);
  return amount < 0n ? -amount : amount;
}

function compareMinorDescending(left: string, right: string): number {
  const difference = parseMinorUnits(right) - parseMinorUnits(left);
  return difference === 0n ? 0 : difference > 0n ? 1 : -1;
}
