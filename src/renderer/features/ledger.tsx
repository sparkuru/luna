import { TransactionDate } from "./transaction-date";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Images,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import {
  nextMonth,
  previousMonth,
  type Transaction,
} from "../../shared/domain";
import type { AppLocale } from "../../shared/settings";
import { formatDate, formatMoney, formatMonth, type MessageKey } from "../i18n";
import { useApp, useLocalWrite } from "../data/local";
import {
  ActionIcon,
  Button,
  Checkbox,
  Drawer,
  Fieldset,
  Modal,
  NativeSelect,
  Paper,
  Stack,
  TextInput,
  Group,
  Text,
  Collapse,
  Popover,
  Title,
} from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { Field } from "../components/form";
import { useLedgerImages } from "./ledger-images";
import { useLedgerFilters, filterCategoryGroupLabel } from "./ledger-filters";
import styles from "./ledger.module.css";
import { getClientSurface } from "../client-surface";
import { labelCategories, labelCategory } from "../category-display";
import { NativePeriodInput, WebMonthPicker } from "../components/month-picker";
import type { Entry } from "./entry";

type TransactionDetailState = {
  transaction: Transaction;
  returnFocus: string;
};

type Message = (
  key: MessageKey,
  params?: Readonly<Record<string, string | number>>,
) => string;
type LedgerHomeProps = {
  entryOpen?: boolean;
  openEntry(entry: Entry): void;
  changeMonth(month: string): void;
  type: "all" | "income" | "expense";
  changeType(type: "all" | "income" | "expense"): void;
  visibility: boolean[];
  web?: boolean;
  toggle(index: number): void;
};

type LedgerMonthLoadingProps = {
  month: string;
  locale: AppLocale;
  message: Message;
  changeMonth(month: string): void;
  onRetry(): void;
  error: string;
};

type LedgerRouteProps = LedgerHomeProps & {
  month: string;
  locale: AppLocale;
  message: Message;
  onRetry(): void;
  error: string;
  loading: boolean;
};

function MonthControls({
  month,
  locale,
  message: m,
  changeMonth,
  web,
}: {
  month: string;
  locale: AppLocale;
  message: (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ) => string;
  changeMonth(month: string): void;
  web: boolean;
}) {
  if (web)
    return (
      <WebMonthPicker
        month={month}
        locale={locale}
        message={m}
        changeMonth={changeMonth}
      />
    );
  return (
    <div
      className="month-controls month-navigator"
      aria-label={m("monthNavigation")}
    >
      <Button
        id="previous-month"
        type="button"
        variant="outline"
        aria-label={m("previousMonth")}
        onClick={() => changeMonth(previousMonth(month))}
      >
        <ChevronLeft className="month-control-icon" aria-hidden="true" />
        <span className="month-control-label">{m("previousMonth")}</span>
      </Button>
      <label className="visually-hidden" htmlFor="month-picker">
        {m("selectedMonth")}
      </label>
      {getClientSurface() === "mobile" ? (
        <NativePeriodInput
          id="month-picker"
          type="month"
          aria-label={m("selectedMonth")}
          value={month}
          displayValue={formatMonth(locale, month)}
          onChange={(event) => {
            if (event.currentTarget.value)
              changeMonth(event.currentTarget.value);
          }}
        />
      ) : (
        <TextInput
          id="month-picker"
          type="month"
          aria-label={m("selectedMonth")}
          value={month}
          onChange={(event) => {
            if (event.currentTarget.value)
              changeMonth(event.currentTarget.value);
          }}
        />
      )}
      <Button
        id="next-month"
        type="button"
        variant="outline"
        aria-label={m("nextMonth")}
        onClick={() => changeMonth(nextMonth(month))}
      >
        <span className="month-control-label">{m("nextMonth")}</span>
        <ChevronRight className="month-control-icon" aria-hidden="true" />
      </Button>
    </div>
  );
}

