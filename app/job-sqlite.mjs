// @ts-check
// Infrastructure only. Never exposed to renderer or HTTP callers as raw SQL.
import Database from 'better-sqlite3';
/**
 * @import {StoredOpportunity} from './opportunity-record'
 * @import {Statement} from 'better-sqlite3'
 * @import {JobTable,BoundTable,StoredJob,TableRows} from './job-storage-protocol'
 * @import {JobContext,JobPlan} from '../ui/src/career-contract'
 * @import {QueryOptions} from './job-query-filters.mjs'
 * @typedef {{n:number}} Count
 */

import {createHash} from 'node:crypto';
import {createJobEdits} from './job-sqlite-edits.mjs';
import {createJobArchive} from './job-sqlite-archive.mjs';
import {createSnapshotTransactions} from './job-sqlite-snapshots.mjs';
import {createJobWorkflow} from './job-sqlite-workflow.mjs';
import {createJobReaders} from './job-side-reads.mjs';
import {createJobIngest} from './job-sqlite-ingest.mjs';
import {validateJobOpportunity,JOB_OPPORTUNITY_LIMIT,opportunityView} from './job-opportunities.mjs';
import {hasJobActionPlan} from './job-action-plan.mjs';
import './job-pool.mjs';
import {forEachStoredJob,createJobProjectionWriter,createSQLJobPoolQuery,JOB_PROJECTION_VERSION} from './job-sqlite-query.mjs';
import {DB_SCHEMA_VERSION,prepareJobDatabase} from './job-sqlite-schema.mjs';
export {DB_SCHEMA_VERSION,DB_MIGRATIONS,visitStoredJobs} from './job-sqlite-schema.mjs';
export const JOB_STORAGE_LIMIT=JOB_OPPORTUNITY_LIMIT;
/** @param {unknown} row @returns {unknown} */
const parsed=row=>row?JSON.parse(/** @type {{body:string}} */ (row).body):null;
/** @param {StoredOpportunity} item */
const identity=item=>item.company&&item.title&&item.location?createHash('sha256').update(JSON.stringify([item.company,item.title,item.location])).digest('hex'):null;
/** @param {string} value */
const sortKey=value=>Array.from({length:value.length},(_,i)=>value.charCodeAt(i).toString(16).padStart(4,'0')).join('');
/** @param {string} path @param {{verify?:boolean|"background-ready",metadataOnly?:boolean}} [options] */
export function openJobRepository(path,{verify=true,metadataOnly=false}={}) {
 const db=new Database(path);let ready=false;
 try {
  const {metadata,metadataRead,projectionVersion,integrityDeferred}=prepareJobDatabase(db,verify);
  db.function('js_sort',{deterministic:true},sortKey);
  db.function('label_fold',{deterministic:true},value=>String(value??'').normalize('NFKC').toLowerCase().replace(/\s+/g,'').trim());
  db.exec("CREATE INDEX IF NOT EXISTS listing_sequence ON job_listing(seq); CREATE INDEX IF NOT EXISTS listing_source_sequence ON job_listing(source,seq); CREATE INDEX IF NOT EXISTS search_ended ON job_search(job_id) WHERE recruitment_status IN ('closed','expired'); CREATE INDEX IF NOT EXISTS search_active ON job_search(job_id) WHERE recruitment_status='active'; CREATE INDEX IF NOT EXISTS search_deadline ON job_search(valid_through) WHERE valid_through IS NOT NULL; CREATE INDEX IF NOT EXISTS search_national ON job_search(job_id) WHERE national=1");
  if(metadataOnly&&projectionVersion===JOB_PROJECTION_VERSION&&!metadataRead.get('transaction')){ready=true;return {metadata,close:()=>db.close()};}
  const writeProjection=createJobProjectionWriter(db);
  if(projectionVersion!==JOB_PROJECTION_VERSION)db.transaction(()=>{forEachStoredJob(db,writeProjection);db.prepare('INSERT OR REPLACE INTO storage_metadata VALUES (?,?)').run('projection_version',JSON.stringify(JOB_PROJECTION_VERSION));})();
  /** @template {keyof TableRows} K @param {K} table @param {string} [key] @returns {TableRows[K][]} */
  const all=(table,key='seq')=>/** @type {TableRows[typeof table][]} */ (db.prepare(`SELECT body FROM ${table} ORDER BY ${key}`).all().map(parsed));
  const getJob=db.prepare('SELECT body FROM job_opportunities WHERE id=?');
  /** @param {string} id */
  const get=id=>{const item=/** @type {StoredJob|null} */ (parsed(getJob.get(id)));return item?opportunityView(item):null;};
  /** @param {string} id */
  const requireJob=id=>{const item=get(id);if(!item)throw new Error('job_opportunity_not_found');return item;};
  const sequences=new Map(['job_opportunities','job_user_contexts','job_action_plans'].map(table=>[table,db.prepare(`SELECT coalesce(max(seq),-1)+1 n FROM ${table}`)]));
  /** @param {keyof TableRows} table */
  const sequence=table=>/** @type {Count} */ (/** @type {Statement<[],Count>} */ (sequences.get(table)).get()).n;
  const upsert=db.prepare(`INSERT INTO job_opportunities VALUES (${Array(17).fill('?').join(',')}) ON CONFLICT(id) DO UPDATE SET body=excluded.body,title_lower=excluded.title_lower,title_sort=excluded.title_sort,company=excluded.company,company_lower=excluded.company_lower,location=excluded.location,location_lower=excluded.location_lower,status=excluded.status,source=excluded.source,source_type=excluded.source_type,canonical=excluded.canonical,external_id=excluded.external_id,identity_hash=excluded.identity_hash,discovered=excluded.discovered,published=excluded.published`);
  /** @param {StoredOpportunity} item */
  const put=item=>{validateJobOpportunity(item);const title=item.title.toLowerCase(),published=item.publishedAt??item.sourceDetails?.publishedAt;upsert.run(item.id,JSON.stringify(item),sequence('job_opportunities'),title,sortKey(title),item.company,item.company.toLowerCase(),item.location,item.location.toLowerCase(),item.status,item.source,item.sourceType,item.canonicalUrl,item.externalId,identity(item),Date.parse(item.discoveredAt),published?Date.parse(published):null);writeProjection(item);};
  const writeObservedBody=db.prepare('UPDATE job_opportunities SET body=? WHERE id=?');
  /** @param {StoredOpportunity} item @param {StoredOpportunity} [old] */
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
  /** @param {string} id @returns {JobContext|null} */
  const context=id=>/** @type {JobContext|null} */ (parsed(db.prepare('SELECT body FROM job_user_contexts WHERE job_id=?').get(id)));
  /** @param {string} id @returns {JobPlan|null} */
  const plan=id=>/** @type {JobPlan|null} */ (parsed(db.prepare('SELECT body FROM job_action_plans WHERE job_id=?').get(id)));
  /** @param {JobContext} item */
  const putContext=item=>{db.prepare('INSERT INTO job_user_contexts VALUES (?,?,?) ON CONFLICT(job_id) DO UPDATE SET body=excluded.body,seq=excluded.seq').run(item.jobOpportunityId,JSON.stringify(item),sequence('job_user_contexts'));db.prepare('DELETE FROM job_tags WHERE job_id=?').run(item.jobOpportunityId);const stmt=db.prepare('INSERT INTO job_tags VALUES (?,?,?,?)');item.tags.forEach((tag,i)=>stmt.run(item.jobOpportunityId,i,tag,tag.toLowerCase()));};
  /** @param {JobPlan} item */
  const putPlan=item=>db.prepare('INSERT INTO job_action_plans VALUES (?,?,?,?) ON CONFLICT(job_id) DO UPDATE SET body=excluded.body,has_plan=excluded.has_plan,seq=excluded.seq').run(item.jobOpportunityId,JSON.stringify(item),hasJobActionPlan(item)?1:0,sequence('job_action_plans'));
  const snapshot=()=>({jobOpportunities:all('job_opportunities'),jobOpportunityContexts:all('job_user_contexts'),jobActionPlans:all('job_action_plans')});
  const {insertMany,duplicate,importNew,syncDiscovery}=createJobIngest(db,{
    get,put,context,all,identity,saveDiscoveryRow,limit:JOB_STORAGE_LIMIT
  });
  const sqlQuery=createSQLJobPoolQuery(db);
  /** @param {URLSearchParams} [params] @param {QueryOptions} [options] */
  const jobs=(params=new URLSearchParams(),options={})=>sqlQuery(params,options);
  /** @param {URLSearchParams} [params] @param {QueryOptions} [options] */
  const companies=(params=new URLSearchParams(),options={})=>sqlQuery(params,options,true);
  const query=db.transaction(jobs).deferred,queryCompanies=db.transaction(companies).deferred;
  const groups=/** @type {JobTable[]} */ (/** @satisfies {BoundTable[]} */ ([['jobOpportunities','job_opportunities','id',put],['jobOpportunityContexts','job_user_contexts','jobOpportunityId',putContext],['jobActionPlans','job_action_plans','jobOpportunityId',putPlan]]));
  const databaseTables=['job_opportunities','job_user_contexts','job_tags','job_action_plans','job_search','job_places','job_screen','job_listing'];
  /** @param {string} key @param {unknown} value */
  const setMetadata=(key,value)=>db.prepare('INSERT INTO storage_metadata VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key,JSON.stringify(value));
  const {backupTo,vacuumInto,archiveCounts,sanitizeArchive}=createJobArchive(db,{
    groups,requireJob,setMetadata,limit:JOB_STORAGE_LIMIT
  });
  const {prepareDatabaseCommit,replace,prepareCommit,rollback,finalize}=createSnapshotTransactions(db,{
    groups,databaseTables,metadata,setMetadata,limit:JOB_STORAGE_LIMIT
  });
  ready=true;
  const {automationJobSummary,largePool,visitJobs,findMailJobs,convertedWorkspaceLinks}=createJobReaders(db,get);
  const {workflowSnapshot,prepareWorkflowCommit}=createJobWorkflow(db,{metadata,setMetadata,sequence,all,groups});
  const countSourceJobs=db.prepare('SELECT count(*) n FROM job_listing WHERE source=?');
  const {updateRecruitmentVerification,editStatus,editContext,updateFacts,editPlan,delete:remove}=createJobEdits(db,{requireJob,put,context,putContext,plan,putPlan});
  return {get,context,plan,duplicate,insertMany,importNew,syncDiscovery,query,queryCompanies,countSourceJobs:/** @param {string} id */ id=>/** @type {Count} */ (countSourceJobs.get(id)).n,snapshot:db.transaction(snapshot).deferred,metadata,setMetadata,integrityDeferred,
   automationJobSummary,largePool,visitJobs,findMailJobs,convertedWorkspaceLinks,
   workflowSnapshot,prepareWorkflowCommit,
   prepareDatabaseCommit,
   backupTo,vacuumInto,archiveCounts,sanitizeArchive,
   replace,prepareCommit,rollback,finalize,
   updateRecruitmentVerification,editStatus,editContext,updateFacts,editPlan,delete:remove,
   diagnostics:()=>({storageEngine:'SQLite',dbSchemaVersion:DB_SCHEMA_VERSION,jobCount:/** @type {Count} */ (db.prepare('SELECT count(*) n FROM job_opportunities').get()).n,foreignKeys:db.pragma('foreign_keys',{simple:true})===1,journalMode:db.pragma('journal_mode',{simple:true}),synchronous:db.pragma('synchronous',{simple:true})}),close:()=>db.close()};
 } finally {if(!ready)db.close();}
}
