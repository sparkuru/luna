# 三端集成验收设计

生产 Web、打包 Electron 与安装版 Android 分开验证。记录 Android 版本、WebView、IME、返回及文件选择。共享设备禁止清数据，仅用隔离测试账号。

遵循[整体架构与回退约束](../../../12-16-frontend-migration/design.md)。只使用合成数据，不更改存储与协议。
