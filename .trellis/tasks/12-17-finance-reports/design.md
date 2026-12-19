# P5 设计要点

当前月预算按总额记录，分类统计已读取分项。

按分项计算分类预算，分别展示收支、资金流水、应收、负债与净资产趋势。

重点核对 src/shared/ledger-statistics.ts、src/renderer/features/budget.tsx。遵循[整体契约](../12-17-personal-finance/design.md)，以整笔交易为一致性边界。保留原始副本，升级或恢复校验失败时停止替换，不降级重写未知字段。
