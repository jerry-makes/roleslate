// @ts-check
import {sessionTitle} from './agent-state.mjs';
import {sessionContext} from './public/agent-scenes.mjs';

export const notificationKinds=Object.freeze(/** @type {const} */ (['source','pool','automation','mail','calendar','assistant']));
const day=86400000, lead=30*60000;

/**
 * @typedef {import('../ui/src/notification-contract.ts').PoolResult} Pool
 * @typedef {import('../ui/src/notification-contract.ts').Reminder} Reminder
 * @typedef {import('../ui/src/notification-contract.ts').ReplySession} ReplySession
 */

/** @param {number|unknown[]|undefined} value */
const count=value=>Array.isArray(value)?value.length:value;

/** @param {Pool} result */
function failure(result){
 return result.error||result.failed||result.failedSources?.length||
   result.directory?.failed||result.directory?.failures?.length;
}

/** @param {Pool} result @param {boolean} includeFound */
function activity(result,includeFound){
 return [includeFound?result.found:undefined,result.processed,result.added,result.imported,result.updated,
   result.changeCounts?.imported,result.changeCounts?.updated,result.resumedSourceCount,
   result.unexecutedSources].some(value=>(count(value)??0)>0);
}

// A cached run can retain an earlier found count. Only the other activity
// fields can distinguish a real read from a pure cache hit in this case.
/** @param {Pool|null|undefined} result */
export function poolOutcome(result){
 if(!result||!['disabled','unsupported','no_retryable_failures','completed'].includes(result.status))return result?.status;
 if(result.cached&&result.status==='completed'&&result.requests===0&&
    !failure(result)&&!activity(result,false))return 'idle';
 const skipped=result.status==='unsupported'&&(result.onlyManualSources||
   result.sources&&result.sources.length>0&&result.sources.every(s=>s.status==='skipped'&&s.skipReason==='manual_required'));
 const empty=result.status==='disabled'||result.status==='no_retryable_failures'||skipped||
   result.status==='completed'&&!result.requests&&
     (result.sourceCount===0||result.totalSources===0||result.sources?.length===0);
 if(!empty)return result.status;
 if(failure(result))return 'failed';
 if(activity(result,true)||(!skipped&&((result.completedSources??0)>0||(result.sourceCount??0)>0||result.sources?.length))){
   return result.status==='disabled'?'partial':result.status;
 }
 return 'idle';
}

// Keep a bounded projection for the notification center. A no-op may replace
// the last run in discovery history, but it must not replace a real event.
/** @param {Pool|null|undefined} result */
export function poolNotification(result){
 if(!result?.runId)return null;
 const status=poolOutcome(result);
 if(status==='idle')return null;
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

/** @param {number} t */
const validTime=t=>Number.isFinite(t);
/** @param {number} stamp */
const localDate=stamp=>{const d=new Date(stamp);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
/** @param {Reminder[]} items */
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
/** @param {ReplySession[]} sessions */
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
