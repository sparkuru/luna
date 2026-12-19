# Luna 项目主线

## 2026-12-20 个人资产管理体验重整（已完成）

- parent task: .trellis/tasks/archive/2026-12/12-20-finance-ux
- objective: 让日常记账保持轻量、资金去向可追溯。
- owner decision: 依据 .trellis/tasks/12-19-frontend-polish/research/finance-ux-review.md 与 DESIGN.md。用户在 2026-12-20 确认评审后要求创建父子任务并依次推进。仅在 moonlight 开发，限合成账本与本地验证，不部署、不推送，不改变账务算法、存储格式、权限或同步边界。
- mode: paused
- serial authorization: 仅限下列八项，依次验收提交归档。原 frontend-polish 暂停，保留已完成内容与研究。
- next pulse: none，八项已验收归档

| 顺序 | 子任务 | 状态 | 前置 |
|---|---|---|---|
| 1 | 12-20-ux-01-quick · 恢复轻量记账体验 | completed (2d9cb0a) | 无 |
| 2 | 12-20-ux-02-rows · 优化账单阅读宽度 | completed (41af4d7) | 12-20-ux-01-quick |
| 3 | 12-20-ux-03-trace · 贯通交易详情与资金流水 | completed (ab44e23) | 12-20-ux-02-rows |
| 4 | 12-20-ux-04-accounts · 独立账户管理入口 | completed (56de7f4) | 12-20-ux-03-trace |
| 5 | 12-20-ux-05-money · 简化借还、垫付与换汇 | completed (4d89c74) | 12-20-ux-04-accounts |
| 6 | 12-20-ux-06-reports · 整理预算与资产趋势 | completed (1c4be59) | 12-20-ux-05-money |
| 7 | 12-20-ux-07-recovery · 优化首次使用、导入和异常恢复 | completed (0e304fa) | 12-20-ux-06-reports |
| 8 | 12-20-ux-08-consistency · 全局视觉与跨端验收 | completed (126d9d2) | 12-20-ux-07-recovery |


## 2026-12-19 拆分自动合计已完成

[验收记录](tasks/archive/2026-12/12-19-split-auto-total/validation.md)。工作提交 `c9e0af6`，52 个定向用例通过。SSH 转发验证通过，预览使用自签名 HTTPS。未部署。

## 2026-12-19 个人资产管理已完成

[验收汇总](tasks/archive/2026-12/12-17-personal-finance/validation.md)工作提交 `28d348e`，父任务归档 `34db187`。P0–P7 及父任务均为 completed，九项清单与归档链接核验通过。本次串行授权范围完成，无当前任务。未推送、未部署，未接触真实账本。

按无人值守授权启动 [个人资产管理收尾](tasks/archive/2026-12/12-17-personal-finance/prd.md)。

## 2026-12-19 P7 已归档

[P7 验收](tasks/archive/2026-12/12-17-finance-acceptance/validation.md)通过，工作提交 `da84270`，归档 `ba341a1`。综合合成验收通过，7 个月、16 笔收支、17 笔资金交易、11 个账户，三端附件摘要一致。

按无人值守授权启动 [P7](tasks/archive/2026-12/12-17-finance-acceptance/prd.md)。

## 2026-12-19 P6 已归档

[P6 验收](tasks/archive/2026-12/12-17-finance-fx/validation.md)通过，工作提交 `3ab4023`，归档 `7ea42fa`。三端外币账例通过，手动估价与成交独立，缺价明确排除。

按无人值守授权启动 [P6](tasks/archive/2026-12/12-17-finance-fx/prd.md)。

## 2026-12-19 P5 已归档

[P5 验收](tasks/archive/2026-12/12-17-finance-reports/validation.md)通过，工作提交 `c032355`，归档 `bec1167`。分类预算和六个月趋势通过三端验收，净资产 82,600，首次分类限额写入启用 v5。

按无人值守授权启动 [P5](tasks/archive/2026-12/12-17-finance-reports/prd.md)。

## 2026-12-19 P4 已归档

