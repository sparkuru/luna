import { useEffect, useMemo, useRef, useState } from "react";
import {
  decimalToMinorUnits,
  isLocalDate,
  parseMinorUnits,
  type Transaction,
} from "../../shared/domain";
import type { CategoryDefinition } from "../../shared/category-catalog";
import type { AppLocale } from "../../shared/settings";
import { formatDate, formatMonth, t, type MessageKey } from "../i18n";
import { useApp } from "../data/local";
import { labelCategory } from "../category-display";
import {
  MAX_LEDGER_QUERY_LENGTH,
  queryLedger,
  type LedgerQueryInput,
  type LedgerQueryMode,
  type LedgerQueryRecord,
  type LedgerQueryResult,
} from "../../shared/ledger-query";
type RegexSearchState = {
  key: string;
  result: LedgerQueryResult | null;
  error: string;
  status: FilterEvaluationStatus;
};

type FilterEvaluationStatus = "ready" | "working" | "invalid" | "failed";

type FilterEvaluation = {
  status: FilterEvaluationStatus;
  result: LedgerQueryResult | null;
  error: string;
};

type QueryInputState = {
  input: LedgerQueryInput | null;
  error: string;
  field?: "date" | "amount" | "query";
};

type FilterCategoryGroup = "expense" | "income" | "other";

type FilterCategoryOption = {
  id: string;
  label: string;
  group: FilterCategoryGroup;
  position: number;
};

type Message = (
  key: MessageKey,
  params?: Readonly<Record<string, string | number>>,
) => string;

type SearchWorkerResponse = {
  id: number;
  result?: LedgerQueryResult;
  error?: { code: string };
};

function errorCode(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code: unknown }).code;
    if (typeof code === "string") return code;
  }
  return error instanceof Error
    ? (/LUNA_ERROR:([a-z-]+)/.exec(error.message)?.[1] ?? "")
    : "";
}

function filterErrorMessage(
  cause: unknown,
  message: Message,
  fallback: (error: unknown) => string,
): string {
  switch (errorCode(cause)) {
    case "invalid-date":
      return message("filterDateInvalid");
    case "ledger-query-date-range":
      return message("filterDateRangeInvalid");
    case "invalid-amount":
      return message("filterAmountInvalid");
    case "ledger-query-amount-range":
      return message("filterAmountRangeInvalid");
    case "ledger-query-invalid":
      return message("filterInvalid");
    case "ledger-query-regex-invalid":
      return message("regexInvalid");
    case "ledger-query-timeout":
      return message("regexTimeout");
    case "ledger-query-worker-unavailable":
      return message("regexUnavailable");
    default:
      return fallback(cause);
  }
}

function filterCategoryLabel(
  categories: readonly CategoryDefinition[] | undefined,
  id: string,
): string {
  const definition = categories?.find((category) => category.id === id);
  return definition?.deletedAt === null ? labelCategory(categories, id) : id;
}

function filterCategoryGroup(
  category: CategoryDefinition | undefined,
): FilterCategoryGroup {
  if (category?.deletedAt === null && category.type === "expense")
    return "expense";
  if (category?.deletedAt === null && category.type === "income")
    return "income";
  return "other";
}

export function filterCategoryGroupLabel(
  group: FilterCategoryGroup,
  message: Message,
): string {
  switch (group) {
    case "expense":
      return message("filterCategoryExpense");
    case "income":
      return message("filterCategoryIncome");
    case "other":
      return message("filterCategoryOther");
  }
}

function filterDateLabel(locale: AppLocale, value: string): string {
  return isLocalDate(value) ? formatDate(locale, value) : value;
}

