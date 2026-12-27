// @ts-check
import {installJobSearchSchema,upgradeJobSearchSchema,forEachStoredJob,createJobProjectionWriter,JOB_PROJECTION_VERSION} from './job-sqlite-query.mjs';

/**
 * @import Database, {Statement} from 'better-sqlite3'
 * @import {PoolJob} from './job-pool.mjs'
 * @import {MetadataRead} from '../ui/hybrid-storage'
 * @typedef {Pick<PoolJob,'id'|'company'|'location'>} Listing
 * @typedef {(id:string)=>PoolJob} LoadJob
 * @typedef {{scope?:string,listingOnly?:boolean,deferredDetails?:boolean}} VisitOptions
 */

/**
 * The company reader and the writer visit the same ordered snapshot. In listing
 * mode only matching rows need a full body. Callbacks must finish synchronously.
 * @param {Database} db
 * @param {(item:Listing|PoolJob,load?:LoadJob)=>unknown} visitor
 * @param {VisitOptions} [options]
 */
export function visitStoredJobs(db,visitor,{scope='all',listingOnly=false,deferredDetails=false}={}){
  if(!['all','saved','followed'].includes(scope))throw Error('invalid_opportunity_query');
  const favorite="coalesce(json_extract(c.body,'$.favorite'),l.status='saved')";
  const followed="coalesce(json_extract(c.body,'$.inMyJobs'),l.status='converted')";
  const join=scope==='all'?'':' LEFT JOIN job_user_contexts c ON c.job_id=l.id';
  const filter=scope==='all'?'':' AND '+(scope==='saved'?favorite:followed);
  const select=listingOnly?'SELECT l.id,l.company,l.location FROM job_listing l':'SELECT j.body FROM job_listing l JOIN job_opportunities j ON j.id=l.id';
  /** @type {Statement<[],Listing|{body:string}>} */
  const rows=db.prepare(select+join+" WHERE l.status!='ignored'"+filter+" ORDER BY l.seq");
  /** @type {Statement<[string],{body:string}>|null} */
  const details=listingOnly||deferredDetails?db.prepare('SELECT body FROM job_opportunities WHERE id=?'):null;
  // The deferred callback is passed only if the statement was prepared.
  /** @type {LoadJob} */
  const loadJob=id=>JSON.parse(/** @type {{body:string}} */ (/** @type {NonNullable<typeof details>} */ (details).get(id)).body);
  let count=0;
  for(const row of rows.iterate()){
    const result=listingOnly?visitor(/** @type {Listing} */ (row),loadJob):visitor(JSON.parse(/** @type {{body:string}} */ (row).body),deferredDetails?loadJob:undefined);
    if(result&&typeof /** @type {{then?:unknown}} */ (result).then==='function')throw Error('invalid_visitor');
    count++;
  }
  return count;
}

export const DB_SCHEMA_VERSION=3;
/** @type {Map<number,(db:Database)=>void>} */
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
 upgradeJobSearchSchema(db);const format=JSON.parse(/** @type {{value:string}} */ (db.prepare("SELECT value FROM storage_metadata WHERE key='format'").get()).value);db.prepare("UPDATE storage_metadata SET value=? WHERE key='format'").run(JSON.stringify({...format,schema:3}));db.pragma('user_version=3');
}]]);

// Only the caller owns the connection. Keep the migration transactions before
// the metadata check, and defer verification solely for a ready, clean store.
/** @param {Database} db @param {boolean|'background-ready'} verify */
export function prepareJobDatabase(db,verify){
  const version=db.pragma('user_version',{simple:true});
  if(version>DB_SCHEMA_VERSION)throw new Error('sqlite_upgrade_required');
  db.pragma('foreign_keys=ON');db.pragma('busy_timeout=5000');db.pragma('journal_mode=WAL');db.pragma('synchronous=FULL');db.pragma('cache_size=-8192');db.pragma('temp_store=FILE');db.pragma('cache_spill=ON');
  while(db.pragma('user_version',{simple:true})<DB_SCHEMA_VERSION){const step=DB_MIGRATIONS.get(db.pragma('user_version',{simple:true}));if(!step)throw new Error('sqlite_migration_missing');db.transaction(()=>step(db))();}
  /** @type {Statement<[string],{value:string}>} */
  const metadataRead=db.prepare('SELECT value FROM storage_metadata WHERE key=?');
  /** @type {MetadataRead} */
  const metadata=key=>{const row=metadataRead.get(key);return row?JSON.parse(row.value):null;};
  const format=metadata('format'),projectionVersion=metadata('projection_version');
  if(format?.engine!=='SQLite'||format.schema!==DB_SCHEMA_VERSION)throw new Error('sqlite_invalid');
  const integrityDeferred=verify==='background-ready'&&version===DB_SCHEMA_VERSION&&
    projectionVersion===JOB_PROJECTION_VERSION&&metadata('activation')?.ready===true&&!metadataRead.get('transaction');
  if(verify!==false&&!integrityDeferred&&db.pragma('quick_check',{simple:true})!=='ok')throw new Error('sqlite_invalid');
  return {metadata,metadataRead,projectionVersion,integrityDeferred};
}