[P4 验收](tasks/archive/2026-12/12-17-finance-claims/validation.md)通过，工作提交 `a2714c5`，归档 `9de8d1f`。四组核销账例通过三端验收，利息单列，已归档账户可恢复。

按无人值守授权启动 [P4](tasks/archive/2026-12/12-17-finance-claims/prd.md)。

## 2026-12-19 P3 已归档

[P3 验收](tasks/archive/2026-12/12-17-finance-accounts/validation.md)通过，工作提交 `f9938c7`，归档 `1786ee9`。三端合成账本净额 85,100，内部转账不计消费，账户归档保留历史。

按无人值守授权启动 [P3](tasks/archive/2026-12/12-17-finance-accounts/prd.md)。

## 2026-12-19 P2 已归档

[P2 验收](tasks/archive/2026-12/12-17-finance-import/validation.md)通过，工作提交 `73b1bbb`，归档 `3b2390c`。合成文本导入、逐行重复确认、批次撤回及分类拆分通过回归，外部模板待确认。

按无人值守授权启动 [P2](tasks/archive/2026-12/12-17-finance-import/prd.md)。

## 2026-12-19 P1 已归档

[P1 验收](tasks/archive/2026-12/12-17-finance-model/validation.md)通过，工作提交 `72d2eef`，归档 `8468b6e`。整笔资金修订、v4 协商和旧版保护通过三端合成验证。后续账户冲突时不得只计转账一端。

## 2026-12-19 无人值守推进

用户要求「自行推进，后续无人值守」，沿用自行实现、测试、验收、回归、本地提交和归档授权。模式 serial，范围为 [个人资产管理](tasks/archive/2026-12/12-17-personal-finance/prd.md) 已建 P1–P7 及父任务收尾。P0 已归档，启动 [P1](tasks/archive/2026-12/12-17-finance-model/prd.md)。按父计划顺序及前置推进，P2 来源未确认时仅用合成样例。遇到不可消除的数据风险、缺失依赖或新产品决策时保留证据，未通过的任务不归档。不触碰真实数据、不推送、不部署。

## 2026-12-19 P0 已归档

用户授权自行实施、测试、验收、回归、提交与归档。工作提交 `379ac05`，归档 `fb67a83`。[P0 验收记录](tasks/archive/2026-12/12-17-finance-compat/validation.md)涵盖旧账恢复、失败保护与三端实测。未发布。主线仍按 guided 推进，下一项 [P1 交易、账户变动与版本契约](tasks/archive/2026-12/12-17-finance-model/prd.md) 前置已满足，尚未启动。

## 2026-12-19 启动 P0

规划与用户更新的 Trellis 0.6.17 已合并提交于 `0f8079d`。按用户确认启动 [P0 旧账兼容与恢复基线](tasks/archive/2026-12/12-17-finance-compat/prd.md)，按用户要求直接在主分支 `moonlight` 上作业。仅使用合成数据，P1–P7 仍待启动。

## 2026-12-17 个人资产管理规划

用户授权整理[五轮文字问答](../docs/README.md)并建立[父任务与 P0–P7 子任务](tasks/archive/2026-12/12-17-personal-finance/prd.md)。九项均为 planning，按 guided 推进。首项为[旧账兼容与恢复基线](tasks/archive/2026-12/12-17-finance-compat/prd.md)。本次不启动实施、不导入真实数据、不发布。

## 2026-12-17 Web 账单与统计精修

[精修任务](tasks/archive/2026-12/12-17-ledger-stats-polish/prd.md)已完成归档，工作提交 `8f3c417`，归档提交 `786ddb0`。用户已确认方案，本地实施和 [Web 专项验证](tasks/archive/2026-12/12-17-ledger-stats-polish/validation.md)完成。用户随后授权发布，luna.majo.im 已更新至 trial-ae71598-e6204f67，API 和存储保持原版本。

## 2026-12-16 Web 试用版

按用户指令重新开放 luna.majo.im，随后将 Web 更新至 48c363b 的 Mantine 版。试用镜像 luna-web:trial-48c363b，原 API 和存储版本保留。停写备份与源目录比对通过，远端备份目录为 /opt/luna/backups/trial-48c363b-20261216113426，含旧 Compose 覆盖配置。公网入口及离线脚本与本地构建一致，BrowserOS Neo 验证新版控件与离线就绪，Web 和 API 健康。后续仅在用户明确要求时更新远端。

