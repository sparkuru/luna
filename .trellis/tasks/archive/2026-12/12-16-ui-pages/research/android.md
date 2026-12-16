# Android 16 安装包与离线恢复（2026-12-16）

lab-aio 共享 AOSP x86_64，720×1280，Android 16，com.android.webview 133.0.6943.137。开始时已停机，本次启动。检查开始及结束均为 Active default network: none。仅使用英文 USD 合成账本 Mantine16Trial，未连接服务器。

## 构建与升级

先备份 artifacts/android 原四个文件，私有临时源码副本中使用 docker/compose.android.yaml，核对 /output 指向副本。构建与导出都设置 LUNA_ANDROID_APPLICATION_SUFFIX=.lan。新包和 sidecar 单独置于 ignored artifacts/android/frontend-migration/，luna-lan-debug.apk SHA-256 为 e82ba6e972a4ce4987738131a6ea5e35677333e91095390421f2ea7d9a84795f，校验通过。原四个文件与备份一致。构建后 styles.css 另有仅匹配 web 的统计换行和月份按钮宽度修正，本包不包含该两条变更。

原 majo.im.luna.lan 的 base.apk 与 ui-core 的 d041bbe0… 一致。两版 apksigner 证书 SHA-256 都是 0365329f414202e766ae38e4bb2a5ee3007bf44dbc30cfa3d81962a6e054b589。经 ./lab.sh adb 16 install -r 原位升级，冷启 1198 ms，未清数据。

## 实测

1. 原账本三笔，金额默认隐藏，显示后月支出 $36。Record → Food → 1 → 2，展开更多，商户键入 TrialPages。系统 IME 显示，BACK 后 mInputShown 从 true 变 false。Choose files 打开 com.android.documentsui.picker.PickActivity，BACK 取消，金额 12 和商户保留。
2. 再次选择测试夹具 1×1 PNG（68 字节），显示 1 images ready，保存。Statistics → Month → Spending 为 $48，日均 $3。删除下载目录中的夹具原图，强停并离线冷启，四笔可读，TrialPages 为 Food -$12.00，详情 View 1 images 可打开图片预览，BACK 逐层返回。
3. Settings → Encrypted backup → Save encrypted backup，输入测试密码，经系统文件选择器保存到空 Downloads。界面回报 Encrypted backup saved，生成 4831 字节 .luna-backup。Settings → Account → Local ledger copies → Import backup into a new ledger，新建隔离空白账本后选择文件、输入密码、勾选恢复确认。恢复后出现四条原记录，TrialPages 可打开附件预览。
4. 只在新副本额外记 Food $1，确认五条。Settings → Local ledgers 中两个同名 OPFS 账本均为 Local only，选 Original local ledger → Open local copy，核对仍为四条各 $12。保留两本合成数据，当前为原账本，清理本次生成的外部备份、夹具及传输文件，确认无他人操作后停止模拟器。

本次验证本地副本隔离，未验证真实帐号隔离、同步冲突、外网、实体设备、跨版本 WebView、中文输入法或读屏。单像素测试图只核对附件可选、持久化与恢复后预览入口，未做像素级比对。
