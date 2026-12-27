// @ts-check
// All journal phases live on the caller's connection. JSON publication and
// crash detection belong to the hybrid coordinator, never to this module.
import {rebuildJobSalaryProjection} from './job-sqlite-query.mjs';
import {rowId} from './job-sqlite-workflow.mjs';

/**
 * @import Database, {Statement} from 'better-sqlite3'
 * @import {JobRecords,Body,SnapshotPorts,JournalEntry,RowJournal,JobTable} from './job-storage-protocol'
 * @import {StoredBase} from '../ui/hybrid-storage'
 */

/** @param {Database} db @param {SnapshotPorts} ports */
export function createSnapshotTransactions(db,{groups,databaseTables,metadata,setMetadata,limit}){
  /** @param {JobTable[1]} table */
  function readRows(table){
    /** @type {Statement<[],Body>} */
    const rows=db.prepare(`SELECT body,seq FROM ${table}`);
    return rows.all();
  }

  /** @param {JobRecords} next */
  function applySnapshot(next) {
    if(next.jobOpportunities.length>limit)throw new Error('job_capacity_limit');
    for(const [field,table,key,write]of groups){
      const old=readRows(table);
      const oldMap=new Map(old.map(row=>[rowId(JSON.parse(row.body),key),row]));
      const ids=new Set(next[field].map(item=>rowId(item,key)));
      for(const row of old){
        const item=JSON.parse(row.body);
        if(!ids.has(rowId(item,key)))
          db.prepare(`DELETE FROM ${table} WHERE ${key==='id'?'id':'job_id'}=?`).run(rowId(item,key));
      }
      next[field].forEach((item,i)=>{
        const previous=oldMap.get(rowId(item,key));
        if(previous?.body!==JSON.stringify(item))write(item);
        // Compare the original sequence, even if write() updated this row.
        if(previous?.seq!==i)
          db.prepare(`UPDATE ${table} SET seq=? WHERE ${key==='id'?'id':'job_id'}=?`).run(i,rowId(item,key));
      });
    }
  }

  /** @param {JobRecords} next @param {StoredBase|null} previousJson */
  function prepare(next,previousJson){
    if(metadata('transaction'))throw new Error('storage_recovery_required');
    /** @type {JournalEntry[]} */
    const undo=[];
    for(const [field,table,key]of groups){
      const desired=new Map(next[field].map((item,i)=>[rowId(item,key),{item,seq:i}]));
      const current=readRows(table);
      const seen=new Set();
      for(const row of current){
        const item=JSON.parse(row.body),target=desired.get(rowId(item,key));
        seen.add(rowId(item,key));
        if(!target||row.body!==JSON.stringify(target.item)||row.seq!==target.seq)
          undo.push({field,item,seq:row.seq});
      }
      for(const [id,target]of desired)if(!seen.has(id))undo.push({field,item:null,id,seq:target.seq});
    }
    setMetadata('transaction',{previousJson,undo});
    applySnapshot(next);
  }

  /** @param {string} path @param {StoredBase|null} previousJson */
  function prepareDatabaseCommit(path,previousJson){
    db.prepare('ATTACH DATABASE ? AS replacement').run(path);
    try{
      db.transaction(()=>{
        if(metadata('transaction'))throw Error('storage_recovery_required');
        for(const table of databaseTables)db.exec('CREATE TABLE _restore_undo_'+table+' AS SELECT * FROM '+table);
        setMetadata('transaction',{kind:'database',previousJson});
        db.exec('DELETE FROM job_opportunities');
        for(const table of databaseTables)db.exec('INSERT INTO '+table+' SELECT * FROM replacement.'+table);
        rebuildJobSalaryProjection(db);
      })();
    }finally{db.exec('DETACH DATABASE replacement');}
  }

  function dropUndoTables(){
    for(const table of databaseTables)db.exec('DROP TABLE _restore_undo_'+table);
  }
  function clearJournal(){
    db.prepare("DELETE FROM storage_metadata WHERE key='transaction'").run();
  }
  function rollback(){
    const pending=metadata('transaction');
    if(!pending)return;
    if(pending.kind==='database'){
      db.exec('DELETE FROM job_opportunities');
      for(const table of databaseTables)db.exec('INSERT INTO '+table+' SELECT * FROM _restore_undo_'+table);
      rebuildJobSalaryProjection(db);
      dropUndoTables();
    }else{
      // Row journals include both whole snapshots and scoped workflow writes.
      const {undo}=/** @type {RowJournal} */(pending);
      for(const [field,table,key,write]of groups){
        for(const entry of undo.filter(row=>row.field===field)){
          if(entry.item){
            write(entry.item);
            db.prepare(`UPDATE ${table} SET seq=? WHERE ${key==='id'?'id':'job_id'}=?`).run(entry.seq,rowId(entry.item,key));
          }else{
            db.prepare(`DELETE FROM ${table} WHERE ${key==='id'?'id':'job_id'}=?`).run(entry.id);
          }
        }
      }
    }
    clearJournal();
  }
  function finalize(){
    if(metadata('transaction')?.kind==='database')dropUndoTables();
    clearJournal();
  }
  return {
    prepareDatabaseCommit,replace:db.transaction(applySnapshot),
    prepareCommit:db.transaction(prepare),rollback:db.transaction(rollback),finalize:db.transaction(finalize)
  };
}
