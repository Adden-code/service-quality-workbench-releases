import {productVersion} from './version.mjs';

// Retain the build entry point while taking the heading from the current version.
export function upgradeGuide(lang){return lang==='en'?`
${productVersion} — Bilingual delivery and review
Choose Chinese or English separately for the report and for original text translations. Frozen judgments remain unchanged. If translations are missing, use Exports > Retry missing items, then generate and download the report again. Reply examples are selected in the report language.
Each card shows the reason once, in your interface language when available. Select a verdict directly to change it. Editing a reason does not change the verdict. Opening a conversation automatically requests any translation needed for reading. The source stays available. Legacy records open in a read-only review layout.
A row is marked Human modified only when a check or classification value differs from the AI initial value. Confirming without changes or reverting before confirmation counts as Human confirmed. Original reasons remain available for comparison. Pending human requires review. Evidence verification is retained in the full audit file only.
In case examples, numbered highlights identify the relevant excerpts and checks. The excellent reply library warns before saving examples in a different language from the report.
Check Effective sessions and Effective rate for current outcomes, including results released after review. Output repair counts sessions blocked for a repair review. The last columns retain broader repair traces, including quote location fixes. EC-TIME needs no quotes and shows N/A. The evidence rate excludes program decisions.
Startup tests the saved model automatically when credentials are available or authentication is disabled. You can use the workspace while the connection check runs. After a failure, the app retries after 5 seconds and, if needed, again 10 seconds later. After three failed attempts, check your network and model settings and select Test connection. A fresh installation still needs your own key for authenticated services.
Confirm all five verifies the saved conversation and all five judgments before showing success. If the workspace changed, reload it, check the current row and confirm again. If the response was lost, use Retry save to check the same submission.
Every review is inspected in its original language. A missing translation does not change the decision. Look for "Translation needed" next to the original and select Retry missing items to fill gaps. Saved translations are reused. Affected source rows and analysis failures appear on the export page.
The default ecommerce file contains Inspection details and Field Guide. Compare AI initial and Current side by side for five checks and three classification fields. Use header names for lookup. For the existing audit sheets, select the separate full audit file and download it for internal use. Match Inspection task ID and Original conversation ID with Result provenance. After changes, export current results or generate an updated delivery. Saved reports retain their original snapshot.
Under Exports, open AI quality data export. Select tasks or filter by the batch creation date (UTC+08, inclusive). Unchecked means all eligible batches. This local workbook makes no model calls. Change rates use reviewed items only. Sampling and mandatory review affect the result. The rate cannot estimate overall accuracy. Source language and validation language refer to different fields.
Run the full installer directly over the existing installation. Do not uninstall first or delete the workspace. Setup preserves a verified pre-upgrade data snapshot and checks the installed file manifest; interrupted setup can be run again.
Startup, backup, restore and automatic upgrades validate stored structure, references and hashes without recalculating historical judgments or creating human review history. Only confirmed records with an unsupported saved review contract remain read-only. Compatible records, including default-effective and B6-exempt tasks, remain available for human correction, return to human review and reopening after restart. Each explicit change validates the affected records and their frozen parent contracts; unrelated historical rows are preserved.
The default engine is native-node. Its supervisor enables the Windows system certificate store. Model settings and Diagnostics retain an explicit spring-ai fallback with the bundled Java runtime; restart and test the connection after switching. Certificate, proxy and timeout messages are distinct. Do not disable certificate checks; PAC configuration is not itself an explicit proxy address.
Startup errors retain the initialization cause and stack, with credentials removed, in logs/startup-failure-*.json and logs/portable-startup.log. Use Open data directory in the desktop window to locate these files.
Download standard template follows the interface language: row 1 contains the 23 supported headers and reviews start at row 2. The separate Instructions sheet contains Chinese/English aliases and is not imported. Use AI-assisted import conversion when business exports have different headers.
Acceptance: check the four historical version fixtures (0.11.24 / 0.11.30 / 0.11.33 / 0.11.38), repeated startup, backup/restore/automatic upgrade, human correction/return/reopen after restart, English/Chinese workflows, the two engine settings, and installation-verification. Business data, enterprise certificates, proxy/EDR behavior and real model results require intranet validation; local checks do not establish those results.
The public EXE contains no API key. Existing model settings are retained. Business criteria, model contracts and frozen historical results are unchanged.
`:`
${productVersion} — 双语报告与复核改进
报告语言和原文翻译语种可分别选择中文或英文，历史判定不变。遇到缺译，请到「结果导出」点击「重试缺失项」，完成后重新生成并下载报告。优秀回复案例按报告语种引用。
复核卡片只显示一条理由，译文可用时跟随界面语种。直接点选结论即可改判，编辑理由不会切换结论。打开会话后按需自动翻译当前原文，缺译时原文仍可读。旧契约记录在复核页只读查看。
仅当检核结论或归类值与 AI 初判不同时记为人工改判。确认未改值、仅改备注、改回原判后确认均为人工确认。可在明细中对照 AI 原始理由。显示“待人工处理”时请进入复核，证据核验明细保留在完整审计文件。
报告案例用编号高亮对应的原文片段，并列出覆盖检核项。上传优秀回复时，若案例与报告语种不同，保存前会有提示。
查看生效会话数和生效率时，已含人工处理后生效的会话。修复需复核只统计因输出修复而阻断的会话。表尾保留包含引文定位修复在内的修复留痕统计。回复时效等程序判定无需引文，显示不适用并排除在证据核验通过率分母之外。
启动时自动测试本机已保存且凭据可用或无需鉴权的模型。连接测试在后台进行。首次失败后等待 5 秒重试，仍失败再等 10 秒重试。三次均失败时请检查网络和模型设置，点击“测试连接”。首次使用需要鉴权的服务仍需填写自己的密钥。
确认五项后，工作台核对保存的会话及五项记录，再提示成功。版本冲突时，重新加载工作区并核对本条记录后再确认。若未收到可靠回执，点击“重试保存”核对同一笔提交。
所有语种均按原文检核。翻译失败不改变质检结论。明细和案例会保留原文并标注“待补译”。结果导出页列出受影响的原表行与分析缺失原因，点击“重试缺失项”可补齐缺失内容，已成功的译文会复用。
电商 Excel 默认仅含“检核明细”和“字段说明”。五项检核和三个归类字段并排显示 AI 初判与现行结论，请按列名读取。需要查阅完整审计时，勾选后单独下载审计文件，按任务 ID 和原会话 ID 对照“判定来源与分流”。人工改判后可按当前结果重新导出明细，或重新生成交付物。旧报告保留原快照。
在结果导出页展开“AI 质量数据导出”，可单选、多选任务或按建批日期筛选（北京时间，含首尾日期）。未勾选时包含范围内全部可用任务。导出仅用本机记录，不调用模型。改判率以已复核项为分母，受阻断和抽检的选择偏差影响，不能用来推算整体准确率。输出校验语种与原文语种分开统计。
直接运行完整安装包覆盖安装，不要先卸载，不要删除工作区。安装器保留经核验的升级前数据快照并检查安装文件清单；安装中断后可重跑同一安装包。
启动、备份、恢复和自动升级检查存储结构、引用与哈希，不重算历史判定、不生成新的人工历史。仅保存的审核契约已不受支持的旧确认记录保持只读；当前兼容记录，包括默认生效和B6免审任务，跨重启后仍可人工改判、退回人工及重新打开审核。每次明确修改校验受影响记录及其冻结父任务契约，不连带改写未触碰的历史行。
默认引擎为native-node，主管启用Windows系统证书库。模型设置与诊断保留显式spring-ai回退及随包Java；切换后须重启并测试连接。证书、代理与超时分别提示，不关闭证书校验；PAC配置不等于显式代理地址。
启动异常保留初始化原因与堆栈，凭据脱敏后写入logs/startup-failure-*.json及logs/portable-startup.log；桌面窗口点击“打开数据目录”即可查找。
下载标准模板随界面语言输出，第1行为23列支持表头，第2行起填写评价；独立“填写说明”页提供中英别名，不作为评价导入。业务导出列名不同时使用AI辅助导入转换。
验收：覆盖0.11.24／0.11.30／0.11.33／0.11.38四版历史夹具、重复启动、备份/恢复/自动升级、跨重启改判/退回/reopen、中英文流程、两种引擎设置及installation-verification。真实业务数据、企业证书、代理/EDR与模型效果须在内网验证，本机检查不代表这些结果已通过。
公开EXE不含API密钥，保留既有模型配置。业务判据、模型合同及历史结果冻结口径不变。
`;}
