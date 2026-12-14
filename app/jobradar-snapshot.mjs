import {createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import Database from 'better-sqlite3';
import {canonicalURL} from './job-source.mjs';
import {JOBRADAR_SOURCE_ID} from './job-opportunities.mjs';
import {geography} from './pool-facets.mjs';
import officialIds from './jobradar-source-ids.json' with {type:'json'};
import {JOBRADAR_RELEASE,JOBRADAR_FRESHNESS_MS,openJobRadarSnapshot,readJobRadarAsOf,jobRadarIsFresh} from './jobradar-cache.mjs';
export {JOBRADAR_FRESHNESS_MS,createJobRadarSnapshotLoader,jobRadarReleaseManifest} from './jobradar-cache.mjs';

const chunkSize=200,pagesPerVisit=20;
export const JOBRADAR_OBSERVATION_VERSION=1;
const official=new Set(officialIds);
const outsideMainland=new Set(['台湾省','香港特别行政区','澳门特别行政区']);
const genericTitle=/人才(?:储备)?库|储备库|简历投递池|通用投递|talent (?:pool|community)|general application/i;
const types={campus:'校园招聘',intern:'实习',social:'社会招聘'};
const cutoffDate=value=>{
  if(typeof value!=='string'||!/^20\d\d-\d{2}-\d{2}$/.test(value))return null;
  const time=Date.parse(value+'T23:59:59.999+08:00');
  if(!Number.isFinite(time)||new Date(time+8*3600000).toISOString().slice(0,10)!==value)return null;
  return new Date(time).toISOString();
};
const fold=value=>String(value??'').normalize('NFKC').replace(/\s+/g,'').toLowerCase();
const identity=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

export const JOBRADAR_SOURCE=Object.freeze({id:JOBRADAR_SOURCE_ID,adapterId:'jobradar_snapshot',name:'JobRadar 公开招聘索引',
  sourceUrl:`${JOBRADAR_RELEASE}/tag/data-latest`,sourceType:'api',category:'企业官方招聘',manualOnly:true,catalogManaged:true,
  preferredCatalog:true,limits:{intervalMs:1000,runMs:300000}});

function prepareSnapshot(db,now,signal,publishedAt){
  const asOf=readJobRadarAsOf(db);
  const freshness={asOf:Number.isFinite(Date.parse(asOf))?asOf:null,publishedAt:publishedAt??null,observationVersion:JOBRADAR_OBSERVATION_VERSION};
  const cutoff=new Date(now-JOBRADAR_FRESHNESS_MS).toISOString().replace('.000Z','Z');
  if(!jobRadarIsFresh(asOf,now)){
    throw Object.assign(Error('source_snapshot_stale'),{snapshot:freshness});
  }
  const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(now);
  const lastYear=String(Number(day.slice(0,4))+2)+day.slice(4);
  const sourceList=officialIds.map(()=>'?').join(',');
  const candidates=db.prepare(`WITH latest AS (SELECT source_id,max(ts) ts FROM source_run GROUP BY source_id),
    ok AS (SELECT DISTINCT r.source_id,r.ts FROM source_run r JOIN latest l ON r.source_id=l.source_id AND r.ts=l.ts WHERE r.status='ok')
    SELECT j.id,j.source_id,j.source_job_id,j.url,j.title,j.cities,j.last_seen,j.apply_end FROM job j
    JOIN ok ON j.source_id=ok.source_id AND j.last_seen=ok.ts JOIN jd.job_text t ON t.job_id=j.id
    WHERE j.source_id IN (${sourceList}) AND j.closed_at IS NULL AND coalesce(j.miss_count,0)=0 AND j.last_seen>=?
    AND (nullif(j.apply_end,'') IS NULL OR substr(j.apply_end,1,10)>=?) AND length(trim(t.description)) BETWEEN 1 AND 50000
    AND length(trim(t.requirements)) BETWEEN 1 AND 50000 ORDER BY j.id`);
  const exact=new Set(),aliases=new Set(),qualified=[];
  for(const row of candidates.iterate(...officialIds,cutoff,day)){
    signal.throwIfAborted();
    if(!official.has(row.source_id)||!row.source_job_id||!row.title?.trim()||row.title.length>200||genericTitle.test(row.title)||row.url?.length>2000)continue;
    let locations,url;
    try{locations=JSON.parse(row.cities);url=new URL(row.url);}catch{continue;}
    if(!Array.isArray(locations)||!locations.some(city=>geography(city).provinces.some(province=>!outsideMainland.has(province))))continue;
    if(url.protocol!=='https:'||url.port||url.username||url.password||/^\/(?:jobs?|careers?|positions?|recruit|search)?\/?$/i.test(url.pathname)&&!url.search&&!url.hash)continue;
    const places=[...new Set(locations.map(fold))].sort(),title=fold(row.title);
    const href=canonicalURL(row.url),key=identity([href,title,places]);
    const alias=row.source_id.startsWith('hotjob-')&&/^[a-f0-9]{24}$/.test(row.source_job_id)&&url.searchParams.get('postId')===row.source_job_id?
      identity(['hotjob',row.source_job_id,title,places]):null;
    if(exact.has(key)||alias&&aliases.has(alias))continue;
    exact.add(key);if(alias)aliases.add(alias);
    const deadline=row.apply_end<=lastYear?cutoffDate(row.apply_end):null;
    qualified.push({id:row.id,externalId:alias??identity([href,row.source_job_id,places]),deadline,seen:row.last_seen,sourceId:row.source_id});
  }
  qualified.sort((a,b)=>Number(!!b.deadline)-Number(!!a.deadline)||b.seen.localeCompare(a.seen)||a.id.localeCompare(b.id));
  return {asOf,day,qualified};
}

// Only a completed pass through this generation can provide negative evidence.
// Look up the published records directly so preferences and import filters cannot imply absence.
function reviewObservations(jobsPath,items,now){
  let db;
  try{
    db=new Database(jobsPath,{readonly:true,fileMustExist:true});
    db.pragma('trusted_schema=OFF');
    const runs=db.prepare(`SELECT ts,status,job_count FROM source_run WHERE source_id=? AND ts=(
      SELECT max(ts) FROM source_run WHERE source_id=?)`);
    const lastSuccess=db.prepare("SELECT max(ts) at FROM source_run WHERE source_id=? AND status='ok'");
    const findJob=db.prepare('SELECT source_id,last_seen,miss_count FROM job WHERE id=?');
    const countSeen=db.prepare('SELECT count(*) n FROM job WHERE source_id=? AND last_seen=?');
    const sourceStates=new Map(),reviewed={};
    for(const {id,jobRadarObservation:observation} of items){
      if(!observation)continue;
      const {sourceId,jobId}=observation;
      if(!sourceStates.has(sourceId)){
        const latest=runs.all(sourceId,sourceId),success=lastSuccess.get(sourceId).at;
        const count=latest[0]?.job_count;
        sourceStates.set(sourceId,{complete:latest.length>0&&latest.every(row=>row.status==='ok'&&row.job_count===count),success,count});
      }
      const source=sourceStates.get(sourceId),{complete,success}=source;
      const prior=Date.parse(observation.lastSeenAt),lastOk=Date.parse(success);
      const row=findJob.get(jobId),seen=Date.parse(row?.last_seen);
      if(!Number.isFinite(lastOk)||lastOk>now+300000||lastOk<prior)continue;
      if(row&&(row.source_id!==sourceId||!Number.isFinite(seen)||seen<prior||seen>lastOk))continue;
      const observedAt=row?.last_seen??observation.lastSeenAt;
      let state='unconfirmed';
      const seenInBatch=seen===lastOk&&lastOk>=now-JOBRADAR_FRESHNESS_MS;
      // Absence from our shortlist or from the entire archive is insufficient.
      const missedInBatch=lastOk>prior&&seen<lastOk&&row?.miss_count>0;
      if(complete&&(seenInBatch||missedInBatch)){
        source.completeBatch??=Number.isSafeInteger(source.count)&&source.count>=0&&countSeen.get(sourceId,success).n===source.count;
        if(source.completeBatch)state=seenInBatch?'seen':'historical';
      }
      reviewed[id]={state,lastSeenAt:observedAt,sourceLastSuccessAt:success};
    }
    return reviewed;
  }catch{
    // A missing or unreadable cached generation cannot confirm an individual posting.
    return {};
  }finally{db?.close();}
}

export function createJobRadarSnapshotAdapter({load,now=Date.now}={}){
  let prepared;
  return {adapterId:JOBRADAR_SOURCE.adapterId,sourceType:'api',limits:JOBRADAR_SOURCE.limits,
    review(items,diagnostics){
      if(load.withCachedSnapshot)return load.withCachedSnapshot(diagnostics,path=>reviewObservations(path,items,now()));
      const jobsPath=prepared?.generation===diagnostics.generation?prepared.paths.jobsPath:load.cachedJobsPath?.(diagnostics.jobsHash);
      return jobsPath?reviewObservations(jobsPath,items,now()):{};
    },
    async discover(_source,{signal,cursor,onBatch,matches,previous,beforeBrowserRequest}={}){
      const readSnapshot=async paths=>{
        const current=now(),{generation,cacheSnapshotId}=paths;
        const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(current);
        if(previous?.status==='completed'&&previous.diagnostics?.observationVersion===JOBRADAR_OBSERVATION_VERSION&&previous.diagnostics.fullCoverage===true&&previous.diagnostics.generation===paths.generation&&
            previous.diagnostics.cacheSnapshotId===cacheSnapshotId&&previous.diagnostics.day===day&&jobRadarIsFresh(previous.diagnostics.asOf,current)){
          return {items:[],diagnostics:{...previous.diagnostics,publishedAt:paths.publishedAt??null,pages:0,reused:true}};
        }
        const resume=cursor?.observationVersion===JOBRADAR_OBSERVATION_VERSION&&cursor.generation===generation&&cursor.cacheSnapshotId===cacheSnapshotId&&cursor.day===day&&
          Number.isSafeInteger(cursor.preparedAt)&&cursor.preparedAt>0&&cursor.preparedAt<=current+300000&&cursor.preparedAt>=current-JOBRADAR_FRESHNESS_MS&&
          Number.isSafeInteger(cursor.offset)&&cursor.offset>=0&&Number.isSafeInteger(cursor.saved)&&cursor.saved>=0&&cursor.saved<=cursor.offset;
        const preparedAt=resume?cursor.preparedAt:current;
        const key=cacheSnapshotId??generation;
        const db=openJobRadarSnapshot(paths);
        try{
          if(prepared?.key!==key||prepared.preparedAt!==preparedAt)prepared={key,generation,paths,preparedAt,...prepareSnapshot(db,preparedAt,signal,paths.publishedAt)};
          const {asOf,qualified}=prepared;
          if(!jobRadarIsFresh(asOf,current))throw Object.assign(Error('source_snapshot_stale'),{snapshot:{asOf,publishedAt:paths.publishedAt??null,observationVersion:JOBRADAR_OBSERVATION_VERSION}});
          let offset=resume?cursor.offset:0,saved=resume?cursor.saved:0,pages=0;
          const read=db.prepare(`SELECT j.url,j.title,j.cities,j.recruit_type,j.degree_min,j.last_seen,j.publish_at,c.name company,
            t.description,t.requirements,t.fetched_at FROM job j JOIN company c ON c.id=j.company_id JOIN jd.job_text t ON t.job_id=j.id WHERE j.id=?`);
          const diagnostics=()=>{
            const hasMore=offset<qualified.length;
            return {generation,asOf,publishedAt:paths.publishedAt??null,observationVersion:JOBRADAR_OBSERVATION_VERSION,
              ...(cacheSnapshotId?{cacheSnapshotId}:{}),...(paths.jobsHash?{jobsHash:paths.jobsHash}:{}),day,pages,failed:0,eligible:qualified.length,saved,explicitDeadlines:true,fullCoverage:!hasMore,
              hasMore,nextCursor:hasMore?{generation,cacheSnapshotId,day,preparedAt,offset,saved,observationVersion:JOBRADAR_OBSERVATION_VERSION}:null};
          };
          while(pages<pagesPerVisit&&offset<qualified.length){
            const batch=[];
            // Bound each pass through the shortlist even when few records match the active preferences.
            const end=Math.min(offset+chunkSize,qualified.length);
            while(offset<end){
              signal.throwIfAborted();
              const reference=qualified[offset++],row=read.get(reference.id),location=JSON.parse(row.cities).join('、');
              if(!row.company?.trim()||row.company.length>200||location.length>200)continue;
              const item={externalId:reference.externalId,title:row.title,company:row.company,sourceName:JOBRADAR_SOURCE.name,
                sourceUrl:row.url,location,employmentType:types[row.recruit_type],education:row.degree_min??null,
                description:row.description.trim(),requirements:row.requirements.trim(),
                publishedAt:Number.isFinite(Date.parse(row.publish_at))?row.publish_at:null,
                jobRadarObservation:{sourceId:reference.sourceId,jobId:reference.id,lastSeenAt:row.last_seen,
                  textObservedAt:Number.isFinite(Date.parse(row.fetched_at))?row.fetched_at:null},
                validThrough:reference.deadline,detailState:'detail_complete'};
              if(matches&&!matches(item))continue;
              saved++;batch.push(item);
            }
            pages++;
            if(batch.length)await onBatch({items:batch,diagnostics:diagnostics()});
            await delay(20,undefined,{signal});
          }
          return {items:[],diagnostics:diagnostics()};
        }finally{db.close();}
      };
      return load.withSnapshot?load.withSnapshot(signal,beforeBrowserRequest,cursor,readSnapshot):
        readSnapshot(await load(signal,beforeBrowserRequest));
    }};
}
