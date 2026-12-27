// @ts-check
import {officialUsage,usageCount} from './ai-model-values.mjs';

/**
 * @typedef {import('./ai-model-values.mjs').WireUsage} WireUsage
 * @typedef {import('./job-match-history.mjs').HistoryUsage} HistoryUsage
 * @typedef {{id:string,at?:string,createdAt?:string,usage?:WireUsage|null}} Message
 * @typedef {{sessions?:{messages?:Message[]}[]}} Agent
 * @typedef {{id:string,time:string|undefined,inputTokens:number|null,outputTokens:number|null,
 *   tokens:number|null,usageIncomplete:boolean,kind:string}} EventTotals
 */

/** @param {EventTotals[]} rows */
function summarize(rows){
  let knownRecords=0,unknownUsageRecords=0,total=0;
  for(const row of rows){
    if(row.tokens!==null){
      knownRecords++;
      total+=row.tokens;
    }
    if(row.usageIncomplete)unknownUsageRecords++;
  }
  return {records:rows.length,knownRecords,tokens:knownRecords?total:null,unknownUsageRecords};
}

/** @param {HistoryUsage} row */
function matchEvent(row){
  // Positive amounts are known subtotals. Zero alone cannot prove a legacy
  // request returned zero usage, and estimates are never added to this sum.
  const n=usageCount(row.usage?.actual),known=n!==null&&n>0;
  return {
    id:row.id,time:row.finishedAt??row.createdAt,kind:'岗位匹配',
    provider:row.provider?.provider??null,model:row.provider?.model??null,status:row.status,
    inputTokens:null,outputTokens:null,tokens:known?n:null,usageIncomplete:!known||Number(row.usage?.estimated)>0
  };
}

/** @param {Message} message @param {WireUsage} usage */
function agentEvent(message,usage){
  const {inputTokens,outputTokens,totalTokens}=officialUsage(usage);
  // Only this historical view reconstructs a missing total from two valid
  // counters. An explicitly malformed total remains unknown.
  const tokens=usage.total_tokens==null&&inputTokens!==null&&outputTokens!==null
    ?usageCount(inputTokens+outputTokens):totalTokens;
  return {
    id:message.id,time:message.createdAt??message.at,kind:'Agent',
    inputTokens,outputTokens,tokens,usageIncomplete:tokens===null
  };
}

/** @param {Agent} agent @param {HistoryUsage[]} history @param {{now?:number,timeZone?:string}} [options] */
export function aiUsageSummary(agent,history,{now=Date.now(),timeZone='Asia/Shanghai'}={}){
  /** @type {(ReturnType<typeof agentEvent>|ReturnType<typeof matchEvent>)[]} */
  const records=[];
  for(const session of agent.sessions??[]){
    for(const message of session.messages??[]){
      if(message.usage)records.push(agentEvent(message,message.usage));
    }
  }
  for(const row of history)records.push(matchEvent(row));
  const valid=records.filter(/** @returns {row is (typeof records)[number] & {time:string}} */
    row=>Number.isFinite(Date.parse(/** @type {string} */(row.time))));
  const date=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'});
  const today=date.format(new Date(now));
  return {
    coverage:'仅含仍保留的Agent用量事件与岗位匹配记录；历史删除、其他分析及服务商账单无法完整统计。',
    timeZone,unknownTimeRecords:records.length-valid.length,
    today:summarize(valid.filter(row=>date.format(new Date(row.time))===today)),
    history:summarize(records),records:valid.sort((a,b)=>b.time.localeCompare(a.time)).slice(0,30)
  };
}
