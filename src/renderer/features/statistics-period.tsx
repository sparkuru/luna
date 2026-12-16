import { ActionIcon, Button, Popover } from "@mantine/core";
import { DatePicker, YearPicker } from "@mantine/dates";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRef, useState } from "react";
import { useApp } from "../data/local";
import { formatDate } from "../i18n";

function weekLabel(locale: string, start: string, end: string) {
  const from = new Date(start);
  const to = new Date(end);
  const formatter = new Intl.DateTimeFormat(locale, {
    year: "numeric", month: "short", day: "numeric", timeZone: "UTC",
  });
  if (locale !== "zh-CN") return formatter.formatRange(from, to);
  const suffix = start.slice(0, 4) !== end.slice(0, 4)
    ? formatter.format(to)
    : start.slice(5, 7) !== end.slice(5, 7)
      ? `${to.getUTCMonth() + 1}月${to.getUTCDate()}日`
      : `${to.getUTCDate()}日`;
  return `${formatter.format(from)} – ${suffix}`;
}

export function WebStatisticsPeriod({
  period, anchor, start, end, move, select,
}: {
  period: "week" | "year";
  anchor: string;
  start: string;
  end: string;
  move(direction: -1 | 1): void;
  select(value: string): void;
}) {
  const { locale, message: m } = useApp();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const week = period === "week";
  const year = anchor.slice(0, 4);
  const label = week
    ? weekLabel(locale, start, end)
    : locale === "zh-CN" ? year + "年" : year;

  function choose(value: string | null) {
    if (!value) return;
    if (week) {
      select(value);
    } else {
      const date = new Date(anchor);
      const month = date.getUTCMonth();
      date.setUTCFullYear(Number(value.slice(0, 4)));
      if (date.getUTCMonth() !== month) date.setUTCDate(0);
      select(date.toISOString().slice(0, 10));
    }
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }
  const picker = {
    locale: locale === "zh-CN" ? "zh-cn" : "en",
    minDate: "1900-01-01",
    maxDate: "9999-12-31",
    defaultDate: anchor,
    value: anchor,
    onChange: choose,
  };
  return (
    <div className="month-controls month-navigator">
      <ActionIcon id="statistics-previous-period" variant="subtle"
        aria-label={m(week ? "previousWeek" : "previousYear")} onClick={() => move(-1)}>
        <ChevronLeft aria-hidden="true" />
      </ActionIcon>
      <Popover withRoles={false} opened={open} onChange={setOpen} trapFocus returnFocus shadow="md"
        position="bottom" transitionProps={{ duration: 0 }}>
        <Popover.Target>
          <Button ref={trigger} id="statistics-anchor" type="button" variant="subtle"
            aria-haspopup="dialog" aria-expanded={open} aria-controls="statistics-picker"
            color="dark" fullWidth px={0} fz={week ? "sm" : "md"}
            onKeyDown={(event) => {
              if (event.key === "Escape") setOpen(false);
            }}
            onClick={() => setOpen(!open)}>
            {label}
          </Button>
        </Popover.Target>
        <Popover.Dropdown id="statistics-picker" role="dialog" aria-labelledby="statistics-anchor" p="xs">
          {week ? (
            <DatePicker {...picker}
              firstDayOfWeek={1}
              size="sm"
              ariaLabels={{
                previousMonth: m("previousMonth"), nextMonth: m("nextMonth"),
                previousYear: m("previousYear"), nextYear: m("nextYear"),
                previousDecade: m("previousDecade"), nextDecade: m("nextDecade"),
              }}
              getDayProps={(date) => ({
                "aria-label": formatDate(locale, date),
                inRange: date >= start && date <= end,
              })}
            />
          ) : (
            <YearPicker {...picker}
              previousLabel={m("previousDecade")} nextLabel={m("nextDecade")}
            />
          )}
        </Popover.Dropdown>
      </Popover>
      <ActionIcon id="statistics-next-period" variant="subtle"
        aria-label={m(week ? "nextWeek" : "nextYear")} onClick={() => move(1)}>
        <ChevronRight aria-hidden="true" />
      </ActionIcon>
    </div>
  );
}
