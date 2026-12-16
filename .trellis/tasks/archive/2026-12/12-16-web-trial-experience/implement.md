# 实施计划

1. 新版反馈已记录，用户已批准方案。以 48c363b 为初始基线，BrowserOS Neo 复核三轮截图，先验证展开 31 天明细、四笔账单和已展开筛选。记录 320、375、457、482、494、768、1280、1440px，补测断点两侧。
2. 先提供设置列表、桌面双栏和账单页样例。核对层级与信息密度后调整 setup.tsx、ledger.tsx 和 budget.tsx 中仍可复现的间距问题。检查空、加载、失败重试、禁用、成功、隐私遮罩和键盘路径。
3. 独立实现试用开关与数据初始化。测试普通版、首次访问、刷新、并发、删除全部、导入恢复、已有账本、退出试用及断网重启。异常时关闭开关，保留账本。
4. 运行 ./hako npm run typecheck、./hako npm run check:ui、./hako npm run web:build。用 ./hako env LUNA_TEST_PRODUCTION=1 npm run test:web -- tests/e2e/mobile-statistics-budget.spec.ts tests/e2e/react-state.spec.ts tests/e2e/settings-interface.spec.ts tests/e2e/visual-refinement.spec.ts tests/e2e/local-ledger-catalog.spec.ts 及新增专项复核。共享模块变化时补共享和完整回归。涉及原生呈现则按宿主规范验证 Android 与 Electron。
5. 对照前后截图和操作结果独立复核。提交前核对实际覆盖与缺口。禁止自动发布。
