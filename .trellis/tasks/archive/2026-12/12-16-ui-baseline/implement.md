# 旧版操作基线实施顺序

1. 无前置子任务。获批并启动后完整读取 component-guidelines.md，核对 hako 与 .devhome。
2. src/renderer/features/entry.tsx:170–184 新建时日期取本地当天，分类和金额为空，类型来自入口。核实实际入口与分类可见性。仅在隔离浏览器上下文操作，不改产品或测试代码。
3. 用 BrowserOS Neo 记录桌面和窄屏操作，对照以下自动化用例，失败保留 trace。基线用 375px 和桌面各自独立的同源数据副本，先记下当月总额，再录入 12 元并核对支出增加 12 元。桌面选择月份、分类与金额范围，打开非首行详情后返回，记录原行位置、焦点和筛选值。

`./hako npm run test:web -- tests/e2e/intuitive-ledger.spec.ts tests/e2e/mobile-ledger-redesign.spec.ts tests/e2e/ux-query-budget.spec.ts --project=chrome --project=chrome-narrow`

4. 逐项在 validation.md 记录实测结果、环境和缺口，独立复核后交付。
