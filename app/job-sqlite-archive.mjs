// @ts-check
import {validateJobOpportunity} from './job-opportunities.mjs';
import {validateJobContexts} from './job-context.mjs';
import {validateJobActionPlans} from './job-action-plan.mjs';
/**
 * @import Database, {Statement} from 'better-sqlite3'
 * @import {JobRecords,JobTable,Body} from './job-storage-protocol'
 * @import {StoredOpportunity} from './opportunity-record'
 * @typedef {keyof JobRecords} Field
 * @typedef {JobRecords[Field][number]} Entry
 * @typedef {{groups:readonly JobTable[],limit:number,
 *  requireJob:(id:string)=>{id:string},
 *  setMetadata:(key:'activation',state:{ready:true,restoredFrom:'logical-sqlite-backup'})=>unknown
 * }} ArchivePorts
 */

/** The caller supplies a copy of the current database for archive sanitation.
 * @param {Database} db @param {ArchivePorts} ports */
export function createJobArchive(db,{groups,requireJob,setMetadata,limit}){
  const restoreSequence=new Map(groups.map(([,table,key])=>[table,db.prepare('UPDATE '+table+' SET seq=? WHERE '+(key==='id'?'id':'job_id')+'=?')]));
  const counts=()=>/** @type {Record<Field,number>} */ (Object.fromEntries(groups.map(([field,table])=>
    [field,/** @type {{n:number}} */ (db.prepare('SELECT count(*) n FROM '+table).get()).n])));

  /** @param {string[]} [legacyIds] */
  const archiveCounts=(legacyIds=[])=>({
    ...counts(),
    additionalLegacyOpportunities:[...new Set(legacyIds)].filter(id=>
      !db.prepare('SELECT 1 FROM job_opportunities WHERE id=?').get(id)).length
  });

  /** @param {Field} field @param {unknown} cleaned @param {ReadonlySet<string>} workspaceIds */
  function checkedRow(field,cleaned,workspaceIds){
    if(field==='jobOpportunities'){
      const value=/** @type {StoredOpportunity} */ (cleaned);
      validateJobOpportunity(value);
      if(value.metadata.workspaceId&&!workspaceIds.has(value.metadata.workspaceId))throw Error('backup_dangling_workspace');
    }else if(field==='jobOpportunityContexts'){
      const value=/** @type {JobRecords['jobOpportunityContexts'][number]} */ (cleaned);
      validateJobContexts([value],[requireJob(value.jobOpportunityId)]);
    }else{
      const value=/** @type {JobRecords['jobActionPlans'][number]} */ (cleaned);
      validateJobActionPlans([value],[requireJob(value.jobOpportunityId)]);
    }
    return /** @type {Entry & {id?:string;jobOpportunityId?:string}} */ (cleaned);
  }

  /** @param {(value:unknown)=>unknown} clean @param {ReadonlySet<string>} workspaceIds
   * @param {{rebuild?:boolean}} [options] */
  function sanitize(clean,workspaceIds,{rebuild=false}={}){
    const totals=counts();
    if(totals.jobOpportunities>limit||totals.jobOpportunityContexts>limit||totals.jobActionPlans>limit)
      throw Error('backup_record_limit');
    if(db.prepare('SELECT * FROM pragma_foreign_key_check LIMIT 1').get())throw Error('backup_dangling_workspace');
    for(const [,table]of groups){
      if(db.prepare('SELECT 1 FROM '+table+' WHERE length(CAST(body AS BLOB))>? LIMIT 1').get(8*1024*1024))
        throw Error('backup_size_limit');
    }
    for(const [field,table,,write]of groups){
      const batch=db.prepare('SELECT rowid position,body,seq FROM '+table+' WHERE rowid>? ORDER BY rowid LIMIT 250');
      let last=0;
      while(true){
        const rows=/** @type {(Body & {position:number})[]} */ (batch.all(last));
        if(!rows.length)break;
        for(const row of rows){
          const value=checkedRow(field,clean(JSON.parse(row.body)),workspaceIds);
          if(rebuild||JSON.stringify(value)!==row.body){
            write(value);
            const restore=/** @type {Statement<[number,string],unknown>} */ (restoreSequence.get(table));
            restore.run(row.seq,/** @type {string} */ (value.id??value.jobOpportunityId));
          }
          last=row.position;
        }
      }
    }
    db.prepare("DELETE FROM storage_metadata WHERE key NOT IN ('format','projection_version','activation')").run();
    setMetadata('activation',{ready:true,restoredFrom:'logical-sqlite-backup'});
    return totals;
  }

  return {
    /** @param {string} path */
    backupTo:path=>db.backup(path),
    /** @param {string} path */
    vacuumInto:path=>db.prepare('VACUUM INTO ?').run(path),
    archiveCounts,sanitizeArchive:db.transaction(sanitize)
  };
}
