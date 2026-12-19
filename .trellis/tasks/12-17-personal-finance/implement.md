# 分阶段实施

1. 当前仅规划。确认最新方案后按 PRD 前置关系推进，先完成 P0，再冻结 P1 契约。核对当前任务、相关规范及已有变动，逐项记录证据。涉及界面时先完成设计评审与各状态说明。
2. P2 先确定导入来源和错误处理，P3 先确认期初边界。P4 复用账户变动，P5 联合验证分类与余额。P6 评估汇率精度。P7 汇总三端证据。阶段之间不得以计划替代验收。
3. 对代码改动运行 `./hako npm run typecheck`，共享模块变化运行 `./hako npm test`，服务端变化运行 `./hako npm run server:test`。Web 变动使用 BrowserOS Neo 与 `./hako npm run test:web -- --project=chrome --project=chrome-narrow -g '<相关用例>'`。原生变化按平台规范验证实际 APK 与桌面包。
4. 每次格式变化复核 P0 样本、混合版本、同步与恢复。记录运行环境、通过范围和失败复现，执行 `git diff --check`。若金额、附件或版本校验失败，停止升级，保留源数据。
