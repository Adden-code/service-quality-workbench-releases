# 0.11.39 稳定化源码实现与 Gemini 复审交接

日期：2026-12-04。分支：`stabilization-01139`。起点：`12902cc6be26d022730fabcc8f1b138e068d00eb`（0.11.38）。

源码终点：`1c82059bad2df9abf780dcccdca4031142f28683`。本轮五个源码提交按顺序为 `5c128a7`、`6357207`、`b1de846`、`f56309a`、`1c82059`；全部仅在本地分支，未推送。可直接用 `git diff 12902cc..1c82059` 复审完整实现。

本轮按用户新授权实施原评估计划的第 1–3 步：固定旧工作区夹具、校验分层、默认 Node 直连及显式 Java 回退。仅本地源码、回归和知识库回写；当前公开交付仍为 0.11.38。没有制作或发布 0.11.39 安装 EXE，没有访问真实内网模型、真实工作区或业务会话。

## 1. 实现边界

### 固定历史输入

`tests/fixtures/historical-workspaces/` 固定四版各两组输入：已完成/已确认，以及真实旧程序执行后暂停、含已完成未确认行与待执行行的队列，共八组。所有数据为合成资料；分别用对应历史提交的程序生成，并通过对应版本的校验器。

| 版本 | 来源提交 |
| --- | --- |
| 0.11.24 | `799101b9901ee556094cb0eb6bb583a61ed12bae` |
| 0.11.30 | `ad77b5a81342df7f704ab209f107df2981702f99` |
| 0.11.33 | `0b14cf9c1468a520f7dcad842302bec54b4549d3` |
| 0.11.38 | `12902cc6be26d022730fabcc8f1b138e068d00eb` |

`manifest.json` 记录来源提交、历史校验结果、文件大小和 SHA-256；回归只复制夹具，不生成或覆盖原件。旧确认中的 `AI接受`、人工历史、原有迁移凭据保持原样，不再为读取补造确认动作。

### 校验按读取与写入分层

- `server/workspace-integrity.mjs` 负责持久结构、ID/引用、来源文件和哈希；启动、备份、恢复预检、升级前备份统一使用。审计、生命周期和引文元素也检查结构，避免文件能打开、界面却因空元素崩溃。
- `server/workspace-mutation-validation.mjs` 负责历史只读保护与实际变更范围。当前业务校验继续约束新任务、未完成任务和关联变更，不用于重新解释已封存结论。
- 已从磁盘读取的完成任务/确认会话为只读，仍可查看、导出和进行已有审计约束下的归档、恢复、作废、删除。改变判定应新建重检。
- `aiExecution.status=completed` 本身不等于人工/业务流程已结束；未完成任务仍可操作。混合任务继续执行时保留已确认行。
- 原文或分片 SHA 损坏、引用缺失仍拒绝，不用空工作区替换。派生缓存与当前算法不一致不阻止查看历史；未完成任务继续前拒绝不匹配缓存，显式新运行才能重新生成。
- 保留 revision 乐观锁、冲突恢复、原子索引提交。没有新增旧业务规则重算器，也没有统一改写旧审核来源。

### Node 默认与可视化回退