[设置、桌面视觉和展示数据](tasks/archive/2026-12/12-16-web-trial-experience/prd.md)已获批准并完成[本地验证](tasks/archive/2026-12/12-16-web-trial-experience/validation.md)，用户认可首轮新版并批准独立审计建议。已完成账单、筛选、设置、备份、统计、日期控件与导航精修，工作提交 85c104d。用户确认后归档于 5a16c15，远端仍为 48c363b。

## 2026-12-16 前端重构与架构重选

用户要求提交全部整理结果并归档[架构规划](tasks/archive/2026-12/12-16-frontend-rearchitecture/prd.md)，工作提交 `31dcd1d`。已确认 [Mantine 与自研审批规则](../DESIGN.md)。已完成分阶段实施与[验收汇总](tasks/archive/2026-12/12-16-frontend-migration/validation.md)。[Android 15 真机补测](tasks/archive/2026-12/12-16-ui-acceptance/android-remote.md)通过远程冲突与账号隔离，该次补测结束时曾恢复停机。

归档提交 `8d313e1`。用户要求另建[迁移父任务](tasks/archive/2026-12/12-16-frontend-migration/prd.md)与子任务并推进。用户已批准分阶段迁移方案，ui-baseline 已完成归档（工作提交 762e99d）（[操作基线及截图](tasks/archive/2026-12/12-16-ui-baseline/validation.md)，专项 56/56 通过），归档提交 37e8be5，ui-mantine 通过[技术验收](tasks/archive/2026-12/12-16-ui-mantine/validation.md)，本地 .lan 旧 APK 被构建刷新，未找到旧副本。用户授权自行推进、测试、提交和归档。五项子任务与父任务均已归档，父任务汇总 fdb42b4，归档 ffa236c。本次串行授权范围已完成。

1. [旧版操作基线](tasks/archive/2026-12/12-16-ui-baseline/prd.md)（无前置子任务）
2. [Mantine 接入与控件检查](tasks/archive/2026-12/12-16-ui-mantine/prd.md)（须先完成 ui-baseline） 工作提交 2237bff，归档 fe48f5a。
3. [明细、搜索与录入样例](tasks/archive/2026-12/12-16-ui-core/prd.md)（须先完成 ui-mantine） [双端样例代理验收通过](tasks/archive/2026-12/12-16-ui-core/validation.md)。 工作提交 5299f2f，归档 65ee984。
4. [统计、预算与管理页面迁移](tasks/archive/2026-12/12-16-ui-pages/prd.md)（须先完成 ui-core 并取得双端样例评审通过） [页面迁移与验证完成](tasks/archive/2026-12/12-16-ui-pages/validation.md)。 工作提交 0c1545d，归档 91252e2。
5. [三端集成验收](tasks/archive/2026-12/12-16-ui-acceptance/prd.md)（须先完成 ui-pages） [三端实测结果与缺口](tasks/archive/2026-12/12-16-ui-acceptance/validation.md)。 工作提交 ed973c2，归档 e2749f7。

## 2026-10-22 漏洞与版本核查

用户要求「建 task；看一下近期爆出来的漏洞；本项目相关版本，有没有可以更新的」。
最初建立[漏洞与依赖核查任务](tasks/archive/2026-10/10-22-security-dependency-review/prd.md)，调查阶段为 planning。
第一轮完成仓库锁定版本与公开公告调查，结果、候选升级和验证限制见
[核查报告](tasks/archive/2026-10/10-22-security-dependency-review/research/security-review.md)。
该阶段仅登记调查授权，尚未升级依赖、变更容器、访问线上环境、提交或归档。
升级优先考虑同主版本安全补丁；MinIO 维护路线与跨主版本迁移另行决策。

