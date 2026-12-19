import { Button, Group, Select, Stack, Text, TextInput } from "@mantine/core";
import { useEffect, useRef, useState } from "react";
import type {
  FinanceCommand,
  FinanceSnapshot,
} from "../../shared/account-book";
import {
  currentLocalDate,
  decimalToMinorUnits,
  formatMinorMagnitude,
} from "../../shared/domain";
import { useApp, useLocalWrite } from "../data/local";
import { formatMoney } from "../i18n";
import { isSettlement } from "../../shared/claims";
import { TransactionDate } from "./transaction-date";
import styles from "./account-book.module.css";

type Mode = "advance" | "borrow" | "settle" | "writeoff";
type Claim = FinanceSnapshot["claims"][number];

export function Claims({ book }: { book: FinanceSnapshot }) {
  const app = useApp();
  const { locale, snapshot } = app;
  const t = (en: string, cn: string) => (locale === "zh-CN" ? cn : en);
  const { precision, currency } = snapshot.workspace!;
  const money = (amount: string) =>
    formatMoney(locale, amount, currency, precision);
  const active = book.accounts.filter((a) => !a.archived && a.currency === currency);
  const assets = active.filter((a) => a.kind === "asset");
  const receivable = active.filter((a) => a.kind === "receivable");
  const debts = active.filter((a) => a.kind === "liability");
  const entries = new Map(book.entries.map((e) => [e.id, e]));
  const categories = (snapshot.categories ?? []).filter(
    (c) => c.enabled && !c.deletedAt && c.type === "expense",
  );
  const [mode, setMode] = useState<Mode>();
  const [origin, setOrigin] = useState("");
  const [cash, setCash] = useState("");
  const [counter, setCounter] = useState("");
  const [amount, setAmount] = useState("");
  const [extra, setExtra] = useState("");
  const [category, setCategory] = useState("");
  const [notes, setNotes] = useState("");
  const [date, setDate] = useState(currentLocalDate);
  const [error, setError] = useState("");
  const write = useLocalWrite();
  const busy = write.isPending;
  const dirty = useRef(app.setDirty);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    dirty.current("claims", !!mode);
    if (mode) form.current?.focus();
    return () => dirty.current("claims", false);
  }, [mode, origin]);
  const linked = new Set(book.claims.flatMap((c) => c.settlementIds));
  const orphans = book.entries.filter(
    (e) => isSettlement(e.id) && !linked.has(e.id),
  );
  if (
    !orphans.length &&
    !book.claims.length &&
    !receivable.length &&
    !debts.length
  )
    return null;
  const selected = book.claims.find(
    (c) => c.originId === origin && c.accountId === counter,
  );
  const account = book.accounts.find((a) => a.id === counter);
  const interest = mode === "settle" && account?.kind === "liability";
  const titles = {
    advance: t("Lend or advance", "借出或垫付"),
    borrow: t("Borrow", "借入"),
    settle: t("Settle principal", "核销本金"),
    writeoff: t("Pay personally", "转为自付"),
  };
  const choices = (rows: { id: string; name: string }[]) =>
    rows.map((a) => ({ value: a.id, label: a.name }));
  function begin(next: Mode, claim?: Claim) {
    setMode(next);
    setOrigin(claim?.originId ?? "");
    setCounter(
      claim?.accountId ?? (next === "borrow" ? debts : receivable)[0]?.id ?? "",
    );
    setCash(assets[0]?.id ?? "");
    setDate(currentLocalDate());
    setNotes("");
    setExtra("");
    setError("");
    setCategory("");
    setAmount(
      claim
        ? formatMinorMagnitude(claim.remainingMinor, precision).replaceAll(
            ",",
            "",
          )
        : "",
    );
  }
  function save(command: FinanceCommand) {
    if (busy) return;
    setError("");
    write.mutate(
      {
        write: () => window.lunaLedger.saveFinance(command),
        saved: () => {
          setMode(undefined);
          app.announce(t("Account records updated.", "账户记录已更新。"));
        },
      },
      { onError: (e) => setError(app.errorMessage(e)) },
    );
  }
  function preview() {
    if (!mode || !amount) return null;
    try {
      const principal = BigInt(decimalToMinorUnits(amount, precision));
      const cost = BigInt(decimalToMinorUnits(extra || "0", precision));
      if (!principal || (mode === "advance" && cost >= principal)) return null;
      if (mode === "advance")
        return [
          t("Paid", "付出") + " " + money(String(principal)),
          t("Your expense", "自付支出") + " " + money(String(cost)),
          t("To collect", "待收") + " " + money(String(principal - cost)),
        ].join(" · ");
      if (mode === "borrow")
        return t("To repay", "待还") + " " + money(String(principal)) +
          t(" · Principal is not income.", " · 借入本金不计收入。");
      if (!selected || selected.invalid || principal > BigInt(selected.remainingMinor)) return null;
      return [
        mode === "writeoff"
          ? t("Your expense", "自付支出") + " " + money(String(principal))
          : interest
            ? t("Paid", "付出") + " " + money(String(principal + cost)) +
              " · " + t("Interest expense", "利息支出") + " " + money(String(cost))
            : t("Collected", "收回") + " " + money(String(principal)),
        (interest ? t("Left to repay", "还款后待还") : t("Left to collect", "剩余待收")) +
          " " + money(String(BigInt(selected.remainingMinor) - principal)),
      ].join(" · ");
    } catch {
      return null;
    }
  }
  function submit() {
    if (!mode) return;
    try {
      const total = BigInt(decimalToMinorUnits(amount, precision));
      const expense = BigInt(decimalToMinorUnits(extra || "0", precision));
      if (total <= 0n || (mode === "advance" && expense >= total))
        throw Error();
      if (mode === "settle" || mode === "writeoff") {
        if (
          !selected ||
          selected.invalid ||
          total > BigInt(selected.remainingMinor) ||
          date < entries.get(origin)!.date
        ) {
          setError(
            t(
              "Check the outstanding amount and original date.",
              "请核对待核销金额和原单日期。",
            ),
          );
          return;
        }
        save({
          kind: "settle",
          originId: origin,
          accountId: counter,
          principalMinor: String(total),
          notes,
          date,
          ...(mode === "writeoff" ? { category } : { cashAccountId: cash }),
          ...(interest && expense > 0n
            ? { interestMinor: String(expense), category }
            : {}),
        });
      } else {
        const borrowing = mode === "borrow";
        save({
          kind: "post",
          date,
          notes,
          movements: [
            {
              accountId: cash,
              amountMinor: String(borrowing ? total : -total),
            },
            {
              accountId: counter,
              amountMinor: String(borrowing ? -total : total - expense),
            },
          ],
          splits: expense ? [{ category, amountMinor: String(-expense) }] : [],
        });
      }
    } catch {
      setError(
        t(
          "Enter a positive amount. Your share must be less than the payment.",
          "请输入正数，自付部分须小于付款总额。",
        ),
      );
    }
  }
  return (
    <Stack gap="xs">
      <h3>{t("Receivables and debts", "应收与负债")}</h3>
      <Text size="sm" id="claim-help">
        {t(
          "Record card purchases as expenses on the liability account. Principal repayments and collections do not affect spending or income. Only interest is an expense when repaying.",
          "刷卡消费记在负债账户。收回或归还本金不计收支，还款时只把利息计入支出。",
        )}
      </Text>
      {!assets.length && (
        <Text>
          {t(
            "Open an asset account to receive or repay funds.",
            "请先新建资产账户，用于收付款。",
          )}
        </Text>
      )}
      {!mode && !!assets.length && (
        <Group>
          {!!receivable.length && (
            <Button
              id="claim-advance"
              variant="light"
              disabled={busy}
              onClick={() => begin("advance")}
            >
              {titles.advance}
            </Button>
          )}
          {!!debts.length && (
            <Button
              id="claim-borrow"
              variant="light"
              disabled={busy}
              onClick={() => begin("borrow")}
            >
              {titles.borrow}
            </Button>
          )}
        </Group>
      )}
      {mode && (
        <form
          ref={form}
          tabIndex={-1}
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <Stack gap="sm">
            <Text fw={600}>
              {titles[mode]} {origin && account?.name}{" "}
              {origin && entries.get(origin)?.notes}{" "}
              {selected && money(selected.remainingMinor)}
            </Text>
            {!origin && (
              <Select
                label={
                  mode === "borrow"
                    ? t("Liability account", "负债账户")
                    : t("Receivable account", "应收账户")
                }
                required
                data={choices(mode === "borrow" ? debts : receivable)}
                value={counter}
                allowDeselect={false}
                onChange={(v) => v && setCounter(v)}
              />
            )}
            {mode !== "writeoff" && (
              <Select
                label={t("Asset account", "资产账户")}
                required
                data={choices(assets)}
                value={cash}
                allowDeselect={false}
                onChange={(v) => v && setCash(v)}
              />
            )}
            <TransactionDate
              id="claim-date"
              name="date"
              required
              feedback="claim-help"
              error={false}
              label={t("Date", "日期")}
              value={date}
              onChange={setDate}
            />
            <TextInput
              id="claim-amount"
              required
              inputMode="decimal"
              label={
                (mode === "advance"
                  ? t("Total paid", "付款总额")
                  : t("Principal", "本金")) +
                " · " +
                currency
              }
              value={amount}
              onChange={(e) => setAmount(e.currentTarget.value)}
            />
            {(mode === "advance" || interest) && (
              <TextInput
                id="claim-extra"
                inputMode="decimal"
                label={
                  interest
                    ? t("Interest (optional)", "利息（可选）")
                    : t("Personal share (optional)", "其中自付（可选）")
                }
                value={extra}
                onChange={(e) => setExtra(e.currentTarget.value)}
              />
            )}
            {(mode === "writeoff" || /[1-9]/.test(extra)) && (
              <Select
                required
                searchable
                label={t("Expense category", "支出分类")}
                data={choices(categories)}
                value={category || null}
                onChange={(v) => setCategory(v ?? "")}
              />
            )}
            <TextInput
              id="claim-notes"
              label={t("Notes", "备注")}
              value={notes}
              onChange={(e) => setNotes(e.currentTarget.value)}
            />
            <Text role="status" id="claim-preview" fw={600}>{preview()}</Text>
            <Group>
              <Button type="submit" disabled={busy} id="claim-save">
                {t("Save", "保存")}
              </Button>
              <Button
                variant="default"
                disabled={busy}
                onClick={() => {
                  setMode(undefined);
                  setError("");
                }}
              >
                {t("Cancel", "取消")}
              </Button>
            </Group>
          </Stack>
        </form>
      )}
      {error && <Text role="alert">{error}</Text>}
      {orphans.map((e) => {
        const label = [
          e.date,
          e.notes,
          ...e.movements.map((m) => m.accountName + " " + money(m.amountMinor)),
        ]
          .filter(Boolean)
          .join(" · ");
        return (
          <Stack key={e.id} gap="xs">
            <Text role="alert">
              {t("Original entry unavailable", "原单不可用")} · {label}
            </Text>
            {!mode && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => {
                  if (
                    window.confirm(
                      label +
                        " · " +
                        t("Undo this settlement?", "确认撤销这笔核销？"),
                    )
                  )
                    save({ kind: "delete", id: e.id, headId: e.headId });
                }}
              >
                {t("Undo settlement", "撤销核销")}
              </Button>
            )}
          </Stack>
        );
      })}
      {!book.claims.length && !orphans.length && (
        <Text>{t("No entries to settle yet.", "暂无核销记录。")}</Text>
      )}
      {book.claims.map((c) => {
        const a = book.accounts.find((row) => row.id === c.accountId);
        const entry = entries.get(c.originId);
        if (!a || !entry) return null;
        const owed = a.kind === "liability";
        return (
          <Stack
            gap="xs"
            key={c.originId + ":" + c.accountId}
            data-claim={c.originId}
            className={styles.item!}
          >
            <Text fw={600}>
              {a.name} · {entry.date} · {entry.notes || entry.merchant}{" "}
              {money(c.principalMinor)}
            </Text>
            {c.invalid ? (
              <Text role="alert">
                {t("Review conflicting settlements.", "核销记录冲突，请核对。")}
              </Text>
            ) : (
              <Text>
                {owed ? t("To repay", "待还") : t("To collect", "待收")} ·{" "}
                {money(c.remainingMinor)}
              </Text>
            )}
            {!mode && !a.archived && !c.invalid && c.remainingMinor !== "0" && (
              <Group>
                {!!assets.length && (
                  <Button
                    variant="light"
                    disabled={busy}
                    onClick={() => begin("settle", c)}
                  >
                    {owed ? t("Repay", "还款") : t("Collect", "收回")}
                  </Button>
                )}
                {!owed && (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => begin("writeoff", c)}
                  >
                    {titles.writeoff}
                  </Button>
                )}
              </Group>
            )}
            {c.settlementIds.map((id) => {
              const e = entries.get(id);
              const change = e?.movements.find((m) => m.accountId === a.id);
              if (!e) return null;
              const label = [e.date, e.notes, change ? a.name + " · " + money(change.amountMinor) :
                e.movements.map(m => m.accountName + " · " + money(m.amountMinor)).join(" / ")]
                .filter(Boolean)
                .join(" · ");
              return (
                <Group key={id}>
                  <Text>{label}</Text>
                  {!mode && (!a.archived || c.invalid) && (
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() => {
                        if (
                          window.confirm(
                            label +
                              " · " +
                              t(
                                "Undo this settlement and restore outstanding principal?",
                                "撤销这笔核销并恢复未结本金？",
                              ),
                          )
                        )
                          save({ kind: "delete", id, headId: e.headId });
                      }}
                    >
                      {t("Undo settlement", "撤销核销")}
                    </Button>
                  )}
                </Group>
              );
            })}
          </Stack>
        );
      })}
    </Stack>
  );
}
