<!-- TRELLIS:START -->
# Trellis Instructions

These instructions are for AI assistants working in this project.

This project is managed by Trellis. The working knowledge you need lives under `.trellis/`:

- `.trellis/workflow.md` — development phases, when to create tasks, skill routing
- `.trellis/spec/` — package- and layer-scoped coding guidelines (read before writing code in a given layer)
- `.trellis/workspace/` — per-developer journals and session traces
- `.trellis/tasks/` — active and archived tasks (PRDs, research, jsonl context)

If a Trellis command is available on your platform (e.g. `/trellis:finish-work`, `/trellis:continue`), prefer it over manual steps. Not every platform exposes every command.

If you're using Codex or another agent-capable tool, additional project-scoped helpers may live in:
- `.agents/skills/` — reusable Trellis skills
- `.codex/agents/` — optional custom subagents

Managed by Trellis. Edits outside this block are preserved; edits inside may be overwritten by a future `trellis update`.

<!-- TRELLIS:END -->

<!-- TRELLIS-PLUS:PROJECT-START -->
## Project-owned Trellis Plus policy

Before repository work, after a substantial interruption, before commit/archive,
and when choosing subsequent work, read `.trellis/spec/trellis-plus/index.md`
and `.trellis/mainline.md`. Read every applicable detail named by the index;
preview work also requires `development.md` and `preview-console.md` from that
policy directory. A listed path is not proof that its contents were loaded.

For a normal task, register applicable detail files explicitly in both implement
and check context; Markdown links alone are insufficient. For explicitly
authorized work without a task, read the same policy directly and do not create
a task just to carry context. Keep this project-authored section outside the
Trellis-managed block when reconciling updates.
<!-- TRELLIS-PLUS:PROJECT-END -->

## Git 分支管理

禁止创建本地或远程 Git 分支。主代理、子代理和自动化工具只能在主分支 `moonlight` 上开发和提交。
Trellis 提示任务分支与基准分支相同时，按[归档规约](.trellis/spec/trellis-plus/commit-policy.md)处理，禁止为通过校验而新建分支。

## diy

1. use browseros-neo for web testing

## Android 测试设备

用户指定设备时按指定目标测试。未指定时，优先通过 `ssh lab-aio` 使用
`/opt/android-qemu/` 下的 Android 10–16 模拟器，按测试场景选版本。

### 共享模拟器

以下以 Android 16 为例，其他版本替换命令中的版本号。先检查状态，已有运行实例时跳过启动。

```sh
ssh lab-aio 'cd /opt/android-qemu && ./lab.sh status 16'
# 仅在实例已停止时启动
ssh lab-aio 'cd /opt/android-qemu && ./lab.sh start 16'
ssh lab-aio 'cd /opt/android-qemu && ./lab.sh status 16'
# 等待状态变为 running 后核对系统版本
ssh lab-aio 'cd /opt/android-qemu && ./lab.sh adb 16 shell getprop ro.build.version.release'
```

启动是异步的。若迟迟未就绪，在远端同一目录运行 `./lab.sh logs 16`。
测试结束后，仅对本次启动且无人共用的实例执行 `./lab.sh stop 16`。关机后用户数据仍会保留。

模拟器和 ADB 位于隔离网络中，统一通过远端 `./lab.sh adb 16` 操作，无需启动宿主机共享 ADB。
这些 AOSP x86_64 镜像适合验证离线行为。外部 HTTPS 同步需改用能访问测试服务的授权设备。

### 实体设备

需要真机或厂商系统时，可选以下设备。连接前核对本次测试范围，使用
`adb devices -l` 确认设备在线及 product，后续操作用 `adb -s <serial>` 指定目标。

| 设备 | ADB product | 连接方式 |
| --- | --- | --- |
| Android 11 开发板 | `rk3568_firefly_aioj` | `adb connect 192.168.9.14:5555` |
| Android 13 手机 | `lineage_kugo` | 从已连接设备中选择 |
| Android 15 手机 | `xagapro` | 从已连接设备中选择 |

### Luna 测试要求

- 按 [Android 运行时规范](.trellis/spec/frontend/android-runtime.md) 构建和验证 APK。
  与已有 Luna 共存时，构建和导出均设置 `LUNA_ANDROID_APPLICATION_SUFFIX=.lan`，
  安装 `artifacts/android/luna-lan-debug.apk`（`majo.im.luna.lan`）。
- 仅使用合成账本和测试账号，保留已有应用及数据。`scripts/smoke-android.ts`
  会执行 `pm clear`，仅在仓库专用的可丢弃 AVD 上运行，禁止指向共享模拟器或真机。
- 按改动核验已安装 APK 的离线启动、重启后账本读取、系统文件选择或返回键行为。
  记录设备类型、Android 和 WebView 版本及实测结果。Web 窄屏测试不能替代 APK 验证。
