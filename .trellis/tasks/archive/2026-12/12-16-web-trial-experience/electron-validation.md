# Electron Linux x64 回归 · 2026-12-16

在独立临时源码副本执行 `./hako npm run build`，随后同步筛选标签等改动，执行 `./hako npm run make`。ZIP 构建完成时与工作树 src 递归对比一致。解压 ZIP 后 app.asar 的 SHA-256 为 `34b9751691b65d05c6b676dcf1f04fd6137a81803eef5381621b34778e812dac`。原工作树 out 和用户账本未使用。

Xvfb 下使用默认 Chromium 沙箱、隔离 HOME、XDG_CONFIG_HOME 和合成账本，LUNA_LEDGER_PACKAGE 指向解压目录。

- `xvfb-run -a node_modules/.bin/tsx scripts/smoke-electron.ts` 返回 LUNA_PACKAGED_STORAGE_SMOKE_OK，覆盖启动、IPC、设置、隐私、加密备份导入、会话隔离与 SQLite 重开。
- 在临时副本扩展 smoke-electron-file-input.ts 探针，选取 1×1 PNG，保存交易并解密读回。搜索不存在的商户时列表清空，搜索 Packaged 恢复记录，收起筛选并点击标签成功移除条件。进入设置后检测到 9 个入口，切至最后一项验证 aria-current。输出 FILTER_SETTINGS_OK 9 和 LUNA_PACKAGED_FILE_INPUT_SMOKE_OK。

文件选择由 Playwright 接管，未评估系统文件对话框、读屏或主观视觉效果。