用户随后明确「帮我更新；然后验证；最后提交」，授权按上述建议实施安全补丁、
由 agent 验证并作本地工作提交。MinIO 迁移、Forge 8 和一般跨主版本更新后置；
不推定线上部署、推送或归档权限。已落实 npm/Node/nginx/JDK/Alpine 安全补丁；
类型检查、226/26/6/9 项代码测试、344 项生产浏览器及新镜像18项专项、
最终 ZIP 默认 sandbox 烟测、APK/Android16完整烟测和容器恢复回归均通过。
全量 npm audit 36→23（3个底层构建树公告），生产集合3→0；MinIO 维护路线和
Electron 内置 Node 最新回移缺口保留。独立最终复核通过，工作提交为 `d9404c0`，task 保持 review、未归档，详见
[本轮验收](tasks/archive/2026-10/10-22-security-dependency-review/validation.md)。

用户随后明确「可以归档」，授权本任务归档收尾。task 已移至
`tasks/archive/2026-10/10-22-security-dependency-review/`，状态 completed，活动指针清除。
上文 review/未归档为此前阶段记录；残留漏洞、维护路线与未测范围继续保留，
不表示全栈漏洞清零。归档提交 `cc9262b` 已核验，按政策仅含一次 Codex 署名。
当前无活动任务；会话记录另行提交，不重复署名。未推送或部署。

## 2026-10-06 恢复视觉 task

