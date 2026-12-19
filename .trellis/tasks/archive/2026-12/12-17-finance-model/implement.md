# P1 执行顺序

1. 核对前置阶段（P0）与当前代码，按[父计划](../../../12-17-personal-finance/implement.md)补齐启动检查。
2. 列出同币种守恒、手续费和汇兑例外，再核对 SQLite、同步、备份读写与版本协商，最后验证混合版本。
3. 针对 src/shared/domain.ts、ledger-sync.ts、ledger-crypto.ts 执行父计划的分层检查及 `git diff --check`。记录以下验收结果和未测边界。

无账户旧账往返不丢字段。转账两端共同提交或回退。并发修改与删除不出现单边扣款，旧客户端不能覆盖不识别的新格式。