- 默认 `native-node`；桌面入口实际拉起的主管 Node 带 `--use-system-ca`。Node 模式不启动 Java，也不要求 Java 服务端口空闲。
- 随包 JRE/JAR 资源保留，安装完整性检查不删除这些资源要求。用户可在“模型设置”选择 `spring-ai`；诊断页有直达入口。
- 选择保存在本机 `.secrets/execution-engine.json`，下次启动生效。正在运行的请求不换实现；任何失败都不会自动另走 Java 重发。`QA_AI_ENGINE` 管理员环境覆盖会在界面说明。
- 切换后必须重新测试连接。连接测试受实际传输、CA/代理环境指纹约束；运行、B6 与缓存使用包含传输合同的模型指纹。CA 等价轮换只使连接测试过期，不无谓重置业务标定。
- Java 的信任源可能被自定义 trustStore/provider 覆盖，不能用 Node CA 摘要代表它。因此 Java 回退每次重启后要求重新测试连接；这只影响连接许可，不改变模型/B6 指纹。
- 旧运行或交付作业不能静默跨引擎续跑；结果仍可读。恢复原连接并测试，或新建重检/交付。该保护覆盖质检、前置能力、报告、翻译、规则准备及结构化入口。
- 对未知 CA、证书有效期、域名、代理认证/连接、DNS、连接超时与响应超时提供具体中英文指引。上层任务与诊断保留这些分类，日志不直出代理凭据等底层敏感内容。
- 上述底层精确分类针对本轮默认的 Node 直连。保留的 Java 桥接仍使用原有错误封装，部分 Java TLS/DNS 错误可能归为服务不可用，未声称两种传输的所有错误完全等价。

## 2. 证书与内网兼容的证据边界

本地使用现有 0.11.38 随包 Node 24.19.0 与保留的 Java/JAR 做验证。实际主管进程收到系统 CA 参数，读取到本机 Windows 系统信任库；合成 HTTPS 验证未知 CA 拒绝、启动时额外 CA 成功、域名不符仍拒绝；回环代理 CONNECT 407 能识别为代理认证问题。双传输向同一模拟模型接口发送的本例请求语义一致。

没有将测试 CA 写入 Windows 信任库，没有关闭 TLS 校验。`NODE_EXTRA_CA_CERTS` 必须在进程启动前配置；显式代理需启用环境代理并设置 `HTTP_PROXY/HTTPS_PROXY`。同时识别 `NODE_USE_ENV_PROXY=1` 与 `NODE_OPTIONS=--use-env-proxy`。启动器和桌面壳为 Node 子进程补齐回环 `NO_PROXY`，控制与 Java 健康检查使用显式直连，避免私有控制令牌经过代理。不会自动读取 Windows PAC，也不承诺企业集成认证。

这些结果证明本机实现，不代表目标普通员工 PC 的企业证书、代理、PAC、EDR、真实网关长耗时和模型效果已经验收。内网暂无回传窗口，以上仍是后续候选包验收项。

## 3. 本地验证记录

最终命令、计数和已知基线失败对照见同项目 `outputs/stabilization-01139/verification/summary.json`。存储专题日志另在 `D:/Codex project/outputs/service01139-20261204/`。

- 存储专题：312 个不同测试实际全部执行通过，覆盖八组固定夹具、单文件与分片启动、备份、真实恢复事务、自动 seed 升级、只读保护、损坏拒绝、未完成续跑、revision 冲突与缓存边界。集中运行的一个环境条件跳过项，已用真实 0.11.24 源码路径单独补跑通过。
- 英文浏览器走查使用合成 API：52 个生产视图/弹窗和 15 个完整应用状态，包含选择 Java、保存、关闭设置后重开；实际客户端未热切换。
- 依赖闭包检查只制作隔离测试 payload；不编译最终安装器、不分发测试产物。
- 完整测试与原始 0.11.38 失败文件对照单独记录。不能把旧版也失败的历史断言称为本轮回归通过，也不能将本轮专题通过外推成全仓全绿。

| 最终检查 | 实际结果 |
| --- | --- |
| 全套测试，随包 Node 24.19.0，保留 Java/JAR，4 路测试文件并行 | 3,542 项：3,473 通过、56 失败、13 跳过；约 274 秒 |
| 与原始 0.11.38 的失败测试对照 | 56 个失败测试名全部在基线重现；新增失败测试名 0。**全仓未全绿**，不把原有失败记为通过 |
| 历史存储专题及补跑 | 312 个不同测试执行通过；后续队列完整性回归 113/113 通过 |
| 桌面、系统 CA 与代理专题 | 63/63 通过，包括实际主管进程与回环控制直连 |
| 跨链连接保护与交付重新生成 | 11/11 通过 |
| 备份/恢复 API | 8/8 通过 |
| 本轮界面错误文案与诊断 | 8/8 通过 |
| 脚本语法 | 774 个文件通过 |
| 最终运行依赖闭包 | 1/1 通过，未构建安装器 |
| 英文静态与浏览器 | 227 个模块静态检查；52 个视图/弹窗与 15 个完整应用状态，零检查发现 |

