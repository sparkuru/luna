# 执行顺序
1. 规划获批并 start 后，完整读取规范，尤其超注入上限的 component-guidelines.md。核对 hako 与 .devhome。在隔离合成账本用 BrowserOS Neo 实测并记录 R1/R2 基线、截图与已有测试映射。先核对实际录入默认值，若需新业务规则则暂停重审。
2. 先做 R0 组件对照表及真实宿主兼容检查。为新增和迁移代码接入 JSX 静态检查，覆盖 features、app 和共享目录，拦截原生通用控件、模拟按钮、未批准的 UI 导入和 unstyled 逃逸。存量按文件登记并随迁移缩减。以违规和合规样例验证检查。独立复核组件来源、样式覆盖和截图，漏检或未批准例外阻断交付。构建 R5 双端明细、详情和录入样例，覆盖满账本、空账本、隐藏金额与保存失败。用同数据前后对照，评审通过再扩展。若旧版已达五步，要求无回退并记录可观察改善。
3. 沿 shell.tsx、ledger.tsx、entry.tsx 拆状态与视图，逐页迁移 styles.css。验证切换账本时迟到响应和草稿隔离。按 design.md 回退失败页面。
4. 迁移统计、预算与管理页面，核对原路由和语义操作。执行 ./hako npm run typecheck 和 ./hako npm run web:build。先用 ./hako npm run test:web -- tests/e2e/privacy-and-web.spec.ts --project=chrome --project=chrome-narrow，按改动补跑相关场景。共享模块变化后运行 ./hako npm test 与 LUNA_TEST_PRODUCTION=1 ./hako npm run test:web。失败保留 trace。
5. R3/R4 复核生产离线重启、旧账本副本、附件备份恢复和隔离同步。按宿主规范检查 Electron 打包及 Android 触控、IME、返回键。缺设备单列未覆盖，禁止使用真实账本或启用语音服务。独立复核后汇总差异，未授权不部署。

以 PRD 子任务顺序为准。基线完成后才接入组件，双端样例评审通过后再推广。
