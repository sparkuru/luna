# P1 交易、账户变动与版本契约验收

## 范围

2026-12-19，P0 已归档。按用户无人值守指令，用独立合成账本验证。普通账本仍写 v3，首次加入账户或资金记录后才写 v4。账户与资金记录独立投影，账户录入、余额与消费视图在后续阶段接入。跨币种尚不允许。协议见 [v4 规范](../../../../spec/backend/ledger-sync-guidelines.md#scenario-optional-finance-records-in-v4)。

## 可复现结果

- hako，Node 22.23.4。typecheck 通过，npm test 239/239，含 P0 三份密文和 v4 完整备份历史图片。原有无账户交易和备注保留，超过安全整数范围的转账用最小单位整数字符串比对。
- SQLite 投影触发器失败与 IndexedDB 配额失败均无单边写入。重开、合并两端相反顺序、编辑与删除并发、选择候选及拒绝过期选择均通过。费用例为支出 3，转出 1003、转入 1000。旧 SQLite 版本检查表保留原行并可记录 4。
- server:typecheck、api:check、test:contracts 6/6、server:test 27/27、test:server-sync 10/10。回环 HTTP 缺任一 v4 能力均拒绝发布，支持时可上传、下载并解密。发布后持最新 ETag 的 v1–v3 写入均被拒绝，原对象不变。S3 依赖 Luna 客户端先读取和条件写，未验证第三方任意写入或外部供应商。
- 生产 Web 构建及 Playwright ledger-tools 桌面与 375px 各 3 项通过。含旧恢复、旧冲突、资金交易修改与删除冲突。两端显示 -5.25 与 5.25，键盘选取后重载，冲突消失，两项变动同时存在。
- Electron 44.9.3，Linux x64，在私有副本构建并制作 ZIP，源码比对一致，Xvfb 默认沙箱 smoke:electron 通过，覆盖 IPC、加密恢复和持久化。整笔回滚由 SQLite 专项验证。
- BrowserOS Neo lab-aio Chrome 155，独立 OPFS。通过公开 API 导入 v4，界面显示删除版本与修改版本，点击保留修改版本，重载后页面及快照均为零冲突。
- Android 16 AOSP x86_64，WebView 133.0.6943.137，.lan APK SHA-256 `a16faeff21e602e32f9e7f4022d686841b4c491ecac713e08e353b306bbd125f`。无默认网络，在独立空账本导入 v4，冲突页无横溢，点击修改版后 1→0，系统返回设置。强停重启后仍无冲突，重新导出解密确认两个父修订、未删除及 -525/+525。恢复原选择与本地 APK。

独立复核通过。用户委托可观测验收，human-not-needed。未推送、部署或读取真实账本。后续余额展示遇账户冲突时须阻止只计算一端。
