import { Accordion, Stack, Text } from "@mantine/core";
import { isSettlement } from "../../shared/claims";
import type { Transaction } from "../../shared/domain";
import { useApp } from "../data/local";
import { formatDate, formatMoney } from "../i18n";
import styles from "./ledger.module.css";

export function TransactionTrace({
  transaction,
}: {
  transaction: Transaction;
}) {
  const { snapshot, locale } = useApp();
  const t = (en: string, zh: string) => (locale === "zh-CN" ? zh : en);
  const book = snapshot.finance;
  const current = book?.entries.find(
    (e) => e.id === transaction.id && e.headId === transaction.financeHeadId,
  );
  const claim = book?.claims.find(
    (c) =>
      c.originId === transaction.id || c.settlementIds.includes(transaction.id),
  );
  const origin = claim
    ? book?.entries.find((e) => e.id === claim.originId)
    : current;
  const counter = book?.accounts.find((a) => a.id === claim?.accountId);
  const unavailable = t(
    "Cannot verify the original transaction.",
    "无法核对原流水。",
  );
  const funding = t("Funding account", "资金账户");
  if (
    !book ||
    !current ||
    !origin ||
    (isSettlement(transaction.id) && !claim)
  ) {
    return (
      <div>
        <dt>{funding}</dt>
        <dd>{unavailable}</dd>
      </div>
    );
  }

  const settlements = book.entries.filter((e) =>
    claim?.settlementIds.includes(e.id),
  );
  const receivable = counter?.kind === "receivable";
  // A personal write-off reduces the receivable without bringing in cash.
  const writtenOff = settlements.reduce(
    (sum, e) =>
      e.movements.length === 1
        ? sum - BigInt(e.movements[0]!.amountMinor)
        : sum,
    0n,
  );
  const amount = (n: string) =>
    counter && formatMoney(locale, n, counter.currency, counter.precision);
  const archived = current.movements.some((m) =>
    book.accounts.some((a) => a.id === m.accountId && a.archived),
  );
  const reasons = [
    claim?.settlementIds.length &&
      t(
        "Undo linked settlements in account history before changing the original.",
        "原单已关联收还记录，需先在账户流水中撤销关联记录。",
      ),
    current.fx &&
      t(
        "Currency conversions cannot be edited here.",
        "涉及外币换算，无法在这里编辑。",
      ),
    current.movements.length > 1 &&
      t(
        "Multiple accounts are linked. Only the whole record can be deleted from account history.",
        "涉及多个账户，无法单独修改。请在账户流水中整笔删除。",
      ),
    archived &&
      t(
        "Reopen the archived account before editing.",
        "请先恢复已归档的账户再编辑。",
      ),
    !!current.attachments.length &&
      t(
        "Account records with images cannot be edited here.",
        "带图片的账户流水无法在这里编辑。",
      ),
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <>
      {current.movements.map((m) => {
        const a = book.accounts.find((item) => item.id === m.accountId);
        return (
          <div key={m.accountId}>
            <dt>
              {a?.name ?? funding}
              {a?.kind === "asset" &&
                m.amountMinor.startsWith("-") &&
                t(" paid", "付出")}
            </dt>
            <dd>
              {a
                ? formatMoney(locale, m.amountMinor, a.currency, a.precision)
                : unavailable}
            </dd>
          </div>
        );
      })}
      {claim &&
        (claim.invalid ||
        !counter ||
        settlements.length !== claim.settlementIds.length ? (
          <div>
            <dt>{t("Settlement", "收还情况")}</dt>
            <dd>{unavailable}</dd>
          </div>
        ) : (
          <>
            {settlements.length > 0 && (
              <>
                <div>
                  <dt>
                    {receivable
                      ? t("Original receivable", "原始应收")
                      : t("Original debt", "原始欠款")}
                  </dt>
                  <dd>{amount(claim.principalMinor)}</dd>
                </div>
                <div>
                  <dt>
                    {receivable
                      ? t("Collected", "已收")
                      : t("Repaid", "已还本金")}
                  </dt>
                  <dd>
                    {amount(
                      String(
                        BigInt(claim.principalMinor) -
                          BigInt(claim.remainingMinor) -
                          writtenOff,
                      ),
                    )}
                  </dd>
                </div>
                {writtenOff > 0n && (
                  <div>
                    <dt>{t("Written off", "转为自付")}</dt>
                    <dd>{amount(String(writtenOff))}</dd>
                  </div>
                )}
              </>
            )}
            <div>
              <dt>
                {receivable
                  ? t("Awaiting collection", "待收")
                  : t("Outstanding debt", "待还")}
              </dt>
              <dd>
                <strong>
                  {claim.remainingMinor === "0"
                    ? t("Settled", "已结清")
                    : amount(claim.remainingMinor)}
                </strong>
              </dd>
            </div>
          </>
        ))}
      <div className={styles.detailNote}>
        <dt>{t("Account history", "账户流水")}</dt>
        <dd>
          <Accordion variant="contained">
            <Accordion.Item value="trace">
              <Accordion.Control>
                {t("Full transaction", "查看整笔流水")}
              </Accordion.Control>
              <Accordion.Panel>
                {[origin, ...settlements].map((e) => (
                  <Stack key={e.id} gap="xs" py="xs">
                    <Text fw={600}>
                      {formatDate(locale, e.date)} ·{" "}
                      {e === origin
                        ? t("Original", "原单")
                        : t("Settlement", "收还记录")}
                    </Text>
                    {e.movements.map((m) => {
                      const a = book.accounts.find(
                        (item) => item.id === m.accountId,
                      );
                      return (
                        <div key={m.accountId} className={styles.traceRow}>
                          <span>{a?.name}</span>
                          <strong>
                            {a
                              ? a.currency +
                                " " +
                                formatMoney(
                                  locale,
                                  m.amountMinor,
                                  a.currency,
                                  a.precision,
                                )
                              : unavailable}
                          </strong>
                        </div>
                      );
                    })}
                  </Stack>
                ))}
              </Accordion.Panel>
            </Accordion.Item>
          </Accordion>
          {reasons && (
            <Text mt="xs" size="sm" c="dimmed">
              {reasons}
            </Text>
          )}
        </dd>
      </div>
    </>
  );
}
