# 12 月 17 日 Web 验证

用户批准规划后实施。旧版依据为用户截图和源码，本地修改前未另存截图。BrowserOS Neo 在本地 HTTPS 预览用合成账本检查，2066px 视口三笔交易的金额右端均为 1530.8px，标签单行。两张统计卡底边均为 674.96px。环形切换条形后保留月和支出，单分类占比条为 366×5px，值为 100%。

类型检查、git diff --check 通过。Playwright chrome 和 chrome-narrow 专项 28 项通过，覆盖中英文、320/375/457px 统计控件、放大文字、长金额、图片预览、分类明细与排行。筛选表达式为 narrow statistics|statistics keep aligned|long summaries|image attachments stage|375px home|statistics show the top|every Web route|minimum mobile width|category drilldown。

human-optional。未验证 APK、原生桌面、真实触屏或辅助技术。主题仍锁定浅色，未增加主题切换。未发布。

## 用户追加授权后发布

实际旧版 trial-ae71598，覆盖文件备份 /opt/luna/backups/web-before-e6204f67.yaml。仅通过 /opt/luna/ops/luna-compose 重建 web，镜像 luna-web:trial-ae71598-e6204f67。Web 和 API 健康，存储未重启。公网 HTML、sw.js、主 JS 和 CSS 与本地逐字节相同，API 元数据返回 200。BrowserOS Neo 已加载新脚本。回滚时恢复备份至 /opt/luna/ops/compose.production.yaml，再用同一包装器 up -d --no-deps --no-build web。
