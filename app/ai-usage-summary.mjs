export function aiUsageSummary(agent,history,{now=Date.now(),timeZone='Asia/Shanghai'}={}){
 const day=value=>new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value));
 const token=n=>Number.isSafeInteger(n)&&n>=0?n:null,records=[];
 for(const s of agent.sessions??[])for(const m of s.messages??[]){if(!m.usage)continue;const u=m.usage,input=token(u.input_tokens??u.prompt_tokens),output=token(u.output_tokens??u.completion_tokens),total=token(u.total_tokens??(input!==null&&output!==null?input+output:null));records.push({id:m.id,time:m.createdAt??m.at,kind:'Agent',inputTokens:input,outputTokens:output,tokens:total,usageIncomplete:total===null});}
 // Legacy matching stores a sum, not per-request usage receipts. A positive sum
 // is a known subtotal; zero alone cannot prove an API returned zero usage.
 for(const r of history){const n=token(r.usage?.actual),known=n!==null&&n>0;records.push({id:r.id,time:r.finishedAt??r.createdAt,kind:'岗位匹配',provider:r.provider?.provider??null,model:r.provider?.model??null,status:r.status,inputTokens:null,outputTokens:null,tokens:known?n:null,usageIncomplete:!known||r.usage?.estimated>0});}
 const valid=records.filter(r=>Number.isFinite(Date.parse(r.time))),today=day(now),sum=rows=>{const known=rows.filter(r=>r.tokens!==null);return {records:rows.length,knownRecords:known.length,tokens:known.length?known.reduce((n,r)=>n+r.tokens,0):null,unknownUsageRecords:rows.filter(r=>r.usageIncomplete).length};};
 return {coverage:'仅含仍保留的Agent用量事件与岗位匹配记录；历史删除、其他分析及服务商账单无法完整统计。',timeZone,unknownTimeRecords:records.length-valid.length,today:sum(valid.filter(r=>day(r.time)===today)),history:sum(records),records:valid.sort((a,b)=>b.time.localeCompare(a.time)).slice(0,30)};
}
