# 统计、预算与管理页面迁移实施顺序

1. 须先完成 ui-core 并取得双端样例评审通过。获批并启动后完整读取 component-guidelines.md，核对 hako 与 .devhome。
2. 逐路由切换并清理已无调用的旧控件和样式。保留宿主能力差异及账户隔离。
3. 用 BrowserOS Neo 记录桌面和窄屏操作，对照以下自动化用例，失败保留 trace。按父计划执行构建和受影响宿主检查，UI 变更前生成任务设计建议。

`./hako npm run test:web -- tests/e2e/mobile-statistics-budget.spec.ts tests/e2e/settings-interface.spec.ts tests/e2e/ledger-tools.spec.ts tests/e2e/server-account.spec.ts --project=chrome --project=chrome-narrow`

4. 逐项在 validation.md 记录实测结果、环境和缺口，独立复核后交付。
