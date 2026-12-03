export function upgradeGuide(lang){return lang==='en'?`
0.11.38 — Legacy upgrade startup repair and readable import templates
Stop distributing 0.11.36 / 0.11.37 for legacy workspace upgrades. Install this version directly over the existing installation; do not uninstall or delete business data. Reinstalling the affected old version cannot repair this data compatibility issue.
Recognized legacy human confirmations are interpreted before current startup validation. Their original drafts, verdicts, sources and human history are preserved, with a separate system-upgrade compatibility audit and a complete pre-migration workspace backup. Reopening a review uses the current classification/reselection requirements; this is not a general validation bypass.
Startup failures now preserve the initialization error, nested cause and stack (credentials redacted) in logs/startup-failure-*.json and logs/portable-startup.log. Use Open data directory in the desktop window to locate them.
Download standard template follows the interface language. The data sheet has the supported 23 headers in row 1; reviews start at row 2. A separate Instructions sheet contains usage instructions and Chinese/English field aliases and is not imported. If your business export uses different column names, use AI-assisted import conversion instead.
Acceptance: upgrade a synthetic 0.11.33 workspace containing old human confirmations directly; verify startup, preserved history, compatibility audit and pre-migration backup. Also check a current confirmed workspace, both review policies, repeat startup, English/Chinese template round-trip imports and installation-verification. Real frontline data and gateway behavior must be verified inside the intranet.
The public EXE contains no API key. Existing model configuration is retained. Business criteria, model contracts and frozen historical tasks are unchanged.
`:`
0.11.38 — 旧确认数据升级启动修复与导入模板双语化
停止继续发放0.11.36／0.11.37用于存量工作区升级。直接覆盖安装本版，不卸载、不删除业务数据；重复安装旧版本不能解决本次数据兼容问题。
启动时先识别旧版人工确认表达，再执行当前校验。原草稿、判定、来源与人工历史全部保留，另记system-upgrade兼容审计并生成完整迁移前工作区备份。重新审核后执行当前归类与重选要求，不普遍豁免校验。
启动失败将初始化错误、底层cause和堆栈（凭据脱敏）保留在logs/startup-failure-*.json与logs/portable-startup.log；桌面窗口点击“打开数据目录”即可查找。
下载标准模板随界面语言输出。数据页第1行为23列表头，第2行起填写评价；独立“填写说明”页含操作说明与中英字段对照，不作为评价导入。业务导出列名不同，请使用AI辅助导入转换。
验收：含旧人工确认数据的合成0.11.33工作区直接升级，检查启动、原历史、兼容审计与迁移备份；复验当前版本已确认数据、两类审核策略、重复启动、中英文模板回传预检及installation-verification。真实一线数据与网关效果仍需内网复验。
公开EXE不含API密钥，保留既有模型配置。业务判据、模型合同及历史任务冻结口径不变。
`;}