各专题与全套有重叠，不相加作为总测试量。13 个全套跳过项仍按跳过记录，不宣称执行通过。全套明细为 `full-tests-reviewed.log`，56 项逐名对照为 `reviewed-baseline-comparison.json`，原始基线运行记录为 `baseline-failures.log`；均在前述 verification 目录。

Codex 独立规格复核与质量复核均 PASS（仅源码交接范围）。质量复核发现的四项 Important 已修复：`NODE_OPTIONS` 代理与本机控制直连、Java 信任绑定重新测试、跨引擎报告去重、持久队列嵌套结构与引用检查。没有遗留 Critical/Important；这不替代 Gemini 的实际代码复审和后续内网验收。

## 4. Gemini 实际代码复审重点

1. 检查 `workspace-integrity` 是否仅做结构/引用/存储检查，未引入新版评分、分类、时效等业务判断；八组原始夹具是否可复核来源与哈希。
2. 检查只读元数据是否来自服务端已读取状态，客户端不能伪造；完成任务、独立确认行和混合队列边界是否正确；生命周期仍有审计。
3. 检查启动、手工备份、恢复、自动升级是否真正共享同一读取边界，损坏数据拒绝时原件保留。
4. 检查真实主管的参数、实例检测、第二次打开、停止、Node 不拉起 Java、显式回退的资源核验；不要仅验证外层启动命令。
5. 检查传输切换与连接环境变化后，所有新调用/续跑入口都重新要求当前测试；旧结果和下载不应因此不可读。
6. 检查错误从原始 fetch 到能力/任务/交付/结构化/轨迹的分类与脱敏是否完整，没有通用错误吞掉操作指引。
7. 检查最终差异没有业务 seed 判据、原生语言材料或真实资料/密钥变更。

## 5. 复现与后续

在项目根目录执行：

```powershell
node --test tests/workspace-history01139.test.mjs tests/workspace-unfinished01139.test.mjs tests/workspace-integrity-structures01139.test.mjs tests/workspace-queue-integrity01139.test.mjs
node --test tests/execution-transport.test.mjs tests/model-network-errors.test.mjs tests/model-transport-api.test.mjs tests/native-supervisor.test.mjs tests/native-supervisor-process.test.mjs tests/native-network-loopback.test.mjs tests/native-workspace-run.test.mjs tests/historical-readonly-ui.test.mjs
node --test --test-name-pattern=01139 tests/ai-service.test.mjs tests/report-jobs.test.mjs tests/translation-jobs.test.mjs tests/r16-raw-structure.test.mjs tests/scenario-api.test.mjs tests/workflow-traces.test.mjs
node scripts/check-english-ui.mjs
$env:ENGLISH_GATE_OUTPUT='D:/Codex project/service-quality-workbench-demo/outputs/stabilization-01139/verification/english-gate'
node tests/english-ui-release-gate.mjs
```

双传输对照 `tests/transport-provider-parity.test.mjs` 需 `SQWB_JAVA_EXE` 与 `SQWB_SPRING_JAR` 指向保留的随包资源；未提供时会明确跳过，不能据此宣称 Java 对照已验证。TLS 合成证书测试使用本机 PowerShell 7，仅在隔离目录生成并清理临时证书。

Gemini 完成实际代码复审后，再决定最终安装包构建与覆盖安装验收。本轮不改变公开发放入口，不要求用户立即升级或处理业务工作区。
