# 执行顺序

1. 获批后启动任务。BrowserOS Neo 用合成数据核对本地基线，记录截图与现状差异。
2. 调整 ledger.tsx 和 ledger.module.css 的标签及列布局，再调整 budget.tsx 和统计样式。复用现有逻辑。回退时仅撤销本轮对应布局差异。
3. 运行 ./hako npm run typecheck 及 ./hako npm run test:web -- --project=chrome --project=chrome-narrow -g 'statistics|category drilldown|ledger rows|trial ledger'，按实际用例名核对覆盖。沿用现有专项，不新增镜像实现的测试。
4. BrowserOS Neo 对照五图检查桌面和 375px 窄屏，含附件混排、长金额、键盘及触控、切换和空态。记录失败证据及未覆盖项，git diff --check 后交付对比。Web 验收不代表 APK 实测。
