# 三端集成验收实施顺序

1. 须先完成 ui-pages。获批并启动后完整读取 component-guidelines.md，核对 hako 与 .devhome。
2. 生产 Web、打包 Electron 与安装版 Android 分开验证。记录 Android 版本、WebView、IME、返回及文件选择。共享设备禁止清数据，仅用隔离测试账号。
3. 用 BrowserOS Neo 记录桌面和窄屏操作，对照以下自动化用例，失败保留 trace。按父计划执行构建和受影响宿主检查，UI 变更前生成任务设计建议。

`./hako npm run test:web -- tests/e2e/offline-and-storage.spec.ts tests/e2e/ledger-sync.spec.ts tests/e2e/local-ledger-catalog.spec.ts --project=chrome --project=chrome-narrow`

4. 逐项在 validation.md 记录实测结果、环境和缺口，独立复核后交付。
