// @ts-check
// Shared truthful comparison rules. No reconstruction of unavailable legacy history.
import {JOB_RISK_VERSION} from './job-risk-policy.mjs';
import {JOB_POOL_CAPACITY} from './public/job-pool-capacity.mjs';
/**
 * @typedef {'all'|'non_high'|'high'} CountKey
 * @typedef {'all'|'company'|'deadline'|'recent'} Metric
 * @typedef {Record<CountKey,number>} Counts
 * @typedef {Record<Metric,number>} Metrics
 * @typedef {{company?:string|null,discoveredAt:string,sourceDetails?:{validThrough?:string|null}}} ListedJob
 * @typedef {{runId:string,finishedAt:string,status:string,counts:Counts,metrics?:Metrics,observed?:boolean,
 *    riskRulesVersion?:string,companyCount?:number,announcementCount?:number}} Snapshot
 * @typedef {{version:number,snapshots:Snapshot[]}} History
 * @typedef {{history?:History|null, running?:boolean, filtered?:boolean}} Comparison
 * @typedef {'imported'|'updated'|'unchanged'|'conflicts'|'protected'} Change
 * @typedef {{status?:string,metricsKnown?:{found?:boolean},cached?:boolean}} Source
 * @typedef {Source & {found?:number,changeCounts?:Partial<Record<Change,number>>,sources?:Source[]}
 *   & Partial<Record<Change,readonly unknown[]>>} Observation
 */
/** @type {CountKey[]} */
const keys=['all','non_high','high'];
/** @type {Change[]} */
const changes=['imported','updated','unchanged','conflicts','protected'];
const statuses=['completed','partial','stopped','failed'];
// Match the cumulative pool capacity; this module is also served to the browser.
/** @param {unknown} value @returns {value is number} */
const knownCount=value=>knownAnnouncementCount(value)&&value<=JOB_POOL_CAPACITY;
export const POOL_DEADLINE_DAYS=7;
/** @type {Metric[]} */
export const POOL_METRIC_KEYS=['company','all','deadline','recent'];
/** @param {{company?:string|null}} item */
export const namedPoolCompany=item=>item.company?.normalize('NFKC').replace(/\s+/g,' ').trim()??'';
/** @param {ListedJob} item @param {string} metric @param {number|Date} [now] */
export function matchesPoolMetric(item,metric,now=Date.now()){
 if(metric==='company')return !!namedPoolCompany(item);
 const at=Date.parse(metric==='deadline'?(item.sourceDetails?.validThrough??''):item.discoveredAt);
 if(metric==='deadline')return at>=+now&&at<=+now+POOL_DEADLINE_DAYS*86400000;
 if(metric==='recent')return at>+now-86400000&&at<=+now;
 return true;
}
/** @param {ListedJob[]} items @param {number|Date} [now] */
export function summarizePoolMetrics(items,now=Date.now()){
 return {all:items.length,company:new Set(items.map(namedPoolCompany).filter(Boolean)).size,
  deadline:items.filter(item=>matchesPoolMetric(item,'deadline',now)).length,recent:items.filter(item=>matchesPoolMetric(item,'recent',now)).length};
}
/** @param {Metrics} value */
export const validPoolMetrics=value=>!!value&&POOL_METRIC_KEYS.every(key=>knownCount(value[key])&&value[key]<=value.all);
// A pool recount after an unread/failed run is not a source observation. Old
// interrupted snapshots have no such evidence; preserve them, display unknown.
/** @param {Observation} result */
export function poolSnapshotObserved(result){
 if(changes.some(k=>(result?.changeCounts?.[k]??result?.[k]?.length??0)>0))return true;
 if(result?.metricsKnown?.found===false)return false;
 if((result?.found??0)>0)return true;
 if(result?.status==='completed')return true;
 return result?.sources?.some(row=>!row.cached&&row.status==='completed'&&row.metricsKnown?.found!==false)??false;
}
/** @param {Snapshot} row */
const observedSnapshot=row=>row?.observed===true||row?.observed===undefined&&row?.status==='completed';
/** @param {unknown} value @returns {value is number} */
function knownAnnouncementCount(value) {
 return typeof value==='number' && Number.isSafeInteger(value) && value>=0;
}
/** @param {Counts} value */
export function validPoolCounts(value){return !!value&&keys.every(k=>knownCount(value[k]))&&value.non_high+value.high===value.all;}
/** @param {History} value */
export function validatePoolUpdateHistory(value){if(!value||value.version!==1||!Array.isArray(value.snapshots)||value.snapshots.length>2||new Set(value.snapshots.map(s=>s?.runId)).size!==value.snapshots.length||value.snapshots.some(s=>!s||!/^[a-f0-9-]{36}$/i.test(s.runId)||!Number.isFinite(Date.parse(s.finishedAt))||!statuses.includes(s.status)||!validPoolCounts(s.counts)||s.metrics!==undefined&&(!validPoolMetrics(s.metrics)||s.metrics.all!==s.counts.all)||s.observed!==undefined&&typeof s.observed!=='boolean'||s.companyCount!==undefined&&(!knownCount(s.companyCount)||s.companyCount>s.counts.all)||s.riskRulesVersion!==undefined&&(typeof s.riskRulesVersion!=='string'||s.riskRulesVersion.length>80)))throw Error('invalid_discovery_preferences');return value;}
/** @param {History|null|undefined} history @param {Snapshot} snapshot */
export function appendPoolUpdateSnapshot(history,snapshot){
 if(history)validatePoolUpdateHistory(history);
 if(snapshot.announcementCount!==undefined&&!knownAnnouncementCount(snapshot.announcementCount))throw Error('invalid_discovery_preferences');
 const snapshots=history?.snapshots??[],observed=snapshots.filter(observedSnapshot);
 if(snapshots.some(s=>s.runId===snapshot.runId)||snapshots.length&&Date.parse(snapshot.finishedAt)<Date.parse(snapshots[snapshots.length-1].finishedAt))return history;
 // Keep real comparison points even when an attempt logs no source observation.
 if(!observedSnapshot(snapshot)&&observed.length)return history;
 return validatePoolUpdateHistory({version:1,snapshots:[...observed,snapshot].slice(-2)});
}
// Announcements and metric cards share observation selection. The risk
// comparison below must instead detect an unobserved last attempt.
/** @param {History|null|undefined} history @param {boolean} running */
function observationWindow(history,running) {
 const rows=(history?.snapshots??[]).filter(observedSnapshot);
 const latest=rows.at(-1);
 return {latest,baseline:running?latest:rows.at(-2)};
}

