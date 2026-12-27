// @ts-check
import {opportunityView} from './job-opportunities.mjs';
import {archivedJob} from './pool-match-results.mjs';
import {groupCompanyJobs,duplicateLookupKey} from './job-pool-identity.mjs';
import {jobUserState} from './job-context.mjs';

/**
 * @import Database, {Statement} from 'better-sqlite3'
 * @import {PoolJob,JobContext} from './job-pool.mjs'
 * @import {DuplicateHint} from './job-pool-identity.mjs'
 * @import {QueryOptions} from './job-query-filters.mjs'
 * @import {PoolQuery} from './job-pool-query.mjs'
 * @import {FilterOptions} from './job-query-session.mjs'
 * @typedef {{q:PoolQuery,options:QueryOptions,companyMode:boolean,grouped:boolean,globalOptions:()=>FilterOptions}} PageOptions
 * @typedef {ReturnType<typeof archivedJob> & {source?:undefined,discoveredAt?:undefined}} Archived
 * @typedef {PoolJob|Archived} PageJob
 */

/** @param {Database} db @param {PageJob[]} items @param {PageJob[]} pageOrder @param {boolean} companyMode */
function readFollowUp(db,items,pageOrder,companyMode){
  /** @type {Statement<[string],{body:string}>} */
  const context=db.prepare('SELECT body FROM job_user_contexts WHERE job_id=?');
  /** @type {Statement<[string],{has_plan:number}>} */
  const plan=db.prepare('SELECT has_plan FROM job_action_plans WHERE job_id=?');
  /** @type {Record<string,string[]>} */
  const userTags={};
  /** @type {Record<string,ReturnType<typeof jobUserState>>} */
  const userStates={};
  /** @type {string[]} */
  const plannedIds=[];
  for(const item of items){
    const row=context.get(item.id);
    /** @type {JobContext|null} */
    const value=row?JSON.parse(row.body):null;
    userTags[item.id]=value?.tags??[];
    userStates[item.id]=jobUserState(item,value);
    if(plan.get(item.id)?.has_plan)plannedIds.push(item.id);
  }
  if(companyMode&&plannedIds.length>1){
    const positions=new Map(pageOrder.map((item,i)=>[item.id,i]));
    plannedIds.sort((a,b)=>Number(positions.get(a))-Number(positions.get(b)));
  }
  return {userTags,userStates,plannedIds};
}

/** @param {Database} db @param {PageJob[]} items */
function readDuplicates(db,items){
  /** @type {Record<string,DuplicateHint[]>} */
  const suspectedDuplicates={};
  /** @type {Statement<[string,string|undefined,string],{id:string,source:string,source_name:string,publishedAt:string|null}>} */
  const dupes=db.prepare('SELECT j.id,j.source,s.source_name,j.published_text publishedAt FROM job_search s JOIN job_listing j ON j.id=s.job_id WHERE s.duplicate_key=? AND j.source!=? AND j.id!=? ORDER BY j.seq');
  for(const item of items){
    if(!item.company||!item.title||!item.location)continue;
    const key=duplicateLookupKey([item.company,item.title,item.location]);
    const matches=dupes.all(key,item.source,item.id).map(r=>({
      id:r.id,sourceName:r.source_name,publishedAt:r.publishedAt??null
    }));
    if(matches.length)suspectedDuplicates[item.id]=matches;
  }
  return suspectedDuplicates;
}

/** @param {Database} db @param {{id:string}[]} bodyRows @param {PageOptions} request */
export function readPageDetails(db,bodyRows,{q,options,companyMode,grouped,globalOptions}){
  /** @type {Statement<[string],{body:string}>} */
  const getBody=db.prepare('SELECT body FROM job_opportunities WHERE id=?');
  /** @type {PageJob[]} */
  const pageOrder=bodyRows.map(({id})=>{
    const found=getBody.get(id);
    // Missing IDs are supplied by an immutable matching round.
    return found?opportunityView(JSON.parse(found.body)):archivedJob(/** @type {NonNullable<QueryOptions['poolMatch']>} */ (options.poolMatch),id);
  });
  const companyGroups=companyMode&&!grouped?groupCompanyJobs(pageOrder):null;
  const items=companyGroups?companyGroups.flatMap(group=>group.jobs):pageOrder;
  const followUp=readFollowUp(db,items,pageOrder,companyMode);
  const suspectedDuplicates=readDuplicates(db,items);
  const {sourceNames,...filterOptions}=options.compactFacets?compactFacets(db,q):globalOptions();
  const grades=options.poolMatch?.grades;
  const matchLevels=Object.fromEntries(items.filter(item=>grades?.has(item.id)).map(item=>[item.id,grades?.get(item.id)]));
  return {items,pageOrder,companyGroups,...followUp,suspectedDuplicates,sourceNames,filterOptions,matchLevels};
}

// The main pool hides the raw selectors. Other consumers still receive all facets.
/** @param {Database} db @param {PoolQuery} q */
function compactFacets(db,q){
  /** @type {Statement<[string],{source_name:string}>|null} */
  const sources=q.source.length?db.prepare('SELECT s.source_name FROM job_listing j JOIN job_search s ON s.job_id=j.id WHERE j.source=? ORDER BY j.seq DESC LIMIT 1'):null;
  return {
    sourceNames:Object.fromEntries(q.source.map(source=>[source,sources?.get(source)?.source_name]).filter(([,name])=>name)),
    companies:q.company,locations:q.location,tags:q.tag,sources:q.source
  };
}
