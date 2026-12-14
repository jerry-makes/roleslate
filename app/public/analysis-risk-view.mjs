export const analysisConsent='将使用已确认的岗位描述和我的经历调用 AI。分析可能涉及多次 AI 调用，相同内容可复用结果。可能产生额外费用，价格未知，不设置单次费用上限。';
const labels={running:'正在进行 AI 风险排查',suspected:'AI 提示疑似风险',no_signal:'AI 未发现明确异常线索',insufficient:'AI 排查信息不足',failed:'AI 风险排查未完成',cancelled:'AI 风险排查已停止',not_checked:'尚未进行 AI 风险排查',skipped_local:'已有本地疑似风险提示'};
function headlineFinding(findings, jdText) {
 if (typeof jdText !== 'string') return null;
 for (const finding of findings) {
  const reason = typeof finding?.reason === 'string' ? finding.reason.trim() : '';
  if (!reason || typeof finding.quote !== 'string' || finding.quote.trim().length < 4 || !jdText.includes(finding.quote)) continue;
  const firstSentence = reason.match(/^[^。！？\n]+[。！？]/u)?.[0];
  const text = reason.length <= 64 ? reason : firstSentence;
  if (text && text.length <= 64 && !['疑似风险','AI 提示疑似风险'].includes(text.replace(/[。！]$/u,''))) return {finding,text};
 }
 return null;
}

export function renderAnalysisRisk(parent,review,jdText){
 const value=review??{status:'not_checked'};if(value.status!=='suspected')return null;const root=document.createElement('section');root.className='analysis-risk-review';root.dataset.status=value.status;const make=(p,t,text)=>{const n=document.createElement(t);n.textContent=text;p.append(n);return n;};
 const findings=(value.findings??[]).filter(Boolean), lead=headlineFinding(findings,jdText);
 const header=document.createElement('header');root.append(header);const headline=lead && !lead.text.startsWith('疑似风险：') ? '疑似风险：'+lead.text : lead?.text;make(header,'h3',headline??labels[value.status]);if(value.cached)make(header,'span','复用结果');
 if(findings.length){const details=make(root,'details','');make(details,'summary','查看原文依据（'+findings.length+' 项）');for(const finding of findings){const item=make(details,'article','');if(finding.reason&&!(finding===lead?.finding&&finding.reason.trim()===lead.text))make(item,'p',finding.reason);if(finding.quote)make(item,'blockquote',finding.quote);}}
 if(value.unknowns?.length){const list=make(root,'ul','');for(const unknown of value.unknowns)make(list,'li',unknown);}
 if(value.checkedAt&&value.status!=='running')make(root,'time',new Date(value.checkedAt).toLocaleString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})).dateTime=value.checkedAt;
 parent.append(root);return root;
}
