// @ts-check
/**
 * @typedef {import('../ui/source-search.ts').Counts} Counts
 * @typedef {import('../ui/source-search.ts').Verification} Verification
 * @typedef {import('../ui/source-search.ts').Verified} Verified
 * @typedef {import('../ui/source-search.ts').Background} Background
 * @typedef {import('../ui/source-search.ts').SearchJob} SearchJob
 */
import {randomUUID} from 'node:crypto';
import {SOURCE_SEARCH_BUDGET_REACHED} from './source-search-budget.mjs';

/** @param {SearchJob} job */
const canResume=job=>job.result?.interrupted===SOURCE_SEARCH_BUDGET_REACHED&&job.status!=='cancelled';
/** @param {Counts} [previous] @param {Counts} [current] */
const addCounts=(previous={},current={})=>Object.fromEntries([...new Set([...Object.keys(previous),...Object.keys(current)])].map(key=>[key,(previous[key]??0)+(current[key]??0)]));
/**
 * @overload
 * @param {Verified|undefined} previous
 * @param {Verified|undefined} current
 * @returns {Verified|undefined}
 */
/**
 * @overload
 * @param {Verified|undefined} previous
 * @param {Verification} current
 * @returns {Verification}
 */
/**
 * @param {Verified|undefined} previous
 * @param {Verification|undefined} current
 * @returns {Verification|undefined}
 */
function mergeVerification(previous,current){
 if(!previous||!current)return current??previous;
 // Progress starts with a phase-only frame. Preserve the original addition
 // (missing operands yield NaN) and fallback evaluation until totals arrive.
 return {...current,
  candidates:previous.candidates+/** @type {number} */(current.candidates),
  checked:previous.checked+/** @type {number} */(current.checked),
  passed:previous.passed+/** @type {number} */(current.passed),
  knownDuplicates:previous.knownDuplicates+/** @type {number} */(current.knownDuplicates),byOutcome:addCounts(previous.byOutcome,current.byOutcome),skipped:addCounts(previous.skipped,current.skipped),
  jobWrites:{...addCounts(previous.jobWrites,current.jobWrites),limit:previous.jobWrites.limit??/** @type {Counts} */(current.jobWrites).limit}};
}

/** @param {SearchJob} job */
const running=job=>job.status==='running'||job.status==='stopping';
const recentLimit=8;

