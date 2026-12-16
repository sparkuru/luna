# 选型依据
- 补充核查：components/ui 只有 button、input、dialog 三个控件文件，features 下七个文件匹配原生控件标签，不能据此认定每处都应替换。候选 [Mantine Core](https://mantine.dev/core/package/) 与[主题](https://mantine.dev/theming/theme-object/)提供带样式控件和集中配置，尚未验证 Luna 兼容性。
- [VoltAgent 目录](https://github.com/VoltAgent/awesome-design-md) 收录品牌设计分析，营销页不能直接证明记账效率。[Mercury](https://getdesign.md/mercury/design-md) 启发浅色底和单一靛蓝动作，[Linear](https://getdesign.md/linear.app/design-md) 启发细线与克制强调，[Wise](https://getdesign.md/wise/design-md) 启发大数字与文字重量对比。舍弃整页暗色、荧光色、巨大标题及品牌素材。
- 本地 UUPM 以 offline personal finance ledger mobile daily expense tracking minimalist accessible blue 生成建议。选取清晰焦点和深蓝对比，拒绝应用商店布局、仅暗色及在线字体。原始输出因项目许可来源未解决不入库。
- ccbe485 静态检查。src/renderer/features/ledger.tsx:514–567 同时持有筛选、正则查询、详情和图片状态。app/shell.tsx 同时处理启动、切换、录入与导航。styles.css 5552 行，现有 web-visual-contract.md 已记录全局链接优先级和 ID 布局覆盖问题。data/local.tsx:13–45 已处理离线查询和身份代次，应复用。行数不能证明性能问题。
- [历史视觉验收](../../archive/2026-10/10-05-visual-refinement/validation.md#eight-dimension-audit) 已有 320–1440、放大字号与焦点证据。未重跑或观察当前设备，效率须实测。
