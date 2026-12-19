工作提交 c9e0af6。Web 入口在收支下，移动端同排以保留键盘空间。分项按最小货币单位相加，12 + 1 保存重载后账户从 200 到 187。删除至单项保留金额分类。
hako typecheck、check:ui 通过。Playwright Chrome 桌面和窄屏共 52 个用例通过。首轮移动键盘 4 例失败，调整后重跑 android-entry-layout 和 category-splits 24 例均通过，另有 account-entry、entry-form-polish、ux-entry-summary 28 例通过。
SSH 本地转发实测见 PRD。BrowserOS Neo 访问局域网预览遇自签名证书 ERR_CERT_AUTHORITY_INVALID，交互验证由 Playwright 完成。未验证原生 APK，未发布线上。
