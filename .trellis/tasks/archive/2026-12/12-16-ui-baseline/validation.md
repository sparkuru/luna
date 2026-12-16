# 旧版操作基线 · 2026-12-16

产品源码基于 8d313e1。BrowserOS Neo 通过 hako Vite 本机回环端口 45841 访问，127.0.0.1 与 localhost 两个独立来源各建 Luna QA 人民币账本。用现有 lunaLedger 接口填入 12 月 1 日 QA 1 至 QA 18，金额依次 1 至 18 元，第一笔交通，其余餐饮，合计 171 元。复测时日期随测试月平移，同日顺序可能不同。截图由浏览器缩放输出。

## R1 移动呈现

375×800 CSS px，按 mobile-ledger-redesign.spec.ts 选择 clientSurface=mobile，切换显示支出让界面刷新。先确认四项导航和中央记账出现，准备动作不计入录入。点击记账 → 餐饮 → 1 → 2 → 保存交易，共五次，无二次确认。默认当天支出，12 月 16 日新增餐饮 −¥12.00，18 → 19 条，支出 ¥171 → ¥183。没有业务报错。准备时页面切换令旧入口引用失效，未发出点击，刷新引用后开始计数。

[明细](mobile-before.jpg) · [录入](mobile-entry.jpg) · [保存结果](mobile-after.jpg)

截图中键盘末行在固定保存区上方只露出一部分。后续样例需检查 0、小数点和删除键的可见性，同时保住五步路径。浏览器点击不能证明真机触控、IME 或安全区。

## R2 桌面

1280×720 CSS px。从 11 月点下个月进入 12 月，展开筛选，选餐饮，展开更多条件，填最小 3、最大 16，收起筛选，滚到第十行，打开 QA 6，关闭。共 10 个动作（每次填值、滚动各算一次，预先回到 11 月不计）。无业务报错。前后均显示 2026-12、餐饮、≥3、≤16，共 14 条，scrollY 均为 1051.20，目标行距视口顶部均为 319.26 CSS px。返回焦点为 QA 6 的交易详情按钮。

[返回前](desktop-before.jpg) · [详情](desktop-detail.jpg) · [返回后](desktop-after.jpg)

## 独立专项

按 implement.md 命令运行 Chrome 和 Chrome Narrow，56/56 通过，55.1 秒。独立复核指出 intuitive-ledger 使用填值，ux-query-budget 有固定窄屏，mobile-ledger-redesign 单独验证焦点。上述联动结果来自 Neo 实测。R5 的新版对照和审美评审留给 ui-core。仅记录旧版，human-not-needed。未更改产品、测试代码或持久化契约。
