# P7 执行顺序

1. 核对前置阶段（P0–P6）与当前代码，按[父计划](../../../12-17-personal-finance/implement.md)补齐启动检查。
2. 先建立预期值，再用合成多年账本测加载、查询、同步与恢复，最后逐端复核并列出未覆盖风险。
3. 针对 src/web、src/main、src/shared/full-backup.ts 执行父计划的分层检查及 `git diff --check`。记录以下验收结果和未测边界。

Web、Android、Electron 分别记录版本、数据量和结果。核对各月金额、账户余额、附件、冲突及恢复摘要。容量边界有明确失败提示，缺测项单列。
