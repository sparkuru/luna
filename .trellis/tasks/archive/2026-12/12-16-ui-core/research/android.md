# Android 16 短屏验证

2026-12-16，lab-aio 共享 AOSP x86_64，Android 16，720×1280，WebView com.android.webview 133.0.6943.137。启动前模拟器已停止。默认网络 none。仅使用既有合成账本 Mantine16Trial（英文、USD），以下 12 单位未验证人民币格式。

先备份仓库四个 Android 产物，在私有临时源码副本核对 Compose 的 /output 指向该副本。构建和导出均设置 LUNA_ANDROID_APPLICATION_SUFFIX=.lan。原 majo.im.luna.lan 的 base.apk SHA-256 与备份 90a79a60… 一致。逐包核对 sidecar 和 apksigner 签名证书 SHA-256 0365329f414202e766ae38e4bb2a5ee3007bf44dbc30cfa3d81962a6e054b589 后 install -r，未清数据。

- 初版 1230dc40… 在 Record → Food 后，1/2 起点 y1110，保存按钮位于 y1068–1168，需额外滑动。保存后离线重启，Food -$12.00 仍可读。
- 自动滚动版 fd85a56a… 五次点击保存，支出 $12→$24，两条记录。键盘 y516–1054 完整可见，但输入金额滚出视口。商户输入 TrialMeal 时系统 IME 可见，返回键先收起 IME，再返回明细，重开仍保留草稿。强停冷启后已保存的两笔共 $24 仍可读。
- 最终 APK SHA-256 d041bbe0ef9366c1f03f91c7f81f39cae55b109767b6a351e0f022078bda6931。已打开账本，ADB 发送五次独立触点 Record (360,1100) → Food (140,565) → 1 (110,775) → 2 (275,775) → Save (360,1100)。无滑动或额外确认。截图核对键盘和保存完整可见，标题右侧显示 12，mInputShown=false。保存后另点显示支出，$24→$36，2→3 条。
- 新建另一草稿 Food、1，BACK 后重开保留选中项和 1。展开 More details 输入商户 TrialMeal，系统 IME 为 true，BACK 后为 false，字段值保留，再次 BACK 收起编辑。离线强停、冷启后同名账本显示三笔 Food 各 -$12，支出 $36。未验证进程死亡后未提交草稿。
- 仓库四个产物与备份逐字节相同，测试时临时副本 src/renderer 与工作树一致。已清理远程临时 APK 和 UI 树，确认无其他操作后停止本次启动的模拟器，保留应用和数据。
