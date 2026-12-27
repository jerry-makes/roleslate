// @ts-check
/** @typedef {import("../ui/hybrid-storage").StoredBase} StoredBase */
/** @typedef {import("../ui/hybrid-storage").Repository} Repository */
/** @typedef {import("../ui/hybrid-storage").FullRepository} FullRepository */
/** @typedef {import("../ui/hybrid-storage").Storage} Storage */
/** @typedef {import("../ui/hybrid-storage").IntegrityStatus} IntegrityStatus */
/** @typedef {import("../ui/hybrid-storage").ReadSnapshot} ReadSnapshot */
/** @typedef {import("../ui/hybrid-storage").PendingRead} PendingRead */
/** @typedef {import("../ui/hybrid-storage").CachedViews} CachedViews */
// Coordinates the small JSON domain store with the SQLite job aggregate.
// A durable SQLite undo record makes cross-store failures/restarts all-or-nothing.
import {mkdir,readFile,rename,rm,copyFile,access} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {Worker} from 'node:worker_threads';
import {openJobRepository} from './job-sqlite.mjs';
import {createCompanyQueryReader} from './company-query-worker.mjs';
import {migrateData,DATA_SCHEMA_VERSION} from './data-migrations.mjs';
import {JOB_FIELDS as fields,storedJobRecords as jobs} from './job-sqlite-workflow.mjs';
/** @param {StoredBase} value */
const base=value=>({...Object.fromEntries(Object.entries(value).filter(([field])=>!/** @type {readonly string[]} */(fields).includes(field))),job_storage:'sqlite',data_schema_version:DATA_SCHEMA_VERSION});
/** @param {string} path @returns {Promise<IntegrityStatus>} */
function scanIntegrity(path){
 return new Promise(resolve=>{
  try{
   const worker=new Worker(new URL('./job-storage-integrity.mjs',import.meta.url),{workerData:{path},execArgv:[]});
   worker.once('message',resolve);worker.once('error',()=>resolve('unavailable'));worker.once('exit',()=>resolve('unavailable'));
   worker.unref();
  }catch{resolve('unavailable');}
 });
}
/** @param {string} directory @param {import('../ui/hybrid-storage').StoragePorts} ports @returns {Storage} */
export function createHybridJobStorage(directory,{pathFor,writeJson,empty,validate,onIntegrityCheck}) {
 /** @param {string} key */
 const dbPath=key=>join(directory,createHash('sha256').update(key).digest('hex')+'.sqlite');
 const companyQueries=createCompanyQueryReader();
 /** @param {string} key */
 const rawBytes=async key=>{try{return await readFile(pathFor(key));}catch(error){if(/** @type {NodeJS.ErrnoException} */(error).code==='ENOENT')return null;throw error;}};
 /** @param {Buffer|null} bytes @returns {StoredBase|null} */
 const parseBytes=bytes=>{try{return bytes?JSON.parse(bytes.toString('utf8')):null;}catch(error){if(error instanceof SyntaxError)throw Error('profile_unavailable');throw error;}};
 /** @param {string} key */
 const raw=async key=>parseBytes(await rawBytes(key));
 /** @param {string} path */
 const exists=async path=>{try{await access(path);return true;}catch(error){if(/** @type {NodeJS.ErrnoException} */(error).code==='ENOENT')return false;throw error;}};
 /** @param {string} key @param {Repository} db @param {import('../ui/hybrid-storage').Journal|null} [journal] */
 const recover=async(key,db,journal=db.metadata('transaction'))=>{if(!journal)return;try{if(journal.previousJson===null)await rm(pathFor(key),{force:true});else await writeJson(key,journal.previousJson);/** @type {FullRepository} */ (db).rollback();}catch{throw new Error('storage_recovery_required');}};
 /** @type {Map<string, Promise<void>>} */ const initializing=new Map();
 /** @type {Set<string>} */ const initialized=new Set();
 /** @type {Set<string>} */ const invalid=new Set();
 let integrityQueue=Promise.resolve();
 /** @param {string} key */
 const scheduleIntegrity=(key,attempt=0)=>{
  setTimeout(()=>{
   integrityQueue=integrityQueue.then(async()=>{
    const status=await scanIntegrity(dbPath(key));
    if(status==='unavailable'&&attempt===0){scheduleIntegrity(key,1);return;}
    if(status==='invalid')invalid.add(key);
    onIntegrityCheck?.(status);
   }).catch(()=>{});
  },attempt?4000:1800).unref();
 };
 /** @param {string} key @param {boolean} backgroundReadyIntegrity */
 const ensure=(key,backgroundReadyIntegrity)=>{
  if(initializing.has(key))return initializing.get(key);
  if(initialized.has(key))return Promise.resolve();
  const pending=(async()=>{
   let original=await raw(key);
   /** @type {FullRepository|null|undefined} */ let db;
   if(await exists(dbPath(key))){
    db=/** @type {FullRepository} */ (openJobRepository(dbPath(key),{verify:backgroundReadyIntegrity&&original?.job_storage==='sqlite'&&original.data_schema_version===DATA_SCHEMA_VERSION?'background-ready':true}));
    try{
     await recover(key,db);original=await raw(key);
     const state=db.metadata('activation');if(!state)throw new Error('sqlite_invalid');
     if(state.ready){
      if(original&&original.job_storage!=='sqlite')throw new Error('migration_data_conflict');
      if(db.integrityDeferred)scheduleIntegrity(key);
      return;
     }
     const logical=validate({...migrateData(original??empty()).data,...db.snapshot()});
     await writeJson(key,base(logical));db.setMetadata('activation',{...state,ready:true});return;
    }finally{db.close();}
   }
   if(original?.job_storage==='sqlite')throw new Error('sqlite_missing');
   // Legacy JSON capacity is NOT silently raised before the engine switch.
   if((original?.jobOpportunities?.length??0)>500)throw new Error('legacy_job_capacity_invalid');
   const logical=validate(migrateData(original??empty()).data);
   await mkdir(directory,{recursive:true,mode:0o700});
   let recoveryArchive=null,activationJsonWritten=false;
   if(original){const archive=join(directory,'migrations');await mkdir(archive,{recursive:true,mode:0o700});recoveryArchive=join(archive,createHash('sha256').update(key).digest('hex')+'-'+randomUUID()+'.json');await copyFile(pathFor(key),recoveryArchive);}
   const temporary=dbPath(key)+'.'+randomUUID()+'.tmp';
   try{db=/** @type {FullRepository} */ (openJobRepository(temporary));db.replace(jobs(logical));if(JSON.stringify(db.snapshot())!==JSON.stringify(jobs(logical)))throw new Error('migration_verification_failed');db.setMetadata('activation',{ready:false,sourceDataSchemaVersion:original?.data_schema_version??0,migratedAt:new Date().toISOString()});db.close();db=null;await rename(temporary,dbPath(key));await writeJson(key,base(logical));activationJsonWritten=true;db=/** @type {FullRepository} */ (openJobRepository(dbPath(key)));db.setMetadata('activation',{...db.metadata('activation'),ready:true});}
   catch(error){if(activationJsonWritten){if(recoveryArchive)await copyFile(recoveryArchive,pathFor(key));else await rm(pathFor(key),{force:true});}throw error;}
   finally{db?.close();await rm(temporary,{force:true});}
  })();initializing.set(key,pending);pending.then(()=>initialized.add(key)).catch(()=>{});pending.finally(()=>initializing.delete(key)).catch(()=>{});return pending;
 };
 // Readers must not mistake an in-flight local commit for a crashed transaction.
 /** @type {Promise<unknown>} */ let accessQueue=Promise.resolve();
 /** @type {PendingRead|null} */ let pendingBase=null;
 /** @type {CachedViews|null} */ let baseMemo=null;
 /** @template T @param {string} key @param {(db:FullRepository)=>T|Promise<T>} action @param {import('../ui/hybrid-storage').ReadOptions} [options] */
 const use=(key,action,{backgroundReadyIntegrity=false,metadataOnly=false}={})=>{
  pendingBase=null;
  const next=accessQueue.then(async()=>{
   await ensure(key,backgroundReadyIntegrity);if(invalid.has(key))throw Error('sqlite_integrity_failed');
   const path=dbPath(key);
   /** @type {Repository|null} */ let db=openJobRepository(path,{verify:false,metadataOnly});
   try{
    if(!db.metadata('activation')?.ready)throw Error('storage_recovery_required');
    let journal=db.metadata('transaction');
    if(journal&&!db.rollback){db.close();db=null;db=openJobRepository(path,{verify:false});journal=db.metadata('transaction');}
    await recover(key,db,journal);return await action(/** @type {FullRepository} */ (db));
   }finally{db?.close();}
  });accessQueue=next.catch(()=>{});return next;
 };
 /** @param {string} key @param {string|URLSearchParams} params @param {object} options @param {AbortSignal|undefined} signal @param {boolean|'matching'} companyMode */
 const readJobView=(key,params,options,signal,companyMode)=>{
  if(!initialized.has(key)||invalid.has(key))throw Error('storage_recovery_required');
  return companyQueries.read(dbPath(key),params,options,signal,companyMode);
 };
 return {use,
  readMatchingScope:(key,criteria,window,signal)=>readJobView(key,'',{criteria,window},signal,'matching'),
  readCompanyView:(key,params,options,signal)=>readJobView(key,params,options,signal,true),
  readRecentView:(key,params,options,signal)=>readJobView(key,params,options,signal,false),
  warmCompanyReads:companyQueries.warm,
  waitForCompanyReads:companyQueries.idle,
  rawBase:raw,
  replaceDatabase:(key,path,value)=>use(key,async db=>{if(fields.some(field=>(value[field]?.length??0)!==0))throw Error('invalid_base_commit');const next=validate(value),previous=await raw(key);db.prepareDatabaseCommit(path,previous);try{await writeJson(key,base(next));db.finalize();}catch(error){await recover(key,db);throw error;}return next;}),
  commitWorkflow:(key,value,baseline)=>use(key,async db=>{const next=validate(value),previous=await raw(key),changed=db.prepareWorkflowCommit(jobs(next),baseline,previous);try{await writeJson(key,base(next));if(changed)db.finalize();}catch(error){if(changed)await recover(key,db);throw error;}return next;}),
  // A ledger append changes only its JSON domain under the normal storage lock.
  updateBaseField:(key,field,edit)=>use(key,async()=>{
    if(!['analysisHistory','aiLedger','globalMatches'].includes(field))throw Error('invalid_base_field');
    const stored=migrateData((await raw(key))??empty()).data;
    const next=validate({...stored,[field]:edit(stored[field]??[])});
    await writeJson(key,base(next));
  }),
  commitBase:(key,value)=>use(key,async()=>{if(fields.some(field=>(value[field]?.length??0)!==0))throw Error('invalid_base_commit');const next=validate(value);await writeJson(key,base(next));return next;}),
  // Profile, resume and navigation reads do not need a full SQLite job snapshot.
  /** @overload @param {string} key @param {readonly import('../ui/hybrid-storage').ReadScope[]} [include] @returns {Promise<StoredBase>} */
  /** @template T @overload @param {string} key @param {readonly import('../ui/hybrid-storage').ReadScope[]} include @param {(value:StoredBase)=>T} select @returns {Promise<T>} */
  /** @param {string} key @param {readonly import('../ui/hybrid-storage').ReadScope[]} [include]
   * @param {(value:StoredBase)=>unknown} [select] */
  readBase(key,include=[],select){
   // Store-owned, synchronous selectors run after validation. Always detach
   // their result; neither cached nor coalesced reads may share mutable data.
   /** @param {ReadSnapshot} snapshot @param {boolean} shared */
   const deliver=({value,cached},shared)=>select?structuredClone(select(value)):
     cached||shared?structuredClone(value):value;
   // Only overlapping, consecutive reads can share a snapshot. Any queued store operation is a barrier.
   const mask=Number(include.includes('agent'))+2*Number(include.includes('assistantData'));
   if(pendingBase?.key===key&&pendingBase.mask===mask){
    pendingBase.shared=true;
    return pendingBase.promise.then(result=>deliver(result,true));
   }
   const promise=use(key,async()=>{
    const bytes=await rawBytes(key);
    // Compare actual bytes within the read barrier, including same-size edits and restores.
    if(/** @type {number} */ (bytes?.length)>=16384&&/** @type {Buffer} */(bytes).length<=16*1024*1024){
     if(baseMemo?.key!==key||!baseMemo.bytes.equals(/** @type {Buffer} */(bytes)))baseMemo={key,bytes:/** @type {Buffer} */(bytes),views:new Map()};
    }else baseMemo=null;
    const cached=baseMemo?.views.get(mask);if(cached)return {value:cached,cached:true};
    const selected=parseBytes(bytes)??empty();
    for(const field of ['assistantData','agent'])if(!/** @type {readonly string[]} */(include).includes(field))delete selected[field];
    const value=validate(selected.data_schema_version===DATA_SCHEMA_VERSION?selected:migrateData(selected).data);
    if(baseMemo){
     // Masks differ only by the optional assistant/agent domains. Keep one
     // copy of the large histories, never reuse them across bytes or keys.
     const prior=baseMemo.views.values().next().value;
     if(prior&&selected.data_schema_version===DATA_SCHEMA_VERSION){
      for(const field of ['globalMatches','opportunityDiscovery']){
       if(Object.hasOwn(prior,field)&&Object.hasOwn(value,field))value[field]=prior[field];
      }
     }
     baseMemo.views.set(mask,value);
    }
    return {value,cached:!!baseMemo};
   },{metadataOnly:true});
   const batch={key,mask,promise,shared:false};pendingBase=batch;
   const finish=()=>{if(pendingBase===batch)pendingBase=null;};
   promise.then(finish,finish);
   return promise.then(result=>deliver(result,batch.shared));
  },
  async replace(key,value){
   // Restore validates an isolated temporary database before activating its logical rows.
   // Activation uses a SQL transaction + undo journal, never a main-file-only WAL swap.
   pathFor(key);const next=validate(value);await mkdir(directory,{recursive:true,mode:0o700});
   const temporary=dbPath(key)+'.'+randomUUID()+'.restore';let stage;
   try{stage=/** @type {FullRepository} */ (openJobRepository(temporary));stage.replace(jobs(next));if(JSON.stringify(stage.snapshot())!==JSON.stringify(jobs(next)))throw new Error('restore_verification_failed');stage.close();stage=null;return await this.commit(key,next);}
   finally{stage?.close();await rm(temporary,{force:true});}
  },
  read:key=>use(key,async db=>{const stored=await raw(key);const logical=validate({...migrateData(stored??empty()).data,...db.snapshot()});if(stored?.data_schema_version===6)await writeJson(key,base(logical));return logical;}),
  async commit(key,value){const next=validate(value);return use(key,async db=>{const previous=await raw(key);db.prepareCommit(jobs(next),previous);try{await writeJson(key,base(next));db.finalize();}catch(error){await recover(key,db);throw error;}return next;});},
  async raw(key){const stored=await raw(key);if(!stored||stored.job_storage!=='sqlite')return stored;return use(key,db=>({...stored,...db.snapshot()}));},
 };
}
