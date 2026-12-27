import {Worker,parentPort,workerData} from 'node:worker_threads';
import {setTimeout as delay} from 'node:timers/promises';
import Database from 'better-sqlite3';
import {scanMatchingIndex,unpackScope,scopeEntry,readKeywordRanks,matchResultRank} from './matching-candidates.mjs';
import {matchingJobCollector} from './global-matching.mjs';
import {DB_SCHEMA_VERSION,visitStoredJobs} from './job-sqlite.mjs';
import {createSQLJobPoolQuery} from './job-sqlite-query.mjs';

function querySnapshot({path,params,options,abandoned,companyMode}){
  const check=()=>{if(Atomics.load(abandoned,0))throw Error('company_read_abandoned');};
  check();
  const db=new Database(path,{readonly:true,fileMustExist:true,timeout:1500});
  try{
    db.pragma('query_only=ON');
    if(db.pragma('user_version',{simple:true})!==DB_SCHEMA_VERSION)throw Error('sqlite_invalid');
    const metadata=db.prepare('SELECT value FROM storage_metadata WHERE key=?');
    const query=createSQLJobPoolQuery({
      aggregate:db.aggregate.bind(db),function:db.function.bind(db),
      prepare(sql){check();return db.prepare(sql);}
    });
    // Read activation, the cross-store commit marker and the results in one SQLite snapshot.
    return db.transaction(()=>{
      if(!JSON.parse(metadata.get('activation')?.value??'null')?.ready)throw Error('storage_recovery_required');
      if(metadata.get('transaction'))throw Error('company_read_commit_in_progress');
      if(companyMode==='matching'){
        const {criteria,window}=options;
        if(window.matchView){
          const data=unpackScope(window.membership),count=window.membership.count;
          const grades=new Map(window.grades.map(([id,level,unknown])=>[id,{level,unknown}]));
          const rank=new Map(),uncertain=new Set(),keywordHits=readKeywordRanks(window.membership);
          for(let i=0;i<count;i++){
            const {id,unknown}=scopeEntry(data,i),row=grades.get(id);
            if(unknown||row?.unknown)uncertain.add(id);
            if(window.bucket==='unreviewed'&&row||window.bucket==='verify'&&!uncertain.has(id))continue;
            rank.set(id,matchResultRank(count,i,row?.level??4,keywordHits));
          }
          const result=query(new URLSearchParams(window.params),{rank,matchOnly:true,profile:window.profile,preferences:window.preferences},false);
          result.matchUncertain=result.items.filter(item=>uncertain.has(item.id)).map(item=>item.id);
          return result;
        }
        if(window.terms)return scanMatchingIndex(db,criteria,window.terms,check);
        const collector=matchingJobCollector(criteria,window);
        visitStoredJobs(db,(job,loadJob)=>{check();collector.collect(job,loadJob);},{scope:criteria.scope,listingOnly:collector.listingOnly,deferredDetails:collector.deferredDetails});
        return collector.result();
      }
      return query(new URLSearchParams(params),options,companyMode);
    }).deferred();
  }finally{db.close();}
}

if(parentPort&&workerData?.companyQuery)parentPort.on('message',data=>{
  try{parentPort.postMessage({value:querySnapshot(data)});}
  catch({message}){parentPort.postMessage({error:['invalid_opportunity_query','sqlite_invalid','storage_recovery_required','company_read_commit_in_progress'].includes(message)?message:'company_query_unavailable'});}
});

export function createCompanyQueryReader(){
  const warmIdleMs=90000;
  let pending=Promise.resolve(),worker,timer;
  function close(target=worker){if(target&&worker===target){worker=undefined;void target.terminate().catch(()=>{});}}
  function newReader(){const next=new Worker(new URL(import.meta.url),{workerData:{companyQuery:true},execArgv:[]});next.on('error',()=>close(next));next.once('exit',()=>close(next));return next;}
  // Keep only the initialized worker; each query still closes its read-only database.
  function keepWarm(active){active.unref();clearTimeout(timer);timer=setTimeout(()=>close(active),warmIdleMs).unref();}
  function warm(){if(!worker)keepWarm(worker=newReader());}
  function run(data,signal){
    signal?.throwIfAborted();clearTimeout(timer);
    const active=worker??=newReader();active.ref();
    return new Promise((resolve,reject)=>{
      const abandoned=new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT)),cancel=()=>{Atomics.store(abandoned,0,1);};
      const finish=(message,error)=>{
        active.off('message',complete);active.off('error',failed);active.off('exit',failed);signal?.removeEventListener('abort',cancel);
        if(error)close(active);else keepWarm(active);
        if(signal?.aborted)reject(signal.reason);else if(error||message?.error)reject(Error(message?.error??'company_query_unavailable'));else resolve(message.value);
      };
      const complete=message=>finish(message,false),failed=()=>finish(null,true);
      signal?.addEventListener('abort',cancel,{once:true});if(signal?.aborted)cancel();
      active.once('message',complete);active.once('error',failed);active.once('exit',failed);
      try{active.postMessage({...data,abandoned});}catch{failed();}
    });
  }
  /** @param {boolean|"matching"} [companyMode] */
  function read(path,params,options,signal,companyMode=true){
    const data={path,params:String(params),options,companyMode};
    // A read runs to transaction close before handing the worker to another request.
    const result=pending.then(async()=>{
      for(const delayMs of [0,60,160]){
        if(delayMs)await delay(delayMs,undefined,{signal});
        try{return await run(data,signal);}catch(error){if(error.message!=='company_read_commit_in_progress')throw error;}
      }
      throw Error('storage_recovery_required');
    });
    pending=result.catch(()=>{});return result;
  }
  return {read,warm,idle:()=>pending};
}
