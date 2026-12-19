# P6 执行顺序

1. 核对前置阶段（P3、P5）与当前代码，按[父计划](../../../12-17-personal-finance/implement.md)补齐启动检查。
2. 先确定舍入与缺价处理，再接外币流水、换汇和估值。核对离线恢复后金额一致。
3. 针对 src/shared/domain.ts、ledger-statistics.ts 执行父计划的分层检查及 `git diff --check`。记录以下验收结果和未测边界。

1,000 SGD 换入 5,380 CNY，3 SGD 手续费单列。20 USD 实扣 145.60 CNY。改估值不改历史消费。缺汇率明确标出，零小数币种不丢精度。
