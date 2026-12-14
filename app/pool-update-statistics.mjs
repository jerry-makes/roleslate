// Shared truthful comparison rules. No reconstruction of unavailable legacy history.
import {JOB_RISK_VERSION} from './job-risk-policy.mjs';
import {JOB_POOL_CAPACITY} from './public/job-pool-capacity.mjs';
const keys=['all','non_high','high'];const statuses=['completed','partial','stopped','failed'];
// Match the cumulative pool capacity; this module is also served to the browser.
const knownCount=value=>Number.isSafeInteger(value)&&value>=0&&value<=JOB_POOL_CAPACITY;
export const POOL_DEADLINE_DAYS=7;
export const POOL_METRIC_KEYS=['company','all','deadline','recent'];
export const namedPoolCompany=item=>item.company?.normalize('NFKC').replace(/\s+/g,' ').trim()??'';
export function matchesPoolMetric(item,metric,now=Date.now()){
 if(metric==='company')return !!namedPoolCompany(item);
 const at=Date.parse(metric==='deadline'?item.sourceDetails?.validThrough:item.discoveredAt);
 if(metric==='deadline')return at>=+now&&at<=+now+POOL_DEADLINE_DAYS*86400000;
 if(metric==='recent')return at>+now-86400000&&at<=+now;
 return true;
}
export function summarizePoolMetrics(items,now=Date.now()){
 return {all:items.length,company:new Set(items.map(namedPoolCompany).filter(Boolean)).size,
  deadline:items.filter(item=>matchesPoolMetric(item,'deadline',now)).length,recent:items.filter(item=>matchesPoolMetric(item,'recent',now)).length};
}
export const validPoolMetrics=value=>!!value&&POOL_METRIC_KEYS.every(key=>knownCount(value[key])&&value[key]<=value.all);
// A pool recount after an unread/failed run is not a source observation. Old
// interrupted snapshots have no such evidence; preserve them, display unknown.
export function poolSnapshotObserved(result){
 if(['imported','updated','unchanged','conflicts','protected'].some(k=>(result?.changeCounts?.[k]??result?.[k]?.length)>0))return true;
 if(result?.metricsKnown?.found===false)return false;
 if(result?.found>0)return true;
 if(result?.status==='completed')return true;
 return result?.sources?.some(row=>!row.cached&&row.status==='completed'&&row.metricsKnown?.found!==false)??false;
}
const observedSnapshot=row=>row?.observed===true||row?.observed===undefined&&row?.status==='completed';
const knownAnnouncementCount=value=>Number.isSafeInteger(value)&&value>=0;
export function validPoolCounts(value){return !!value&&keys.every(k=>knownCount(value[k]))&&value.non_high+value.high===value.all;}
export function validatePoolUpdateHistory(value){if(!value||value.version!==1||!Array.isArray(value.snapshots)||value.snapshots.length>2||new Set(value.snapshots.map(s=>s?.runId)).size!==value.snapshots.length||value.snapshots.some(s=>!s||!/^[a-f0-9-]{36}$/i.test(s.runId)||!Number.isFinite(Date.parse(s.finishedAt))||!statuses.includes(s.status)||!validPoolCounts(s.counts)||s.metrics!==undefined&&(!validPoolMetrics(s.metrics)||s.metrics.all!==s.counts.all)||s.observed!==undefined&&typeof s.observed!=='boolean'||s.companyCount!==undefined&&(!knownCount(s.companyCount)||s.companyCount>s.counts.all)||s.riskRulesVersion!==undefined&&(typeof s.riskRulesVersion!=='string'||s.riskRulesVersion.length>80)))throw Error('invalid_discovery_preferences');return value;}
export function appendPoolUpdateSnapshot(history,snapshot){
 if(history)validatePoolUpdateHistory(history);
 if(snapshot.announcementCount!==undefined&&!knownAnnouncementCount(snapshot.announcementCount))throw Error('invalid_discovery_preferences');
 const snapshots=history?.snapshots??[],observed=snapshots.filter(observedSnapshot);
 if(snapshots.some(s=>s.runId===snapshot.runId)||snapshots.length&&Date.parse(snapshot.finishedAt)<Date.parse(snapshots.at(-1).finishedAt))return history;
 // Keep real comparison points even when an attempt logs no source observation.
 if(!observedSnapshot(snapshot)&&observed.length)return history;
 return validatePoolUpdateHistory({version:1,snapshots:[...observed,snapshot].slice(-2)});
}
export function comparePoolAnnouncements({count,history,running=false}){
 const observed=(history?.snapshots??[]).filter(observedSnapshot);
 const latest=observed.at(-1),baseline=running?latest:observed.at(-2);
 if(!knownAnnouncementCount(count)||!knownAnnouncementCount(baseline?.announcementCount)||
   !running&&latest.announcementCount!==count)return null;
 return {baseline:baseline.finishedAt,delta:count-baseline.announcementCount};
}
export function comparablePoolScope(params,defaults={}){for(const [key,value]of params){if(['page','pageSize','sort','riskGroup','poolMetric'].includes(key))continue;if(value&&value!==(defaults[key]??''))return false;}return true;}
export function comparePoolMetrics({metrics,history,running=false,filtered=false}){
 if(filtered||!metrics)return {baseline:null,deltas:{}};
 const rows=(history?.snapshots??[]).filter(observedSnapshot),latest=rows.at(-1),baseline=running?latest:rows.at(-2);
 if(!baseline)return {baseline:null,deltas:{}};
 const values=row=>row.metrics??{all:row.counts?.all,company:row.companyCount};
 const before=values(baseline),after=values(latest),deltas={};
 for(const key of POOL_METRIC_KEYS){
  // An unchanged company count cannot establish that the current pool is the saved one.
  if(key==='company'&&!running&&(!knownCount(metrics.all)||metrics.all!==after.all))continue;
  if(knownCount(metrics[key])&&knownCount(before[key])&&(running||metrics[key]===after[key]))deltas[key]=metrics[key]-before[key];
 }
 return {baseline:baseline.finishedAt,deltas};
}
export function comparePoolUpdate({counts,history,filtered=false,running=false,companyCount,companyFiltered=false}){
 if(!validPoolCounts(counts))return {kind:'unavailable',deltas:null};
 if(filtered)return {kind:'filtered',deltas:null};
 if(history)try{validatePoolUpdateHistory(history);}catch{return {kind:'unavailable',deltas:null};}const rows=history?.snapshots??[];
 const latest=rows.at(-1);if(!latest)return {kind:'first',deltas:null};
 const baseline=running?latest:rows.at(-2);if(!baseline)return {kind:'first',deltas:null};
 if(!observedSnapshot(baseline)||!running&&!observedSnapshot(latest))return {kind:'unobserved',deltas:null};
 if(baseline.riskRulesVersion!==JOB_RISK_VERSION||latest.riskRulesVersion!==JOB_RISK_VERSION)return {kind:'rules_changed',deltas:null};
 if(!running&&keys.some(k=>latest.counts[k]!==counts[k]))return {kind:'changed',deltas:null};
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
