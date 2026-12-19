import {
  Button,
  Group,
  NativeSelect,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { useState, useEffect, useRef } from "react";
import type {
  FinanceCommand,
  FinanceSnapshot,
} from "../../shared/account-book";
import { currentLocalDate, decimalToMinorUnits } from "../../shared/domain";
import { useApp, useLocalWrite } from "../data/local";
import { feeInBase } from "../../shared/fx";
import { formatMoney } from "../i18n";
import { TransactionDate } from "./transaction-date";

type Mode = "open" | "value" | "exchange" | "foreign";
type Account = FinanceSnapshot["accounts"][number];
export function FxPanel() {
  const app = useApp();
  const { locale, snapshot } = app;
  const t = (en: string, zh: string) => (locale === "zh-CN" ? zh : en);
  const w = snapshot.workspace!;
  const assets = (snapshot.finance?.accounts ?? []).filter(
    (a) => !a.archived && a.kind === "asset",
  );
  const foreign = assets.filter((a) => a.currency !== w.currency);
  const [mode, setMode] = useState<Mode>();
  const [draft, setDraft] = useState<FormData>();
  const [date, setDate] = useState(currentLocalDate);
  const [from, setFrom] = useState<Account>();
  const [to, setTo] = useState<Account>();
  const [code, setCode] = useState("USD");
  const [precision, setPrecision] = useState(2);
  const [income, setIncome] = useState(false);
  const [error, setError] = useState("");
  const dirty = useRef(app.setDirty);
  const form = useRef<HTMLFormElement>(null);
  const write = useLocalWrite();
  useEffect(() => {
    dirty.current("fx", !!mode);
    if (mode) form.current?.focus();
    return () => dirty.current("fx", false);
  }, [mode]);
  const titles = {
    open: t("Open foreign account", "新建外币账户"),
    value: t("Set valuation", "设置估值"),
    exchange: t("Exchange currency", "换汇"),
    foreign: t("Foreign income or expense", "外币收支"),
  };
  const list = mode === "value" ? foreign : assets;
  const choices = (rows: Account[]) =>
    rows.map((a) => ({ value: a.id, label: a.name + " · " + a.currency }));
  function begin(next: Mode) {
    const first =
      next === "foreign"
        ? (assets.find((a) => a.currency === w.currency) ?? assets[0])
        : foreign[0];
    setDraft(undefined);
    setMode(next);
    setError("");
    setDate(currentLocalDate());
    setIncome(false);
    setFrom(first);
    setTo(assets.find((a) => a.currency !== first?.currency));
    setCode(next === "open" ? "SGD" : "USD");
    setPrecision(2);
  }
  const type = income ? "income" : "expense";
  const categories = (snapshot.categories ?? []).filter(
    (c) => c.type === type && c.enabled && !c.deletedAt,
  );
  const exchange = mode === "exchange";
  const opening = mode === "open";
  const valuation = mode === "value";
  function exchangeAmounts(data: FormData, source: Account, target: Account) {
    const minor = (key: string, p: number) =>
      decimalToMinorUnits(String(data.get(key) ?? "").trim() || (key === "fee" ? "0" : ""), p);
    const sourceMinor = minor("amount", source.precision);
    const receivedMinor = minor("received", target.precision);
    return {
      sourceMinor,
      receivedMinor,
      feeMinor: minor("fee", source.precision),
      baseMinor: source.currency === w.currency ? sourceMinor :
        target.currency === w.currency ? receivedMinor : minor("base", w.precision),
    };
  }
  function preview() {
    if (!draft || !from || !to) return null;
    try {
      const { sourceMinor, receivedMinor, feeMinor, baseMinor } = exchangeAmounts(draft, from, to);
      if (receivedMinor === "0") return null;
      const expense = feeInBase(sourceMinor, feeMinor, baseMinor);
      return [
        t("Total paid", "实际付出") + " " +
          formatMoney(locale, String(BigInt(sourceMinor) + BigInt(feeMinor)), from.currency, from.precision),
        t("Received", "实际到账") + " " +
          formatMoney(locale, receivedMinor, to.currency, to.precision),
        t("Only the fee counts as spending", "仅手续费计入支出") + " " +
          formatMoney(locale, expense, w.currency, w.precision),
      ].join(" · ");
    } catch {
      return null;
    }
  }
  function submit(data: FormData) {
    if (!mode || write.isPending) return;
    const get = (key: string) => String(data.get(key) ?? "").trim();
    const minor = (key: string, p: number) => decimalToMinorUnits(get(key), p);
    try {
      let command: FinanceCommand;
      if (opening) {
        if (code === w.currency) throw Error();
        const raw = get("amount");
        const n = decimalToMinorUnits(raw.replace(/^-/, ""), precision);
        command = {
          kind: "open",
          accountKind: "asset",
          name: get("name"),
          currency: code,
          precision,
          openingDate: date,
          openingMinor: raw.startsWith("-") && n !== "0" ? "-" + n : n,
        };
      } else {
        if (!from || date < from.openingDate) throw Error();
        if (valuation)
          command = {
            kind: "value",
            accountId: from.id,
            headId: from.headId,
            date,
            rate: get("rate"),
          };
        else {
          const actual = minor("amount", from.precision);
          const common = {
            date,
            notes: get("notes"),
            category: get("category"),
          };
          if (exchange) {
            if (!to || date < to.openingDate) throw Error();
            command = {
              ...common,
              kind: "exchange",
              fromId: from.id,
              toId: to.id,
              ...exchangeAmounts(data, from, to),
            };
          } else {
            const originalMinor = minor("original", precision);
            command = {
              ...common,
              kind: "foreign",
              type,
              accountId: from.id,
              originalCurrency: code,
              originalPrecision: precision,
              originalMinor,
              actualMinor: actual,
              baseMinor:
                from.currency === w.currency
                  ? actual
                  : code === w.currency
                    ? originalMinor
                    : minor("base", w.precision),
            };
          }
        }
      }
      setError("");
      write.mutate(
        {
          write: () => window.lunaLedger.saveFinance(command),
          saved: () => {
            setMode(undefined);
            app.announce(t("Currency record saved.", "外币记录已保存。"));
          },
        },
        { onError: (e) => setError(app.errorMessage(e)) },
      );
    } catch {
      setError(
        t(
          "Check currency, date, amounts and decimal places.",
          "请检查币种、日期、金额和小数位。",
        ),
      );
    }
  }
  const field = (key: string, label: string, initial = "") => (
    <TextInput
      id={"fx-" + key}
      label={label}
      name={key}
      inputMode="decimal"
      defaultValue={initial}
      required
    />
  );
  if (!mode)
    return (
      <Group>
        {new Set(assets.map((a) => a.currency)).size < 2 && (
          <Text id="exchange-guide" size="sm">{t(
            "To exchange currency, open two asset accounts in different currencies.",
            "换汇需要两个币种不同的资产账户，可在这里新建外币账户。",
          )}</Text>
        )}
        {(["open", "value", "exchange", "foreign"] as const).map((k) => {
          if (
            (k === "value" && !foreign.length) ||
            (k === "exchange" &&
              new Set(assets.map((a) => a.currency)).size < 2) ||
            (k === "foreign" && !assets.length)
          )
            return null;
          return (
            <Button
              variant="light"
              key={k}
              id={"fx-" + k}
              onClick={() => begin(k)}
            >
              {titles[k]}
            </Button>
          );
        })}
      </Group>
    );
  return (
    <form
      ref={form}
      onChange={(e) => { if (exchange) setDraft(new FormData(e.currentTarget)); }}
      tabIndex={-1}
      onSubmit={(e) => {
        e.preventDefault();
        submit(new FormData(e.currentTarget));
      }}
    >
      <Stack gap="sm">
        <h3>{titles[mode]}</h3>
        {opening ? (
          <TextInput
            id="fx-name"
            name="name"
            label={t("Account name", "账户名称")}
            required
          />
        ) : (
          <NativeSelect
            id="fx-from"
            label={exchange ? t("Sell from", "卖出账户") : t("Account", "账户")}
            value={from?.id ?? ""}
            data={choices(list)}
            onChange={(e) => {
              const a = list.find((a) => a.id === e.currentTarget.value);
              setFrom(a);
              setTo(assets.find((b) => b.currency !== a?.currency));
            }}
          />
        )}
        {exchange && (
          <NativeSelect
            id="fx-to"
            label={t("Receive into", "买入账户")}
            value={to?.id ?? ""}
            data={choices(assets.filter((a) => a.currency !== from?.currency))}
            onChange={(e) =>
              setTo(assets.find((a) => a.id === e.currentTarget.value))
            }
          />
        )}
        {mode === "foreign" && (
          <NativeSelect
            id="fx-type"
            label={t("Type", "收支方向")}
            value={type}
            data={[
              { value: "expense", label: t("Expense", "支出") },
              { value: "income", label: t("Income", "收入") },
            ]}
            onChange={(e) => setIncome(e.currentTarget.value === "income")}
          />
        )}
        {(opening || mode === "foreign") && (
          <>
            <TextInput
              id="fx-code"
              label={
                opening
                  ? t("Currency code", "账户币种代码")
                  : t("Original currency code", "原币代码")
              }
              required
              maxLength={3}
              pattern="[A-Z]{3}"
              value={code}
              onChange={(e) => {
                const next = e.currentTarget.value.toUpperCase();
                setCode(next);
                if (next === w.currency) setPrecision(w.precision);
                else if (next === from?.currency) setPrecision(from.precision);
                else if (/^[A-Z]{3}$/.test(next))
                  setPrecision(
                    new Intl.NumberFormat("en", {
                      style: "currency",
                      currency: next,
                    }).resolvedOptions().maximumFractionDigits ?? 2,
                  );
              }}
            />
            <NativeSelect
              id="fx-precision"
              label={t("Decimal places", "小数位数")}
              data={["0", "1", "2", "3", "4"]}
              value={String(precision)}
              onChange={(e) => setPrecision(Number(e.currentTarget.value))}
            />
          </>
        )}
        <TransactionDate
          id="fx-date"
          name="date"
          label={opening ? t("Opening date", "期初日期") : t("Date", "日期")}
          value={date}
          required
          onChange={setDate}
          error={false}
          feedback="fx-help"
        />
        <Text id="fx-help" size="sm">
          {valuation
            ? t(
                "Enter the value of one unit. Historical spending stays unchanged.",
                "填写每单位外币的本币价值。历史消费金额不变。",
              )
            : opening
              ? t(
                  "Add a valuation to include this balance in net worth.",
                  "设置估值后该余额才计入净资产。",
                )
              : t(
                  "Enter actual amounts. Their ratio fixes the trade price.",
                  "按成交实额填写，二者比值为成交价。",
                )}
        </Text>
        {valuation ? (
          field("rate", w.currency + " / " + from?.currency)
        ) : (
          <>
            {mode === "foreign" &&
              field(
                "original",
                t("Original amount", "原币金额") + " · " + code,
              )}
            {field(
              "amount",
              (opening
                ? t("Opening balance", "期初余额")
                : exchange
                  ? t("Sold excluding fees", "卖出金额（不含手续费）")
                  : t("Actual account amount", "账户实额")) +
                " · " +
                (opening ? code : from?.currency),
              opening ? "0" : "",
            )}
            {exchange && (
              <>
                {field(
                  "received",
                  t("Received", "买入金额") + " · " + to?.currency,
                )}
                {field("fee", t("Fee", "手续费") + " · " + from?.currency, "0")}
              </>
            )}
            {!opening && (
              <>
                {from?.currency !== w.currency &&
                  (exchange ? to?.currency : code) !== w.currency &&
                  field(
                    "base",
                    t(
                      "Trade value excluding fees",
                      "成交本币金额（不含手续费）",
                    ) +
                      " · " +
                      w.currency,
                  )}
                <NativeSelect
                  key={type}
                  id="fx-category"
                  name="category"
                  label={
                    exchange
                      ? t("Fee category", "手续费分类")
                      : t("Category", "分类")
                  }
                  required={!exchange}
                  data={categories.map((c) => ({ value: c.id, label: c.name }))}
                />
                <TextInput
                  label={t("Notes", "备注")}
                  name="notes"
                  id="fx-notes"
                />
              </>
            )}
          </>
        )}
        {error && <Text role="alert">{error}</Text>}
        {exchange && <Text role="status" id="fx-preview" fw={600}>{preview()}</Text>}
        <Group>
          <Button type="submit" id="fx-save" loading={write.isPending}>
            {t("Save", "保存")}
          </Button>
          <Button
            variant="outline"
            disabled={write.isPending}
            onClick={() => setMode(undefined)}
          >
            {t("Cancel", "取消")}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

export function FxDetails({
  entry,
}: {
  entry: FinanceSnapshot["entries"][number];
}) {
  const { snapshot, locale } = useApp();
  const fx = entry.fx;
  if (!fx) return null;
  const w = snapshot.workspace!;
  const t = (en: string, zh: string) => (locale === "zh-CN" ? zh : en);
  const base = formatMoney(locale, fx.baseMinor, w.currency, w.precision);
  const [source, target] = entry.movements.map((m) =>
    snapshot.finance?.accounts.find((a) => a.id === m.accountId),
  );
  if (!source) return null;
  const native = (n: string, a: Account) =>
    formatMoney(locale, n, a.currency, a.precision);
  function rate(
    original: string,
    precision: number,
    code: string,
    converted: string,
    unit: { currency: string; precision: number },
  ) {
    const denominator = BigInt(original) * 10n ** BigInt(unit.precision);
    const numerator = BigInt(converted) * 10n ** BigInt(precision + 12);
    const scaled = ((numerator + denominator / 2n) / denominator)
      .toString()
      .padStart(13, "0");
    const result = (scaled.slice(0, -12) + "." + scaled.slice(-12)).replace(
      /\.?0+$/,
      "",
    );
    return (
      "1 " +
      code +
      " ≈ " +
      (result === "0" ? "<0.000000000001" : result) +
      " " +
      unit.currency
    );
  }
  if (fx.kind === "exchange" && target) {
    return (
      <Text size="sm">
        {t("Trade", "成交")} · {native(fx.sourceMinor, source)} →{" "}
        {native(entry.movements[1]!.amountMinor, target)} · {t("Fee", "手续费")}{" "}
        {native(fx.feeMinor, source)} ·{" "}
        {rate(
          fx.sourceMinor,
          source.precision,
          source.currency,
          entry.movements[1]!.amountMinor,
          target,
        )}{" "}
        · {t("Base value", "成交本币")} {base}
      </Text>
    );
  }
  if (fx.kind === "exchange") return null;
  return (
    <Text size="sm">
      {t("Original", "原币")} {fx.originalCurrency}{" "}
      {formatMoney(
        locale,
        fx.originalMinor,
        fx.originalCurrency,
        fx.originalPrecision,
      )}{" "}
      · {t("Base value", "成交本币")} {base} ·{" "}
      {rate(
        fx.originalMinor,
        fx.originalPrecision,
        fx.originalCurrency,
        fx.baseMinor,
        w,
      )}
    </Text>
  );
}
