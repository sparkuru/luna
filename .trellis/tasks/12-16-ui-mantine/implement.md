# Mantine 接入与控件检查实施顺序

1. 须先完成 ui-baseline。获批并启动后完整读取 component-guidelines.md，核对 hako 与 .devhome。
2. 在渲染入口隔离旧样式，核对依赖与锁文件。按文件登记存量，覆盖 app、features 和共享目录。保持 CSP，验证 WebView 与 Electron，失败撤回接入和依赖。
3. 用 BrowserOS Neo 记录桌面和窄屏操作，对照以下自动化用例，失败保留 trace。按父计划执行构建和受影响宿主检查，UI 变更前生成任务设计建议。

`./hako npm run test:web -- tests/e2e/privacy-and-web.spec.ts tests/e2e/accessibility.spec.ts --project=chrome --project=chrome-narrow`

4. 逐项在 validation.md 记录实测结果、环境和缺口，独立复核后交付。
