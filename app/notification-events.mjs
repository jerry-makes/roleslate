import {sessionTitle} from './agent-state.mjs';
import {sessionContext} from './public/agent-scenes.mjs';

export const notificationKinds=Object.freeze(['source','pool','automation','mail','calendar','assistant']);
const day=86400000, lead=30*60000;

// Live progress, persisted results and scheduled summaries describe the same
// update differently. A completed check with zero changes is still an event.
export function poolOutcome(result){
 if(!result||!['disabled','unsupported','no_retryable_failures','completed'].includes(result.status))return result?.status;
 const n=v=>Array.isArray(v)?v.length:v;
 // A fully cached success can still carry the previous scan's found count.
 // No source was checked this time. Keep actual reads, failures and changes.
 if(result.cached&&result.status==='completed'&&result.requests===0&&
    !result.error&&!result.failed&&!result.failedSources?.length&&!result.directory?.failed&&!result.directory?.failures?.length&&
    ![result.processed,result.added,result.imported,result.updated,result.changeCounts?.imported,result.changeCounts?.updated,
      result.resumedSourceCount,result.unexecutedSources].some(value=>n(value)>0))return 'idle';
 const skipped=result.status==='unsupported'&&(result.onlyManualSources||
   result.sources?.length>0&&result.sources.every(s=>s.status==='skipped'&&s.skipReason==='manual_required'));
 const empty=result.status==='disabled'||result.status==='no_retryable_failures'||skipped||
   result.status==='completed'&&!result.requests&&
     (result.sourceCount===0||result.totalSources===0||result.sources?.length===0);
 if(!empty)return result.status;
 if(result.error||result.failed||result.failedSources?.length||result.directory?.failed||result.directory?.failures?.length)return 'failed';
 if([result.found,result.processed,result.added,result.imported,result.updated,result.changeCounts?.imported,
     result.changeCounts?.updated,result.resumedSourceCount,result.unexecutedSources].some(v=>n(v)>0))return result.status==='disabled'?'partial':result.status;
 if(!skipped&&(result.completedSources>0||result.sourceCount>0||result.sources?.length))return result.status==='disabled'?'partial':result.status;
 return 'idle';
}

// Keep a bounded projection for the notification center. A no-op may replace
// the last run in discovery history, but it must not replace a real event.
export function poolNotification(result){
 if(!result?.runId)return null;
 const status=poolOutcome(result);
 if(status==='idle')return null;
 const count=value=>Array.isArray(value)?value.length:value;
 const directoryFailures=(result.directory?.failed??0)+(result.directory?.failures?.length??0);
 const failed=result.failedSources?.length??result.failed;
 return {
   runId:result.runId,requestedSourceId:result.requestedSourceId,startedAt:result.startedAt,finishedAt:result.finishedAt,
   status,source:typeof result.source==='string'?result.source:undefined,
   completedSources:result.completedSources,totalSources:result.totalSources,
   added:count(result.imported)??result.added??result.changeCounts?.imported,
   updated:count(result.updated)??result.changeCounts?.updated,
   failed:directoryFailures?(failed??0)+directoryFailures:failed
 };
}

const validTime=t=>Number.isFinite(t);
const localDate=stamp=>{const d=new Date(stamp);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
export function calendarNotifications(items,now=Date.now()){
 const today=localDate(now), rows=[];
 for(const {id,title,dueAt,completed} of items){
  if(!dueAt||completed)continue;
  const allDay=/^\d{4}-\d{2}-\d{2}$/.test(dueAt);
  const due=Date.parse(allDay?dueAt+'T00:00:00':dueAt);
  if(!validTime(due)||!(allDay?dueAt===today:now>=due-lead&&now<=due+day))continue;
  rows.push({id,title,dueAt,time:new Date(allDay?due:due-lead).toISOString(),allDay});
 }
 return rows.sort((a,b)=>Date.parse(a.dueAt)-Date.parse(b.dueAt)).slice(0,32);
}
export function assistantNotifications(sessions,now=Date.now()){
 const rows=[];const earliest=now-7*day;
 for(const session of sessions){
  if(sessionContext(session)?.page!=='/assistant'||Date.parse(session.updatedAt)<earliest)continue;
  // Recent completed messages only. The toast never contains conversation text.
  let count=0;
  for(let i=session.messages.length-1;i>=0&&count<32;i--){
   const message=session.messages[i],at=Date.parse(message.at);
   if(at<earliest)break;
   if(message.role!=='assistant'||message.completionStatus==='incomplete'||!validTime(at)||at>now)continue;
   rows.push({id:message.id,sessionId:session.id,title:sessionTitle(session),time:message.at});count++;
  }
 }
 return rows.sort((a,b)=>b.time.localeCompare(a.time)).slice(0,32);
}
