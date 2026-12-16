# Mantine 接入验证

## 交付范围

在共享 renderer.ts 中接入 LunaThemeProvider。core、hooks、dates 同为 8.3.18，dayjs 1.11.23。主题由 theme.tsx 和静态 theme.css 提供。未放宽宿主 CSP，未引入外部字体、远端图片或通用控件包装库。旧页面保持原入口和交互。迁移时需移除旧页面容器针对后代控件的特定选择器。

## 控件和样式

tests/fixtures/mantine 单独构建，复用 Web HTML 的 CSP 与实际渲染器样式，不进入生产入口。官方 core 提供 Button、ActionIcon、TextInput、Select、SegmentedControl、Modal、Drawer、Menu、Stack，dates 提供 MonthPickerInput，图标沿用 Lucide。与项目主题一起验证以下行为。

- BrowserOS Neo 使用回环端口和 375×800、1280×800。输入控件首次实测仅 36px，补齐各官方组件主题默认值后，备注、分类、月份和抽屉金额控件均为 50px。窄屏打开记账抽屉、桌面打开详情后 body overflow 为 hidden，页面无横向溢出。
- `./hako npm run test:ui:controls` 两种宽度通过。初次调试修正样例输出 CSS 文件名及分类输入框定位。正式检查包含主题色、主操作尺寸、中文填值、月份和分类选择、收支切换、菜单、弹层焦点与 Escape 归还、滚轮锁定与解锁、CSP 违规和脚本异常。页面加载后断网操作，中文填值不证明系统 IME 行为。
- 静态检查按相对路径、语法节点指纹和次数登记旧实现，随着迁移缩减。动态传入的属性、间接组合与 CSS 效果仍需人工或浏览器复核。未批准自研例外。

## 运行检查

- 类型检查、Web 生产构建、226 项单测通过。项目原有打包器忽略客户端模块的 use client 指令，未因此停用 CSP。
- 开发 Web 隐私与无障碍专项 12/12 通过。
- `./hako npm run check:ui` 通过，`./hako npm run test:ui` 4/4。独立复核发现对象展开、命名空间和无样式 Provider 可绕过初版规则，修正并增加反例后通过。末次复核补入布局组件与旧表单、月份组件引用的反例，按 37e8be5 的旧源码登记 14 个文件的 292 个节点，夹具已纳入类型检查。
- [Electron 打包、文件输入和控件验证](research/electron.md)通过。初版图片烟测成功标记后进程未退出，最终包验证自然退出，未定位初版退出原因。

## 本地构建产物

Android 导出首次使用 Compose run 的卷参数未替换原挂载，刷新了 ignored 的 artifacts/android/luna-lan-debug.apk 和相应校验文件。标准版及应用数据未覆盖。10 月归档清单记录旧版为 5169468 字节、SHA256 为 78e75dd67852d5fd36a3e43fc113b13b38ae4330c0f690c5fe15daef8e1dc3d8，仓库和 /tmp 未找到同大小副本。后续导出必须先备份现有文件，并核对 Compose 实际输出目录。

生产构建全量浏览器回归 344/344（5 分钟），含离线冷启动。Android 16 已安装 APK 的离线建账与重启通过，详见[设备证据](research/android.md)。两条已有 CSP 指令警告保留，未调宽策略。此阶段验证共享入口及控件兼容性，实际业务弹层在页面迁移后按宿主验证。用户委托可观察验收，human-not-needed，不代表用户审美结论。
