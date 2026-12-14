import {createHash,randomUUID} from 'node:crypto';
import {createReadStream,createWriteStream} from 'node:fs';
import {lstat,mkdir,readFile,readdir,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {Readable,Transform} from 'node:stream';
import {createGunzip} from 'node:zlib';
import {isMainThread,parentPort,Worker,workerData} from 'node:worker_threads';
import Database from 'better-sqlite3';
import {atomicJson} from '../desktop/settings.mjs';

const repo='lijiaqi-AI-Product-Manager/job_radar';
export const JOBRADAR_RELEASE=`https://github.com/${repo}/releases`;
export const JOBRADAR_FRESHNESS_MS=48*3600000;
const files=['jobs.db.gz','jd_text.db.gz'];
const names=['jobs.db','jd_text.db'];
const integerColumns=new Set(['source_run.job_count','company.id','job.company_id','job.miss_count']);
const hosts=new Set(['release-assets.githubusercontent.com','objects.githubusercontent.com']);
const snapshotId=/^snapshot-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const digest=/^[a-f0-9]{64}$/;
const generationId=/^[a-f0-9]{20}$/;
const mib=1048576,maxPacked=180*mib,maxDecoded=768*mib;
const queues=new Map();
const matchesPattern=(pattern,value)=>typeof value==='string'&&pattern.test(value);

export function jobRadarReleaseManifest(value){
  const marker=/<!--jobradar-snapshot:([A-Za-z0-9+/=]{1,20000})-->/.exec(value?.body??'');
  let manifest;
  try{manifest=JSON.parse(Buffer.from(marker?.[1]??'','base64').toString('utf8'));}catch{throw Error('discovery_source_structure_changed');}
  if(manifest?.version!==1||!matchesPattern(generationId,manifest.generation))throw Error('discovery_source_structure_changed');
  for(const name of files){
    const item=manifest.files?.[name];
    if(!validBlob(item,maxPacked)||item.asset!==`${item.sha256.slice(0,20)}-${name}`)throw Error('discovery_source_structure_changed');
  }
  return manifest;
}

async function request(fetchImpl,value,signal,countRequest,asset=false){
  let url=new URL(value);
  for(let count=0;count<4;count++){
    signal.throwIfAborted();
    countRequest?.();
    const response=await fetchImpl(url,{signal,redirect:'manual',headers:{'user-agent':'CareerWorkbench/0.4 (PublicJobReader)'}});
    if(response.ok&&response.body)return response;
    const location=response.headers.get('location');
    await response.body?.cancel();
    if(response.status===429||response.status===403&&response.headers.get('x-ratelimit-remaining')==='0')throw Object.assign(Error('source_rate_limited'),{retryAfter:response.headers.get('retry-after')});
    if([401,403].includes(response.status))throw Error('source_access_required');
    if(!asset||!location||response.status<300||response.status>=400)throw Object.assign(Error('source_fetch_failed'),{retryAfter:response.headers.get('retry-after')});
    url=new URL(location,url);
    if(url.protocol!=='https:'||url.port||url.username||url.password||!hosts.has(url.hostname))throw Error('discovery_source_identity_mismatch');
  }
  throw Error('source_redirect_limit');
}

async function readRelease(fetchImpl,signal,countRequest){
  const response=await request(fetchImpl,`https://api.github.com/repos/${repo}/releases/tags/data-latest`,signal,countRequest);
  const chunks=[];let size=0;
  for await(const bytes of Readable.fromWeb(response.body,{signal})){
    if((size+=bytes.length)>3*mib)throw Error('source_too_large');
    chunks.push(bytes);
  }
  let release;
  try{release=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw Error('discovery_source_structure_changed');}
  const {generation,files:assets}=jobRadarReleaseManifest(release);
  const published=files.map(name=>Date.parse((Array.isArray(release.assets)?release.assets:[]).find(asset=>asset?.name===assets[name].asset)?.updated_at));
  return {generation,assets:files.map(name=>assets[name]),publishedAt:published.every(Number.isFinite)?new Date(Math.max(...published)).toISOString():null};
}

async function writeAsset(fetchImpl,asset,path,signal,countRequest){
  const response=await request(fetchImpl,`${JOBRADAR_RELEASE}/download/data-latest/${asset.asset}`,signal,countRequest,true);
  const packed=createHash('sha256'),decoded=createHash('sha256');
  let zipped=0,size=0;
  const check=new Transform({transform(chunk,_encoding,done){
    zipped+=chunk.length;packed.update(chunk);done(zipped>asset.size?Error('source_too_large'):null,chunk);
  }});
  const bound=new Transform({transform(chunk,_encoding,done){
    size+=chunk.length;decoded.update(chunk);done(size>maxDecoded?Error('source_too_large'):null,chunk);
  }});
  await pipeline(Readable.fromWeb(response.body),check,createGunzip(),bound,createWriteStream(path,{flags:'wx',mode:0o600,flush:true}),{signal});
  if(zipped!==asset.size||packed.digest('hex')!==asset.sha256)throw Error('discovery_source_identity_mismatch');
  return {sha256:decoded.digest('hex'),size};
}

export function openJobRadarSnapshot(paths){
  const db=new Database(paths.jobsPath,{readonly:true,fileMustExist:true});
  try{
    db.pragma('trusted_schema=OFF');
    db.pragma('cache_size=-12288');
    db.pragma('query_only=ON');
    db.prepare('ATTACH DATABASE ? AS jd').run(paths.jdPath);
    return db;
  }catch(error){db.close();throw error;}
}

export function readJobRadarAsOf(db){return db.prepare("SELECT max(ts) at FROM source_run WHERE status='ok'").get().at;}

export function jobRadarIsFresh(asOf,now){
  const value=Date.parse(asOf);
  return Number.isFinite(value)&&value>=now-JOBRADAR_FRESHNESS_MS&&value<=now+300000;
}

function inspectSnapshot(paths){
  const db=openJobRadarSnapshot(paths);
  try{
    const expected={
      main:{version:2,tables:{source_run:'source_id ts status job_count',company:'id name',
        job:'id company_id source_id source_job_id url title cities last_seen apply_end closed_at miss_count recruit_type degree_min publish_at'}},
      jd:{version:1,tables:{job_text:'job_id description requirements fetched_at'}}
    };
    for(const [schema,{version,tables}] of Object.entries(expected)){
      if(db.pragma(schema+'.user_version',{simple:true})!==version)throw Error('discovery_source_structure_changed');
      for(const [name,columns] of Object.entries(tables)){
        if(!db.prepare(`SELECT 1 FROM ${schema}.sqlite_schema WHERE name=? AND type='table'`).get(name))throw Error('discovery_source_structure_changed');
        const actual=db.pragma(`${schema}.table_info(${name})`);
        if(columns.split(' ').some(column=>!actual.some(row=>row.name===column&&
            row.type.toUpperCase()===(integerColumns.has(name+'.'+column)?'INTEGER':'TEXT'))))
          throw Error('discovery_source_structure_changed');
        if(name!=='source_run'&&actual.filter(row=>row.pk>0).map(row=>row.name).join()!==(name==='job_text'?'job_id':'id'))
          throw Error('discovery_source_structure_changed');
      }
      if(db.pragma(schema+'.quick_check(1)',{simple:true})!=='ok')throw Error('source_snapshot_integrity');
    }
    if(db.prepare('SELECT 1 FROM jd.job_text t WHERE NOT EXISTS (SELECT 1 FROM job j WHERE j.id=t.job_id) LIMIT 1').get()||
       db.prepare('SELECT 1 FROM job j WHERE NOT EXISTS (SELECT 1 FROM company c WHERE c.id=j.company_id) LIMIT 1').get())
      throw Error('source_snapshot_integrity');
    return readJobRadarAsOf(db);
  }finally{db.close();}
}

// SQLite walks both databases on a worker so the UI and stop button stay responsive.
if(!isMainThread&&workerData?.jobRadarSnapshot){
  try{parentPort.postMessage({asOf:inspectSnapshot(workerData.jobRadarSnapshot)});}
  catch(error){parentPort.postMessage({error:['discovery_source_structure_changed','source_snapshot_integrity'].includes(error.message)?error.message:'source_snapshot_integrity'});}
}

async function checkSnapshot(paths,signal){
  signal.throwIfAborted();
  const worker=new Worker(new URL(import.meta.url),{workerData:{jobRadarSnapshot:paths},execArgv:[]});
  let abort;
  try{
    const reply=await new Promise((resolve,reject)=>{
      abort=()=>reject(signal.reason);
      signal.addEventListener('abort',abort,{once:true});
      worker.once('message',resolve);
      worker.once('error',()=>reject(Error('source_snapshot_integrity')));
      worker.once('exit',()=>reject(Error('source_snapshot_integrity')));
      if(signal.aborted)abort();
    });
    if(reply.error)throw Error(reply.error);
    signal.throwIfAborted();
    return reply.asOf;
  }finally{
    signal.removeEventListener('abort',abort);
    await worker.terminate();
  }
}

function serialized(directory,work){
  const next=(queues.get(directory)??Promise.resolve()).then(work),tail=next.catch(()=>{});
  queues.set(directory,tail);
  return next.finally(()=>{if(queues.get(directory)===tail)queues.delete(directory);});
}

function validBlob(value,limit){
  return matchesPattern(digest,value?.sha256)&&Number.isSafeInteger(value.size)&&value.size>0&&value.size<=limit;
}
function validEntry(value){
  return matchesPattern(snapshotId,value?.token)&&matchesPattern(generationId,value.generation)&&Array.isArray(value.packed)&&value.packed.length===2&&
    value.packed.every(item=>validBlob(item,maxPacked))&&Array.isArray(value.decoded)&&value.decoded.length===2&&value.decoded.every(item=>validBlob(item,maxDecoded))&&
    Number.isFinite(Date.parse(value.asOf))&&(value.publishedAt===null||Number.isFinite(Date.parse(value.publishedAt)));
}

export function createJobRadarSnapshotLoader({directory,fetchImpl=fetch,now=Date.now}={}){
  const root=resolve(directory),activeFile=join(root,'.active.json'),verified=new Map();
  const queueKey=process.platform==='win32'?root.toLowerCase():root;
  const paths=entry=>({generation:entry.generation,cacheSnapshotId:entry.token,jobsHash:entry.packed[0].sha256,
    jobsPath:join(root,entry.token,names[0]),jdPath:join(root,entry.token,names[1]),publishedAt:entry.publishedAt,asOf:entry.asOf});
  const details=({generation,asOf,publishedAt})=>({generation,asOf,publishedAt});
  const readActive=async()=>{
    try{
      const stat=await lstat(activeFile);
      if(!stat.isFile()||stat.size>8192)throw Error('source_snapshot_cache_invalid');
      const state=JSON.parse(await readFile(activeFile,'utf8'));
      if(state?.format!==1||!validEntry(state.active)||(state.previous!==null&&(!validEntry(state.previous)||state.previous.token===state.active.token)))
        throw Error('source_snapshot_cache_invalid');
      return state;
    }catch(error){if(error.code==='ENOENT')return {format:1,active:null,previous:null};throw Error('source_snapshot_cache_invalid');}
  };
  const prune=async (keep,{legacy=false}={})=>{
    for(const entry of await readdir(root,{withFileTypes:true})){
      if(entry.isDirectory()&&snapshotId.test(entry.name)&&!keep.has(entry.name)){
        await rm(join(root,entry.name),{recursive:true,force:true});verified.delete(entry.name);
      }
      if(entry.isFile()&&(/^[.]active[.]json[.][a-f0-9-]{36}[.]tmp$/.test(entry.name)||
          legacy&&/^[a-f0-9]{64}[.](jobs|jd)[.]db(?:[.][a-f0-9-]{36}[.]part)?$/.test(entry.name)))await rm(join(root,entry.name),{force:true});
    }
    for(const token of verified.keys())if(!keep.has(token))verified.delete(token);
  };
  const verify=async(entry,signal,{forceHash=false}={})=>{
    const pair=paths(entry),table=[pair.jobsPath,pair.jdPath];
    const stats=await Promise.all(table.map(path=>lstat(path,{bigint:true})));
    if(stats.some((stat,index)=>!stat.isFile()||stat.size!==BigInt(entry.decoded[index].size)))throw Error('source_snapshot_cache_invalid');
    const fingerprint=stats.map((stat,index)=>[stat.dev,stat.ino,stat.size,stat.mtimeNs,stat.ctimeNs,entry.decoded[index].sha256].join(':')).join('/');
    if(forceHash||verified.get(entry.token)!==fingerprint){
      for(const [index,path] of table.entries()){
        const hash=createHash('sha256');
        for await(const bytes of createReadStream(path,{signal,highWaterMark:256*1024}))hash.update(bytes);
        if(hash.digest('hex')!==entry.decoded[index].sha256)throw Error('source_snapshot_cache_invalid');
      }
      verified.set(entry.token,fingerprint);
    }
    signal.throwIfAborted();
    return pair;
  };
  const trusted=async (state,signal,forceHash=false)=>{
    for(const entry of [state.active,state.previous].filter(Boolean)){
      try{return {entry,pair:await verify(entry,signal,{forceHash})};}
      catch{signal.throwIfAborted();verified.delete(entry.token);}
    }
    return null;
  };
  const acquire=async (signal,countRequest,cursor)=>{
    signal.throwIfAborted();
    const state=await readActive();
    const saved=[state.active,state.previous].find(entry=>entry&&entry.token===cursor?.cacheSnapshotId&&entry.generation===cursor.generation);
    if(saved&&jobRadarIsFresh(saved.asOf,now())){
      try{return await verify(saved,signal);}
      catch{signal.throwIfAborted();verified.delete(saved.token);}
    }
    const available=await trusted(state,signal,true);
    let staged=null;
    try{
      if(available&&available.entry.token!==state.active.token){
        await atomicJson(activeFile,{format:1,active:available.entry,previous:null});
        state.active=available.entry;state.previous=null;
      }
      await mkdir(root,{recursive:true,mode:0o700});
      // Two retained generations plus at most one in-progress generation.
      await prune(new Set([state.active?.token,state.previous?.token]));
      const release=await readRelease(fetchImpl,signal,countRequest);
      const packed=release.assets.map(({sha256,size})=>({sha256,size}));
      const matches=entry=>entry&&entry.generation===release.generation&&entry.packed.every(({sha256,size},i)=>sha256===packed[i].sha256&&size===packed[i].size);
      if([state.active,state.previous].some(entry=>entry?.generation===release.generation&&!matches(entry)))throw Error('discovery_source_identity_mismatch');
      if(available&&matches(available.entry)){
        if(!jobRadarIsFresh(available.entry.asOf,now()))throw Object.assign(Error('source_snapshot_stale'),{snapshot:details(available.entry)});
        return available.pair;
      }
      const token='snapshot-'+randomUUID();
      staged=join(root,token);
      await mkdir(staged,{mode:0o700});
      const decoded=[];
      for(const [i,asset] of release.assets.entries())decoded.push(await writeAsset(fetchImpl,asset,join(staged,names[i]),signal,countRequest));
      const entry={token,generation:release.generation,packed,decoded,publishedAt:release.publishedAt};
      entry.asOf=await checkSnapshot(paths(entry),signal);
      if(!jobRadarIsFresh(entry.asOf,now()))throw Object.assign(Error('source_snapshot_stale'),{snapshot:details(entry)});
      if(available){
        const delta=Date.parse(entry.asOf)-Date.parse(available.entry.asOf);
        if(delta<0||delta===0&&Date.parse(entry.publishedAt)<Date.parse(available.entry.publishedAt))throw Error('source_snapshot_rollback');
      }
      signal.throwIfAborted();
      await atomicJson(activeFile,{format:1,active:entry,previous:available?.entry??null});
      staged=null;
      await prune(new Set([token,available?.entry.token]),{legacy:true}).catch(()=>{});
      return paths(entry);
    }catch(cause){
      const error=signal.aborted?signal.reason:cause?.code==='ENOSPC'?Error('source_snapshot_space'):cause;
      if(available&&error&&typeof error==='object')error.retainedSnapshot=details(available.entry);
      throw error;
    }finally{
      if(staged)await rm(staged,{recursive:true,force:true}).catch(()=>{});
    }
  };
  const withSnapshot=(signal,countRequest,cursor,read)=>serialized(queueKey,async()=>read(await acquire(signal,countRequest,cursor)));
  const load=(signal,countRequest)=>withSnapshot(signal,countRequest,null,pair=>pair);
  load.withSnapshot=withSnapshot;
  load.withCachedSnapshot=(diagnostics,read)=>serialized(queueKey,async()=>{
    try{
      const state=await readActive();
      const entry=[state.active,state.previous].find(entry=>entry&&entry.token===diagnostics.cacheSnapshotId&&entry.generation===diagnostics.generation);
      if(!entry)return {};
      const pair=await verify(entry,new AbortController().signal);
      return read(pair.jobsPath);
    }catch{return {};}
  });
  return load;
}