/** @param {Background} options */
export function createSourceSearchJobs({search,now=Date.now}){
 /** @type {Map<string,SearchJob[]>} */
 const jobs=new Map();
 let suspended=false;
 const stamp=()=>new Date(now()).toISOString();
 /** @param {string} key */
 const recent=key=>jobs.get(key)??[];
 /** @param {SearchJob} job */
 const summary=({id,status,startedAt,finishedAt,checked,found,added,failed})=>(
  {id,status,startedAt,finishedAt,checked,found,added,failed,background:true}
 );
 /** @param {SearchJob} job */
 const view=job=>({...summary(job),verifying:job.verifying===true,progress:job.progress,failures:job.failures,rows:[...job.rows.values()],query:job.query,recentDays:job.recentDays,result:job.result,error:job.error,resumable:canResume(job)});
 /** @param {string} key @param {SearchJob} job @param {SearchJob["input"]} input */
 async function execute(key,job,input){
  try{
   const signal=job.controller.signal,previous=job.previous;
   const result=await search(key,input,signal,progress=>{
    if(signal.aborted||progress.phase!=='verify')return;
    job.verifying=true;
    const {checked,passed,byOutcome,knownDuplicates,jobWrites,failure}=progress;
    job.progress=mergeVerification(previous?.verification,{checked,passed,byOutcome,knownDuplicates,jobWrites});
    if(failure&&job.failures.length<500)job.failures.push(failure);
    job.checked=job.progress.checked??job.checked;
    job.found=job.progress.passed??job.found;
    job.added=job.progress.jobWrites?.added??job.added;
    if(progress.row&&typeof progress.row.url==='string'&&job.rows.size<500)job.rows.set(progress.row.url,progress.row);
   },{processedUrls:job.processedUrls,resultCount:previous?.results.filter(row=>row.status==='addable'||row.status==='ai_addable').length??0,
    jobWriteCount:(previous?.counts?.new??0)+(previous?.counts?.updated??0)});
   for(const row of result.results??[])job.rows.set(row.url,row);
   job.result=previous?{...result,results:[...job.rows.values()],failures:[...previous.failures,...(result.failures??[])],
    counts:addCounts(previous.counts,result.counts),announcementCount:(previous.announcementCount??0)+(result.announcementCount??0),
    verification:mergeVerification(previous.verification,result.verification)}:result;
   job.checked=job.result.verification?.checked??job.checked;
   job.found=job.result.results?.length??job.found;
   job.added=job.result.counts?.new??job.added;
   job.failed=job.result.failures?.length??0;
   job.status=signal.aborted?'cancelled':result.interrupted?(job.found||result.interrupted===SOURCE_SEARCH_BUDGET_REACHED?'partial':'failed'):'completed';
  }catch(error){
   job.status=job.controller.signal.aborted?'cancelled':'failed';
   job.error=/^(?:discovery_(?:ai_search|source)|ai_)[a-z0-9_]*$/.test(/** @type {Error} */(error).message)?/** @type {Error} */(error).message:'discovery_ai_search_failed';
  }finally{job.finishedAt=stamp();}
 }
 /** @param {SearchJob} job */
 function stop(job){
  if(job.status!=='running')return;
  job.status='stopping';
  job.controller.abort();
 }
 return {
  /** @param {string} key @param {SearchJob["input"]} input */
  start(key,input){
   if(suspended||!input)throw Error('invalid_discovery_source');
   const rows=recent(key),active=rows.find(running);
   let continuation;
   if(input.continuationId!==undefined){
    if(typeof input.continuationId!=='string'||typeof input.configurationSignature!=='string'||!/^[0-9a-f]{64}$/.test(input.configurationSignature)||Object.keys(input).some(name=>!['continuationId','configurationSignature'].includes(name)))throw Error('invalid_discovery_source');
    if(active?.continuedFrom===input.continuationId)return view(active);
    continuation=rows[0];
    if(active||continuation?.id!==input.continuationId||!canResume(continuation))throw Error('invalid_discovery_source');
    input={...continuation.input,configurationSignature:input.configurationSignature};
   }else if(active)return view(active);
   if(typeof input.query!=='string'||input.query.length>500)throw Error('invalid_discovery_source');
   const previous=continuation?.result;
   /** @type {SearchJob} */
   const job={id:randomUUID(),query:input.query,recentDays:input.recentDays??0,status:'running',startedAt:stamp(),input,previous,
    continuedFrom:continuation?.id,controller:new AbortController(),processedUrls:new Set(continuation?.processedUrls),
    rows:new Map(previous?.results.map(row=>[row.url,row])),failures:[...(previous?.failures??[])],
    checked:previous?.verification?.checked??0,found:previous?.results.length??0,added:previous?.counts?.new??0,failed:previous?.failures?.length??0};
   jobs.set(key,[job,...rows].slice(0,recentLimit));
   job.work=execute(key,job,input);
   return view(job);
  },
  /** @param {string} key @param {string} [id] */
  read(key,id){
   const rows=recent(key),job=id?rows.find(item=>item.id===id):rows.find(running)??(rows[0]&&canResume(rows[0])?rows[0]:null);
   return job?view(job):null;
  },
  /** @param {string} key @param {string} id */
  stop(key,id){
   const job=recent(key).find(item=>item.id===id);
   if(!job)throw Error('invalid_discovery_source');
   stop(job);return view(job);
  },
  /** @param {string} key */
  notifications:key=>recent(key).map(summary),
  hasActiveWork:()=>[...jobs.values()].some(rows=>rows.some(running)),
  async suspend(){
   suspended=true;
   const active=[...jobs.values()].flat().filter(running);
   for(const job of active)stop(job);
   await Promise.all(active.map(job=>job.work));
  },
  resume(){suspended=false;},
  close(){void this.suspend();}
 };
}
