import {productVersion} from './version.mjs';
export function reportRefreshGuide(language='zh'){
 return language==='en'?`EC report refresh — ${productVersion}
Install directly over the previous version; keep the existing data directory. This public installer contains no API key.
The cover uses the ISO week of the system inspection time (W47 format, Asia/Shanghai); task creation time is the fallback before an inspection exists. There is no manual sampling-period field. Existing saved reports remain unchanged.
The six-section HTML report omits the conclusion-policy row, provenance/routing block, pending-outcome card, NA/undetermined/not-run table columns, AI/final comparison bars and notes appendix. Source records, classification corrections, frozen settings and full audit information remain in the workbench and Excel audit sheets. NP report behavior is unchanged.
Excellent cases include both the customer comment and agent reply. Translation blocks are omitted when the originals are already in the report language. VOC separates positive valid feedback and negative feedback; invalid content is excluded. Zero positive feedback is shown honestly as zero.
Excellent reply library: Results export > Excellent reply library > Download template. Fill title, category, comment, reply and language (zh or en), save as UTF-8 CSV, choose the file, enter the uploader and upload. JSON arrays with the same fields are also supported. Exact duplicate files are not imported twice. Each newly generated EC report freezes up to three random examples in its own language, one after each improvement direction. With fewer than three examples reuse is marked; without examples an upload hint is shown. Uploading new cases affects new report jobs only. The library is included in workspace backup and restore.
Acceptance: create a synthetic EC batch; check the automatic week, the simplified overview/check tables, both originals in excellent cases, same-language translation omission, positive/negative VOC, and three uploaded example references. Reopen the report job and verify the examples do not change. No local synthetic test establishes intranet model accuracy.

`:`电商报告更新 — ${productVersion}
直接覆盖安装旧版，保留原数据目录。本公开安装包不含API密钥。
封面按系统质检时间自动显示ISO周号（W47格式，时区Asia/Shanghai）；尚无质检时间时使用任务创建时间。不再手填抽检周期。已保存的历史报告不重写。
六部分HTML报告删除结论口径行、来源与分流块、未形成确定结论卡片、NA/无法判定/未执行统计列、AI/最终对比条和尾部附注。原始数据、归类修正、冻结设置及完整审计继续保留于工作台和Excel审计页。新品报告行为不变。
优秀案例同时展示用户评价和坐席回复原文；原文与报告语种一致时省略翻译块。用户声音分正向有效反馈和负向声音统计，无效内容不分组；没有正向声音时如实显示0条。
优秀回复库：结果导出→优秀回复库→下载模板。填写title、category、comment、reply、language（zh或en），保存为UTF-8 CSV，选择文件、填写上传人并上传；也支持同字段JSON数组。同一文件不重复导入。新建电商交付作业随机选取该语种最多3例并冻结，逐个附在改进方向后；不足3例时标注复用，没有案例时提示上传。新增案例不改变已有交付作业，案例库随工作区完整备份与恢复。
验收：以合成电商批次检查自动周号、概况和五项统计精简、优秀案例双原文、同语种无翻译块、正负向声音，以及3条上传案例引用；重新打开交付作业确认引用不变。本机合成测试不代替内网真实模型正确率验收。

`;
}