/** @param {Comparison & {count?:number}} input */
export function comparePoolAnnouncements({count,history,running=false}){
 const {latest,baseline}=observationWindow(history,running);
 if(!knownAnnouncementCount(count)||!baseline||!latest||!knownAnnouncementCount(baseline.announcementCount)||
   !running&&latest.announcementCount!==count)return null;
 return {baseline:baseline.finishedAt,delta:count-baseline.announcementCount};
}
/** @param {URLSearchParams} params @param {Record<string,string>} [defaults] */
export function comparablePoolScope(params,defaults={}){for(const [key,value]of params){if(['page','pageSize','sort','riskGroup','poolMetric'].includes(key))continue;if(value&&value!==(defaults[key]??''))return false;}return true;}
/** @param {Comparison & {metrics?:Partial<Metrics>|null}} input
 * @returns {{baseline:string|null, deltas:Partial<Metrics>}} */
export function comparePoolMetrics({metrics,history,running=false,filtered=false}){
 if(filtered||!metrics)return {baseline:null,deltas:{}};
 const {latest,baseline}=observationWindow(history,running);
 if(!baseline||!latest)return {baseline:null,deltas:{}};
 /** @param {Snapshot} row @returns {Partial<Metrics>} */
 const values=row=>row.metrics??{all:row.counts?.all,company:row.companyCount};
 const before=values(baseline),after=values(latest);
 /** @type {Partial<Metrics>} */
 const deltas={};
 for(const key of POOL_METRIC_KEYS){
  // An unchanged company count cannot establish that the current pool is the saved one.
  if(key==='company'&&!running&&(!knownCount(metrics.all)||metrics.all!==after.all))continue;
  if(knownCount(metrics[key])&&knownCount(before[key])&&(running||metrics[key]===after[key]))deltas[key]=metrics[key]-before[key];
 }
 return {baseline:baseline.finishedAt,deltas};
}
/**
 * @param {Comparison & {counts:Counts,companyCount?:number,companyFiltered?:boolean}} input
 */
export function comparePoolUpdate({counts,history,filtered=false,running=false,companyCount,companyFiltered=false}){
 if(!validPoolCounts(counts))return {kind:'unavailable',deltas:null};
 if(filtered)return {kind:'filtered',deltas:null};
 if(history)try{validatePoolUpdateHistory(history);}catch{return {kind:'unavailable',deltas:null};}const rows=history?.snapshots??[];
 const latest=rows.at(-1);if(!latest)return {kind:'first',deltas:null};
 const baseline=running?latest:rows.at(-2);if(!baseline)return {kind:'first',deltas:null};
 if(!observedSnapshot(baseline)||!running&&!observedSnapshot(latest))return {kind:'unobserved',deltas:null};
 if(baseline.riskRulesVersion!==JOB_RISK_VERSION||latest.riskRulesVersion!==JOB_RISK_VERSION)return {kind:'rules_changed',deltas:null};
 if(!running&&keys.some(k=>latest.counts[k]!==counts[k]))return {kind:'changed',deltas:null};
 /** @type {{kind:'comparable',baseline:string,latest:string|null,deltas:Record<string,number>,
  * companyKind?:'filtered'|'unavailable'|'first'|'changed'|'comparable',companyDelta?:number}} */
 const value={kind:'comparable',baseline:baseline.finishedAt,latest:running?null:latest.finishedAt,deltas:Object.fromEntries(keys.map(k=>[k,counts[k]-baseline.counts[k]]))};
 // Old snapshots intentionally have no companyCount. Never infer it from jobs,
 // a legacy result, a filtered subset, or a different live company total.
 if(companyFiltered)value.companyKind='filtered';
 else if(!knownCount(companyCount)||companyCount>counts.all)value.companyKind='unavailable';
 else if(!knownCount(baseline.companyCount)||!running&&!knownCount(latest.companyCount))value.companyKind='first';
 else if(!running&&latest.companyCount!==companyCount)value.companyKind='changed';
 else{value.companyKind='comparable';value.companyDelta=companyCount-baseline.companyCount;}
 return value;
}
