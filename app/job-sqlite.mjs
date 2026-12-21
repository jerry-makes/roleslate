// Infrastructure only. Never exposed to renderer or HTTP callers as raw SQL.
import Database from 'better-sqlite3';

import {createHash} from 'node:crypto';
import {canonicalURL} from './job-source.mjs';
import {indexRecord} from './public/job-index-links.mjs';
import {cleanJobLinks,identifiesOpening} from './job-index-adapter.mjs';
import {buildRecruitmentVerification} from './recruitment-verification.mjs';
import {dateKey} from './public/automation-schedule.mjs';
import {validateJobOpportunity,transitionJobOpportunity,JOB_OPPORTUNITY_LIMIT,opportunityView,mergeOpportunityUpdate,normalizeJobOpportunity,opportunityContent,PUBLISHER_RECRUITMENT_STATUSES,JOBRADAR_SOURCE_ID,NOTICE_ROW_SOURCE,publicIdentityConflict,selectPublicDuplicate} from './job-opportunities.mjs';
import {editJobContext,jobUserState,validateJobContexts} from './job-context.mjs';
import {editJobActionPlan,hasJobActionPlan,validateJobActionPlans} from './job-action-plan.mjs';
import {parseJobPoolQuery,queryJobPool,locationCities,isNewOpportunity,suspectedJobDuplicates,jobPoolSignals,jobRiskCounts} from './job-pool.mjs';
import {OPPORTUNITY_STATUSES} from './job-opportunities.mjs';
import {inspectJobRisk} from './job-risk.mjs';
import {installJobSearchSchema,upgradeJobSearchSchema,forEachStoredJob,rebuildJobSalaryProjection,createJobProjectionWriter,createSQLJobPoolQuery,JOB_PROJECTION_VERSION} from './job-sqlite-query.mjs';
export function visitStoredJobs(db,visitor,{scope='all',listingOnly=false,deferredDetails=false}={}){
  if(!['all','saved','followed'].includes(scope))throw Error('invalid_opportunity_query');
  const favorite="coalesce(json_extract(c.body,'$.favorite'),l.status='saved')";
  const followed="coalesce(json_extract(c.body,'$.inMyJobs'),l.status='converted')";
  const join=scope==='all'?'':' LEFT JOIN job_user_contexts c ON c.job_id=l.id';
  const filter=scope==='all'?'':' AND '+(scope==='saved'?favorite:followed);
  const select=listingOnly?'SELECT l.id,l.company,l.location FROM job_listing l':'SELECT j.body FROM job_listing l JOIN job_opportunities j ON j.id=l.id';
  const rows=db.prepare(select+join+" WHERE l.status!='ignored'"+filter+" ORDER BY l.seq");
  const details=listingOnly||deferredDetails?db.prepare('SELECT body FROM job_opportunities WHERE id=?'):null;
  const loadJob=id=>JSON.parse(details.get(id).body);
  let count=0;
  for(const row of rows.iterate()){
    const result=listingOnly?visitor(row,loadJob):visitor(JSON.parse(row.body),deferredDetails?loadJob:undefined);
    if(result&&typeof result.then==='function')throw Error('invalid_visitor');
    count++;
  }
  return count;
}
export const DB_SCHEMA_VERSION=3;
export const DB_MIGRATIONS=new Map([[0,db=>{
   db.exec(`CREATE TABLE storage_metadata(key TEXT PRIMARY KEY,value TEXT NOT NULL);
    CREATE TABLE job_opportunities(id TEXT PRIMARY KEY,body TEXT NOT NULL,seq INTEGER NOT NULL,title_lower TEXT NOT NULL,title_sort TEXT NOT NULL,company TEXT NOT NULL,company_lower TEXT NOT NULL,location TEXT NOT NULL,location_lower TEXT NOT NULL,status TEXT NOT NULL,source TEXT NOT NULL,source_type TEXT NOT NULL,canonical TEXT,external_id TEXT,identity_hash TEXT,discovered REAL NOT NULL,published REAL);
    CREATE TABLE job_user_contexts(job_id TEXT PRIMARY KEY REFERENCES job_opportunities(id) ON DELETE CASCADE,body TEXT NOT NULL,seq INTEGER NOT NULL);
    CREATE TABLE job_tags(job_id TEXT NOT NULL REFERENCES job_opportunities(id) ON DELETE CASCADE,position INTEGER NOT NULL,label TEXT NOT NULL,label_lower TEXT NOT NULL,PRIMARY KEY(job_id,position));
    CREATE TABLE job_action_plans(job_id TEXT PRIMARY KEY REFERENCES job_opportunities(id) ON DELETE CASCADE,body TEXT NOT NULL,has_plan INTEGER NOT NULL,seq INTEGER NOT NULL);
    CREATE INDEX job_status ON job_opportunities(status);
    CREATE INDEX job_sequence ON job_opportunities(seq);
    CREATE INDEX context_sequence ON job_user_contexts(seq);
    CREATE INDEX plan_sequence ON job_action_plans(seq);
    CREATE INDEX job_company ON job_opportunities(company);
    CREATE INDEX job_location ON job_opportunities(location);
    CREATE INDEX job_source ON job_opportunities(source);
    CREATE INDEX job_external ON job_opportunities(source,external_id);
    CREATE INDEX job_canonical ON job_opportunities(canonical);
    CREATE INDEX job_identity ON job_opportunities(identity_hash);
    CREATE INDEX job_discovered ON job_opportunities(discovered,id);
    CREATE INDEX job_published ON job_opportunities(published,discovered,id);
    CREATE INDEX job_title ON job_opportunities(title_sort,discovered,id);
    CREATE INDEX tag_lower ON job_tags(label_lower,job_id);
    CREATE INDEX plan_exists ON job_action_plans(has_plan,job_id);`);
   db.prepare('INSERT INTO storage_metadata VALUES (?,?)').run('format',JSON.stringify({engine:'SQLite',schema:1,createdAt:new Date().toISOString()}));
   db.pragma('user_version=1');
}],[1,db=>{
 installJobSearchSchema(db);forEachStoredJob(db,createJobProjectionWriter(db));
 db.prepare("UPDATE storage_metadata SET value=? WHERE key='format'").run(JSON.stringify({engine:'SQLite',schema:3,createdAt:new Date().toISOString()}));
 db.prepare('INSERT OR REPLACE INTO storage_metadata VALUES (?,?)').run('projection_version',JSON.stringify(JOB_PROJECTION_VERSION));db.pragma('user_version=3');
}],[2,db=>{
 upgradeJobSearchSchema(db);const format=JSON.parse(db.prepare("SELECT value FROM storage_metadata WHERE key='format'").get().value);db.prepare("UPDATE storage_metadata SET value=? WHERE key='format'").run(JSON.stringify({...format,schema:3}));db.pragma('user_version=3');
}]]);
export const JOB_STORAGE_LIMIT=JOB_OPPORTUNITY_LIMIT;
const parsed=row=>row?JSON.parse(row.body):null;
const identity=item=>item.company&&item.title&&item.location?createHash('sha256').update(JSON.stringify([item.company,item.title,item.location])).digest('hex'):null;
const sortKey=value=>Array.from({length:value.length},(_,i)=>value.charCodeAt(i).toString(16).padStart(4,'0')).join('');
const publisherUuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
function stablePublisherLink(item){
 if(item.sourceType!=='api'||!item.externalId||!item.sourceUrl)return null;
 const indexed=item.source===JOBRADAR_SOURCE_ID;
 if(!indexed&&!/^(?:hotjob:|moka_public:|beisen_api:)/.test(item.source))return null;
 try{
  const canonical=item.canonicalUrl??canonicalURL(item.sourceUrl),url=new URL(canonical);
  if(url.protocol!=='https:'||url.port||url.username||url.password)return null;
  const beisenId=url.searchParams.get('jobAdId');
  if(/^[a-z0-9-]+\.zhiye\.com$/i.test(url.hostname)&&/^\/(?:campus|social|intern)\/detail$/i.test(url.pathname)&&
     publisherUuid.test(beisenId??'')&&(indexed||item.source===`beisen_api:${url.hostname.split('.')[0]}`&&item.externalId===beisenId))return canonical;
  const site=/^\/(campus|social)-recruitment\/([a-z0-9-]+)\/(\d+)\/?$/i.exec(url.pathname),mokaId=url.hash.startsWith('#/job/')?url.hash.slice(6):'';
  if(url.hostname==='app.mokahr.com'&&site&&publisherUuid.test(mokaId)&&
     (indexed||item.source===`moka_public:${site[1]}-${site[2]}-${site[3]}`&&item.externalId===mokaId))return canonical;
  const suite=/^\/(SU[a-f0-9]{24})\/pb\/posDetail\.html$/i.exec(url.pathname),postId=url.searchParams.get('postId');
  if(/^[a-z0-9-]+\.hotjob\.cn$/i.test(url.hostname)&&suite&&/^[a-f0-9]{24}$/i.test(postId??'')&&
     (indexed||item.source.startsWith('hotjob:')&&item.externalId.startsWith(`${suite[1]}:${postId}:`)))return canonical;
 }catch{ /* Unverified or unrecognized original links cannot identify a role. */ }
 return null;
}
export function openJobRepository(path,{verify=true,metadataOnly=false}={}) {
 const db=new Database(path);let ready=false;
 try {
  const version=db.pragma('user_version',{simple:true});
  if(version>DB_SCHEMA_VERSION)throw new Error('sqlite_upgrade_required');
  db.pragma('foreign_keys=ON');db.pragma('busy_timeout=5000');db.pragma('journal_mode=WAL');db.pragma('synchronous=FULL');db.pragma('cache_size=-8192');db.pragma('temp_store=FILE');db.pragma('cache_spill=ON');
  while(db.pragma('user_version',{simple:true})<DB_SCHEMA_VERSION){const step=DB_MIGRATIONS.get(db.pragma('user_version',{simple:true}));if(!step)throw new Error('sqlite_migration_missing');db.transaction(()=>step(db))();}
  const metadataRead=db.prepare('SELECT value FROM storage_metadata WHERE key=?');
  const metadata=key=>{const row=metadataRead.get(key);return row?JSON.parse(row.value):null;};
  const format=metadata('format'),projectionVersion=metadata('projection_version');
  if(format?.engine!=='SQLite'||format.schema!==DB_SCHEMA_VERSION)throw new Error('sqlite_invalid');
  const integrityDeferred=verify==='background-ready'&&version===DB_SCHEMA_VERSION&&
    projectionVersion===JOB_PROJECTION_VERSION&&metadata('activation')?.ready===true&&!metadataRead.get('transaction');
  if(verify!==false&&!integrityDeferred&&db.pragma('quick_check',{simple:true})!=='ok')throw new Error('sqlite_invalid');
  db.function('js_sort',{deterministic:true},sortKey);
  db.function('label_fold',{deterministic:true},value=>String(value??'').normalize('NFKC').toLowerCase().replace(/\s+/g,'').trim());
  db.exec("CREATE INDEX IF NOT EXISTS listing_sequence ON job_listing(seq); CREATE INDEX IF NOT EXISTS listing_source_sequence ON job_listing(source,seq); CREATE INDEX IF NOT EXISTS search_ended ON job_search(job_id) WHERE recruitment_status IN ('closed','expired'); CREATE INDEX IF NOT EXISTS search_active ON job_search(job_id) WHERE recruitment_status='active'; CREATE INDEX IF NOT EXISTS search_deadline ON job_search(valid_through) WHERE valid_through IS NOT NULL; CREATE INDEX IF NOT EXISTS search_national ON job_search(job_id) WHERE national=1");
  if(metadataOnly&&projectionVersion===JOB_PROJECTION_VERSION&&!metadataRead.get('transaction')){ready=true;return {metadata,close:()=>db.close()};}
  const writeProjection=createJobProjectionWriter(db);
  if(projectionVersion!==JOB_PROJECTION_VERSION)db.transaction(()=>{forEachStoredJob(db,writeProjection);db.prepare('INSERT OR REPLACE INTO storage_metadata VALUES (?,?)').run('projection_version',JSON.stringify(JOB_PROJECTION_VERSION));})();
  const all=(table,key='seq')=>db.prepare(`SELECT body FROM ${table} ORDER BY ${key}`).all().map(parsed);
  const getJob=db.prepare('SELECT body FROM job_opportunities WHERE id=?'),byExternal=db.prepare('SELECT body FROM job_opportunities WHERE source=? AND external_id=? ORDER BY seq LIMIT 1'),byCanonical=db.prepare("SELECT body FROM job_opportunities WHERE canonical=? AND source<>'public_notice_row' ORDER BY seq LIMIT 1"),byIdentity=db.prepare("SELECT body FROM job_opportunities WHERE identity_hash=? AND source<>'public_notice_row' ORDER BY seq LIMIT 1");
  const byPublisherLink=db.prepare(`SELECT body FROM job_opportunities WHERE canonical=? AND external_id=? AND company=? AND location=?
    AND json_extract(body,'$.sourceUrl')=? AND json_extract(body,'$.title')=? ORDER BY seq LIMIT 1`);
  const byMirrorLink=db.prepare('SELECT body FROM job_opportunities WHERE canonical=? AND source_type=\'api\' AND (source=?)=? ORDER BY seq');
  const mirror=item=>{
   const canonical=stablePublisherLink(item);
   if(!canonical)return null;
   for(const row of byMirrorLink.iterate(canonical,JOBRADAR_SOURCE_ID,Number(item.source!==JOBRADAR_SOURCE_ID))){
    const candidate=parsed(row);if(stablePublisherLink(candidate)===canonical)return candidate;
   }
   return null;
  };
  const get=id=>{const item=parsed(getJob.get(id));return item?opportunityView(item):null;};
  const requireJob=id=>{const item=get(id);if(!item)throw new Error('job_opportunity_not_found');return item;};
  const sequences=new Map(['job_opportunities','job_user_contexts','job_action_plans'].map(table=>[table,db.prepare(`SELECT coalesce(max(seq),-1)+1 n FROM ${table}`)]));
  const sequence=table=>sequences.get(table).get().n;
  const upsert=db.prepare(`INSERT INTO job_opportunities VALUES (${Array(17).fill('?').join(',')}) ON CONFLICT(id) DO UPDATE SET body=excluded.body,title_lower=excluded.title_lower,title_sort=excluded.title_sort,company=excluded.company,company_lower=excluded.company_lower,location=excluded.location,location_lower=excluded.location_lower,status=excluded.status,source=excluded.source,source_type=excluded.source_type,canonical=excluded.canonical,external_id=excluded.external_id,identity_hash=excluded.identity_hash,discovered=excluded.discovered,published=excluded.published`);
  const put=item=>{validateJobOpportunity(item);const title=item.title.toLowerCase(),published=item.publishedAt??item.sourceDetails?.publishedAt;upsert.run(item.id,JSON.stringify(item),sequence('job_opportunities'),title,sortKey(title),item.company,item.company.toLowerCase(),item.location,item.location.toLowerCase(),item.status,item.source,item.sourceType,item.canonicalUrl,item.externalId,identity(item),Date.parse(item.discoveredAt),published?Date.parse(published):null);writeProjection(item);};
  const writeObservedBody=db.prepare('UPDATE job_opportunities SET body=? WHERE id=?');
  const saveDiscoveryRow=(item,old)=>{
   // The content hash includes the title, company, location and source fields used by both indexes.
   if(!old?.contentHash||old.contentHash!==item.contentHash||old.status!==item.status||
      old.discoveredAt!==item.discoveredAt||old.canonicalUrl!==item.canonicalUrl||
      old.publishedAt!==item.publishedAt||
      (old.publishedAt??old.sourceDetails?.publishedAt)!==(item.publishedAt??item.sourceDetails?.publishedAt))return put(item);
   validateJobOpportunity(item);
   writeObservedBody.run(JSON.stringify(item),item.id);
   writeProjection(item,old);
  };
  const byNoticeRow=db.prepare("SELECT body FROM job_opportunities WHERE source=? AND canonical=? AND json_extract(body,'$.noticeRowKey')=? LIMIT 1");
  const duplicate=item=>{
    if(indexRecord(item))return parsed(byExternal.get(item.source,item.externalId))||indexAlias(item);
    if(item.source===NOTICE_ROW_SOURCE)return parsed(byNoticeRow.get(item.source,item.canonicalUrl,item.noticeRowKey));
    const ext=item.externalId&&byExternal.get(item.source,item.externalId);
    if(ext&&item.source!=='public_url')return parsed(ext);
    const url=item.canonicalUrl&&byCanonical.get(item.canonicalUrl);
    const hash=!ext&&!url&&identity(item), fallback=hash&&byIdentity.get(hash);
    return item.source==='public_url'?selectPublicDuplicate(item,parsed(ext),parsed(url),parsed(fallback)):parsed(url||fallback);
  };
  const context=id=>parsed(db.prepare('SELECT body FROM job_user_contexts WHERE job_id=?').get(id));
  const plan=id=>parsed(db.prepare('SELECT body FROM job_action_plans WHERE job_id=?').get(id));
  const putContext=item=>{db.prepare('INSERT INTO job_user_contexts VALUES (?,?,?) ON CONFLICT(job_id) DO UPDATE SET body=excluded.body,seq=excluded.seq').run(item.jobOpportunityId,JSON.stringify(item),sequence('job_user_contexts'));db.prepare('DELETE FROM job_tags WHERE job_id=?').run(item.jobOpportunityId);const stmt=db.prepare('INSERT INTO job_tags VALUES (?,?,?,?)');item.tags.forEach((tag,i)=>stmt.run(item.jobOpportunityId,i,tag,tag.toLowerCase()));};
  const putPlan=item=>db.prepare('INSERT INTO job_action_plans VALUES (?,?,?,?) ON CONFLICT(job_id) DO UPDATE SET body=excluded.body,has_plan=excluded.has_plan,seq=excluded.seq').run(item.jobOpportunityId,JSON.stringify(item),hasJobActionPlan(item)?1:0,sequence('job_action_plans'));
  const snapshot=()=>({jobOpportunities:all('job_opportunities'),jobOpportunityContexts:all('job_user_contexts'),jobActionPlans:all('job_action_plans')});
  const insertMany=db.transaction((items,{affectedOnly=false}={})=>{
   if(!Array.isArray(items)||items.length>JOB_STORAGE_LIMIT||new Set(items.map(item=>item.id)).size!==items.length)throw new Error('invalid_job_opportunity');
   const affected=new Set();for(const item of items){validateJobOpportunity(item);if(item.status!=='discovered')throw new Error('invalid_job_opportunity');const old=duplicate(item);if(publicIdentityConflict(old,item))throw Error('source_identity_conflict');if(!old&&get(item.id))throw new Error('invalid_job_opportunity');const value=old?mergeOpportunityUpdate(old,item):item;put(value);affected.add(value.id);}
   if(db.prepare('SELECT count(*) n FROM job_opportunities').get().n>JOB_STORAGE_LIMIT)throw new Error('job_capacity_limit');
   return affectedOnly?[...affected].map(get):all('job_opportunities');
  });
  // A general company listing must not merge distinct jobs with similar names.
  const indexAlias=item=>{
   const entry=indexRecord(item),links=cleanJobLinks(item.externalId,entry?.officialUrl,entry?.siteUrl);
   if(!links)throw Error('invalid_job_opportunity');
   const direct=links.officialUrl&&!entry.listingOnly&&identifiesOpening(item.canonicalUrl);
   return (direct&&parsed(byCanonical.get(item.canonicalUrl)))||
     (links.siteUrl&&parsed(byCanonical.get(canonicalURL(links.siteUrl))));
  };
  const importNew=db.transaction(items=>{
   if(!Array.isArray(items)||items.length>100)throw new Error('invalid_job_opportunity');
   const imported=[],existing=[],skipped=[];
   const available=Math.max(0,JOB_STORAGE_LIMIT-db.prepare('SELECT count(*) n FROM job_opportunities').get().n);
   for(const item of items){
    validateJobOpportunity(item);if(item.status!=='discovered')throw new Error('invalid_job_opportunity');
    const old=duplicate(item);
    if(old){existing.push(old.id);continue;}
    if(get(item.id))throw new Error('invalid_job_opportunity');
    if(imported.length>=available){skipped.push(item.id);continue;}
    put(item);imported.push(item.id);
   }
   if(skipped.length===items.length&&skipped.length)throw new Error('job_capacity_limit');
   return skipped.length?{imported,existing,skipped}:{imported,existing};
  });
  const syncDiscovery=db.transaction((items,publisherStatuses=[],maxImported=Infinity,migration)=>{
   if(!Array.isArray(items)||items.length>500||!Array.isArray(publisherStatuses)||publisherStatuses.length>500)throw Error('invalid_job_opportunity');
   const result={imported:[],updated:[],unchanged:[],conflicts:[],protected:[]};
   const save=(value,old)=>saveDiscoveryRow({...value,discoveryRisk:inspectJobRisk(value)},old);
   const available=Math.max(0,JOB_STORAGE_LIMIT-db.prepare('SELECT count(*) n FROM job_opportunities').get().n);
   let processed=0,capacitySkipped=0;
   for(const item of items){
    if(result.imported.length>=maxImported)break;
    processed++;
    validateJobOpportunity(item);if(item.status!=='discovered'||!item.externalId)throw Error('invalid_job_opportunity');
    // A shared link alone is insufficient because one announcement can contain several jobs.
    const old=parsed(byExternal.get(item.source,item.externalId));
    if(indexRecord(item)){
     const alias=indexAlias(item);
     if(!old&&alias){result.unchanged.push(alias.id);continue;}
     if(old&&(old.company!==item.company||alias&&alias.id!==old.id)){
      result.conflicts.push(old.id);continue;
     }
     // A pre-existing hand import can include a full description. Never downgrade it.
     if(old&&!old.discoverySourceHash){
      result.unchanged.push(old.id);continue;
     }
    }
    if(migration){
     const shadow=item.canonicalUrl&&parsed(byCanonical.get(item.canonicalUrl));
     if((shadow&&shadow.id!==old?.id)||(old&&(old.company!==item.company||old.title!==item.title||old.location!==item.location))||migration.employer!==item.company){
      result.conflicts.push(old?.id??shadow?.id??item.id);continue;
     }
    }
    if(!old){
     const alias=item.canonicalUrl&&parsed(byPublisherLink.get(item.canonicalUrl,item.externalId,item.company,item.location,item.sourceUrl,item.title))||mirror(item);
     if(alias){result.unchanged.push(alias.id);continue;}
     if(get(item.id))throw Error('invalid_job_opportunity');
     if(result.imported.length>=available){capacitySkipped++;continue;}
     save({...item,discoverySourceHash:item.contentHash});result.imported.push(item.id);continue;
    }
    const previous=opportunityView(old);
    const user=jobUserState(previous,context(old.id));
    if(previous.contentHash!==item.contentHash&&(user.favorite||user.inMyJobs||previous.metadata.workspaceId)&&!(migration&&previous.discoverySourceHash===previous.contentHash)){
     save({...previous,pendingSourceUpdate:{content:opportunityContent(item),contentHash:item.contentHash,seenAt:item.fetchedAt},fetchedAt:item.fetchedAt});result.protected.push(old.id);continue;
    }
    if(previous.contentHash!==item.contentHash&&previous.discoverySourceHash!==previous.contentHash){result.conflicts.push(old.id);continue;}
    const next={...mergeOpportunityUpdate(previous,item),discoverySourceHash:item.contentHash,recruitmentStatus:previous.recruitmentStatus};
    if((item.source===JOBRADAR_SOURCE_ID||previous.recruitmentStatus!=='unknown')&&previous.sourceUrl===item.sourceUrl)next.lastVerifiedAt=previous.lastVerifiedAt;
    if(indexRecord(item)){
     next.publishedAt??=previous.publishedAt;
     indexRecord(next).firstSeenAt??=indexRecord(previous)?.firstSeenAt;
    }
    const sameDeadline=(previous.sourceDetails?.validThrough??null)===(next.sourceDetails?.validThrough??null);
    save(next,old);result[previous.contentHash===item.contentHash&&sameDeadline?'unchanged':'updated'].push(old.id);
   }
   const alreadyChanged=new Set([...result.imported,...result.updated]);
   const statusChanges=new Set();
   for(const observation of publisherStatuses){
    const {source,externalId,sourceUrl,status,checkedAt}=observation;
    if(typeof source!=='string'||typeof externalId!=='string'||typeof sourceUrl!=='string'||
        !PUBLISHER_RECRUITMENT_STATUSES.includes(status)||typeof checkedAt!=='string'||!Number.isFinite(Date.parse(checkedAt)))throw Error('invalid_job_opportunity');
    const direct=parsed(byExternal.get(source,externalId));
    const item=direct?.sourceUrl===sourceUrl?direct:!direct?mirror({source,externalId,sourceUrl,sourceType:'api'}):null;
    if(!item||Date.parse(item.publisherAvailability?.checkedAt)>=Date.parse(checkedAt))continue;
    const changed=item.publisherAvailability?.status!==status;
    const updated={...item,publisherAvailability:{status,checkedAt}};
    if(changed){
     save(updated,item);
     if(!alreadyChanged.has(item.id))statusChanges.add(item.id);
    }else saveDiscoveryRow(updated,item);
   }
   result.updated.push(...statusChanges);
   result.unchanged=result.unchanged.filter(id=>!statusChanges.has(id));
   if(capacitySkipped)result.capacitySkipped=capacitySkipped;
   if(processed<items.length)result.processedJobs=processed;
   if(db.prepare('SELECT count(*) n FROM job_opportunities').get().n>JOB_STORAGE_LIMIT)throw Error('job_capacity_limit');
   return result;
  });
  const sqlQuery=createSQLJobPoolQuery(db),query=db.transaction((params=new URLSearchParams(),options={})=>sqlQuery(params,options)).deferred,queryCompanies=db.transaction((params=new URLSearchParams(),options={})=>sqlQuery(params,options,true)).deferred;
  const groups=[['jobOpportunities','job_opportunities','id',put],['jobOpportunityContexts','job_user_contexts','jobOpportunityId',putContext],['jobActionPlans','job_action_plans','jobOpportunityId',putPlan]];
  const restoreSequence=new Map(groups.map(([,table,key])=>[table,db.prepare('UPDATE '+table+' SET seq=? WHERE '+(key==='id'?'id':'job_id')+'=?')]));
  const databaseTables=['job_opportunities','job_user_contexts','job_tags','job_action_plans','job_search','job_places','job_screen','job_listing'];
  const setMetadata=(key,value)=>db.prepare('INSERT INTO storage_metadata VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key,JSON.stringify(value));
  const applySnapshot=next=>{
   if(next.jobOpportunities.length>JOB_STORAGE_LIMIT)throw new Error('job_capacity_limit');
   for(const [field,table,key,write]of groups){
    const old=db.prepare(`SELECT body,seq FROM ${table}`).all(),oldMap=new Map(old.map(row=>{const value=parsed(row);return [value[key],row];}));
    const ids=new Set(next[field].map(item=>item[key]));
    for(const row of old){const item=parsed(row);if(!ids.has(item[key]))db.prepare(`DELETE FROM ${table} WHERE ${key==='id'?'id':'job_id'}=?`).run(item[key]);}
    next[field].forEach((item,i)=>{const previous=oldMap.get(item[key]);if(previous?.body!==JSON.stringify(item))write(item);if(previous?.seq!==i)db.prepare(`UPDATE ${table} SET seq=? WHERE ${key==='id'?'id':'job_id'}=?`).run(i,item[key]);});
   }
  };
  ready=true;
  const countSourceJobs=db.prepare('SELECT count(*) n FROM job_listing WHERE source=?');
  return {get,context,plan,duplicate,insertMany,importNew,syncDiscovery,query,queryCompanies,countSourceJobs:id=>countSourceJobs.get(id).n,snapshot:db.transaction(snapshot).deferred,metadata,setMetadata,integrityDeferred,
   automationJobSummary(type,args,now,timeZone){
    if(type==='daily_overview'){const today=dateKey(now,timeZone);let count=0;for(const row of db.prepare('SELECT discovered FROM job_listing').iterate())if(dateKey(row.discovered,timeZone)===today)count++;return {newJobs:count};}
    const c=args.conditions,from=args.lastCheckedAt??new Date(now-c.lookbackDays*86400000).toISOString(),where=["l.status!='ignored'",'l.discovered>?','l.discovered<=?'],values=[Date.parse(from),now];
    for(const [field,items]of [['title_lower',c.directions.map(s=>s.toLowerCase())],['location',c.cities]])if(items.length){where.push('('+items.map(()=>`instr(l.${field},?)>0`).join(' OR ')+')');values.push(...items);}
    if(c.salaryDisclosure)where.push('l.id '+(c.salaryDisclosure==='disclosed'?'IN':'NOT IN')+' (SELECT job_id FROM job_salary_disclosed)');
    if(c.recruitmentType){where.push("instr(json_extract(j.body,'$.employmentType'),?)>0");values.push(c.recruitmentType);}
    const join=' FROM job_listing l'+(c.recruitmentType?' JOIN job_opportunities j ON j.id=l.id':'')+' WHERE '+where.join(' AND '),count=db.prepare('SELECT count(*) n'+join).get(...values).n;
    const size=args.aiModelId&&!args.resultPage?count:50,offset=((args.resultPage??1)-1)*50;
    const rowsFrom = ' FROM job_listing l JOIN job_opportunities j ON j.id=l.id WHERE ' + where.join(' AND ');
    const projection = "SELECT l.id,json_extract(j.body,'$.title') title,l.company,l.location,coalesce(json_extract(j.body,'$.sourceName'),json_extract(j.body,'$.source')) sourceName,json_extract(j.body,'$.discoveredAt') discoveredAt";
    const rows = db.prepare(projection + rowsFrom + ' ORDER BY l.seq LIMIT ? OFFSET ?').all(...values, size, offset);
    const jobs = rows.map(row => ({ ...row, href:'/opportunities#opportunity=' + encodeURIComponent(row.id) }));
    return {counts:{newJobs:count},from,to:new Date(now).toISOString(),jobs,displayLimit:args.aiModelId&&!args.resultPage?null:50};
   },
   largePool:()=>!!db.prepare('SELECT 1 FROM job_listing LIMIT 1 OFFSET 9999').get(),
   visitJobs:(visitor,options)=>visitStoredJobs(db,visitor,options),
   findMailJobs(content,predicate,existing=[]){const fold=row=>[row.company,row.title].map(v=>String(v).normalize('NFKC').toLowerCase().replace(/\s+/g,'')).join('|'),ids=[],seen=new Set(existing.map(fold)),limit=Math.max(0,12-seen.size);if(!limit)return [];for(const row of db.prepare('SELECT id,title_lower title,company FROM job_listing WHERE instr(?,label_fold(company))>0 AND instr(?,label_fold(title_lower))>0 ORDER BY seq').iterate(content,content)){const identity=fold(row);if(seen.has(identity)||!predicate(row))continue;seen.add(identity);ids.push(row.id);if(ids.length===limit)break;}return ids.map(get);},
   convertedWorkspaceLinks(){return db.prepare("SELECT id,json_extract(body,'$.metadata.workspaceId') workspaceId FROM job_opportunities WHERE status='converted'").all();},
   workflowSnapshot(extraIds=[],{withBaseline=true}={}){
    const ids=new Set(db.prepare("SELECT id FROM job_listing WHERE status IN ('saved','converted') UNION SELECT job_id id FROM job_user_contexts UNION SELECT job_id id FROM job_action_plans").all().map(r=>r.id));for(const id of extraIds)ids.add(id);
    const jobs=[],select=db.prepare('SELECT body FROM job_opportunities WHERE id=?');for(const id of ids){const row=select.get(id);if(row)jobs.push(JSON.parse(row.body));}const value={jobOpportunities:jobs,jobOpportunityContexts:all('job_user_contexts'),jobActionPlans:all('job_action_plans')};
    if(!withBaseline)return {value};
    const baseline=Object.fromEntries(groups.map(([field,,key])=>[field,Object.fromEntries(value[field].map(item=>[item[key],JSON.stringify(item)]))]));return {value,baseline};
   },
   prepareWorkflowCommit:db.transaction((next,baseline,previousJson)=>{
    if(metadata('transaction'))throw Error('storage_recovery_required');const undo=[],changes=[];
    for(const [field,table,key,write]of groups){const desired=new Map(next[field].map(item=>[item[key],item]));if(Object.keys(baseline[field]).some(id=>!desired.has(id)))throw Error('invalid_partial_commit');for(const [id,item]of desired){const body=JSON.stringify(item),before=baseline[field][id];if(body===before)continue;const current=db.prepare('SELECT body,seq FROM '+table+' WHERE '+(key==='id'?'id':'job_id')+'=?').get(id);if((current?.body??undefined)!==before)throw Error('storage_revision_conflict');undo.push({field,item:current?JSON.parse(current.body):null,id,seq:current?.seq??sequence(table)});changes.push({item,write,table,key,seq:current?.seq});}}
    if(!changes.length)return false;setMetadata('transaction',{previousJson,undo});for(const row of changes){row.write(row.item);if(row.seq!==undefined)db.prepare('UPDATE '+row.table+' SET seq=? WHERE '+(row.key==='id'?'id':'job_id')+'=?').run(row.seq,row.item[row.key]);}return true;
   }),
   prepareDatabaseCommit(path,previousJson){
    db.prepare('ATTACH DATABASE ? AS replacement').run(path);
    try{db.transaction(()=>{if(metadata('transaction'))throw Error('storage_recovery_required');for(const table of databaseTables)db.exec('CREATE TABLE _restore_undo_'+table+' AS SELECT * FROM '+table);setMetadata('transaction',{kind:'database',previousJson});db.exec('DELETE FROM job_opportunities');for(const table of databaseTables)db.exec('INSERT INTO '+table+' SELECT * FROM replacement.'+table);rebuildJobSalaryProjection(db);})();}finally{db.exec('DETACH DATABASE replacement');}
   },
   backupTo:path=>db.backup(path),
   vacuumInto:path=>db.prepare('VACUUM INTO ?').run(path),
   archiveCounts:(legacyIds=[])=>({...Object.fromEntries(groups.map(([field,table])=>[field,db.prepare('SELECT count(*) n FROM '+table).get().n])),additionalLegacyOpportunities:[...new Set(legacyIds)].filter(id=>!db.prepare('SELECT 1 FROM job_opportunities WHERE id=?').get(id)).length}),
   sanitizeArchive:db.transaction((clean,workspaceIds,{rebuild=false}={})=>{
    const counts=Object.fromEntries(groups.map(([field,table])=>[field,db.prepare('SELECT count(*) n FROM '+table).get().n]));if(counts.jobOpportunities>JOB_STORAGE_LIMIT||counts.jobOpportunityContexts>JOB_STORAGE_LIMIT||counts.jobActionPlans>JOB_STORAGE_LIMIT)throw Error('backup_record_limit');
    if(db.prepare('SELECT * FROM pragma_foreign_key_check LIMIT 1').get())throw Error('backup_dangling_workspace');
    for(const [,table]of groups)if(db.prepare('SELECT 1 FROM '+table+' WHERE length(CAST(body AS BLOB))>? LIMIT 1').get(8*1024*1024))throw Error('backup_size_limit');
    for(const [field,table,,write]of groups){const batch=db.prepare('SELECT rowid position,body,seq FROM '+table+' WHERE rowid>? ORDER BY rowid LIMIT 250');let last=0;while(true){const rows=batch.all(last);if(!rows.length)break;for(const row of rows){const original=JSON.parse(row.body),value=clean(original);if(field==='jobOpportunities'){validateJobOpportunity(value);if(value.metadata.workspaceId&&!workspaceIds.has(value.metadata.workspaceId))throw Error('backup_dangling_workspace');}else if(field==='jobOpportunityContexts')validateJobContexts([value],[requireJob(value.jobOpportunityId)]);else validateJobActionPlans([value],[requireJob(value.jobOpportunityId)]);if(rebuild||JSON.stringify(value)!==row.body){write(value);restoreSequence.get(table).run(row.seq,value.id??value.jobOpportunityId);}last=row.position;}}}
    db.prepare("DELETE FROM storage_metadata WHERE key NOT IN ('format','projection_version','activation')").run();setMetadata('activation',{ready:true,restoredFrom:'logical-sqlite-backup'});return counts;
   }),
   replace:db.transaction(applySnapshot),
   prepareCommit:db.transaction((next,previousJson)=>{
    if(metadata('transaction'))throw new Error('storage_recovery_required');
    const undo=[];
    for(const [field,table,key]of groups){const desired=new Map(next[field].map((item,i)=>[item[key],{item,seq:i}]));const current=db.prepare(`SELECT body,seq FROM ${table}`).all();const seen=new Set();for(const row of current){const item=parsed(row),target=desired.get(item[key]);seen.add(item[key]);if(!target||row.body!==JSON.stringify(target.item)||row.seq!==target.seq)undo.push({field,item,seq:row.seq});}for(const [id,target]of desired)if(!seen.has(id))undo.push({field,item:null,id,seq:target.seq});}
    setMetadata('transaction',{previousJson,undo});applySnapshot(next);
   }),
   rollback:db.transaction(()=>{const pending=metadata('transaction');if(!pending)return;if(pending.kind==='database'){db.exec('DELETE FROM job_opportunities');for(const table of databaseTables)db.exec('INSERT INTO '+table+' SELECT * FROM _restore_undo_'+table);rebuildJobSalaryProjection(db);for(const table of databaseTables)db.exec('DROP TABLE _restore_undo_'+table);}else for(const [field,table,key,write]of groups){for(const entry of pending.undo.filter(row=>row.field===field)){if(entry.item){write(entry.item);db.prepare(`UPDATE ${table} SET seq=? WHERE ${key==='id'?'id':'job_id'}=?`).run(entry.seq,entry.item[key]);}else db.prepare(`DELETE FROM ${table} WHERE ${key==='id'?'id':'job_id'}=?`).run(entry.id);}}db.prepare("DELETE FROM storage_metadata WHERE key='transaction'").run();}),
   finalize:db.transaction(()=>{if(metadata('transaction')?.kind==='database')for(const table of databaseTables)db.exec('DROP TABLE _restore_undo_'+table);db.prepare("DELETE FROM storage_metadata WHERE key='transaction'").run();}),
   updateRecruitmentVerification:db.transaction((id,observed,identity)=>{
    const old=requireJob(id);
    if(['source','sourceUrl','externalId','title','company'].some(field=>old[field]!==identity[field]))throw Error('opportunity_version_conflict');
    if(Date.parse(old.recruitmentVerification?.checkedAt)>=Date.parse(observed.checkedAt)||
       Date.parse(old.publisherAvailability?.checkedAt)>Date.parse(observed.checkedAt))return old;
    const next={...old,recruitmentVerification:buildRecruitmentVerification(old,observed)};
    put(next);return opportunityView(next);
   }),
   editStatus:db.transaction((id,status)=>{const next=transitionJobOpportunity(requireJob(id),status);put(next);return next;}),
   editContext:db.transaction((id,input)=>{requireJob(id);const next=editJobContext(context(id),id,input);putContext(next);return next;}),
   updateFacts:db.transaction((id,input)=>{
    const old=requireJob(id),allowed=['title','company','location','salary','education','experience','employmentType','description','requirements','sourceName','sourceUrl','externalId','publishedAt','recruitmentStatus'];
    if(!input||Object.keys(input).sort().join()!=='data,expectedVersion'||!input.data||typeof input.data!=='object'||Array.isArray(input.data)||Object.keys(input.data).some(field=>!allowed.includes(field)))throw new Error('invalid_job_opportunity');
    if(input.expectedVersion!==old.contentVersion)throw new Error('opportunity_version_conflict');
    const data={...old,...input.data};
    if('recruitmentStatus'in input.data&&input.data.recruitmentStatus!==old.recruitmentStatus)
      data.lastVerifiedAt=input.data.recruitmentStatus==='unknown'?null:new Date().toISOString();
    const textEdited=data.description!==old.description||data.requirements!==old.requirements;
    const sameIdentity=data.sourceUrl===old.sourceUrl&&data.externalId===old.externalId;
    if(textEdited)data.rawContent=[data.description,data.requirements].filter(Boolean).join('\n\n');
    if(!sameIdentity)delete data.jobRadarObservation;
    else if(textEdited&&data.jobRadarObservation)data.jobRadarObservation={...data.jobRadarObservation,textObservedAt:null};
    const incoming=normalizeJobOpportunity(data,{sourceId:old.source,sourceType:old.sourceType});
    if(old.source===JOBRADAR_SOURCE_ID&&sameIdentity&&old.sourceUpdatedAt)incoming.sourceUpdatedAt=old.sourceUpdatedAt;
    if(old.sourceDetails)incoming.sourceDetails=old.sourceDetails;
    const next={...mergeOpportunityUpdate(old,incoming),...(old.discoverySourceHash?{discoverySourceHash:old.discoverySourceHash}:{})};put(next);return next;
   }),
   editPlan:db.transaction((id,input)=>{requireJob(id);const next=editJobActionPlan(plan(id),id,input);putPlan(next);return next;}),
   delete:db.transaction(id=>{requireJob(id);db.prepare('DELETE FROM job_opportunities WHERE id=?').run(id);}),
   diagnostics:()=>({storageEngine:'SQLite',dbSchemaVersion:DB_SCHEMA_VERSION,jobCount:db.prepare('SELECT count(*) n FROM job_opportunities').get().n,foreignKeys:db.pragma('foreign_keys',{simple:true})===1,journalMode:db.pragma('journal_mode',{simple:true}),synchronous:db.pragma('synchronous',{simple:true})}),close:()=>db.close()};
 } finally {if(!ready)db.close();}
}
