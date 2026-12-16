# Electron Linux x64 迁移与集成验证 · 2026-12-16

## 构建与边界

在 .devhome 内创建私有副本，复制 src、scripts、node_modules、package.json 和锁文件、tsconfig、Forge/Vite 配置及 license。用 `./hako npm --prefix "$copy" run package` 打包，完成后与当前 src 递归比较无差异。保留原 out、.vite 和用户账本。测试使用 Xvfb、默认 Chromium sandbox、临时 HOME 和 XDG_CONFIG_HOME 或专用 smoke userData，Electron 44.9.3 / Chromium 152.0.7977.167，均为合成数据。

| Linux x64 包 | resources/app.asar SHA-256 |
| --- | --- |
| 本地旧包副本，原文件时间 2026-10-22，未推定源码提交 | 67cc30bcff9aaa1a9c06c383b2591bbb8b2f1ecba2921f4f672f790b2fb9caa0 |
| 本轮新包 | 6ef4b19b587fd1422bf59bccad12085f59279e34a8061e87199f30bc50bd27bb |

## 原包烟测

设置 LUNA_LEDGER_PACKAGE 指向副本 out。以下命令最终均退出 0。

- `xvfb-run -a node_modules/.bin/tsx scripts/smoke-electron.ts` 返回 LUNA_PACKAGED_STORAGE_SMOKE_OK。含 IPC、表单写入、CNY、语言与隐私、备份恢复、会话隔离、加密及重开。
- `xvfb-run -a node_modules/.bin/tsx scripts/smoke-electron-file-input.ts` 返回 LUNA_PACKAGED_FILE_INPUT_SMOKE_OK。旧脚本点击已移除的 label，等候 filechooser 30 秒超时。主会话改为真实输入、展开更多信息与点击 FileButton 对应按钮后，选择 1×1 PNG、规范化、保存、解密读回通过。Playwright 接管选文件事件，未评估真实 GTK 对话框外观。

## R4 跨版本与完整备份

临时 Playwright Electron 脚本启动三个独立进程，使用同一隔离 HOME，启动后设置 renderer context 离线，不配置同步。通过公开 preload 接口写入与读取，界面验证商户可见。首次临时断言误用正数支出，按实际账本有符号分值修正后从新目录完整复跑退出 0。

1. 旧包在界面新建 CNY 账本，写入 12 月 1 日餐饮支出 3.50 元，退出。
2. 新包直接读到旧商户及 -350 分。用 stageTransactionImage 暂存 1×1 PNG 并在 12 月 16 日写入带图支出 12 元，退出。
3. 再启新包，确认新商户可见、两笔值为 -350 和 -1200 分、解密后 PNG 与原始字节完全一致。用 beginBackupExport、readBackupChunk 和 finishBackupExport 导出带口令的完整备份。创建独立本地 profile，确认无交易，再用 beginBackupImport、appendBackupChunk 和 finishBackupImport 恢复。回执为 3696 字节、1 个附件。恢复后两笔金额及 PNG 字节一致，切回原 profile 也一致。

## R4 账户隔离

用 hako 镜像的 Node 22.23.4 在宿主启动仓库 createApp、内存 SQLite 和 MemoryServerObjectStore，仅监听 127.0.0.1 随机端口。两个一次性合成账号使用同一个临时桌面环境。账号 A 将 7.75 元交易从本地账本复制到服务端后退出，确认 account 为 null。账号 B 登录后对 A 的现有绑定执行 unlock，提供正确的合成账本口令，返回 LUNA_ERROR:server-binding-mismatch。账号 B 从自己的空账本建立绑定，确认两个 profile ID 不同、绑定用户各自正确、B 有零条交易。脚本退出 0。首次调试遇到 tsx 函数序列化问题，且空服务端要求指定来源账本，按实际接口修正了临时夹具。

以上账户检查通过桌面 IPC 调用，未覆盖公网 HTTPS、真实账户、物理跨设备或所有视觉交互。离线检查限定 Chromium 上下文，未断开宿主系统网络。

## R4 补测 · 两个打包桌面客户端显式处理冲突

用当前版本在新私有副本重新打包，仅补验冲突。Linux x64 app.asar SHA-256 为 `477fc5438935345d7e489d16d867574543f179e33ceba5955056be69818b2dca`，打包副本 src 与当前源码递归比较一致。两个独立 Electron 进程运行于 Xvfb，均启用 chromiumSandbox，各有独立 HOME 和 XDG_CONFIG_HOME。用仓库 createApp、内存 SQLite 和 MemoryServerObjectStore 在 127.0.0.1 随机端口提供服务。全程仅用临时合成账号。打包与验证均退出 0。

1. A 创建 2026-12-16 餐饮支出 12.34 元并连接测试服务，B 下载同一账本。核对原始交易相等，两个客户端均为手动同步。
2. 未交换修改前，两端以同一初始版本分别把备注改为 QA Alpha 和 QA Beta。经 A、B、A 同步后各有 1 项冲突，候选分别为上述两值。
3. A 通过 /settings/conflicts 页面核对两个候选，点击含 QA Beta 的候选按钮，等待空冲突提示。再次按 A、B、A 同步，六次同步均返回 synced。
4. 两端冲突列表均为空，均只保留原 ID 的一笔支出，备注 QA Beta、版本 3、金额 -1234 分。两端交易列表深比较一致；经公开加密备份边界导出和解密后，两端完整账本图也深比较一致。

本项通过真实桌面 UI 选择候选，前置造数、同步及结果读取通过公开 IPC。测试范围为同机独立客户端的并发编辑，不含异地网络条件或删除冲突。
