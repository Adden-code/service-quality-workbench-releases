import {productVersion} from './version.mjs';
export function defaultEffectiveGuide(language='zh'){
 return language==='en'?`New EC batches — effective AI initial judgments (${productVersion})
Review without an extra confirmation click: completed five-check AI judgments take effect when no mandatory blocker remains. Saved human changes override AI. Confirmation is optional. Failed/uncertain classification, risk-marked coercion, unverified evidence and failed inspection remain in the human queue. Normal completed classification is effective without a separate review. This trial policy bypasses B6 qualification; it does not turn AI-effective records into human gold-standard samples.
After changing classification, explicitly reselect Reply structure only. Timing and targeting are retained. The workbench and Excel audit sheets retain AI initial effective (unconfirmed), Human confirmed and Human modified sources. The EC HTML report shows business results without the routing and audit appendix.
Verify: create a new EC task, run all five checks, export before confirming; eligible rows must count. Inject each blocker and confirm it stays pending. Save a human change and verify it immediately overrides AI with an audit. Confirm that NP and historical tasks retain their frozen policy. Choose the previous policy on a new task to revert the trial behavior.
All local validation uses synthetic data. Rerun the approved English and Thai intranet batches; no local test claims their model accuracy.

`:`${productVersion} 新电商批次：AI初判默认生效
看过没改无需再点确认：五项完整且无强制阻断时默认生效；已保存人工改选优先，确认可选。归类失败/无法确定、风险修复标记、证据未核验或检核失败仍进入人工待办；正常completed归类不阻断。试用期放行B6资格门槛，不将AI生效记录当成人工金标准。
修改归类后只需重新点选“操作步骤结构”，时效和针对性保留。工作台与Excel审计页保留AI初判生效（未确认）/人工确认/人工改判来源；电商HTML报告仅展示业务结果，不展示分流解释与审计附注。
自检：新建EC任务完成五项，未点确认先导出应计入有效结果；逐项注入强制阻断应单列；保存人工改判即时覆盖并留痕；新品与历史任务冻结策略不变。新建批次时可选回原审核策略。
本机一律合成资料验证；内网英文、泰语真实批仍需用获准模型复验，本机不代称真实正确率已达标。

`;
}
