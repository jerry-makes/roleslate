// @ts-check
/**
 * @typedef {'found'|'failed'|'added'|'updated'} Counter
 * @typedef {import('./pool-update-statistics.mjs').Change} Change
 * @typedef {{id?:string,name?:string,sourceUrl?:string}} Source
 * @typedef {{status?:string,source?:Source,sourceId?:string,error?:string,cached?:boolean,
 *   metricsKnown?:Partial<Record<Counter,boolean>>,found?:number,finishedAt?:string,
 *   diagnostics?:{failed?:number,pages?:number,failureReason?:string},changeCounts?:Partial<Record<Change,number>>}
 *   & Partial<Record<Change,readonly unknown[]>>} ResultRow
 * @typedef {ResultRow & {runId?:string,startedAt?:string,trigger?:string,scope?:string,sources?:ResultRow[],
 *   stopReason?:string|null,executedSources?:number,unexecutedSources?:unknown[],resumedSourceCount?:number,
 *   resumedSourceNames?:string[]}} DiscoveryResult
 * @typedef {{status?:string,scope?:string,trigger?:string,stopReason?:string|null,remainingSources?:number,
 *   completedSources?:number,resumedSourceCount?:number,cacheReused?:boolean,cacheFailed?:number,
 *   cacheCoverage?:{missingByMetric:Partial<Record<Counter,number>>},metricsKnown?:Partial<Record<Counter,boolean>>,
 *   processed?:number,found?:number,added?:number,updated?:number,failedSources?:unknown[]}} Progress
 */
/** @param {unknown} n @returns {n is number} */
const integer = n => Number.isSafeInteger(n);
/** @type {Counter[]} */
const counters = ['found','failed','added','updated'];
/** @type {Change[]} */
const changed = ['imported','updated','unchanged','conflicts','protected'];
/** @type {Change[]} */
const observedChanges = ['imported','updated','unchanged'];
/** @param {unknown} value */
export const poolCountText=value=>integer(value)&&value>=0?String(value):'—';
/** @param {number} elapsedMs */
export function poolElapsedText(elapsedMs){
 const seconds=Math.max(0,Math.floor(elapsedMs/1000));
 return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
}
/** @param {ResultRow} result @param {Change} key */
export const discoveryChangeCount=(result,key)=>integer(result?.changeCounts?.[key])?result.changeCounts[key]:result?.[key]?.length;
const loginBlocks=new Set(['source_login_required','source_verification_required','source_session_expired','source_login_incomplete']);
/** @param {string|undefined} error */
export const discoveryLoginBlocked=error=>loginBlocks.has(error??'');
/** @param {string|undefined} error */
export const discoverySourceBlocked=error=>discoveryLoginBlocked(error)||['source_access_required','source_policy_restricted','source_rules_unverified','source_rate_limited','source_browser_unavailable'].includes(error??'');
/** @param {ResultRow} row */
export const discoverySourceFailed=row=>!discoverySourceBlocked(row.error)&&row.error!=='discovery_request_budget'&&
 (row.status==='failed'||!!row.error||Number.isInteger(row.diagnostics?.failed)&&(row.diagnostics?.failed??0)>0);
/** @param {ResultRow} result @param {Counter} key */
export function discoveryMetricKnown(result,key){
 if(key==='failed'&&(result?.diagnostics?.failed??0)>0)return true;
 if(key!=='failed'&&(result?.diagnostics?.failed??0)>0&&['source_list_fields_missing','source_incomplete_details','source_identity_mismatch'].includes(result.diagnostics?.failureReason??'')&&!((result.found??0)>0)&&!changed.some(k=>(discoveryChangeCount(result,k)??0)>0))return false;
 if(typeof result?.metricsKnown?.[key]==='boolean')return result.metricsKnown[key];
 const observed=(result?.found??0)>0||(result?.diagnostics?.pages??0)>0||observedChanges.some(k=>(discoveryChangeCount(result,k)??0)>0);
 return observed||result?.status==='completed'||key==='failed'&&(result?.status==='failed'||!!result?.error);
}
/** @param {unknown} value */
function failedSourceCount(value){
 if(!Array.isArray(value))return undefined;const identities=new Set();
 for(const row of value){const source=row?.source??row,id=source?.id??row?.sourceId,name=source?.name,url=source?.sourceUrl;
  const key=typeof id==='string'&&id?'id:'+id:typeof url==='string'&&url?'url:'+url:typeof name==='string'&&name?'name:'+name:null;
  if(key===null)return undefined;identities.add(key);
 }return identities.size;
}
/** @param {Progress} progress */
export function poolStopSummary(progress){const reason=progress.stopReason??'';
 /** @type {Record<string,{label:string,description:string}>} */
 const reasons={
 stop_requested:{label:'已收到停止请求',description:integer(progress.remainingSources)?`已保留读取岗位，剩余 ${progress.remainingSources} 个来源未执行`:'已保留读取岗位'},
 job_limit:{label:'已达本轮新增岗位上限',description:'已保存岗位保留，可继续下一轮。'},
 request_budget:{label:'旧版工作台请求上限',description:'上次因旧版请求上限停止。已保存岗位保留，可继续更新。'},
 run_budget:{label:'已到本轮时间上限',description:'本轮尚未获取完整，可继续更新；已保存岗位保留。'},
 source_browser_window_closed:{label:'BOSS 窗口已关闭',description:'请重新连接 BOSS 后继续同步，已保存岗位保留。'},
 source_browser_connection_lost:{label:'BOSS 连接已中断',description:'请重新连接 BOSS 后继续同步，已保存岗位保留。'}
 };
 return reasons[reason]??{label:'已停止',description:'停止原因未记录。已保存岗位保留，可继续更新。'};}
