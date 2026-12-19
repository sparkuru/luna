# P3 设计要点

支付渠道不能唯一确定实际扣款账户。

支持按需启用、期初日期、账户流水、转账、校准和归档。支付方式与资金账户分开。

重点核对 src/shared/domain.ts、src/renderer/features/entry.tsx。遵循[整体契约](../12-17-personal-finance/design.md)，以整笔交易为一致性边界。保留原始副本，升级或恢复校验失败时停止替换，不降级重写未知字段。
