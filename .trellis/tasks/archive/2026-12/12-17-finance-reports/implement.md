# P5 执行顺序

1. 核对前置阶段（P2、P4）与当前代码，按[父计划](../../../12-17-personal-finance/implement.md)补齐启动检查。
2. 先统一查询和统计口径，再接分类预算与趋势，核对月界、期初和回溯编辑。
3. 针对 src/shared/ledger-statistics.ts、src/renderer/features/budget.tsx 执行父计划的分层检查及 `git diff --check`。记录以下验收结果和未测边界。

586 元消费只扣一次总预算，三类分别扣 236、180、170。内部转账、偿还本金及收回垫款不占预算。资产 91,200 减负债 8,600 得净资产 82,600。
