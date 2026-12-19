import { FxPanel, FxDetails } from "./fx";
import { Claims } from "./claims";
import { isSettlement } from "../../shared/claims";
import { Button, Group, Select, Stack, Text, TextInput } from "@mantine/core";
import { useState, useEffect, useRef } from "react";
import {
  ADJUSTMENT_ID,
  type FinanceCommand,
  type FinanceSnapshot,
} from "../../shared/account-book";
import {
  currentLocalDate,
  decimalToMinorUnits,
  formatMinorMagnitude,
} from "../../shared/domain";
import type { FinanceAccount } from "../../shared/finance";
import { useApp, useLocalWrite } from "../data/local";
import { formatMoney } from "../i18n";
import { TransactionDate } from "./transaction-date";
import styles from "./account-book.module.css";

type Entry = FinanceSnapshot["entries"][number];
type Mode = "open" | "transfer" | "adjust";
export function AccountBook() {
  const app = useApp();
  const { snapshot, locale } = app;
  const t = (en: string, cn: string) => (locale === "zh-CN" ? cn : en);
  const write = useLocalWrite();
  const busy = write.isPending;
  const [mode, setMode] = useState<Mode | null>(null);
  const [edit, setEdit] = useState<Entry>();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<FinanceAccount["kind"]>("asset");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(currentLocalDate);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [notes, setNotes] = useState("");
  const [focus, setFocus] = useState("");
  const [problem, setProblem] = useState("");
  const dirty = useRef(app.setDirty);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    dirty.current("account-book", !!mode);
    if (mode) form.current?.focus();
    return () => dirty.current("account-book", false);
  }, [mode]);
  const w = snapshot.workspace;
  if (!w) return null;
  const { precision, currency } = w;
  const money = (n: string) => formatMoney(locale, n, currency, precision);
  const book = snapshot.finance;
  const accounts = book?.accounts ?? [];
  const active = accounts.filter((a) => !a.archived && a.currency === currency);
  const hasAsset = active.some((a) => a.kind === "asset");
  const needsAdvance = !hasAsset || !active.some((a) => a.kind === "receivable");
  const needsLoan = !hasAsset || !active.some((a) => a.kind === "liability");
  const choices = active.map((a) => ({ value: a.id, label: a.name }));
  const selected = accounts.find((a) => a.id === focus);
  const kinds = {
    asset: t("Asset", "资产"),
    liability: t("Liability", "负债"),
    receivable: t("Receivable", "应收"),
  };
  const titles = {
    open: t("Open account", "新建账户"),
    transfer: t("Transfer", "内部转账"),
    adjust: t("Adjust balance", "余额校准"),
  };
  function begin(next: Mode, entry?: Entry) {
    const debit = entry?.movements.find((m) => BigInt(m.amountMinor) < 0);
    const source =
      debit?.accountId ??
      active.find((a) => a.id === focus)?.id ??
      active[0]?.id ??
      "";
    setEdit(entry);
    setFrom(source);
    setTo(
      entry?.movements.find((m) => BigInt(m.amountMinor) > 0)?.accountId ??
        active.find((a) => a.id !== source)?.id ??
        "",
    );
    setMode(next);
    setDate(entry?.date ?? currentLocalDate());
    setName("");
    setKind("asset");
    setNotes(entry?.notes ?? "");
    setAmount(
      debit
        ? formatMinorMagnitude(debit.amountMinor, precision).replaceAll(",", "")
        : next === "open"
          ? "0"
          : "",
    );
    setProblem("");
  }
  function save(command: FinanceCommand) {
    if (busy) return;
    setProblem("");
    write.mutate(
      {
        write: () => window.lunaLedger.saveFinance(command),
        saved: () => {
          setMode(null);
          app.announce(t("Account records updated.", "账户记录已更新。"));
        },
      },
      { onError: (error) => setProblem(app.errorMessage(error)) },
    );
  }
  function submit() {
    if (!mode) return;
    try {
      const negative = amount.trim().startsWith("-");
      const value = decimalToMinorUnits(
        amount.trim().replace(/^[-+]/, ""),
        precision,
      );
      const signed = negative && value !== "0" ? "-" + value : value;
      if (mode === "open")
        return save({
          kind: "open",
          name: name.trim(),
          accountKind: kind,
          openingDate: date,
          openingMinor: signed,
        });
      if (value === "0" || (mode === "transfer" && negative)) throw Error();
      if (
        active.some(
          (a) =>
            (a.id === from || (mode === "transfer" && a.id === to)) &&
            a.openingDate > date,
        )
      ) {
        setProblem(
          t(
            "Choose a date on or after both opening dates.",
            "日期不能早于所选账户的期初日期。",
          ),
        );
        return;
      }
      if (mode === "adjust")
        return save({
          kind: "adjust",
          date,
          notes: notes.trim(),
          accountId: from,
          amountMinor: signed,
        });
      save({
        kind: "post",
        date,
        notes,
        movements: [
          { accountId: from, amountMinor: "-" + value },
          { accountId: to, amountMinor: value },
        ],
        splits: [],
        ...(edit ? { id: edit.id, headId: edit.headId } : {}),
      });
    } catch {
      setProblem(
        t("Check the amount and decimal places.", "请检查金额与小数位。"),
      );
    }
  }
  const history = (book?.entries ?? [])
    .filter(
      (e) => !e.deletedAt && e.movements.some((m) => m.accountId === focus),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  return (
    <Stack component="section" className={`panel ${styles.book}`}>
      <h1>{app.message("fundsTitle")}</h1>
      {!accounts.length ? (
        <Text>
          {t(
            "Optional. Earlier records stay unassigned. Opening balances apply at the start of the selected day.",
            "按需启用，既有流水不自动关联账户。期初余额按所选日期日初计算。",
          )}
        </Text>
      ) : (
        <Text fw={600} id="account-net">
          {t("Net balance including archived accounts", "净余额（含归档）")} ·{" "}
          {money(book!.netMinor)}
        </Text>
      )}
      {book?.incomplete && (
        <Text role="alert">
          {t(
            "Some balances are incomplete. Check conflicts and missing valuations.",
            "余额不完整，请检查冲突和缺失的估值。",
          )}
        </Text>
      )}
      {accounts.map((a) => (
        <Stack key={a.id} gap="xs" className={styles.item!} data-account={a.id}>
          <Text fw={600}>
            {a.name} ·{" "}
            {formatMoney(locale, a.balanceMinor, a.currency, a.precision)}
          </Text>
          <Text size="sm">
            {kinds[a.kind]} · {a.openingDate} · {t("Opening", "期初")}{" "}
            {formatMoney(locale, a.openingMinor, a.currency, a.precision)}{" "}
            {a.archived && t("Archived", "已归档")}
          </Text>
          {a.currency !== currency && (
            <Text size="sm">
              {a.currency} ·{" "}
              {a.baseBalanceMinor == null
                ? t(
                    "Missing rate · excluded from net worth",
                    "缺少汇率，未计入净资产",
                  )
                : money(a.baseBalanceMinor)}
              {a.valuations?.map((v) => (
                <span key={v.date}>
                  {" "}
                  · {v.date} · 1 {a.currency} = {v.rate} {currency}
                </span>
              ))}
            </Text>
          )}
          <Group>
            <Button
              variant="light"
              aria-expanded={a.id === focus}
              onClick={() => setFocus(a.id === focus ? "" : a.id)}
            >
              {t("History", "流水")}
            </Button>
            {!mode && a.archived && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() =>
                  save({ kind: "reopen", accountId: a.id, headId: a.headId })
                }
              >
                {t("Reopen account", "恢复账户")}
              </Button>
            )}
            {!mode && !a.archived && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => {
                  if (
                    window.confirm(
                      a.name +
                        t(
                          " — Archive this account? History and balances remain. New entries will be disabled.",
                          "：归档后保留流水和余额，停止新增。确认归档？",
                        ),
                    )
                  )
                    save({
                      kind: "archive",
                      accountId: a.id,
                      headId: a.headId,
                    });
                }}
              >
                {t("Archive", "归档")}
              </Button>
            )}
          </Group>
          {a === selected &&
            (!history.length ? (
              <Text>{t("No activity yet.", "暂无流水。")}</Text>
            ) : (
              history.map((e) => {
                const change = e.movements.find((m) => m.accountId === a.id)!;
                const other = e.movements.find((m) => m.accountId !== a.id);
                const adjustment = other?.accountId === ADJUSTMENT_ID;
                const linked = book?.claims.find((c) => c.originId === e.id);
                const settlement = isSettlement(e.id);
                const transfer =
                  !e.fx &&
                  !e.splits.length &&
                  e.movements.length === 2 &&
                  !adjustment &&
                  !settlement;
                const peer = accounts.find((x) => x.id === other?.accountId);
                return (
                  <Stack gap="xs" key={e.id} className={styles.item!}>
                    <Text>
                      {e.date} ·{" "}
                      {adjustment
                        ? t("Adjustment", "校准")
                        : transfer
                          ? titles.transfer
                          : BigInt(change.amountMinor) > 0
                            ? t("Inflow", "流入")
                            : t("Outflow", "流出")}{" "}
                      {peer?.name} ·{" "}
                      {formatMoney(
                        locale,
                        change.amountMinor,
                        a.currency,
                        a.precision,
                      )}
                    </Text>
                    {e.fx && <FxDetails entry={e} />}
                    {e.notes && <Text>{e.notes}</Text>}
                    {!mode &&
                      !a.archived &&
                      !settlement &&
                      !linked?.settlementIds.length &&
                      (e.fx ||
                        adjustment ||
                        ((transfer || (linked && e.movements.length > 1)) &&
                          peer &&
                          !peer.archived)) &&
                      !e.attachments.length && (
                        <Group>
                          {transfer && (
                            <Button
                              variant="outline"
                              disabled={busy}
                              onClick={() => begin("transfer", e)}
                            >
                              {t("Edit transfer", "编辑转账")}
                            </Button>
                          )}
                          <Button
                            variant="outline"
                            color="red.8"
                            disabled={busy}
                            onClick={() => {
                              if (
                                window.confirm(
                                  [
                                    a.name,
                                    peer?.name,
                                    e.date,
                                    formatMoney(
                                      locale,
                                      change.amountMinor,
                                      a.currency,
                                      a.precision,
                                    ),
                                    t(
                                      "Delete this entire entry?",
                                      "确认删除整笔流水？",
                                    ),
                                  ]
                                    .filter(Boolean)
                                    .join(" · "),
                                )
                              )
                                save({
                                  kind: "delete",
                                  id: e.id,
                                  headId: e.headId,
                                });
                            }}
                          >
                            {t("Delete", "删除")}
                          </Button>
                        </Group>
                      )}
                  </Stack>
                );
              })
            ))}
        </Stack>
      ))}
      {!mode && (needsAdvance || needsLoan) && (
        <Stack gap="xs" id="funding-guide">
          {!hasAsset && (
            <Text size="sm">{t(
              "To lend, advance or borrow, open an asset account for payments first.",
              "替人垫付、借出或借入前，先新建一个用于收付款的资产账户。",
            )} · {currency}</Text>
          )}
          {hasAsset && needsAdvance && (
            <Button variant="light" disabled={busy} id="prepare-advance"
              onClick={() => { begin("open"); setKind("receivable"); }}>
              {t("Lend or advance · Open receivable account", "借出或垫付 · 新建应收账户")}
            </Button>
          )}
          {hasAsset && needsLoan && (
            <Button variant="light" disabled={busy} id="prepare-loan"
              onClick={() => { begin("open"); setKind("liability"); }}>
              {t("Borrow · Open liability account", "借入 · 新建负债账户")}
            </Button>
          )}
        </Stack>
      )}
      {!mode && (
        <Group>
          <Button
            id="account-open"
            disabled={busy}
            onClick={() => begin("open")}
          >
            {titles.open}
          </Button>
          {active.length > 1 && (
            <Button
              id="account-transfer"
              variant="light"
              disabled={busy}
              onClick={() => begin("transfer")}
            >
              {titles.transfer}
            </Button>
          )}
          {!!active.length && (
            <Button
              id="account-adjust"
              variant="outline"
              disabled={busy}
              onClick={() => begin("adjust")}
            >
              {titles.adjust}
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
          <Stack>
            <h3>{edit ? t("Edit transfer", "编辑转账") : titles[mode]}</h3>
            {mode === "open" ? (
              <>
                <TextInput
                  label={t("Account name", "账户名称")}
                  id="account-name"
                  required
                  value={name}
                  onChange={(e) => setName(e.currentTarget.value)}
                />
                <Select
                  label={t("Type", "类型")}
                  allowDeselect={false}
                  data={Object.entries(kinds).map(([value, label]) => ({
                    value,
                    label,
                  }))}
                  value={kind}
                  onChange={(v) => v && setKind(v as typeof kind)}
                />
              </>
            ) : (
              <>
                <Select
                  label={
                    mode === "adjust"
                      ? t("Account", "账户")
                      : t("From", "转出账户")
                  }
                  allowDeselect={false}
                  data={choices}
                  value={from}
                  onChange={(v) => {
                    if (v) {
                      setFrom(v);
                      if (v === to) setTo(from);
                    }
                  }}
                />
                {mode === "transfer" && (
                  <Select
                    label={t("To", "转入账户")}
                    allowDeselect={false}
                    data={choices.filter((c) => c.value !== from)}
                    value={to}
                    onChange={(v) => v && setTo(v)}
                  />
                )}
              </>
            )}
            <TransactionDate
              id="account-date"
              name="date"
              label={
                mode === "open"
                  ? t("Opening date", "期初日期")
                  : t("Date", "日期")
              }
              value={date}
              onChange={setDate}
              required
              error={false}
              feedback="account-help"
            />
            <Text size="sm" id="account-help">
              {mode === "open"
                ? t(
                    "Use a negative opening balance for money owed.",
                    "日初欠款填负数。",
                  )
                : mode === "adjust"
                  ? t(
                      "Enter the difference. A negative amount reduces the balance.",
                      "填写差额，负数表示调低余额。",
                    )
                  : t(
                      "Transfers are neither income nor spending and do not settle individual debts. Use Repay or Collect for a specific entry.",
                      "内部转账不计收入或支出，也不会核销原单。请用还款或收回逐笔核销。",
                    )}
            </Text>
            <TextInput
              id="account-amount"
              label={
                (mode === "open"
                  ? t("Opening balance", "期初余额")
                  : mode === "adjust"
                    ? t("Difference", "调整差额")
                    : t("Amount", "金额")) +
                " · " +
                currency
              }
              inputMode={mode === "transfer" ? "decimal" : "text"}
              value={amount}
              required
              onChange={(e) => setAmount(e.currentTarget.value)}
            />
            {mode !== "open" && (
              <TextInput
                id="account-notes"
                label={
                  mode === "adjust" ? t("Reason", "原因") : t("Notes", "备注")
                }
                required={mode === "adjust"}
                value={notes}
                onChange={(e) => setNotes(e.currentTarget.value)}
              />
            )}
            <Group>
              <Button
                id="account-save"
                type="submit"
                loading={busy}
                disabled={
                  !date ||
                  (mode === "open"
                    ? !name.trim()
                    : mode === "adjust"
                      ? !notes.trim()
                      : !from || !to || from === to)
                }
              >
                {t("Save", "保存")}
              </Button>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setMode(null);
                  setProblem("");
                }}
              >
                {t("Cancel", "取消")}
              </Button>
            </Group>
          </Stack>
        </form>
      )}
      {problem && <Text role="alert">{problem}</Text>}
      <FxPanel />
      {book && <Claims book={book} />}
    </Stack>
  );
}
