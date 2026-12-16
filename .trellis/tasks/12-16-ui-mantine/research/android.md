# Android 16 离线启动复核（2026-12-16）

- 使用 Compose android-apk 两阶段构建和导出，均设置 LUNA_ANDROID_APPLICATION_SUFFIX=.lan。主题追加 TextInput、Select、DatePickerInput、MonthPickerInput 的 lg 默认值后重新构建，theme.tsx SHA-256 为 490020f3de6b4d5fd950dc6cd0f76d1712a33a616f873afad854b0c4258cfb65。APK 90a79a60aafa348078d7ff67763ea1461f7c3c2ffae2ba34e8d7d5ff9ec00b49，sidecar 校验通过。
- lab-aio 共享 AOSP x86_64 Android 16，720×1280，com.android.webview 133.0.6943.137。原先关机，启动后没有 Luna 包，默认网络为 none。通过 lab.sh adb 16 安装 majo.im.luna.lan，冷启动成功。UIAutomator 读取 Welcome to Luna，使用系统输入法填入合成账本 Mantine16Trial，关闭键盘并创建，看到 2026-12、0 shown、金额隐藏。force-stop 后重新打开，默认网络仍为 none，读取同名账本、月份、四项导航和 Record。未清数据。
- 重启进程日志未见 Refused、Uncaught 或 FATAL EXCEPTION。WebView 提示 connect-src 的 http://[::1]:* 和 meta 的 frame-ancestors 被忽略。仅证实集成主题的实际入口、离线建账和重启，未验证独立组件样例的弹层和日期控件，也未验证原生选文件。
- 产物偏差：Compose run 的 /output 临时覆盖没有生效，仓库 ignored artifacts/android/luna-lan-debug.apk 及其 .sha256 被刷新。10 月清单记载的 5169468 字节、78e75dd67852d5fd36a3e43fc113b13b38ae4330c0f690c5fe15daef8e1dc3d8 在仓库中未找到可还原副本。标准 luna-debug.apk 及其 sidecar 与原清单一致。
