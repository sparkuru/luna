import { useLayoutEffect, useRef, useState } from "react";
import { decimalToMinorUnits } from "../../shared/domain";
import { useApp, useLocalWrite, formString } from "../data/local";
import { Field } from "../components/form";
import { Button, NativeSelect } from "@mantine/core";
import { ChevronDown, ChevronUp } from "lucide-react";
import { getClientSurface } from "../client-surface";
export function Setup({ navigate }: { navigate: (to: string) => void }) {
  const { message: m, locale, errorMessage } = useApp();
  const mobile = getClientSurface() === "mobile";
  const [currency, setCurrency] = useState(locale === "zh-CN" ? "CNY" : "USD");
  const [precision, setPrecision] = useState("2");
  const [error, setError] = useState("");
  const [errorField, setErrorField] = useState<string | null>(null);
  const clearFieldError = (field: string) => {
    if (errorField === field) {
      setError("");
      setErrorField(null);
    }
  };
  const [expanded, setExpanded] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const lock = useRef(false);
  // Invalid advanced values must become visible before requesting focus.
  useLayoutEffect(() => {
    if (error) document.getElementById(errorField ?? "setup-alert")?.focus();
  }, [error, errorField, attempt]);

  const mutation = useLocalWrite();
  async function submit(form: HTMLFormElement) {
    if (lock.current) return;
    lock.current = true;
    setAttempt((previous) => previous + 1);
    setError("");
    setErrorField(null);
    let field: string | null = "workspace-name";
    try {
      if (!formString(form, "name").trim()) {
        setError(m("workspaceNameRequired"));
        setErrorField(field);
        return;
      }
      field = "workspace-precision";
      if (
        !Number.isInteger(Number(precision)) ||
        Number(precision) < 0 ||
        Number(precision) > 4 ||
        precision === ""
      ) {
        setError(m("workspacePrecisionInvalid"));
        setErrorField(field);
        setExpanded(true);
        return;
      }
      field = "workspace-budget";
      const budget = formString(form, "budget").trim();
      const monthlyBudgetMinor = budget
        ? decimalToMinorUnits(budget, Number(precision))
        : null;
      field = null;
      await mutation.mutateAsync({
        write: () =>
          window.lunaLedger.createWorkspace({
            name: formString(form, "name"),
            currency,
            precision: Number(precision),
            monthlyBudgetMinor,
          }),
        saved: () => {
          form.reset();
        },
      });
    } catch (e) {
      setError(errorMessage(e));
      setErrorField(field);
      if (mobile && field === "workspace-budget") {
        setExpanded(true);
      }
    } finally {
      lock.current = false;
    }
  }
  const budgetField = (
    <>
      <Field
        id="workspace-budget"
        name="budget"
        label={`${m("monthlyLimit")} (${m("optional")})`}
        aria-invalid={errorField === "workspace-budget"}
        aria-describedby={
          errorField === "workspace-budget" ? "setup-alert" : undefined
        }
        onChange={() => clearFieldError("workspace-budget")}
        inputMode="decimal"
        placeholder={m("budgetPlaceholder")}
      />
      <p className="helper">{m("budgetPlanningHelp")}</p>
    </>
  );
  const recoveryActions = (
    <nav
      className="setup-recovery-actions"
      aria-label={m("setupExistingLedger")}
    >
      <Button
        id="setup-restore"
        variant="outline"
        onClick={() => navigate("/settings/backup")}
      >
        {m("setupRestore")}
      </Button>
      <Button
        id="setup-connect"
        variant="outline"
        onClick={() => navigate("/settings/account")}
      >
        {m("setupConnect")}
      </Button>
    </nav>
  );
  return (
    <div className="setup-shell">
      <section className="setup-copy" aria-labelledby="welcome-title">
        {!mobile && <span className="kicker">{m("setupKicker")}</span>}
        <h1 id="welcome-title">
          {m(mobile ? "mobileSetupWelcome" : "setupWelcome")}
        </h1>
        {!mobile && <p>{m("setupDescription")}</p>}
        {!mobile && recoveryActions}
      </section>
      <section className="setup-card" aria-labelledby="setup-title">
        <h2 id="setup-title">{m("setupTitle")}</h2>
        {!mobile && <p>{m("setupHelp")}</p>}
        <div id="setup-alert" className="form-alert" role="alert" tabIndex={-1}>
          {error}
        </div>
        <form
          id="workspace-form"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void submit(e.currentTarget);
          }}
        >
          <Field
            id="workspace-name"
            name="name"
            label={m("workspaceName")}
            aria-invalid={errorField === "workspace-name"}
            aria-describedby={
              errorField === "workspace-name" ? "setup-alert" : undefined
            }
            onChange={() => clearFieldError("workspace-name")}
            placeholder={m("workspaceNameExample")}
            maxLength={80}
            autoComplete="organization"
            required
          />
          <NativeSelect
            label={m("currency")}
            size="lg"
            id="workspace-currency"
            name="currency"
            value={currency}
            onChange={(e) => {
              clearFieldError("workspace-precision");
              setCurrency(e.target.value);
              setPrecision(e.target.value === "JPY" ? "0" : "2");
            }}
            data={[
              { value: "CNY", label: m("currencyCny") },
              { value: "USD", label: m("currencyUsd") },
              { value: "SGD", label: m("currencySgd") },
              { value: "EUR", label: m("currencyEur") },
              { value: "GBP", label: m("currencyGbp") },
              { value: "JPY", label: m("currencyJpy") },
              { value: "AUD", label: m("currencyAud") },
              { value: "CAD", label: m("currencyCad") },
            ]}
          />
          <p
            className={mobile ? "visually-hidden" : "helper"}
            id="setup-precision-summary"
          >
            {m("setupPrecisionSummary", { precision })}
          </p>
          <Button
            id="setup-advanced-toggle"
            variant="subtle"
            type="button"
            aria-expanded={expanded}
            aria-controls="setup-advanced"
            rightSection={
              expanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />
            }
            onClick={() => setExpanded((value) => !value)}
          >
            {m("setupAdvanced")}
          </Button>
          <div id="setup-advanced" hidden={!expanded}>
            <Field
              id="workspace-precision"
              name="precision"
              label={m("decimalPlaces")}
              type="number"
              min={0}
              max={4}
              step={1}
              value={precision}
              aria-invalid={errorField === "workspace-precision"}
              aria-describedby={
                errorField === "workspace-precision" ? "setup-alert" : undefined
              }
              onChange={(e) => {
                clearFieldError("workspace-precision");
                setPrecision(e.target.value);
              }}
              required
            />
            {mobile && budgetField}
          </div>
          {!mobile && budgetField}
          <Button
            type="submit"
            loading={mutation.isPending}
            disabled={mutation.isPending}
          >
            {m(mutation.isPending ? "creating" : "createWorkspace")}
          </Button>
        </form>
        {!mobile && <p className="setup-note">{m("setupLocalNote")}</p>}
      </section>
      {mobile && recoveryActions}
    </div>
  );
}
