import { useReducer, useState } from "react";
import {
  currentLocalDate,
  formatMinorMagnitude,
  formatMinorUnits,
} from "../../shared/domain";
import {
  AmountExpressionError,
  inspectAmountExpression,
  normalizeAmountExpressionInput,
} from "../../shared/amount-expression";
import { useApp } from "../data/local";
import type { Entry } from "./entry";

export function useEntryDraft(entry: Entry) {
  const app = useApp();
  const { message: m } = app;
  const workspace = app.snapshot.workspace!;
  const original = entry.transaction;
  const [initial] = useState(() => ({
    type: original?.type ?? entry.type,
    amount: original
      ? formatMinorMagnitude(
          original.amountMinor,
          workspace.precision,
        ).replaceAll(",", "")
      : "",
    category: original?.splits[0]?.category ?? "",
    splits: original && original.splits.length > 1
      ? original.splits.map(({ category, amountMinor }) => ({
          category,
          amount: formatMinorMagnitude(amountMinor, workspace.precision).replaceAll(",", ""),
        }))
      : [],
    date: original?.date ?? currentLocalDate(),
    merchant: original?.merchant ?? "",
    payment: original?.paymentMethod ?? "",
    notes: original?.notes ?? "",
  }));
  const [draft, patchDraft] = useReducer(
    (state: typeof initial, patch: Partial<typeof initial>) => ({
      ...state,
      ...patch,
    }),
    initial,
  );
  const [expression, setExpression] = useState(initial.amount);
  const [error, setErrorText] = useState("");
  const [errorField, setErrorField] = useState<
    "amount" | "category" | "date" | null
  >(null);
  const setError = (text: string, field: typeof errorField = null) => {
    setErrorText(text);
    setErrorField(field);
  };
  const clearFieldError = (field: string) => {
    if (errorField === field) setError("");
  };
  const [calculationDisplay, setCalculationDisplay] = useState("");
  const change = (name: Exclude<keyof typeof draft, "splits">, value: string) => {
    clearFieldError(name);
    patchDraft({ [name]: value });
  };
  const changeAmount = (value: string) => {
    if (value === "") {
      setExpression("");
      change("amount", "");
      setCalculationDisplay("");
      clearFieldError("amount");
      return;
    }
    try {
      const normalized = normalizeAmountExpressionInput(value);
      setExpression(normalized);
      change("amount", normalized);
      setCalculationDisplay("");
      clearFieldError("amount");
    } catch (cause) {
      setExpression(value);
      change("amount", value);
      setCalculationDisplay("");
      if (cause instanceof AmountExpressionError)
        setError(m("amountExpressionInvalid"), "amount");
    }
  };
  const changeCalculatorExpression = (value: string) => {
    if (value === "") {
      setExpression("");
      setCalculationDisplay("");
      clearFieldError("amount");
      return;
    }
    try {
      const normalized = normalizeAmountExpressionInput(value);
      setExpression(normalized);
      setCalculationDisplay("");
      clearFieldError("amount");
    } catch (cause) {
      setExpression(value);
      setCalculationDisplay("");
      setError(
        cause instanceof AmountExpressionError
          ? m("amountExpressionInvalid")
          : app.errorMessage(cause),
        "amount",
      );
    }
  };
  const pressCalculator = (token: string) => {
    if (token === "clear") {
      changeCalculatorExpression("");
      return;
    }
    if (token === "backspace") {
      changeCalculatorExpression(expression.slice(0, -1));
      return;
    }
    if (token === "=") {
      try {
        const inspected = inspectAmountExpression(
          expression,
          workspace.precision,
        );
        if (!inspected.complete || inspected.amountMinor === null)
          throw new AmountExpressionError(
            "amount-expression-incomplete",
            "Finish the expression before evaluating it.",
          );
        const formatted = formatMinorUnits(
          inspected.amountMinor,
          workspace.precision,
        ).replaceAll(",", "");
        setExpression(formatted);
        change("amount", formatted);
        setCalculationDisplay(inspected.displayAmount ?? formatted);
        clearFieldError("amount");
      } catch (cause) {
        setError(
          cause instanceof AmountExpressionError
            ? m("amountExpressionInvalid")
            : app.errorMessage(cause),
          "amount",
        );
      }
      return;
    }
    changeCalculatorExpression(`${expression}${token}`);
  };
  const fieldsDirty =
    JSON.stringify(draft) !== JSON.stringify(initial) ||
    expression !== initial.amount;
  return {
    draft,
    patchDraft,
    fieldsDirty,
    expression,
    calculationDisplay,
    change,
    changeAmount,
    pressCalculator,
    error,
    errorField,
    setError,
  };
}
