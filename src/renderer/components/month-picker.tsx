import { useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import {
  nextMonth,
  previousMonth,
} from "../../shared/domain";
import type { AppLocale } from "../../shared/settings";
import {
  formatMonth,
  type MessageKey,
} from "../i18n";
import { ActionIcon, Button, Popover, TextInput } from "@mantine/core";
import { MonthPicker } from "@mantine/dates";
import "dayjs/locale/zh-cn";

/** Keep the real native picker and value; WebViews need a separate centered paint. */
export function NativePeriodInput({ displayValue, ...props }: ComponentProps<typeof TextInput> & { displayValue: string }) {
  return (
    <div className="native-period-input">
      <span className="native-period-value" aria-hidden="true">{displayValue}</span>
      <ChevronDown className="native-period-indicator" aria-hidden="true" />
      <TextInput pos="absolute" inset={0} {...props} />
    </div>
  );
}

export function NativePeriodNavigator({
  label,
  previousLabel,
  nextLabel,
  previousId,
  nextId,
  onPrevious,
  onNext,
  ...inputProps
}: ComponentProps<typeof NativePeriodInput> & {
  id: string;
  label: string;
  previousLabel: string;
  nextLabel: string;
  previousId: string;
  nextId: string;
  onPrevious(): void;
  onNext(): void;
}) {
  return (
    <div className="month-controls month-navigator">
      <ActionIcon size={48} id={previousId} type="button" variant="outline" aria-label={previousLabel} onClick={onPrevious}>
        <ChevronLeft className="month-control-icon" aria-hidden="true" />
      </ActionIcon>
      <label className="visually-hidden" htmlFor={inputProps.id}>{label}</label>
      <NativePeriodInput {...inputProps} />
      <ActionIcon size={48} id={nextId} type="button" variant="outline" aria-label={nextLabel} onClick={onNext}>
        <ChevronRight className="month-control-icon" aria-hidden="true" />
      </ActionIcon>
    </div>
  );
}

type Message = (
  key: MessageKey,
  params?: Readonly<Record<string, string | number>>,
) => string;

export function WebMonthPicker({
  month,
  locale,
  message: m,
  changeMonth,
}: {
  month: string;
  locale: AppLocale;
  message: Message;
  changeMonth(month: string): void;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  // Escape may arrive before the popover trap has moved focus off the trigger.
  useLayoutEffect(() => {
    if (!open) return;
    function dismiss(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      trigger.current?.focus({ preventScroll: true });
    }
    document.addEventListener("keydown", dismiss, true);
    return () => document.removeEventListener("keydown", dismiss, true);
  }, [open]);
  return (
    <div className="month-controls month-navigator" aria-label={m("monthNavigation")}>
      <ActionIcon id="previous-month" variant="subtle" aria-label={m("previousMonth")}
        onClick={() => changeMonth(previousMonth(month))}>
        <ChevronLeft aria-hidden="true" />
      </ActionIcon>
      <Popover withRoles={false} opened={open} onChange={setOpen} trapFocus shadow="md"
        position="bottom" transitionProps={{ duration: 0 }}>
        <Popover.Target>
          <Button ref={trigger} id="month-picker" type="button" variant="subtle" color="dark"
            aria-haspopup="dialog" aria-expanded={open} aria-controls="month-picker-panel"
            data-month={month} fullWidth px={0} fz="md"
            aria-label={m("monthPickerButton", { month: formatMonth(locale, month) })}
            onClick={() => setOpen(!open)}>
            {formatMonth(locale, month)}
          </Button>
        </Popover.Target>
        <Popover.Dropdown role="dialog" aria-label={m("monthPicker")}>
          <MonthPicker
            id="month-picker-panel"
            locale={locale === "zh-CN" ? "zh-cn" : "en"}
            maxLevel="year"
            minDate="1900-01-01"
            maxDate="9999-12-31"
            value={month + "-01"}
            defaultDate={month + "-01"}
            previousLabel={m("previousYear")}
            nextLabel={m("nextYear")}
            getMonthControlProps={(date) => ({
              className: "month-picker-option",
              "data-month": date.slice(0, 7),
              "aria-label": formatMonth(locale, date.slice(0, 7)),
              "aria-pressed": date.slice(0, 7) === month,
            })}
            onMonthSelect={(date) => {
              changeMonth(date.slice(0, 7));
              setOpen(false);
              trigger.current?.focus({ preventScroll: true });
            }}
          />
        </Popover.Dropdown>
      </Popover>
      <ActionIcon id="next-month" variant="subtle" aria-label={m("nextMonth")}
        onClick={() => changeMonth(nextMonth(month))}>
        <ChevronRight aria-hidden="true" />
      </ActionIcon>
    </div>
  );
}