export function LedgerMonthLoading({
  month,
  locale,
  message: m,
  changeMonth,
  onRetry,
  error,
}: LedgerMonthLoadingProps) {
  const web = getClientSurface() === "web";
  const summaryPlaceholders: readonly {
    key: string;
    label: MessageKey;
    className: string;
  }[] = [
    { key: "income", label: "income", className: "income" },
    { key: "spending", label: "spending", className: "expense" },
    { key: "netFlow", label: "netFlow", className: "net" },
  ];
  return (
    <>
      <section
        className="page-heading dashboard-hero month-loading-hero"
        data-ledger-state="loading"
        aria-labelledby="page-title"
        aria-busy={error === ""}
      >
        <div className="page-heading-copy">
          <h1 id="page-title">{m("dashboardTitle")}</h1>
        </div>
        <div className="page-heading-actions">
          {!web && (
            <div
              className="entry-actions"
              role="group"
              aria-label={m("quickEntryType")}
            >
              <Button
                id="record-expense"
                className="entry-button expense"
                type="button"
                disabled
              >
                {m("recordExpense")}
              </Button>
              <Button
                id="record-income"
                className="entry-button income"
                type="button"
                disabled
              >
                {m("recordIncome")}
              </Button>
            </div>
          )}
          <MonthControls
            month={month}
            locale={locale}
            message={m}
            changeMonth={changeMonth}
            web={web}
          />
          {web && (
            <Button
              id="primary-record"
              fz="md"
              type="button"
              leftSection={<Plus size={21} aria-hidden="true" />}
              fullWidth
              disabled
              aria-describedby="month-loading-status"
            >
              <span>{m("addTransaction")}</span>
            </Button>
          )}
        </div>
      </section>
      <section
        id="summary-grid"
        className="summary-grid month-loading-summary"
        aria-label={m("monthlySummary")}
        aria-busy={error === ""}
      >
        {summaryPlaceholders.map((summary) => (
          <article
            key={summary.key}
            className={`summary-card ${summary.className} month-loading-summary-card`}
          >
            <div className="summary-card-heading">
              <span className="eyebrow">{m(summary.label)}</span>
            </div>
            <span
              className="metric month-loading-placeholder month-loading-metric"
              aria-hidden="true"
            />
            <span className="subtext">
              <span
                className="month-loading-placeholder month-loading-subtext"
                aria-hidden="true"
              />
            </span>
          </article>
        ))}
      </section>
      <section
        className="panel transactions-panel month-loading-transactions"
        aria-labelledby="transactions-title"
        aria-busy={error === ""}
      >
        <div className="section-heading">
          <div>
            <h2 id="transactions-title" tabIndex={-1}>
              {m(
                getClientSurface() === "mobile"
                  ? "mobileLedgerTitle"
                  : "recentLedger",
              )}
            </h2>
          </div>
          <p id="transaction-count" className="month-loading-count">
            <span id="month-loading-status" role="status">
              {error || m("loadingMonth")}
            </span>
          </p>
        </div>
        <div
          className="filter-disclosure month-loading-filter"
          aria-hidden="true"
        >
          <div className="filter-disclosure-trigger">
            <span className="filter-disclosure-icon" aria-hidden="true">
              <SlidersHorizontal size={17} strokeWidth={2} />
            </span>
            <span className="filter-disclosure-label">
              {m("filterTransactions")}
            </span>
            <span className="filter-disclosure-meta">{m("filterHint")}</span>
          </div>
        </div>
        {error ? (
          <div
            id="month-loading-error"
            className="month-loading-error"
            role="alert"
          >
            <p>{error}</p>
            <Button type="button" variant="outline" onClick={onRetry}>
              <RefreshCw size={17} aria-hidden="true" />
              {m("tryAgain")}
            </Button>
          </div>
        ) : (
          <div
            id="transaction-list-region"
            className="month-loading-list"
            aria-hidden="true"
          >
            <ul className="transaction-list">
              <li className="transaction-day-group">
                <div className="transaction-day-heading">
                  <span className="month-loading-placeholder month-loading-day" />
                  <span className="month-loading-placeholder month-loading-day-count" />
                </div>
                <ul className="transaction-day-list">
                  {["first", "second"].map((key) => (
                    <li className="transaction-item" key={key}>
                      <div className="transaction-main-button">
                        <div className="transaction-topline">
                          <span className="month-loading-placeholder month-loading-title" />
                          <span
                            className="transaction-inline-meta"
                            aria-hidden="true"
                          >
                            <span className="month-loading-placeholder month-loading-tag" />
                            <span className="month-loading-placeholder month-loading-amount" />
                          </span>
                        </div>
                        <div className="transaction-bottomline">
                          <span className="month-loading-placeholder month-loading-category" />
                          <span className="month-loading-placeholder month-loading-secondary" />
                        </div>
                      </div>
                      <div className="transaction-actions">
                        <div className="transaction-meta">
                          <span className="month-loading-placeholder month-loading-tag" />
                          <span className="month-loading-placeholder month-loading-amount" />
                        </div>
                        <span className="month-loading-placeholder month-loading-action" />
                      </div>
                    </li>
                  ))}
                </ul>
              </li>
            </ul>
          </div>
        )}
      </section>
    </>
  );
}

export function LedgerRoute({
  loading,
  month,
  locale,
  message,
  onRetry,
  error,
  ...homeProps
}: LedgerRouteProps) {
  const monthFocusTarget = useRef<string | null>(null);
  useEffect(() => {
    const rememberFocus = (event: FocusEvent) => {
      const target = event.target;
      monthFocusTarget.current =
        target instanceof HTMLElement &&
        target.closest(".dashboard-hero .month-controls")
          ? target.id || "month-picker"
          : null;
    };
    document.addEventListener("focusin", rememberFocus);
    return () => document.removeEventListener("focusin", rememberFocus);
  }, []);
  useLayoutEffect(() => {
    // Loading swaps the home subtree; return focus only if its removal lost it.
    if (document.activeElement !== document.body || !monthFocusTarget.current)
      return;
    const target = document.getElementById(monthFocusTarget.current);
    if (target?.closest(".dashboard-hero .month-controls"))
      target.focus({ preventScroll: true });
  }, [loading, month]);

  if (loading)
    return (
      <LedgerMonthLoading
        month={month}
        locale={locale}
        message={message}
        changeMonth={homeProps.changeMonth}
        onRetry={onRetry}
        error={error}
      />
    );
  return <LedgerHome {...homeProps} />;
}

