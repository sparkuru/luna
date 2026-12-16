# 明细、搜索与录入样例实施顺序

1. 须先完成 ui-mantine。获批并启动后完整读取 component-guidelines.md，核对 hako 与 .devhome。
2. 拆分 shell.tsx、ledger.tsx、entry.tsx 的路由、筛选与草稿状态。验证切账后迟到响应、隐藏金额、空态和满账本。
3. 用 BrowserOS Neo 记录桌面和窄屏操作，对照以下自动化用例，失败保留 trace。按父计划执行构建和受影响宿主检查，UI 变更前生成任务设计建议。

`./hako npm run test:web -- tests/e2e/entry-form-polish.spec.ts tests/e2e/mobile-ledger-redesign.spec.ts tests/e2e/react-state.spec.ts tests/e2e/ux-query-budget.spec.ts --project=chrome --project=chrome-narrow`

4. 逐项在 validation.md 记录实测结果、环境和缺口，独立复核后交付。