type FilterType = LedgerQueryInput["type"];
export function useLedgerFilters(
  type: FilterType,
  changeType: (type: FilterType) => void,
) {
  const { snapshot, month, locale, errorMessage, message: m } = useApp();
  const workspace = snapshot.workspace!;
  const setType = changeType;
  const [query, setQuery] = useState("");
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [minimum, setMinimum] = useState("");
  const [maximum, setMaximum] = useState("");
  const [queryMode, setQueryMode] = useState<LedgerQueryMode>("text");
  const [regexSearch, setRegexSearch] = useState<RegexSearchState>({
    key: "",
    result: null,
    error: "",
    status: "ready",
  });
  const searchWorker = useRef<Worker | null>(null);
  const searchRequest = useRef(0);
  const lastReadyMonth = useRef(month);
  const lastReadyResult = useRef<LedgerQueryResult | null>(null);
  const selectedMonthStart = `${month}-01`;
  const selectedMonthEnd = monthEnd(month);
  const monthResult = useMemo(
    () =>
      queryLedger(snapshot.transactions, {
        dateFrom: selectedMonthStart,
        dateTo: selectedMonthEnd,
        type: "all",
        categories: [],
        query: "",
        mode: "text",
      }),
    [selectedMonthEnd, selectedMonthStart, snapshot.transactions],
  );
  const stableResult =
    lastReadyMonth.current === month && lastReadyResult.current !== null
      ? lastReadyResult.current
      : monthResult;
  const categoryOptions = useMemo<FilterCategoryOption[]>(() => {
    const monthTransactionIds = new Set(monthResult.transactionIds);
    const ids = new Set(
      snapshot.transactions
        .filter(
          (transaction) =>
            transaction.deletedAt === null &&
            monthTransactionIds.has(transaction.id),
        )
        .flatMap((transaction) =>
          transaction.splits.map((split) => split.category),
        ),
    );
    for (const id of selectedCategories) ids.add(id);
    const definitions = new Map(
      (snapshot.categories ?? []).map((categoryDefinition) => [
        categoryDefinition.id,
        categoryDefinition,
      ]),
    );
    const groupOrder: Record<FilterCategoryGroup, number> = {
      expense: 0,
      income: 1,
      other: 2,
    };
    return [...ids]
      .filter((id) => id.length > 0)
      .map((id) => {
        const definition = definitions.get(id);
        return {
          id,
          label: filterCategoryLabel(snapshot.categories, id),
          group: filterCategoryGroup(definition),
          position: definition?.position ?? Number.MAX_SAFE_INTEGER,
        };
      })
      .filter(
        (option) =>
          type === "all" ||
          option.group === type ||
          (option.group === "other" && selectedCategories.includes(option.id)),
      )
      .sort(
        (left, right) =>
          groupOrder[left.group] - groupOrder[right.group] ||
          left.position - right.position ||
          left.label.localeCompare(right.label, locale) ||
          left.id.localeCompare(right.id),
      );
  }, [
    locale,
    monthResult,
    selectedCategories,
    snapshot.categories,
    snapshot.transactions,
    type,
  ]);
  const queryInputState = useMemo((): QueryInputState => {
    const dateError = (value: string): QueryInputState | null => {
      if (!isLocalDate(value)) {
        return {
          input: null,
          error: t(locale, "filterDateInvalid"),
          field: "date",
        };
      }
      if (value < selectedMonthStart || value > selectedMonthEnd) {
        return {
          input: null,
          error: t(locale, "filterDateOutsideMonth", {
            month: formatMonth(locale, month),
          }),
          field: "date",
        };
      }
      return null;
    };
    if (dateFrom) {
      const errorState = dateError(dateFrom);
      if (errorState !== null) return errorState;
    }
    if (dateTo) {
      const errorState = dateError(dateTo);
      if (errorState !== null) return errorState;
    }
    if (dateFrom && dateTo && dateFrom > dateTo) {
      return {
        input: null,
        error: t(locale, "filterDateRangeInvalid"),
        field: "date",
      };
    }
    if (query.length > MAX_LEDGER_QUERY_LENGTH) {
      return {
        input: null,
        error: t(locale, "filterInvalid"),
        field: "query",
      };
    }
    try {
      const minimumMinor = minimum.trim()
        ? decimalToMinorUnits(minimum, workspace.precision)
        : "";
      const maximumMinor = maximum.trim()
        ? decimalToMinorUnits(maximum, workspace.precision)
        : "";
      if (
        minimumMinor &&
        maximumMinor &&
        parseMinorUnits(minimumMinor) > parseMinorUnits(maximumMinor)
      ) {
        return {
          input: null,
          error: t(locale, "filterAmountRangeInvalid"),
          field: "amount",
        };
      }
      return {
        input: {
          dateFrom: dateFrom || selectedMonthStart,
          dateTo: dateTo || selectedMonthEnd,
          type,
          categories: selectedCategories,
          minimumMinor,
          maximumMinor,
          query,
          mode: queryMode,
        },
        error: "",
      };
    } catch (cause) {
      return {
        input: null,
        error: filterErrorMessage(
          cause,
          (key, params) => t(locale, key, params),
          errorMessage,
        ),
        field: "amount",
      };
    }
  }, [
    dateFrom,
    dateTo,
    errorMessage,
    locale,
    maximum,
    minimum,
    month,
    query,
    queryMode,
    selectedCategories,
    selectedMonthEnd,
    selectedMonthStart,
    type,
    workspace.precision,
  ]);
  const queryKey = useMemo(
    () =>
      queryInputState.input === null
        ? ""
        : JSON.stringify(queryInputState.input),
    [queryInputState.input],
  );
  const regexQueryActive = queryMode === "regex" && query.trim().length > 0;
  const localQueryState = useMemo<FilterEvaluation>(() => {
    if (queryInputState.input === null) {
      return {
        status: "invalid",
        result: null,
        error: queryInputState.error,
      };
    }
    if (regexQueryActive) {
      return { status: "working", result: null, error: "" };
    }
    try {
      return {
        status: "ready",
        result: queryLedger(snapshot.transactions, queryInputState.input),
        error: "",
      };
    } catch (cause) {
      return {
        status: "invalid",
        result: null,
        error: filterErrorMessage(
          cause,
          (key, params) => t(locale, key, params),
          errorMessage,
        ),
      };
    }
  }, [
    errorMessage,
    locale,
    queryInputState.error,
    queryInputState.input,
    regexQueryActive,
    snapshot.transactions,
  ]);
  useEffect(() => {
    searchWorker.current?.terminate();
    searchWorker.current = null;
    const requestId = ++searchRequest.current;
    const input = queryInputState.input;
    const shouldUseWorker = regexQueryActive && input !== null;
    if (!shouldUseWorker || input === null) {
      setRegexSearch({
        key: queryKey,
        result: null,
        error: queryInputState.error,
        status: input === null ? "invalid" : "ready",
      });
      return;
    }
    setRegexSearch({
      key: queryKey,
      result: null,
      error: "",
      status: "working",
    });
    let worker: Worker | null = null;
    let timeoutId: number | undefined;
    const timer = window.setTimeout(() => {
      try {
        worker = new Worker(new URL("../search.worker.ts", import.meta.url), {
          type: "module",
        });
      } catch {
        setRegexSearch({
          key: queryKey,
          result: null,
          error: filterErrorMessage(
            new Error("LUNA_ERROR:ledger-query-worker-unavailable"),
            (key, params) => t(locale, key, params),
            errorMessage,
          ),
          status: "failed",
        });
        return;
      }
      searchWorker.current = worker;
      const safeTransactions: LedgerQueryRecord[] = snapshot.transactions.map(
        ({
          id,
          type,
          amountMinor,
          date,
          splits,
          merchant,
          paymentMethod,
          notes,
          deletedAt,
        }) => ({
          id,
          type,
          amountMinor,
          date,
          splits,
          merchant,
          paymentMethod,
          notes,
          deletedAt,
        }),
      );
      const finish = (next: RegexSearchState) => {
        if (requestId !== searchRequest.current) return;
        worker?.terminate();
        if (searchWorker.current === worker) searchWorker.current = null;
        setRegexSearch(next);
      };
      timeoutId = window.setTimeout(() => {
        finish({
          key: queryKey,
          result: null,
          error: filterErrorMessage(
            new Error("LUNA_ERROR:ledger-query-timeout"),
            (key, params) => t(locale, key, params),
            errorMessage,
          ),
          status: "failed",
        });
      }, 5000);
      worker.onmessage = (event: MessageEvent<SearchWorkerResponse>) => {
        if (event.data.id !== requestId) return;
        if (timeoutId !== undefined) window.clearTimeout(timeoutId);
        if (event.data.error) {
          const cause = new Error(`LUNA_ERROR:${event.data.error.code}`);
          finish({
            key: queryKey,
            result: null,
            error: filterErrorMessage(
              cause,
              (key, params) => t(locale, key, params),
              errorMessage,
            ),
            status:
              event.data.error.code === "ledger-query-regex-invalid"
                ? "invalid"
                : "failed",
          });
        } else {
          finish({
            key: queryKey,
            result: event.data.result ?? null,
            error: "",
            status: "ready",
          });
        }
      };
      worker.onerror = () => {
        if (timeoutId !== undefined) window.clearTimeout(timeoutId);
        finish({
          key: queryKey,
          result: null,
          error: filterErrorMessage(
            new Error("LUNA_ERROR:ledger-query-worker-unavailable"),
            (key, params) => t(locale, key, params),
            errorMessage,
          ),
          status: "failed",
        });
      };
      worker.postMessage({
        id: requestId,
        transactions: safeTransactions,
        input,
      });
    }, 150);
    return () => {
      window.clearTimeout(timer);
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      worker?.terminate();
      if (searchWorker.current === worker) searchWorker.current = null;
    };
  }, [
    errorMessage,
    locale,
    queryInputState.error,
    queryInputState.input,
    queryKey,
    regexQueryActive,
    snapshot.transactions,
  ]);
  const filterEvaluation = useMemo<FilterEvaluation>(() => {
    if (queryInputState.input === null) {
      return {
        status: "invalid",
        result: stableResult,
        error: queryInputState.error,
      };
    }
    if (!regexQueryActive) {
      if (
        localQueryState.status === "ready" &&
        localQueryState.result !== null
      ) {
        return localQueryState;
      }
      return {
        status: localQueryState.status,
        result: stableResult,
        error: localQueryState.error,
      };
    }
    if (regexSearch.key !== queryKey || regexSearch.status === "working") {
      return { status: "working", result: stableResult, error: "" };
    }
    if (regexSearch.result !== null && regexSearch.status === "ready") {
      return {
        status: "ready",
        result: regexSearch.result,
        error: "",
      };
    }
    return {
      status: regexSearch.status,
      result: stableResult,
      error: regexSearch.error,
    };
  }, [
    localQueryState,
    queryInputState.error,
    queryInputState.input,
    queryKey,
    regexQueryActive,
    regexSearch,
    stableResult,
  ]);
  useEffect(() => {
    if (lastReadyMonth.current !== month) {
      lastReadyMonth.current = month;
      lastReadyResult.current =
        filterEvaluation.status === "ready" && filterEvaluation.result !== null
          ? filterEvaluation.result
          : monthResult;
      return;
    }
    if (
      filterEvaluation.status === "ready" &&
      filterEvaluation.result !== null
    ) {
      lastReadyResult.current = filterEvaluation.result;
    }
  }, [filterEvaluation, month, monthResult]);
  const filtered = useMemo(() => {
    const ids = new Set(filterEvaluation.result?.transactionIds ?? []);
    return snapshot.transactions.filter((transaction) =>
      ids.has(transaction.id),
    );
  }, [filterEvaluation.result, snapshot.transactions]);
  const transactionGroups = useMemo(() => {
    const groups: { date: string; transactions: Transaction[] }[] = [];
    const byDate = new Map<
      string,
      { date: string; transactions: Transaction[] }
    >();
    const ordered = [...filtered].sort(
      (left, right) =>
        right.date.localeCompare(left.date) || left.id.localeCompare(right.id),
    );
    for (const transaction of ordered) {
      let group = byDate.get(transaction.date);
      if (group === undefined) {
        group = { date: transaction.date, transactions: [] };
        byDate.set(transaction.date, group);
        groups.push(group);
      }
      group.transactions.push(transaction);
    }
    return groups;
  }, [filtered]);
  const monthTransactionCount = monthResult.count;
  const expenseCount = queryLedger(snapshot.transactions, {
    dateFrom: selectedMonthStart,
    dateTo: selectedMonthEnd,
    type: "expense",
    categories: [],
    query: "",
    mode: "text",
  }).count;
  const filterChips: { id: string; label: string; remove(): void }[] = [
    ...(type === "all"
      ? []
      : [
          {
            id: "type",
            label: `${m("type")}: ${m(type === "income" ? "income" : "spending")}`,
            remove: () => setType("all"),
          },
        ]),
    ...selectedCategories.map((value) => ({
      id: `category-${value}`,
      label: `${m("category")}: ${filterCategoryLabel(snapshot.categories, value)}`,
      remove: () =>
        setSelectedCategories((current) =>
          current.filter((item) => item !== value),
        ),
    })),
    ...(query.trim()
      ? [
          {
            id: "query",
            label: `${m("searchLabel")}: ${query.trim()}`,
            remove: () => setQuery(""),
          },
        ]
      : []),
    ...(dateFrom
      ? [
          {
            id: "date-from",
            label: `${m("startDate")}: ${filterDateLabel(locale, dateFrom)}`,
            remove: () => setDateFrom(""),
          },
        ]
      : []),
    ...(dateTo
      ? [
          {
            id: "date-to",
            label: `${m("endDate")}: ${filterDateLabel(locale, dateTo)}`,
            remove: () => setDateTo(""),
          },
        ]
      : []),
    ...(minimum.trim()
      ? [
          {
            id: "minimum",
            label: `${m("minimumAmount")}: ≥ ${minimum.trim()}`,
            remove: () => setMinimum(""),
          },
        ]
      : []),
    ...(maximum.trim()
      ? [
          {
            id: "maximum",
            label: `${m("maximumAmount")}: ≤ ${maximum.trim()}`,
            remove: () => setMaximum(""),
          },
        ]
      : []),
  ];
  const activeFilterCount = [
    type !== "all",
    selectedCategories.length > 0,
    query.trim().length > 0,
    dateFrom.length > 0,
    dateTo.length > 0,
    minimum.trim().length > 0,
    maximum.trim().length > 0,
  ].filter(Boolean).length;
  const hasActiveQuery = activeFilterCount > 0;
  const showEmptyMonth = monthTransactionCount === 0 && !hasActiveQuery;
  return {
    filterEvaluation,
    filtered,
    transactionGroups,
    monthTransactionCount,
    expenseCount,
    filterChips,
    activeFilterCount,
    hasActiveQuery,
    showEmptyMonth,
    fields: {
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
    },
  };
}

function monthEnd(month: string): string {
  const [yearText, monthText] = month.split("-");
  const year = Number(yearText);
  const monthNumber = Number(monthText);
  const day = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return `${month}-${day.toString().padStart(2, "0")}`;
}