/** @param {Progress} progress */
export function poolStopFeedback(progress,issues=''){
 /** @param {string} text */
 const sentence=text=>text&&(/[。！？]$/.test(text)?text:text+'。');
 return sentence(poolStopSummary(progress).description)+(issues?sentence(issues):'');
}
/** @param {Progress} progress */
export function poolStoppedPanelNote(progress,issues=''){
 if(progress.stopReason!=='stop_requested')return poolStopFeedback(progress,issues);
 const {resumedSourceCount,remainingSources}=progress;
 const parts=['已保留岗位'];
 if(integer(resumedSourceCount)&&resumedSourceCount>0)parts.push('跳过 '+resumedSourceCount+' 个此前已读完的招聘来源');
 if(integer(remainingSources)&&remainingSources>=0)parts.push('剩余 '+remainingSources+' 个来源');
 return parts.join(' · ')+(issues?'。'+issues:'');
}
/** @param {Progress} progress */
export function poolProgressStage(progress){
 if(progress.cacheReused)return '本次沿用上次结果';
 if(progress.status==='stopped')return poolStopSummary(progress).label;
 if(progress.scope==='failed'&&progress.status==='running')return '正在重试失败来源';
 if(progress.scope==='failed'&&progress.status==='completed')return '重试完成';
 if(progress.status==='running'&&['automatic','scheduled'].includes(progress.trigger??''))return progress.trigger==='automatic'?'正在自动获取岗位':'正在定时获取岗位';
 /** @type {Record<string,string>} */
 const stages={idle:'尚未开始',starting:'正在启动',running:'正在获取岗位',stopping:'正在停止',completed:'获取完成',partial:'部分完成',failed:'获取未完成',interrupted:'获取已中断',cached:'更新结果',unsupported:'当前来源不支持',disabled:'来源未启用',no_retryable_failures:'没有可重试的失败来源'};
 return stages[progress.status??'']??'获取状态未知';
}
/** @param {Progress} progress */
export function poolProgressValues(progress) {
 const legacyUnobserved = !progress.metricsKnown && ['running','stopping'].includes(progress.status??'')
   && progress.completedSources===0
   && ![(progress.found??0),(progress.processed??0),(progress.added??0),(progress.updated??0)].some(n=>n>0);
 /** @param {Counter} key @param {number|undefined} n */
 const value = (key,n) => {
  const known = progress.metricsKnown?.[key];
  if (known===false || (progress.status==='starting' && known!==true)) return null;
  if (legacyUnobserved && (key!=='failed'||!n)) return null;
  return integer(n) && n>=0 ? n : null;
 };
 return {
  found:value('found',progress.found),
  failed:value('failed',progress.cacheReused?progress.cacheFailed:failedSourceCount(progress.failedSources)),
  added:value('added',progress.added),
  updated:value('updated',progress.updated)
 };
}
const currentMetricLabels={found:'本轮读取',failed:'失败来源',added:'新增',updated:'更新'};
const cachedMetricLabels={found:'上次读取',failed:'上次失败来源',added:'上次新增',updated:'上次更新'};
/** @param {Progress} progress */
export const poolProgressMetricLabels=progress=>progress.cacheReused?cachedMetricLabels:currentMetricLabels;
/** @param {Progress} progress @param {Counter} key @param {number|null} value */
export const poolProgressMetricText=(progress,key,value)=>integer(value)&&value>=0&&(progress.cacheCoverage?.missingByMetric[key]??0)>0?'至少 '+value:poolCountText(value);
/** @param {Progress} progress */
export function poolProgressText(progress,{includeFailedSources=false}={}){
 const labels=poolProgressMetricLabels(progress),values=poolProgressValues(progress);
 /** @type {Counter[]} */
 const keys=includeFailedSources?counters:['found','added','updated'];
 return poolProgressStage(progress)+'：'+keys.map(key=>labels[key]+' '+poolProgressMetricText(progress,key,values[key])).join('，');
}
/** @param {DiscoveryResult} result */
export function discoveryResultProgress(result){
 const eligible=result.sources?.filter(row=>!row.cached||result.cached),stopped=eligible?.filter(source=>source.status==='stopped');
 const single=stopped?.length===1?stopped[0]:null,mixedCache=!result.cached&&result.sources?.some(row=>row.cached);
 const found=mixedCache&&eligible?.some(row=>integer(row.found))?
  eligible.reduce((sum,row)=>sum+(integer(row.found)&&discoveryMetricKnown(row,'found')?row.found:0),0):result.found;
 const localBudget=eligible?.some(row=>row.error==='discovery_request_budget');
 const reused=!!result.cached&&!!eligible?.length&&eligible.every(row=>row.cached===true);
 if(result.executedSources===0&&result.status==='stopped'&&result.stopReason==='stop_requested'){
  return {status:'stopped',resultStatus:'stopped',stopReason:'stop_requested',runId:result.runId,startedAt:result.startedAt,finishedAt:result.finishedAt,trigger:result.trigger,scope:result.scope,remainingSources:result.unexecutedSources?.length,executedSources:0,found:0,failedSources:[],added:0,updated:0};
 }
 const keys=counters;
 /** @type {Partial<Record<Counter,number>>} */
 const missingByMetric={};
 const missingRows=new Set();
 /** @type {Partial<Record<Counter,number|undefined>>} */
 const cacheValues=reused?Object.fromEntries(keys.map(key=>{
  const known=eligible.flatMap((row,index)=>{
   const n=key==='failed'?failedSourceCount(discoverySourceFailed(row)?[row]:[]):key==='found'?row.found:discoveryChangeCount(row,key==='added'?'imported':'updated');
   if(discoveryMetricKnown(row,key)&&integer(n)&&n>=0)return [{row,n}];
   missingRows.add(index);return [];
  });
  missingByMetric[key]=eligible.length-known.length;
  return [key,known.length?key==='failed'?failedSourceCount(known.filter(x=>x.n>0).map(x=>x.row)):known.reduce((sum,x)=>sum+x.n,0):undefined];
 })):{ };
 const cacheTimes=reused?eligible.map(row=>row.finishedAt).filter(/** @returns {value is string} */ value=>Number.isFinite(Date.parse(value??''))).sort((a,b)=>Date.parse(a)-Date.parse(b)):[];
 const cacheCheckedAt=cacheTimes.at(-1);
 return {status:result.cached?'cached':result.status,resultStatus:result.status,...(result.executedSources===undefined?{}:{executedSources:result.executedSources}),runId:result.runId,startedAt:result.startedAt,finishedAt:result.finishedAt,remainingSources:result.unexecutedSources?.length,trigger:result.trigger,...(result.scope?{scope:result.scope}:{}),found:reused?cacheValues.found:found,
  ...(reused?{cacheReused:true,cacheCheckedAt,cacheFailed:cacheValues.failed,cacheCoverage:{total:eligible.length,missing:missingRows.size,missingByMetric}}:{}),
  ...(integer(result.resumedSourceCount)&&result.resumedSourceCount>0?{resumedSourceCount:result.resumedSourceCount}:{}),
  ...(Array.isArray(result.resumedSourceNames)?{resumedSourceNames:result.resumedSourceNames}:{}),
  added:reused?cacheValues.added:discoveryChangeCount(result,'imported'),
  updated:reused?cacheValues.updated:discoveryChangeCount(result,'updated'),failedSources:eligible?.filter(discoverySourceFailed),
  metricsKnown:Object.fromEntries(keys.map(key=>[key,reused?cacheValues[key]!==undefined:eligible?.length?eligible.some(row=>discoveryMetricKnown(row,key)):discoveryMetricKnown(result,key)])),
  stopReason:result.stopReason??single?.error??(localBudget?'request_budget':null),source:single?.source?.name??null};
}
