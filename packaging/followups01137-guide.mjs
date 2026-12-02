export function followupsGuide(lang){return lang==='en'?`
0.11.37 — Import guidance and retry history
Verification notes are bilingual and combine the same cause within each sheet. Consecutive rows use ranges; gaps remain explicit. Original warnings and source row positions are retained.
Built-in frozen rule-set names are available in English offline. The selected version and frozen business criteria are unchanged.
The wizard explains the selected review policy. In the default-effective mode, unchanged AI judgments take effect unless blocked by failed/uncertain classification, review-required repairs, unverified evidence or incomplete/failed rows. Human edits take effect immediately; confirmation is optional. Explicit legacy/manual modes still explain their own requirements.
In Run history, repeated attempts for one row and capability are grouped and initially collapsed. A later successful validation marks earlier failures as retried successfully. Final unresolved failures remain prominent. Expand the group and select an attempt to inspect the original SQE diagnostic, input and output; Download run JSON retains every original node. Group expansion survives refresh and groups stay together across pages.
Acceptance: import a synthetic four-row file with an unknown operator; one English note shows Rows 2–5. The frozen rule-version label has no missing-English marker. Compare default-effective and manual policies. Inspect a failed/failed/successful chain and an exhausted chain, refresh, expand and export their unchanged diagnostics. Run these checks in both languages.
Install directly over the previous version; do not uninstall or delete the workspace. The public installer has no API key. Existing model settings and frozen task data are preserved.
`:`
0.11.37 — 导入提示与重试记录呈现
预检提示中英双语；同一工作表、同一原因的多行合并，连续行用区间，跳行保留间隔。原始提示与物理行号不改写。
内置“场景冻结口径”等规则集名可离线显示英文；选择的版本和冻结业务判据不变。
向导说明随实际审核模式变化。默认生效模式下，未修改的AI初判直接生效；归类失败/无法确定、需人工复核的修复、依据未核验、行失败/未完成等阻断仍须处理。人工改选即时生效，确认可选。明确选择旧模式或人工确认制时，继续显示对应要求。
运行过程按同一行、同一能力折叠重试链；后续真正校验成功时，前次失败显示“尝试失败（重试已成功）”。最终未恢复的失败仍醒目。展开分组并选择尝试，可查看原始SQE诊断、输入及输出；下载运行JSON保留全部原始节点。刷新保留展开状态，分页不拆散重试链。
验收：合成四行未知运营商文件只显示一条第2–5行提示；英文规则版本名无缺译标记；对比默认生效/人工确认两种模式说明；核对“失败/失败/成功”与最终失败两条链，刷新、展开、下载原始诊断；中英两种语言均核对。
直接覆盖安装，不卸载、不删工作区。公开安装包不含API密钥；原模型设置与历史任务冻结数据保留。
`;}
