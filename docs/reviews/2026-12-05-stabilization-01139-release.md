# 0.11.39 稳定化修复、发布与覆盖安装验收

日期：2026-12-05。作者：Codex。性质：源码、合成工程验证与发布记录；不代表内网业务效果验收。

## 当前交付

[免登录 EXE](https://github.com/Adden-code/service-quality-workbench-releases/releases/download/v0.11.39-stabilization/QualityWorkbench-0.11.39-Public-Setup-Windows-x64.exe) · [发布页](https://github.com/Adden-code/service-quality-workbench-releases/releases/tag/v0.11.39-stabilization)

0.11.39 稳定化公开安装包（不含 API 密钥）。直接覆盖安装，保留现有工作区。

- 修复重启后正常审核记录被误锁为只读：默认生效、B6 免审及当前兼容确认记录可继续人工改判、退回和重新打开审核；真正不兼容的历史确认记录保留原样只读。
- 启动、备份、恢复和自动升级按存储/引用/哈希完整性放行；当前写入检查修改记录及其父任务契约，不连带重验未修改的旧会话，不补造人工判定历史。
- 默认 native-node 直连，主管启用系统 CA；设置/诊断保留显式 spring-ai 回退，随包保留 JRE。修正引擎元数据及 NO_PROXY 空项、重复项。
- 四版固定历史夹具、本机真实 0.11.38→0.11.39 隔离覆盖保数、安装后跨重启审核、双场景中英文四组合成全流程、原生/Java 来回切换、文件清单与双语界面验证通过。安装前停机助手完整解包依赖并保持实例身份核对。

证据边界：均为合成或本机回环验证，真实员工 PC 的企业 CA、代理/PAC、EDR 与内网模型仍需现场验收。全仓 3587 项中通过 3516、失败 56、跳过 15；相对未修改0.11.38无新增失败测试名，失败诊断与已复审的18113b5底座一致，不称全仓全绿。业务判据和试点材料字节未改。

Source commit: `6646b2c4993a60c897b3c583afcb93a982046836`
Build: `0.11.39-5bd98aeb31ff9ef5`
SHA-256: `a1e5b9d5d2dc527d10dcb1f59a2228d5b3e91c2bea3991db7d78389af9033c68`


## 复审问题与落实

完整重读知识库最新项目页、日志与 Gemini 复审交接全文 `docs/reviews/2026-12-04-gemini-01139-source-review.md`。用户本轮明确授权完成 P0/P2 后构建、公开发布 EXE、实际本机覆盖核验与知识库回写；此前“仅源码不打包”限制已由本次授权更新。

1. P0：只读依据为已保存审核/分类/场景契约是否仍支持，而非任务是否完成或版本年龄。未人工确认的 AI 默认生效/B6 免审结果不会仅因重启被锁；当前兼容已确认记录可 reopen。显式不支持的旧确认记录原样只读，既不重算判定，也不把 AI 接受批量写成人工修改。
2. 写入分层：实际变更的 taskIds/sessionIds 与父任务 contextTaskIds 分开。保存及专用 reviewCommand 都检查父审核/分类/native 解释器契约；未变更的兄弟行保留原样，来源、冻结快照、原判、审计与原文缓存保护仍在。
3. P2：portable-info 与安装包元信息如实记录 native-node 默认和 spring-ai 回退；C# 壳与 Node 主管均把 NO_PROXY 去空白、去空项、不区分大小写去重并保留回环地址。
4. 独立规格与质量复核检查了实际提交。第一轮全仓发现七个新增失败，暴露父任务校验遗漏、英文错误映射遗漏及旧测试预期；随后补修。二次规格复核再发现 reviewCommand 的分类契约提前跳过，继续修复后才构建。初次结论保留，不把早期 PASS 冒充最终覆盖。
5. 第一份本地候选在成品检查中发现说明/清单仍以0.11.38开头，已在安装和发布前拒绝并隔离保存。随后将版本号绑定共享productVersion，更新分层校验口径，并对实际stage产出的五份文档增加断言（红测1失败→11项打包/说明回归通过），重新生成最终包。此次仅发布一个通过验收的EXE，没有向用户发放被拒候选。
6. 第二份本地候选通过清单校验，但实际覆盖安装在替换文件前被拒：临时停机助手平铺解包，缺少新Node直连模块及相对目录。补齐安装器自身携带的可信依赖树，并增加临时解包运行、旧Spring实例停机与身份不符拒绝测试（专题25/25、运行时58/58）；不用旧安装脚本替代、不放松实例身份检查。随后从同一完整0.11.38安装与合成工作区再次执行真实覆盖，成功后才发布。两份被拒候选及日志均保留，均未公开。

## 验证范围

| 范围 | 结果与证据 |
|---|---|
| 固定历史夹具 | 0.11.24 / 0.11.30 / 0.11.33 / 0.11.38 各封存及未完成两组，共八组；清单/哈希未改，全部合成 |
| 跨重启与写入 | 默认生效、B6 免审、当前人工确认、人工改判、退回、reopen；single/sharded 两种存储；两类保存入口与混批保护，源码及最终安装模块回归 |
| 启动/备份/恢复/升级 | 分层完整性校验；损坏哈希/引用仍拒绝；历史原判和人工记录不重算 |
| 引擎 | 本机随包 Java 与 native 请求契约对照；最终安装运行 native→spring-ai→native，Java 真进程健康且退出无残留 |
| 安装与保数 | 实际 0.11.38 安装器安装→启动合成旧工作区→0.11.39 覆盖；自动停止旧主管，任务/会话/活动与原文件哈希不变；备份 HTTP 200，升级快照及两版回滚安装器可用 |
| 英文与新工作区 | 52 个生产视图、15 个完整应用状态；首次选 English 后两场景自动 ready；公开版没有密钥，连接未虚假标成功 |
| 最终安装全流程 | NP/EC × zh/en 四组合成导入→本机模型替身判定→审核→HTML/Excel→重启持久化/下载；外部模型调用 0 |
| 完整性 | 清单 572 项，0 缺失/哈希不符；源码与最终安装脚本语法通过；三个业务材料与 0.11.38 字节一致 |
| 全仓对照 | 运行时提交3e3a202上3587项，3516通过、56失败、15跳过；相对0.11.38新增失败名0，失败诊断与已复审18113b5底座一致。后续改动为随包文档、安装器临时解包及其测试；对应专项、英文/语法重检及最终安装测试通过；已知基线失败另列，不包装成全绿 |
| 公开下载 | 六个公开资产均匿名完整下载并比对 SHA-256；无鉴权、无 Cookie |

本机覆盖安装使用项目 outputs 下的隔离安装/数据目录，避免操作真实业务工作区；核验后卸载该测试实例，恢复此前安装登记，保留合成测试证据。未执行内网真实模型或员工 PC 的企业证书/代理/EDR 验收。`--use-system-ca` 不等于自动支持 PAC 或所有企业代理认证；连接异常时按设置中的具体证书/代理/超时提示处理，也可显式选择 Java 回退并重启、重新测试连接，不能关闭 TLS 校验。

## 可复核文件

证据根目录：`outputs/service01139-20261205/`。

- `spec-review.md`、`quality-review.md`：最终提交的独立复核；早期发现另存。
- `p0-verification/`：红绿测试及每个失败对应修复；`installed-p0.log`：最终安装模块的跨重启验证。
- `installer-stop-closure-verification.md`、`installer-stop-closure-green.txt`、`installer-stop-runtime-regressions.txt`：临时工具真实执行与旧Spring控制契约验证；实际Inno覆盖另见安装报告。
- `full-suite-comparison.json`、`full-suite.log`：最终全仓与原基线逐名比对；第一轮日志原样保留。
- `english-gate/verification.json`、`source-syntax-verification.json`、`installed-syntax-verification.json`。
- `package-verification.json`、`installation-verification.json`、`fresh-start-verification.json`、`installed-fallback-verification.json`、`cleanup-verification.json`。
- `installed-fullflow.log`、`installed-fullflow/`：四种语言/场景完整链路及截图。
- `publication-verification.json`、`anonymous-verification.json`、`verification-summary.json`。

最终源提交 `6646b2c4993a60c897b3c583afcb93a982046836`；三项复审修复、父契约补修及随包文档修正均在 stabilization-01139 分支。最终安装包按这个提交构建，不在发布后替换同名资产；此前被门禁拒绝的本地候选未发布。源码后续验收文档提交不改变已发布包。

## 后续边界

- 内网员工 PC：从现有安装覆盖升级；实际默认 Node 连接验证（HTTP、HTTPS 企业 CA、代理/EDR），失败时验证显式 Java 回退；真实模型结果与吞吐由业务复验。
- 原有 56 个基线失败应另立维护任务收敛。本次仅证明相对基线没有新增失败，专题和安装回归通过。
- 不改业务判据、默认生效/B6 政策、分类契约、试点材料或历史结果；不会通过迁移制造人工操作证据。
