export function ratingReviewGuide(lang){return lang==='en'?`
0.11.36 — Rating-linked review classification
Review type follows the rating: 4–5 Positive, 2–3 Neutral, 1 Negative. It is read-only unless the score is missing or invalid. For positive reviews choose Positive / Positive with negative feedback / Invalid. Positive fixes customer voice to No negative feedback; Invalid fixes it to Invalid feedback. Negative feedback permits substantive issues or strong negative sentiment. Neutral and negative reviews allow all four voice choices. This replaces the earlier trial policy of unrestricted review types.
Complete, unflagged AI classification remains effective without extra actions. Missing AI classification requires manual choices and a reason. Changing or reselecting subtype or voice requires reselecting Reply structure only; follow the three-step instruction. Timing and targeting are retained.
New saved reviews use voiceValidity to distinguish meaningful non-negative feedback from invalid content while preserving the three existing voice enums. No historical data migration is performed. Old confirmed reviews and generated reports are retained. New reports show rating type → subtype/voice distribution; invalid low-star feedback is excluded from positive/negative VOC.
Pending or failed display translation never hides the reason: the exact original is shown with a language label; available verified translations can supplement it. This does not rewrite the original reason or verdict.
EC detail Excel adds Quality task ID and Original conversation ID immediately after Source row. Use the report case ID to locate the same row. Field Guide and extension-column locations are updated. Consumers should match header names instead of fixed column numbers. Source input columns and audit appendix keys are unchanged.
Check: positive locked choices; neutral/negative invalid feedback survives saving and reload; missing-score manual selection; only Reply structure requires reselection; bilingual hierarchical reports; mixed-language reasons visible before translation; Excel IDs match task and report.

`:`
0.11.36 — 评价类型按评分自动，人工定细分和声音
评价类型：4–5分为好评、2–3分为中评、1分为差评，只读；评分缺失或异常时人工选择。好评细分为好评正向／好评负向／无效评价。好评正向自动锁定“无负面声音”；无效评价自动锁定“无效声音”；好评负向只能选择实质问题或强烈负面情绪。中评／差评可选四种声音。本版正式收回此前评分档自由选择的试用口径。
完整且无风险的AI归类仍默认生效，无需额外操作。AI无完整结果时须人工选择并填写依据。调整或重选细分／声音后，仅需按三步指引重新点选“操作步骤结构”；时效和针对性原判保留。
新保存记录以voiceValidity标记区分有意义的非负面反馈与无效内容，保留原有三个声音枚举，不迁移历史数据。旧已确认记录和已生成交付物保留。新报告按评价类型→细分／声音分层，中低评分的无效声音不纳入正负VOC。
展示翻译排队或失败时直接显示原始理由并标语种；合格译文可补充展示，不隐藏依据，不改原文和判定。
电商明细在“Source row”后新增“质检任务ID／原会话ID”，用报告案例ID可定位同一行；中英Field Guide与扩展列位置同步。下游应按列名读取，避免依赖旧固定列号。原始输入列与审计附录键名不变。
自检：好评联动锁定、中差评无效声音保存重开、缺评分人工选择、仅操作步骤结构需重选、中英报告两级分布、混合语种理由翻译前可见、Excel两列与任务／报告一致。

`;}