用户要求继续推进当前 task；已恢复 `visual-refinement` 并完成复核。
视觉实现仍为 `edbd4dc`，目录整理未改变已接受的外观。复验发现账户测试在
会话 401 自动退出后仍点击已消失的同步按钮，现仅修正测试顺序，保留真实
204／401、退出与身份清除、重新登录和本地恢复断言。类型检查、226 项单测、
生产构建及 32 项生产浏览器检查通过；独立末次账户／离线专项为 10/10。
旧失败证据保留，未将本轮专项称为新一轮全量或原生设备验收。
详见[当前验证](tasks/archive/2026-10/10-05-visual-refinement/validation.md#resumption-and-test-order-correction--2026-10-06)。
用户随后回复“确认”，授权本轮工作提交、归档和会话收尾；修正提交为
`41d8140`，视觉实现提交为 `edbd4dc`。task 已移至
`tasks/archive/2026-10/10-05-visual-refinement/`，状态 completed，活动指针清除。
历史 review／未提交描述保留原阶段语境；归档提交按项目政策仅带一次 Codex 署名。
归档提交为 `da0d517`，已核验任务 completed、原活动目录消失、指针清除，
署名恰好一次。会话日志单独记录工作提交 `edbd4dc`／`41d8140`，不重复署名。
未推送或部署，也不自动启动其他任务。

## 2026-10-06 仓库目录整理

工作提交为 `00b2ac5`。用户随后明确“归档 clean-up；提交”，本任务已移至
`tasks/archive/2026-10/10-06-repository-cleanup/`，状态 completed，当前指针清除。
本次仅归档 clean-up，视觉 task 保持 review；下方 review/未归档描述保留为历史。
AC1–AC8 与平台限制见归档验收，归档提交按项目政策包含一次 Codex 署名，
会话日志另行记录；未推送或部署。

归档提交为 `e5870a3`，已核验包含一次 Codex 署名；会话记录只引用工作提交
`00b2ac5`，与归档后的主线提交证据一起单独提交，不添加任务署名。

用户随后回复“可以提交；包括所有脏文件”，授权将当前全部 Git 脏文件合为一个
目录与容器配置整理工作提交。task 保持 review；ignored 本地 archive/.env/data/缓存
保留，不执行推送、部署或 task 归档。下文未提交描述是整理完成时的历史状态。

用户要求“整理当前目录；将多余的各类文件，合并、规整处理一下；建 task”，随后明确参考 `05-kisara/readme.md` 精简 README，其他正文归入 `.trellis`，并回复“开始”授权实施。[目录整理任务](tasks/archive/2026-10/10-06-repository-cleanup/prd.md)第一轮已完成实施及独立复核，当时进入 review：README 15 行，三份说明合入六份既有规范，618 文件/70 目录可回退归整到 ignored 根 archive；内容、元数据与相关导航核验通过。真实数据、本地配置和开发运行入口保留，视觉 task 状态不变。详细边界见[整理验收](tasks/archive/2026-10/10-06-repository-cleanup/validation.md)；未提交、推送、部署或 task 归档。

用户进一步澄清主要整理“各种 dockfile、compose 文件”，并回复“可以”批准[容器布局方案](tasks/archive/2026-10/10-06-repository-cleanup/research/container-layout.md)。追加整理已完成：根保留主 compose/context ignore，Docker 专属文件集中 docker/，API/bucket-init 合并多 target，当前调用与恢复清单同步。9 份配置等价、五个 target 构建、八项恢复、五项隔离主 Compose、MinIO 双 provider、APK 临时导出及真实 context 回归通过；独立复核自修签名过滤后通过，详见[当前验收](tasks/archive/2026-10/10-06-repository-cleanup/validation.md)。临时镜像/合成数据清理，原预览、真实配置/data/原 APK 保留。第一轮结果保留，task 再次进入 review，未提交、部署、推送或归档；Compose v1 runtime、Android emulator/实机等本轮未跑项不判通过。

## 2026-10-05 视觉与交互精修

用户新增持续目标：以 Awwwards、Webby Awards、FWA 获奖网站为品质参考，自主检查并优化排版、留白、层级、色彩、动效、微交互、响应式与原创性。已建立 [视觉精修任务](tasks/archive/2026-10/10-05-visual-refinement/prd.md)，授权本目标内的规划、实施和可观测验收，保留原有记账、离线与隐私契约；不推定提交、归档或远端部署权限。此前“无活动任务”是新增目标前的历史状态。结果以当前验证记录为准。

实现与 Web 自检已完成，任务进入 review。类型检查、226 项单测、生产构建通过；完整浏览器目录以桌面 170、窄屏 170、账户串行 4 项分批覆盖，末次主题色构建的账户／离线专项 10/10 通过。Chrome／Firefox 中英文、窄屏、长金额及放大文字已复核，八项维度未再发现明显问题；并行测试超时和原生设备边界见 [验证记录](tasks/archive/2026-10/10-05-visual-refinement/validation.md)。用户随后确认“效果不错；可以提交”，已接受所展示的 Web 视觉结果并授权本轮本地工作提交；任务保留 review、未归档，不推定推送、部署或下一项开发授权。

## 2026-10-05 提交与归档

用户确认“不错；可以提交、归档”，授权本任务工作提交和归档。工作提交为 `def6cf9`；[验收任务](tasks/archive/2026-10/09-30-manual-acceptance-followup/task.json) 已完成并归档，活动指针已清除。A01–A07 与独立质量门禁通过，正式 Luna 部署保留；证书未来续签和长期连续运行不作已实测承诺。当前无活动任务，不自动启动其它工作。归档提交 `f396078` 包含一次 Codex 署名，会话日志单独记录。

## 2026-10-05 恢复 A07 长期部署验收

用户确认继续使用 Luna 入口，并更新配置 A，新增 `wkyuu@ssh.majo.im` VPS 及 sudo；临时内容放 `/tmp`、持久部署放 `/opt`。当前 task 恢复 A07，正式入口 `https://luna.majo.im` 已部署在独立 `/opt/luna`，保留原安装和其它站点。新浏览器／真实 Android 默认系统信任、两笔交易／两张图片同步、服务和客户端重启、停写备份、日志与运维交接均通过；证书专用续期任务已启用并实际执行未到期检查，不宣称未来续签或长期连续运行已实测。测试认证已撤销，临时客户端和部署资源已清理。独立复核通过，A01–A07 技术验收完成，工作提交 `def6cf9` 已完成，任务于 2026-10-05 归档；详见[当前实测](tasks/archive/2026-10/09-30-manual-acceptance-followup/prd.md#2026-10-05-a07-实测结果当前)及[独立复核](tasks/archive/2026-10/09-30-manual-acceptance-followup/research/a07-quality-check-20261005.md)。10/04 的延后是历史结论。A01–A06 已验证结果保留，TalkBack 取消和禁止擅自启用语音规则继续有效。

公网客户端测试的自动审批在两次未执行拒绝后，用户已明确授权向上述入口发送本次专用合成账号登录凭据、合成交易和一像素图片，用于 A07 浏览器／Android 同步验收；不使用真实账号或账本。范围及审批历史记录在当前 PRD，不重复索取相同操作授权。

## 2026-10-04 验收收尾与部署延后

用户要求按配置 A 继续当前 task 测试至可归档，并明确确认暂无长期 HTTPS 输入，决定 A07 延后。当前任务以 A01–A06 技术验收完成为归档门槛；A07 不标记通过，后续部署需用户提供长期入口、证书续期及运维方案后再选择启动。文档候选 `luna.majo.im` 的本轮公开 TLS 请求成功校验证书，但首页及 `/api/v1/meta` 均为 404，不作为已部署 Luna 的证据。

用户明确取消 TalkBack 验收，保留键盘／IME／BACK；本轮不新增语音功能，不宣称读屏行为通过。A04 按原始“实体键盘或系统 IME”的输入路径和保留行为验收。

本轮 A04 实机非语音验收与详情焦点修复通过；A06 配置 A 隔离 Compose 11/11、恢复 smoke 8/8、备份／初始化 13/13 通过，补齐运行中备份拒绝与生命周期证据。设备／服务器临时数据均清理。生产用例全部 328 项已覆盖验证：完整运行 326 通过，2 项 SAH fixture 失败修正后完整 catalog 生产／开发各 6/6 通过，未称单次 328/328。当前任务技术验收已达到归档条件，等待工作流提交／归档的一次性确认；详细结论见任务 10/04 收尾记录。

## 2026-10-03 自主验收授权

用户要求使用配置 A 自行处理和验收，当前任务继续负责 A01–A07，按实际证据判定可观测行为，无需重复索取逐行满意度。未覆盖的设备能力、人工感知和长期部署条件仍明确保留，不推定通过；此前 guided／人工回复门槛在本次授权范围内由此更新。配置 A 环境和本轮结果以当前任务记录为准。

本轮 Android 16 实机发现并修复 SAH pool 账本存在性误判：只读核验 `.opaque` 关联头，避免把随机物理文件名误当逻辑数据库名，也不在发现阶段初始化空库。当前源码 Electron 路径隔离、Android 账本持久化、配置 A 服务器恢复与双端 HTTPS 验收证据集中在 [本轮结果](tasks/archive/2026-10/09-30-manual-acceptance-followup/prd.md#2026-10-03-配置-a-实测结果)。TalkBack／实体键盘、运行中复制拒绝及 Compose 生命周期、长期 HTTPS 部署仍需补齐，任务继续保持活动。

更新日期：2026-09-30。用户已明确授权将 09-28 之前的任务全部归档，并由单一人工验收任务承接遗留项。

## 推进方式与状态

- 推进方式：guided；实现与 A01–A07 技术验收已完成并归档，后续工作由用户选择。
- 本记录确认产品方向和计划入口；此前用户指令授权启动任务并编码，不授权提交、部署或归档。2026-09-13 用户已明确授权提交当前本地进度，并要求后续优先前端与体验；部署、跨端联动、真实同步及其验收后置。
- 当前主线事项：Luna 记账体验、统计搜索与加密图片附件改版的遗留技术验收已完成；正式 HTTPS 部署保留。
- 状态：历史实现与人工验收任务均已归档，当前无活动任务；验证边界和历史记录保留，不推定新的实施授权。
- 本记录不推定其他任务的优先级、完成状态或执行顺序。

## 目标与已确认范围

做一款清爽、离线可用、适合每天使用的个人记账工具。参考用户熟悉的鲨鱼记账操作习惯，保留 Luna 品牌及现有业务能力。

- 手机四项页面导航与底部中央记账动作；分类网格、加减计算键盘、清楚的明细及草稿保护；列表文案按商户→备注→分类降级并保持窄屏紧凑。
- 周／月／年统计、趋势与分类图表、最大支出排行；独立预算及完整管理入口。
- 普通文本和简单正则搜索，金额上下限、多选分类及组合筛选。
- 图片离线保存与预览，纳入完整加密备份、恢复和 HTTP／S3 跨设备同步。
- 沿用 React／TypeScript、TanStack Router／Query、Tailwind、Radix／Lucide，以及 Electron／Capacitor 宿主；不采用 Flutter。

## 计划入口与权威边界

已归档任务：[09-28 前遗留问题人工验收清单](tasks/archive/2026-10/09-30-manual-acceptance-followup/task.json)。历史实现任务已移入 `tasks/archive/2026-09/`；详细契约只在任务目录维护，主线不复制验收正文。

| 文档 | 用途 |
| --- | --- |
| [人工验收 PRD](tasks/archive/2026-10/09-30-manual-acceptance-followup/prd.md) | A01–A07 的问题、复现、通过标准和用户满意度 |
| [人工验收设计](tasks/archive/2026-10/09-30-manual-acceptance-followup/design.md) | 证据边界、结果模型和隐私约束 |
| [人工验收计划](tasks/archive/2026-10/09-30-manual-acceptance-followup/implement.md) | 逐行执行顺序、记录要求和归档门槛 |
| [历史 UI 任务归档](tasks/archive/2026-09/09-12-luna-ui-redesign/) | 已实现范围及其自动化验证记录 |

本任务以修订2为规划依据，替代此前仅 UI、仅月统计、不自建计算键盘、不涉及附件和协议升级的约束。规划不改写已实现能力的技术规范；对应功能实现并验证后，再更新 `.trellis/spec/` 中描述现状的规范。

## 实施依赖与既有工作

附件需要存储、宿主接口、同步协议和备份格式升级，不能作为单纯 UI 字段交付。依赖顺序按实施计划执行：P0 建立基线，P1 冻结契约及兼容样例，P2 本地附件，P3 远端与同步，P4 完整备份，P5 UI／统计／搜索，P6 集成验收。并行工作不得绕过明确的阶段依赖。

已有 [SDK HTTPS／恢复任务](tasks/archive/2026-09/09-11-repair-generated-sdk-https/task.json) 保持独立；其状态以自身任务记录和实际验证为准。实施前核对接管指南中的脏文件基线，涉及共享 SDK、schema 或恢复脚本时先辨别已有改动，不覆盖、不顺手纳入本任务。此次主线登记不宣称该任务已完成，也不授予远端或用户设备操作权限。

## 验证与下一步

已完成源码对照、附件专项研究及独立规划一致性复核；四项协议／并发问题已在书面契约中修正。历史规划检查和独立复核保存在 [归档 UI 任务](tasks/archive/2026-09/09-12-luna-ui-redesign/research/) 中。

产品实现的主要本地路径、类型检查、服务端／协议／同步门禁、完整服务恢复烟测、Web 构建、Electron package 及桌面／窄屏 Chrome 验收结果见 [归档 UI 任务的 validation.md](tasks/archive/2026-09/09-12-luna-ui-redesign/validation.md)。这些记录是历史自动化基线；未覆盖的真实平台行为统一由当前人工验收任务追踪。

## 2026-09-30 任务审计与归档状态

本轮对 09-28 之前仍活跃的任务完成了当前工作树复验：共享单测 221/221、服务端 26/26、server-sync 9/9、契约 6/6、root/server typecheck、Web build、API reproducibility 和 Web 回归 308 passed/8 skipped 均通过；所有 9 个 active task 的 Trellis context validation 也通过。当前源码独立 VPS HTTPS 双浏览器同步、Android 11 目录重启持久化、Linux x64 ZIP 默认 sandbox smoke、真实 Chrome 200% 五路由无横溢出和 GTK chooser 打开/取消证据已分别写入任务目录。

按用户最终指令，09-28 之前的 9 个活动任务已全部移入 `tasks/archive/2026-09/`，行政归档不等于每个遗留验收项技术上通过。移动端可证明的整文件、新 E2E 与 Android smoke helper 已在 `f51da40` 提交；剩余范围集中在当前 [A01–A07 人工验收表](tasks/archive/2026-10/09-30-manual-acceptance-followup/prd.md)。用户逐行回复 `Axx：通过/不满意；备注：...`；只有所有行都有真实证据、通过结论和满意度后，才归档当前任务。
