// @ts-check
// A workflow edits a subset of the job pool. Rows outside that subset are
// not deletions. Compare exact stored JSON before preparing the undo journal.
/**
 * @import Database, {Statement} from 'better-sqlite3'
 * @import {JobRecords,WorkflowChange,WorkflowPorts,JobTable,Body,Undo} from './job-storage-protocol'
 * @import {WorkflowVersions,StoredBase,JobField} from '../ui/hybrid-storage'
 * @typedef {JobRecords[JobField][number]} Row
 */


// Only call this at the boundary of a validated archive or local profile.
// The three table collections never belong to the JSON-only base.
export const JOB_FIELDS=Object.freeze(/** @type {const} */ (['jobOpportunities','jobOpportunityContexts','jobActionPlans']));
/** @param {Partial<Record<JobField,readonly unknown[]>>} value */
export const storedJobRecords=value=>/** @type {JobRecords} */(
  Object.fromEntries(JOB_FIELDS.map(field=>[field,value[field]??[]])));

/** Primary key columns are paired with their tables by the repository.
 * @param {Row} item @param {JobTable[2]} key */
export function rowId(item,key) {
  return /** @type {Row & Record<typeof key,string>} */(item)[key];
}

/** @param {Database} db @param {WorkflowPorts} ports */
export function createJobWorkflow(db,{metadata,setMetadata,sequence,all,groups}) {
  /** @param {string[]} [extraIds] @param {{withBaseline?:boolean}} [options] */
  function workflowSnapshot(extraIds=[],{withBaseline=true}={}) {
    /** @type {Statement<[],{id:string}>} */
    const tracked=db.prepare("SELECT id FROM job_listing WHERE status IN ('saved','converted') UNION SELECT job_id id FROM job_user_contexts UNION SELECT job_id id FROM job_action_plans");
    const ids=new Set(tracked.all().map(r=>r.id));
    for(const id of extraIds)ids.add(id);

    /** @type {JobRecords['jobOpportunities']} */
    const jobs=[];
    /** @type {Statement<[string],{body:string}>} */
    const select=db.prepare('SELECT body FROM job_opportunities WHERE id=?');
    for(const id of ids){
      const row=select.get(id);
      if(row)jobs.push(JSON.parse(row.body));
    }
    const value={jobOpportunities:jobs,jobOpportunityContexts:all('job_user_contexts'),jobActionPlans:all('job_action_plans')};
    if(!withBaseline)return {value};
    const baseline=/** @type {WorkflowVersions} */(Object.fromEntries(groups.map(([field,,key])=>[
      field,Object.fromEntries(value[field].map(item=>[rowId(item,key),JSON.stringify(item)]))
    ])));
    return {value,baseline};
  }

  /** @param {JobRecords} next @param {WorkflowVersions} baseline @param {StoredBase|null} previousJson */
  function prepare(next,baseline,previousJson) {
    if(metadata('transaction'))throw Error('storage_recovery_required');
    /** @type {Undo[]} */
    const undo=[];
    /** @type {WorkflowChange[]} */
    const changes=[];
    for(const [field,table,key,write]of groups){
      const desired=new Map(next[field].map(item=>[rowId(item,key),item]));
      if(Object.keys(baseline[field]).some(id=>!desired.has(id)))throw Error('invalid_partial_commit');
      for(const [id,item]of desired){
        const body=JSON.stringify(item),before=baseline[field][id];
        if(body===before)continue;
        /** @type {Statement<[string],Body>} */
        const read=db.prepare('SELECT body,seq FROM '+table+' WHERE '+(key==='id'?'id':'job_id')+'=?');
        const current=read.get(id);
        if((current?.body??undefined)!==before)throw Error('storage_revision_conflict');
        undo.push({field,item:current?JSON.parse(current.body):null,id,seq:current?.seq??sequence(table)});
        changes.push({item,write,table,key,seq:current?.seq});
      }
    }
    if(!changes.length)return false;
    setMetadata('transaction',{previousJson,undo});
    for(const row of changes){
      row.write(row.item);
      if(row.seq!==undefined)
        db.prepare('UPDATE '+row.table+' SET seq=? WHERE '+(row.key==='id'?'id':'job_id')+'=?').run(row.seq,rowId(row.item,row.key));
    }
    return true;
  }

  return {workflowSnapshot,prepareWorkflowCommit:db.transaction(prepare)};
}
