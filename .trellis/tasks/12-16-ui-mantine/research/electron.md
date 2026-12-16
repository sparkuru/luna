# Electron 桌面兼容性 · 2026-12-16

- 在 .devhome 下创建本次隔离副本，复制 src、scripts、node_modules、包清单、许可及构建配置，通过 `./hako npm --prefix "$copy" run package` 生成 Linux x64 包。原有 out 与 .vite 未用作输出。最终打包、两项宿主烟测和控件验证退出码均为 0。
- 宿主 Xvfb 运行，LUNA_LEDGER_PACKAGE 指向副本的 out。保留默认沙箱，文件和界面检查显式使用 chromiumSandbox，临时 HOME 或 userData 仅含合成账本。实际 Electron 44.9.3、Chromium 152.0.7977.167。
- `xvfb-run -a node_modules/.bin/tsx scripts/smoke-electron.ts` 返回 LUNA_PACKAGED_STORAGE_SMOKE_OK，覆盖 IPC、设置、隐私、备份导入及重开。
- `xvfb-run -a node_modules/.bin/tsx scripts/smoke-electron-file-input.ts` 返回 LUNA_PACKAGED_FILE_INPUT_SMOKE_OK，图片选择、规范化、写入与解密读回通过。初版主题包首次运行打印成功后未正常退出，该次测试进程由代理终止，不计为通过。补齐输入控件尺寸默认值后重新打包，在 60 秒超时限制内自然退出，无清理错误。前次退出问题原因未确认。没有评估真实 GTK 文件对话框外观。
- 用 Playwright Electron 在 Xvfb 启动最终原包，等到 #workspace-name 可见，验证浅色主题及 --mantine-color-indigo-6 为 #4f46e5。随后同一窗口加载本地独立夹具，沿用 src/renderer/index.html 的 CSP，仅将入口指向 tests/fixtures/mantine/build.mjs 的 controls.js 和 controls.css。按 verify.mjs 的 1280×800 断言检查离线按钮颜色、44px 目标、月份、分类、收支、文本、菜单、Modal 与 Drawer 焦点进入、滚动锁、Escape 返回焦点。未记录 CSP 违规或页面异常。夹具没有写入发布包，实际业务页面迁移后仍需复核。