export function LedgerHome({
  entryOpen = false,
  openEntry,
  changeMonth,
  type,
  changeType,
  visibility,
  web = false,
  toggle,
}: LedgerHomeProps) {
  const app = useApp();
  const { snapshot, month, locale, message: m, announce, errorMessage } = app;
  const mobile = getClientSurface() === "mobile";
  const [filterOpen, setFilterOpen] = useState(false);
  const workspace = snapshot.workspace!;
  const summary = snapshot.summary!;
  const [error, setError] = useState("");
  const [transactionDetail, setTransactionDetail] =
    useState<TransactionDetailState | null>(null);
  const dayLabel = web
    ? new Intl.DateTimeFormat(locale, {
        weekday: "short",
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      })
    : null;
  const narrow = useMediaQuery("(max-width: 767px)") && web && !mobile;
  const compactActions = useMediaQuery("(max-width: 520px)");
  const sideBySide = useMediaQuery("(min-width: 1280px)") && web;
  const { imageViewer, openImageViewer, closeImageViewer } = useLedgerImages();
  const {
    filterEvaluation,
    filtered,
    transactionGroups,
    monthTransactionCount,
    expenseCount,
    filterChips,
    activeFilterCount,
    hasActiveQuery,
    showEmptyMonth,
    fields,
  } = useLedgerFilters(type, changeType);
  const [advanced, setAdvanced] = useState(false);
  const [focusDetailImages, setFocusDetailImages] = useState(false);
  const detailCloseFocus = useRef<string | null>(null);
  const mutation = useLocalWrite();
  const money = (v: string) =>
    formatMoney(locale, v, workspace.currency, workspace.precision);
  const detailTransaction =
    transactionDetail === null
      ? null
      : (snapshot.transactions.find(
          (transaction) => transaction.id === transactionDetail.transaction.id,
        ) ?? transactionDetail.transaction);

  useLayoutEffect(() => {
    if (transactionDetail) {
      if (sideBySide)
        document
          .getElementById("close-transaction-detail")
          ?.focus({ preventScroll: true });
      return;
    }
    const id = detailCloseFocus.current;
    detailCloseFocus.current = null;
    if (id)
      (
        document.getElementById(id) ??
        document.getElementById("transactions-title")
      )?.focus({ preventScroll: true });
  }, [transactionDetail, sideBySide]);
  useEffect(() => {
    if (!sideBySide || !transactionDetail || imageViewer || entryOpen) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented)
        closeTransactionDetail();
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [sideBySide, transactionDetail, imageViewer, entryOpen]);
  function openTransactionDetail(transaction: Transaction) {
    setFocusDetailImages(false);
    detailCloseFocus.current = null;
    setTransactionDetail({
      transaction,
      returnFocus: `transaction-details-${transaction.id}`,
    });
  }
  function closeTransactionDetail(fallback = "transactions-title") {
    const returnFocus = transactionDetail?.returnFocus ?? fallback;
    detailCloseFocus.current = returnFocus;
    setTransactionDetail(null);
  }
  useEffect(() => {
    if (entryOpen) return;
    if (
      imageViewer === null &&
      transactionDetail === null &&
      !((mobile || narrow) && filterOpen)
    )
      return;
    const back = (event: Event) => {
      if (event.defaultPrevented) return;
      event.preventDefault();
      if (imageViewer !== null) closeImageViewer();
      else if (transactionDetail !== null) closeTransactionDetail();
      else setFilterOpen(false);
    };
    // The shell defers to visible feature dialogs; one layer consumes BACK.
    window.addEventListener("luna:navigate-back", back, true);
    return () => window.removeEventListener("luna:navigate-back", back, true);
  }, [imageViewer, transactionDetail, filterOpen, mobile, narrow, entryOpen]);
  function editTransactionFromDetail(transaction: Transaction) {
    setTransactionDetail(null);
    queueMicrotask(() =>
      openEntry({
        type: transaction.type,
        transaction,
        returnFocus: `transaction-details-${transaction.id}`,
      }),
    );
  }
  function linkedClaim(tx: Transaction) {
    if (!tx.financeHeadId) return undefined;
    return snapshot.finance?.claims.find(claim =>
      (claim.originId === tx.id && claim.settlementIds.length > 0) || claim.settlementIds.includes(tx.id));
  }
  function multiAccount(tx: Transaction) {
    return !!tx.financeHeadId && snapshot.finance?.entries.some(entry =>
      entry.id === tx.id && entry.movements.length > 1);
  }
  function canEditEntry(tx: Transaction) {
    if (linkedClaim(tx)) return false;
    if (!tx.financeHeadId) return true;
    const record = snapshot.finance?.entries.find(item => item.id === tx.id && item.headId === tx.financeHeadId);
    return !record?.fx && record?.movements.length === 1 && !record.attachments.length &&
      snapshot.finance?.accounts.some(account => !account.archived && account.id === record.movements[0]?.accountId);
  }
  const detail = detailTransaction && (
    <Stack id="transaction-detail-dialog">
      <header className={styles.detailHeader}>
        <div>
          {!mobile && <span className="kicker">{m("recentLedger")}</span>}
          {sideBySide && (
            <Title order={3} id="transaction-detail-title">
              {m("transactionDetails")}
            </Title>
          )}
          <Text id="transaction-detail-description">
            {transactionTitle(detailTransaction, snapshot.categories)}
          </Text>
        </div>
        <Button
          id="close-transaction-detail"
          type="button"
          variant="outline"
          onClick={() => closeTransactionDetail()}
        >
          {m("closeMenu")}
        </Button>
      </header>
      <dl
        className={sideBySide ? styles.detailList : "transaction-detail-grid"}
      >
        <div>
          <dt>{m("amount")}</dt>
          <dd className={`transaction-detail-amount ${detailTransaction.type}`}>
            {money(detailTransaction.amountMinor)}
          </dd>
        </div>
        <div>
          <dt>{m("date")}</dt>
          <dd>{formatDate(locale, detailTransaction.date)}</dd>
        </div>
        <div className="full">
          <dt>{m("category")}</dt>
          <dd>
            {detailTransaction.splits
              .map(
                (split) =>
                  `${labelCategory(snapshot.categories, split.category)} · ${money(split.amountMinor)}`,
              )
              .join(" / ")}
          </dd>
        </div>
        {detailTransaction.merchant && (
          <div>
            <dt>{m("merchant")}</dt>
            <dd>{detailTransaction.merchant}</dd>
          </div>
        )}
        {detailTransaction.financeHeadId && (
          <div>
            <dt>{locale === "zh-CN" ? "资金账户" : "Funding account"}</dt>
            <dd>{snapshot.finance?.entries.find(item => item.id === detailTransaction.id)?.movements
              .map(move => snapshot.finance?.accounts.find(account => account.id === move.accountId)?.name)
              .filter(Boolean).join(" · ")}</dd>
          </div>
        )}
        {multiAccount(detailTransaction) && (
          <div>
            <dt>{locale === "zh-CN" ? "整笔流水" : "Full transaction"}</dt>
            <dd>{locale === "zh-CN" ? "这里只显示计入收支的部分。请到账户流水查看或删除整笔交易。" :
              "Only the income or expense portion is shown here. View or delete the whole transaction in account history."}</dd>
          </div>
        )}
        {linkedClaim(detailTransaction) && (
          <div>
            <dt>{locale === "zh-CN" ? "关联核销" : "Linked settlement"}</dt>
            <dd>{locale === "zh-CN" ? "请先到账本设置中的账户流水撤销核销。" :
              "Undo the settlement in ledger settings before changing the original record."}</dd>
          </div>
        )}
        {detailTransaction.paymentMethod && (
          <div>
            <dt>{m("paymentMethod")}</dt>
            <dd>{detailTransaction.paymentMethod}</dd>
          </div>
        )}
        {(!mobile || detailTransaction.notes) && (
          <div id="transaction-detail-notes" className="full">
            <dt>{m("notes")}</dt>
            <dd className="transaction-detail-notes">
              {detailTransaction.notes || m("emptyValue")}
            </dd>
          </div>
        )}
      </dl>
      {detailTransaction.attachments &&
        detailTransaction.attachments.length > 0 && (
          <div className="transaction-detail-attachments">
            <Button
              id="transaction-detail-images"
              data-autofocus={focusDetailImages || undefined}
              type="button"
              variant="outline"
              aria-label={m("viewImages", {
                count: detailTransaction.attachments.length,
              })}
              onClick={() => {
                // The parent Mantine trap reactivates after the image modal closes.
                setFocusDetailImages(true);
                void openImageViewer(
                  detailTransaction.id,
                  transactionTitle(detailTransaction, snapshot.categories),
                  [...detailTransaction.attachments!],
                  0,
                  "transaction-detail-images",
                );
              }}
            >
              <Images size={18} aria-hidden="true" />
              {m("viewImages", { count: detailTransaction.attachments.length })}
            </Button>
          </div>
        )}
      <div className="transaction-detail-actions">
        <Button
          id="transaction-detail-edit"
          disabled={!canEditEntry(detailTransaction)}
          type="button"
          variant="outline"
          onClick={() => editTransactionFromDetail(detailTransaction)}
        >
          <Pencil size={18} aria-hidden="true" />
          {m("edit")}
        </Button>
        <Button
          id="transaction-detail-delete"
          type="button"
          variant="subtle"
          color="red"
          px="xs"
          disabled={mutation.isPending || !!linkedClaim(detailTransaction) || !!multiAccount(detailTransaction)}
          onClick={() => void remove(detailTransaction)}
        >
          <Trash2 size={18} aria-hidden="true" />
          {m("delete")}
        </Button>
      </div>
    </Stack>
  );
  const filterForm = (
    <LedgerFilterForm
      fields={fields}
      active={hasActiveQuery}
      type={type}
      setType={changeType}
      advanced={advanced}
      setAdvanced={setAdvanced}
      filterEvaluation={filterEvaluation}
    />
  );
  const filterFeedback = (
    <>
      {filterChips.length > 0 && (
        <div
          id="filter-chips"
          className="filter-chips"
          aria-label={m("filterTransactions")}
        >
          {filterChips.map((chip) => (
            <Button
              key={chip.id}
              type="button"
              className="filter-chip"
              rightSection={<span aria-hidden="true">×</span>}
              variant="light"
              size="sm"
              mih={44}
              maw="100%"
              onClick={chip.remove}
              aria-label={`${m("clearFilters")}: ${chip.label}`}
            >
              <span>{chip.label}</span>
            </Button>
          ))}
        </div>
      )}
      {filterEvaluation.status === "working" && (
        <p id="filter-search-status" className="helper" role="status">
          {m("filterWorking")} {m("filterResultsNotUpdated")}
        </p>
      )}
      <p
        id="filter-error"
        className="form-alert"
        role="alert"
        hidden={!error && !filterEvaluation.error}
      >
        {error || filterEvaluation.error}
      </p>
      {filterEvaluation.status !== "ready" && filterEvaluation.error && (
        <p className="helper filter-error-help">{m("filterErrorHelp")}</p>
      )}
      {hasActiveQuery &&
        filterEvaluation.status === "ready" &&
        filterEvaluation.result && (
          <p id="filter-result-summary" className="filter-result-summary">
            {m("shownCount", {
              shown: filterEvaluation.result.count,
              total: monthTransactionCount,
            })}{" "}
            {" · "}
            {m("categoryTotals", {
              spending: money(filterEvaluation.result.totalExpenseMinor),
              income: money(filterEvaluation.result.totalIncomeMinor),
            })}
          </p>
        )}
    </>
  );
  const start = (type: "income" | "expense", id: string) =>
    openEntry({ type, returnFocus: id });
  const summaries: {
    key: string;
    id: string;
    label: MessageKey;
    value: string;
    show: MessageKey;
    hide: MessageKey;
    foot: string;
    className: string;
  }[] = [
    {
      key: "income",
      id: "income",
      label: "income",
      value: summary.totalIncomeMinor,
      show: "showIncomeAmount",
      hide: "hideIncomeAmount",
      foot: m("recordedThisMonth"),
      className: "income",
    },
    {
      key: "spending",
      id: "expense",
      label: "spending",
      value: summary.totalExpenseMinor,
      show: "showSpendingAmount",
      hide: "hideSpendingAmount",
      foot: m("expenseCount", {
        count: expenseCount,
      }),
      className: "expense",
    },
    {
      key: "netFlow",
      id: "net",
      label: "netFlow",
      value: summary.netFlowMinor,
      show: "showNetFlowAmount",
      hide: "hideNetFlowAmount",
      foot: m("incomeMinusSpending"),
      className: "net",
    },
  ];
  async function remove(tx: Transaction) {
    if (!window.confirm(m("deleteConfirm"))) return;
    setError("");
    try {
      const fresh = await mutation.mutateAsync({
        write: () => tx.financeHeadId
          ? window.lunaLedger.saveFinance({ kind: "delete", id: tx.id, headId: tx.financeHeadId })
          : window.lunaLedger.deleteTransaction(tx.id, tx.revision),
        saved: () => {},
      });
      if (fresh) {
        announce(m("transactionDeleted"));
        if (transactionDetail?.transaction.id === tx.id)
          closeTransactionDetail();
      }
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  return (
    <>
      <section
        className="page-heading dashboard-hero"
        aria-labelledby="page-title"
      >
        <div className="page-heading-copy">
          <h1 id="page-title">{m("dashboardTitle")}</h1>
          {!web && getClientSurface() !== "mobile" && (
            <p>
              <span id="workspace-name-label">{workspace.name}</span>
            </p>
          )}
        </div>
        <div className="page-heading-actions">
          {!web && (
            <div
              className="entry-actions"
              role="group"
              aria-label={m("quickEntryType")}
            >
              {(["expense", "income"] as const).map((type) => (
                <Button
                  key={type}
                  id={`record-${type}`}
                  className={`entry-button ${type}`}
                  onClick={() => start(type, `record-${type}`)}
                >
                  {m(type === "expense" ? "recordExpense" : "recordIncome")}
                </Button>
              ))}
            </div>
          )}
          <MonthControls
            month={month}
            locale={locale}
            message={m}
            changeMonth={changeMonth}
            web={web}
          />
          {web && (
            <Button
              id="primary-record"
              fz="md"
              type="button"
              leftSection={<Plus size={21} aria-hidden="true" />}
              fullWidth
              onClick={() =>
                openEntry({ type: "expense", returnFocus: "primary-record" })
              }
            >
              <span>{m("addTransaction")}</span>
            </Button>
          )}
        </div>
      </section>
      <p
        id="ledger-conflict-notice"
        className="global-alert"
        role="status"
        hidden={!snapshot.conflictCount}
      >
        {snapshot.conflictCount
          ? m("ledgerConflictNotice", { count: snapshot.conflictCount })
          : ""}
      </p>
      <section
        id="summary-grid"
        className={`summary-grid ${visibility.every((v) => !v) ? "is-collapsed" : ""}`}
        data-summary-state={
          visibility.every((v) => !v) ? "collapsed" : "expanded"
        }
        aria-label={m("monthlySummary")}
      >
        {summaries.map((s, i) => (
          <article
            key={s.key}
            className={`summary-card ${s.className}${visibility[i] ? "" : " is-collapsed"}`}
          >
            <div className="summary-card-heading">
              <span className="eyebrow">{m(s.label)}</span>
              <ActionIcon
                size={48}
                id={`toggle-${s.id}-amounts`}
                variant="subtle"
                className="summary-visibility-toggle"
                data-summary-visibility-toggle={s.key}
                aria-label={m(visibility[i] ? s.hide : s.show)}
                aria-pressed={!!visibility[i]}
                onClick={() => toggle(i)}
              >
                <Eye className="eye-icon" size={19} aria-hidden="true" />
              </ActionIcon>
            </div>
            <strong
              id={`${s.id}-total`}
              className="metric sensitive-money"
              aria-label={visibility[i] ? undefined : m("hiddenAmount")}
            >
              {visibility[i] ? money(s.value) : "••••"}
            </strong>
            <span
              className="subtext"
              id={s.id === "expense" ? "expense-count" : undefined}
            >
              {s.foot}
            </span>
          </article>
        ))}
      </section>
      <div className={styles.workspace} data-split={!!(sideBySide && detail)}>
        <section
          className="panel transactions-panel"
          aria-labelledby="transactions-title"
        >
          <div className={mobile ? "section-heading" : styles.header}>
            <div>
              <h2
                className={mobile ? undefined : styles.heading}
                id="transactions-title"
                tabIndex={-1}
              >
                {m(
                  getClientSurface() === "mobile"
                    ? "mobileLedgerTitle"
                    : "recentLedger",
                )}
              </h2>
            </div>
            {!mobile && (
              <div
                id="filter-details"
                data-filter-state={hasActiveQuery ? "active" : "idle"}
              >
                <Button
                  id="filter-details-trigger"
                  type="button"
                  variant={hasActiveQuery ? "light" : "subtle"}
                  size="md"
                  mih={44}
                  px="xs"
                  aria-expanded={filterOpen}
                  aria-haspopup={narrow ? "dialog" : undefined}
                  onClick={() => setFilterOpen(!filterOpen)}
                  leftSection={
                    <SlidersHorizontal size={17} aria-hidden="true" />
                  }
                >
                  {m(narrow ? "filterShort" : "filterTransactions")}
                  {hasActiveQuery && (
                    <Text
                      component="span"
                      size="sm"
                      ml="xs"
                      className="filter-disclosure-meta"
                    >
                      <span aria-hidden="true">{activeFilterCount}</span>
                      <span className="visually-hidden">
                        {m(
                          activeFilterCount === 1
                            ? "filterActiveSingular"
                            : "filterActiveCount",
                          { count: activeFilterCount },
                        )}
                      </span>
                    </Text>
                  )}
                </Button>
              </div>
            )}
            <p
              className={mobile ? undefined : "visually-hidden"}
              id="transaction-count"
              role="status"
            >
              {filterEvaluation.status === "ready"
                ? m("shownCount", {
                    shown: filtered.length,
                    total: monthTransactionCount,
                  })
                : m("filterResultsNotUpdated")}
            </p>
          </div>
          {mobile ? (
            <>
              <Button
                id="filter-details"
                type="button"
                variant="outline"
                className="mobile-filter-trigger"
                justify="flex-start"
                leftSection={<SlidersHorizontal size={18} aria-hidden="true" />}
                rightSection={hasActiveQuery ? <span>{activeFilterCount}</span> : null}
                aria-haspopup="dialog"
                aria-expanded={filterOpen}
                aria-controls="filter-dialog"
                onClick={() => setFilterOpen(true)}
              >
                {m("filterTransactions")}
              </Button>
              <Modal
                opened={filterOpen}
                onClose={() => setFilterOpen(false)}
                title={m("filterTransactions")}
                closeButtonProps={{
                  id: "close-filter",
                  "aria-label": m("closeMenu"),
                }}
                transitionProps={{ duration: 0 }}
              >
                <Stack id="filter-dialog">
                  {filterForm}
                  <p
                    id="mobile-filter-error"
                    className="form-alert"
                    role="alert"
                  >
                    {error || filterEvaluation.error}
                  </p>
                  <div className="mobile-filter-footer">
                    <Button
                      type="button"
                      disabled={filterEvaluation.status !== "ready"}
                      onClick={() => setFilterOpen(false)}
                    >
                      {m("showFilterResults", { count: filtered.length })}
                    </Button>
                  </div>
                </Stack>
              </Modal>
            </>
          ) : narrow ? (
            <Drawer
              position="bottom"
              size="85dvh"
              opened={filterOpen}
              onClose={() => setFilterOpen(false)}
              title={m("filterTransactions")}
              closeButtonProps={{
                id: "close-filter",
                "aria-label": m("closeMenu"),
              }}
              transitionProps={{ duration: 0 }}
            >
              <div id="filter-dialog">
                {filterForm}
                {filterFeedback}
                <div className={styles.apply}>
                  <Button
                    id="apply-filters"
                    fullWidth
                    disabled={filterEvaluation.status !== "ready"}
                    onClick={() => setFilterOpen(false)}
                  >
                    {m("showFilterResults", { count: filtered.length })}
                  </Button>
                </div>
              </div>
            </Drawer>
          ) : (
            <Collapse in={filterOpen} transitionDuration={0}>
              {filterForm}
            </Collapse>
          )}
          {!(narrow && filterOpen) && filterFeedback}
          <div
            id="transaction-list-region"
            data-filter-evaluation={filterEvaluation.status}
          >
            {filterEvaluation.status !== "ready" && filtered.length === 0 ? (
              <div className="empty-state filter-stable-state">
                <h3>{m("filterResultsNotUpdated")}</h3>
                <p>{m("filterErrorHelp")}</p>
              </div>
            ) : filtered.length === 0 && showEmptyMonth ? (
              <div className="empty-state">
                <h3 id="empty-month-state">
                  {m("emptyMonth", { month: formatMonth(locale, month) })}
                </h3>
              </div>
            ) : filtered.length === 0 ? (
              <div className="empty-state">
                <h3>{m("noFilterMatches")}</h3>
                <p>{m("noFilterMatchesHelp")}</p>
              </div>
            ) : (
              <ul className="transaction-list">
                {transactionGroups.map((group) => (
                  <li className="transaction-day-group" key={group.date}>
                    <div className="transaction-day-heading">
                      <h3 aria-label={formatDate(locale, group.date)}>
                        <time dateTime={group.date}>
                          {dayLabel
                            ? dayLabel.format(new Date(group.date))
                            : formatDate(locale, group.date)}
                        </time>
                      </h3>
                      <span>
                        {m("dayRecordCount", {
                          count: group.transactions.length,
                        })}
                      </span>
                    </div>
                    <ul className={`transaction-day-list ${styles.rows}`}>
                      {group.transactions.map((tx) => {
                        const title = transactionTitle(tx, snapshot.categories);
                        const categories = labelCategories(
                          snapshot.categories,
                          tx.splits.map((s) => s.category),
                        );
                        const category = categories === title ? "" : categories;
                        const secondary = [
                          ...new Set(
                            [tx.paymentMethod, tx.notes].filter(
                              (value) =>
                                value && value !== title && value !== category,
                            ),
                          ),
                        ].join(" · ");
                        return (
                          <li className={`transaction-item ${styles.row}`} key={tx.id}>
                            <Button
                              id={`transaction-details-${tx.id}`}
                              type="button"
                              variant="transparent"
                              color="dark"
                              fullWidth
                              h="auto"
                              px={0}
                              justify="start"
                              styles={{ label: { width: "100%" } }}
                              mih={56}
                              className="transaction-main-button"
                              aria-label={`${m("transactionDetails")}: ${title} · ${money(tx.amountMinor)} · ${formatDate(locale, tx.date)}`}
                              onClick={() => openTransactionDetail(tx)}
                            >
                              <span className={styles.rowText}>
                                <span className="transaction-topline">
                                  <strong>{title}</strong>
                                  <span
                                    className={`transaction-inline-meta ${styles.inlineMeta}`}
                                    aria-hidden="true"
                                  >
                                    <span className={`tag ${tx.type}`}>
                                      {m(
                                        tx.type === "income"
                                          ? "income"
                                          : "spending",
                                      )}
                                    </span>
                                    <span
                                      className={`transaction-amount ${tx.type}`}
                                    >
                                      {money(tx.amountMinor)}
                                    </span>
                                  </span>
                                </span>
                                {(category || secondary) && (
                                  <span className="transaction-bottomline">
                                    {category && <span>{category}</span>}
                                    <span className="transaction-secondary-text">
                                      {secondary}
                                    </span>
                                  </span>
                                )}
                              </span>
                            </Button>
                            <div className={`transaction-actions ${styles.actions}`}>
                              <div className={`transaction-meta ${styles.meta}`}>
                                <span className={`tag ${tx.type}`}>
                                  {m(
                                    tx.type === "income"
                                      ? "income"
                                      : "spending",
                                  )}
                                </span>
                                <span
                                  className={`transaction-amount ${tx.type}`}
                                >
                                  {money(tx.amountMinor)}
                                </span>
                              </div>
                              <LedgerActions
                                compact={!!compactActions}
                                suspended={entryOpen || !!imageViewer}
                              >
                                {tx.attachments &&
                                  tx.attachments.length > 0 && (
                                    <Button
                                      id={`view-images-${tx.id}`}
                                      type="button"
                                      variant="subtle"
                                      px="xs"
                                      aria-label={m("viewImages", {
                                        count: tx.attachments.length,
                                      })}
                                      onClick={() => {
                                        const first = tx.attachments?.[0];
                                        if (first !== undefined)
                                          void openImageViewer(
                                            tx.id,
                                            title,
                                            [...(tx.attachments ?? [])],
                                            0,
                                            `view-images-${tx.id}`,
                                          );
                                      }}
                                    >
                                      <Images size={18} aria-hidden="true" />
                                      <span>{tx.attachments.length}</span>
                                    </Button>
                                  )}
                                <Button
                                  id={`edit-transaction-${tx.id}`}
                                  disabled={!canEditEntry(tx)}
                                  variant="subtle"
                                  px="xs"
                                  aria-label={m("editRecordLabel", {
                                    name: title,
                                  })}
                                  onClick={() =>
                                    openEntry({
                                      type: tx.type,
                                      transaction: tx,
                                      returnFocus: `edit-transaction-${tx.id}`,
                                    })
                                  }
                                >
                                  <Pencil size={18} aria-hidden="true" />
                                  <span className="transaction-action-label">
                                    {m("edit")}
                                  </span>
                                </Button>
                                <Button
                                  variant="subtle"
                                  color="red"
                                  px="xs"
                                  disabled={mutation.isPending || !!linkedClaim(tx) || !!multiAccount(tx)}
                                  aria-label={m("deleteRecordLabel", {
                                    name: title,
                                  })}
                                  onClick={() => void remove(tx)}
                                >
                                  <Trash2 size={18} aria-hidden="true" />
                                  <span className="transaction-action-label">
                                    {m("delete")}
                                  </span>
                                </Button>
                              </LedgerActions>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
        {sideBySide ? (
          detail && (
            <Paper
              component="aside"
              withBorder
              p="md"
              className={styles.detail!}
            >
              {detail}
            </Paper>
          )
        ) : (
          <Modal
            opened={!!transactionDetail}
            onClose={() => closeTransactionDetail()}
            returnFocus={false}
            withCloseButton={false}
            title={m("transactionDetails")}
            transitionProps={{ duration: 0 }}
            trapFocus={!imageViewer}
            closeOnClickOutside={!imageViewer}
            closeOnEscape={!imageViewer}
          >
            {detail}
          </Modal>
        )}
      </div>
      <Modal
        opened={!!imageViewer}
        onClose={closeImageViewer}
        title={m("transactionImagesTitle")}
        closeButtonProps={{ "aria-label": m("closeImage") }}
        size="xl"
        transitionProps={{ duration: 0 }}
        returnFocus={false}
      >
        {imageViewer && (
          <Stack id="transaction-image-dialog">
            <Text>{imageViewer.title}</Text>
            <div className="transaction-image-viewer" aria-live="polite">
              {imageViewer.loading ? (
                <p className="helper">{m("imageLoading")}</p>
              ) : imageViewer.error ? (
                <div className="empty-state">
                  <p>{m("imageUnavailable")}</p>
                  <p className="form-alert" role="alert">
                    {imageViewer.error}
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      void openImageViewer(
                        imageViewer.transactionId,
                        imageViewer.title,
                        imageViewer.attachments,
                        imageViewer.index,
                        imageViewer.returnFocus,
                      )
                    }
                  >
                    <RefreshCw size={17} aria-hidden="true" />
                    {m("retryImage")}
                  </Button>
                </div>
              ) : imageViewer.url ? (
                <img
                  src={imageViewer.url}
                  alt={`${imageViewer.title} · ${m("attachments")}`}
                  width={imageViewer.metadata.width}
                  height={imageViewer.metadata.height}
                />
              ) : null}
            </div>
            {imageViewer.attachments.length > 1 && (
              <div
                className="transaction-image-tabs"
                role="group"
                aria-label={m("attachments")}
              >
                {imageViewer.attachments.map((attachment, index) => (
                  <Button
                    key={attachment.id}
                    type="button"
                    variant={index === imageViewer.index ? "filled" : "outline"}
                    aria-current={
                      index === imageViewer.index ? "true" : undefined
                    }
                    aria-label={`${m("attachments")} ${index + 1}`}
                    onClick={() =>
                      void openImageViewer(
                        imageViewer.transactionId,
                        imageViewer.title,
                        imageViewer.attachments,
                        index,
                        imageViewer.returnFocus,
                      )
                    }
                  >
                    {index + 1}
                  </Button>
                ))}
              </div>
            )}
          </Stack>
        )}
      </Modal>
    </>
  );
}

function transactionTitle(
  transaction: Transaction,
  categories?: readonly import("../../shared/category-catalog").CategoryDefinition[],
): string {
  return (
    transaction.merchant.trim() ||
    transaction.notes.trim() ||
    labelCategories(
      categories,
      transaction.splits.map((split) => split.category),
      ", ",
    )
  );
}

function LedgerFilterForm({
  active,
  fields,
  type,
  setType,
  advanced,
  setAdvanced,
  filterEvaluation,
}: {
  active: boolean;
  fields: ReturnType<typeof useLedgerFilters>["fields"];
  type: LedgerHomeProps["type"];
  setType: LedgerHomeProps["changeType"];
  advanced: boolean;
  setAdvanced(value: boolean): void;
  filterEvaluation: ReturnType<typeof useLedgerFilters>["filterEvaluation"];
}) {
  const { message: m, month, locale } = useApp();
  const web = getClientSurface() === "web";
  const mobile = getClientSurface() === "mobile";
  const {
    query,
    setQuery,
    selectedCategories,
    setSelectedCategories,
    dateFrom,
    setDateFrom,
    dateTo,
    setDateTo,
    minimum,
    setMinimum,
    maximum,
    setMaximum,
    queryMode,
    setQueryMode,
    queryInputState,
    regexQueryActive,
    selectedMonthStart,
    selectedMonthEnd,
    categoryOptions,
  } = fields;
  // Mantine derives aria-invalid from error and applies the input slot last.
  const errorAssociation = {
    input: {
      "aria-describedby": mobile ? "mobile-filter-error" : "filter-error",
    },
  };
  return (
    <form
      id="filter-form"
      className={styles.form}
      aria-label={m("filterTransactions")}
      onSubmit={(e) => e.preventDefault()}
      onReset={(event) => {
        event.preventDefault();
        setType("all");
        setQuery("");
        setSelectedCategories([]);
        setDateFrom("");
        setDateTo("");
        setMinimum("");
        setMaximum("");
        setQueryMode("text");
      }}
    >
      {web && (
        <Text size="sm" c="dimmed">
          <time dateTime={month}>{formatMonth(locale, month)}</time>
        </Text>
      )}
      <TextInput
        size="md"
        classNames={{ input: styles.input! }}
        label={m("searchLabel")}
        className="filter-search-field"
        id="filter-query"
        name="query"
        attributes={errorAssociation}
        error={
          queryInputState.field === "query" ||
          (regexQueryActive && filterEvaluation.status === "invalid")
        }
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        rightSectionWidth={52}
        rightSection={
          <ActionIcon
            id="filter-regex"
            size={44}
            type="button"
            variant={queryMode === "regex" ? "filled" : "subtle"}
            aria-label={m(
              queryMode === "regex"
                ? "disableRegexSearch"
                : "enableRegexSearch",
            )}
            aria-pressed={queryMode === "regex"}
            onClick={() =>
              setQueryMode((mode) => (mode === "regex" ? "text" : "regex"))
            }
          >
            <span aria-hidden="true" className="filter-regex-mark">
              .*
            </span>
            <span className="visually-hidden">{m("searchModeRegex")}</span>
          </ActionIcon>
        }
      />
      <NativeSelect
        size="md"
        classNames={{ input: styles.input! }}
        label={m("type")}
        className="filter-type-field"
        id="filter-type"
        name="type"
        value={type}
        onChange={(e) => setType(e.target.value as typeof type)}
      >
        <option value="all">{m("allTransactions")}</option>
        <option value="income">{m("income")}</option>
        <option value="expense">{m("spending")}</option>
      </NativeSelect>
      {categoryOptions.length > 0 ? (
        <Fieldset
          variant="unstyled"
          legend={m("categoryMultiSelect")}
          className="filter-category-options full"
        >
          <div id="filter-category-options" className={styles.groups}>
            {(["expense", "income", "other"] as const).map((group) => {
              const options = categoryOptions.filter(
                (option) => option.group === group,
              );
              if (options.length === 0) return null;
              const headingId = `filter-category-group-${group}`;
              return (
                <div
                  key={group}
                  className="filter-category-group"
                  role="group"
                  aria-labelledby={headingId}
                >
                  <h3 id={headingId} className="filter-category-group-title">
                    {filterCategoryGroupLabel(group, m)}
                  </h3>
                  <div className={styles.options}>
                    {options.map((option) => (
                      <Checkbox
                        key={option.id}
                        label={option.label}
                        className="filter-category-option"
                        maw="100%"
                        size="md"
                        mih={44}
                        value={option.id}
                        checked={selectedCategories.includes(option.id)}
                        onChange={(event) => {
                          const checked = event.currentTarget.checked;
                          setSelectedCategories((current) =>
                            checked
                              ? [...current, option.id]
                              : current.filter((item) => item !== option.id),
                          );
                        }}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </Fieldset>
      ) : (
        <p id="filter-category-empty" className="helper filter-category-empty">
          {m("filterCategoryEmpty")}
        </p>
      )}
      <div id="filter-advanced">
        <Button
          variant="default"
          size="md"
          mih={44}
          fullWidth
          id="filter-advanced-trigger"
          aria-expanded={advanced}
          aria-controls="filter-advanced-fields"
          onClick={() => setAdvanced(!advanced)}
        >
          {m("filterAdvanced")}
        </Button>
        <div id="filter-advanced-fields" hidden={!advanced}>
          <div className={styles.bounds}>
            <TransactionDate
              id="filter-date-from"
              label={m("startDate")}
              name="dateFrom"
              min={selectedMonthStart}
              max={selectedMonthEnd}
              feedback={errorAssociation.input["aria-describedby"]}
              error={queryInputState.field === "date"}
              value={dateFrom}
              onChange={setDateFrom}
            />
            <TransactionDate
              id="filter-date-to"
              label={m("endDate")}
              name="dateTo"
              min={selectedMonthStart}
              max={selectedMonthEnd}
              feedback={errorAssociation.input["aria-describedby"]}
              error={queryInputState.field === "date"}
              value={dateTo}
              onChange={setDateTo}
            />
            <Field
              id="filter-minimum"
              label={m("minimumAmount")}
              name="minimum"
              inputMode="decimal"
              attributes={errorAssociation}
              error={queryInputState.field === "amount"}
              value={minimum}
              onChange={(e) => setMinimum(e.target.value)}
            />
            <Field
              id="filter-maximum"
              label={m("maximumAmount")}
              name="maximum"
              inputMode="decimal"
              attributes={errorAssociation}
              error={queryInputState.field === "amount"}
              value={maximum}
              onChange={(e) => setMaximum(e.target.value)}
            />
          </div>
        </div>
      </div>
      <Button
        type="reset"
        size="md"
        mih={44}
        variant="subtle"
        disabled={web && !active && queryMode === "text" && !query && !minimum && !maximum}
      >
        {m("clearFilters")}
      </Button>
    </form>
  );
}

function LedgerActions({
  compact,
  suspended,
  children,
}: {
  compact: boolean;
  suspended: boolean;
  children: React.ReactNode;
}) {
  const { message: m } = useApp();
  const [opened, setOpened] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!opened || suspended || !compact) return;
    const back = (event: Event) => {
      if (event.defaultPrevented) return;
      event.preventDefault();
      setOpened(false);
      trigger.current?.focus({ preventScroll: true });
    };
    window.addEventListener("luna:navigate-back", back, true);
    return () => window.removeEventListener("luna:navigate-back", back, true);
  }, [opened, suspended, compact]);
  const actions = (
    <Group gap={0} wrap="nowrap" className="ledger-actions-menu">
      {children}
    </Group>
  );
  if (!compact) return actions;
  return (
    <Popover
      withinPortal={false}
      keepMounted
      position="bottom-end"
      shadow="md"
      opened={opened}
      onChange={setOpened}
      closeOnClickOutside={!suspended}
      closeOnEscape={!suspended}
    >
      <Popover.Target>
        <ActionIcon
          size={48}
          ref={trigger}
          onClick={() => setOpened(!opened)}
          className={`transaction-actions-trigger ${styles.more}`}
          color={getClientSurface() === "web" ? "gray" : "indigo"}
          variant="subtle"
          aria-label={m("openMenu")}
        >
          <MoreHorizontal size={20} aria-hidden="true" />
        </ActionIcon>
      </Popover.Target>
      <Popover.Dropdown p="xs">{actions}</Popover.Dropdown>
    </Popover>
  );
}
