import styles from "./transaction-date.module.css";
import { useState } from "react";
import { useMediaQuery } from "@mantine/hooks";
import { DateInput, DatePickerInput } from "@mantine/dates";
import { CalendarDays } from "lucide-react";
import { isLocalDate } from "../../shared/domain";
import { getClientSurface } from "../client-surface";
import { useApp } from "../data/local";
import { DateField } from "../components/form";

interface TransactionDateProps {
  id: string;
  name: string;
  label: string;
  value: string;
  onChange: (date: string) => void;
  error: boolean;
  feedback: string;
  required?: boolean;
  selectionOnly?: boolean;
  min?: string;
  max?: string;
}

export function TransactionDate({
  id, name, label, value, onChange, error, feedback, required = false, selectionOnly = false, min, max,
}: TransactionDateProps) {
  const { locale, message: m } = useApp();
  const surface = getClientSurface();
  const [opened, setOpened] = useState(false);
  const validDate = isLocalDate(value) ? value : null;
  const compact = useMediaQuery("(max-width: 375px)");
  const props = {
    id, name, label, required, error,
    "data-empty": !value,
    attributes: { input: { "aria-describedby": feedback } },
  };
  const calendar = {
    size: compact ? "sm" : "md",
    locale: locale === "zh-CN" ? "zh-cn" : "en",
    monthLabelFormat: locale === "zh-CN" ? "YYYY年M月" : "MMMM YYYY",
    ariaLabels: {
      previousMonth: m("previousMonth"), nextMonth: m("nextMonth"),
      previousYear: m("previousYear"), nextYear: m("nextYear"),
      previousDecade: m("previousDecade"), nextDecade: m("nextDecade"),
    },
    valueFormat: "YYYY-MM-DD",
    rightSection: <CalendarDays size={18} aria-hidden="true" />,
    rightSectionPointerEvents: "none",
    classNames: { input: styles.input! },
  } as const;
  if (selectionOnly && surface !== "mobile") {
    return (
      <DatePickerInput
        {...props}
        {...calendar}
        value={validDate}
        allowDeselect={false}
        clearable={false}
        popoverProps={{ position: "bottom", shadow: "md", zIndex: 400, returnFocus: true }}
        getDayProps={day => ({ "aria-label": day })}
        onChange={next => { if (next) onChange(next); }}
      />
    );
  }
  if (surface !== "web") {
    return (
      <DateField
        {...props}
        type="date"
        min={min}
        max={max}
        value={value}
        mobileDisplayValue={surface === "mobile" && required ? value.replaceAll("-", "/") : undefined}
        aria-errormessage={error ? feedback : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  }
  return (
    <DateInput
      {...props}
      {...calendar}
      dateParser={(text) => isLocalDate(text) ? text : null}
      value={validDate}
      defaultDate={validDate ?? min ?? new Date()}
      fixOnBlur={false}
      allowDeselect={!required}
      onInput={(event) => {
        // Keep a partial or invalid edit in the draft so submit cannot use the old date.
        const raw = event.currentTarget.value;
        if (!isLocalDate(raw)) onChange(raw);
      }}
      data-mantine-stop-propagation={opened || undefined}
      aria-expanded={opened}
      popoverProps={{ opened, onChange: setOpened, position: "bottom", shadow: "md", zIndex: 400 }}
      onClick={() => setOpened(true)}
      onBlur={() => setOpened(false)}
      onKeyDown={(event) => {
        if (event.key === "Escape" && opened) {
          event.preventDefault();
          event.stopPropagation();
          setOpened(false);
        }
        if (event.key === "ArrowDown") {
          event.preventDefault();
          setOpened(true);
        }
      }}
      getDayProps={(day) => ({
        disabled: (min !== undefined && day < min) || (max !== undefined && day > max),
        "aria-label": day,
        onClick: () => setOpened(false),
      })}
      onChange={(next) => onChange(next ?? "")}
    />
  );
}
