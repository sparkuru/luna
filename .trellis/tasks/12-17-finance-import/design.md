# P2 设计要点

底层支持 1–20 个分项，录入页只写一项，多分类编辑受限。

开放拆分录入、编辑和查询。提供字段映射、导入预览、异常行、重复提示、确认及批次对账。

重点核对 src/renderer/features/entry.tsx、src/shared/ledger-query.ts。遵循[整体契约](../12-17-personal-finance/design.md)，以整笔交易为一致性边界。保留原始副本，升级或恢复校验失败时停止替换，不降级重写未知字段。
