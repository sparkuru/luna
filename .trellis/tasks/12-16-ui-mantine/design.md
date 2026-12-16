# Mantine 接入与控件检查设计

在渲染入口隔离旧样式，核对依赖与锁文件。按文件登记存量，覆盖 app、features 和共享目录。保持 CSP，验证 WebView 与 Electron，失败撤回接入和依赖。

遵循[整体架构与回退约束](../12-16-frontend-migration/design.md)。只使用合成数据，不更改存储与协议。
