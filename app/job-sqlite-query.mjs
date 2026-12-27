// @ts-check
// Indexed local projections. Substring search intentionally supports one/two Chinese characters.
import {preparePoolFilters,activeCondition} from './job-query-filters.mjs';
import {createPoolCounter,metrics} from './job-query-counts.mjs';
import {readCompanyJobs,readCompanySummaries} from './job-company-query.mjs';
import {poolMatchQueryOptions} from './pool-match-results.mjs';
import {filteredRiskCounts} from './job-risk.mjs';
import {parseJobPoolQuery,jobPoolSignals,isNewOpportunity,summarizeCompanyGroup} from './job-pool.mjs';
import {geographyOptions,sourceCategory} from './pool-facets.mjs';
import {OPPORTUNITY_STATUSES} from './job-opportunities.mjs';
import {readPageDetails} from './job-query-details.mjs';
import {createJobQuerySession} from './job-query-session.mjs';
export {
  forEachStoredJob, installJobSearchSchema, createJobListingWriter, upgradeJobSearchSchema,
  ensureJobSalaryProjection, rebuildJobSalaryProjection, createJobProjectionWriter, JOB_PROJECTION_VERSION
} from './job-sqlite-projection.mjs';

/**
 * @import Database, {Statement} from 'better-sqlite3'
 * @import {QueryOptions,Value} from './job-query-filters.mjs'
 * @import {RankOrder} from './job-company-query.mjs'
 * @typedef {{id:string}} IdRow
 * @param {Database} db
 */
export function createSQLJobPoolQuery(db){
 const {globalOptions,begin}=createJobQuerySession(db);
 const listingFrom=' FROM job_listing j',searchJoin=' JOIN job_search s ON s.job_id=j.id';
 const ignoredJobs="SELECT id FROM job_listing WHERE status='ignored'";
 const anyIgnored=db.prepare(ignoredJobs+' LIMIT 1');
 /** @param {URLSearchParams} [params] @param {QueryOptions} [options] */
 function query(params=new URLSearchParams(),options={},companyMode=false){
  const match=poolMatchQueryOptions(options.poolMatch);
  if(match.rank)options={...options,rank:match.rank};
  /** @type {number|undefined} */
  let poolTotal;
  const listingTotal=()=>poolTotal??=/** @type {{n:number}} */ (db.prepare('SELECT count(*) n FROM job_listing').get()).n;
  const q=parseJobPoolQuery(params),now=options.now??new Date(),stamp=+now,joins=(q.userState==='unfollowed'?' LEFT JOIN job_user_contexts c ON c.job_id=j.id':'')+(q.hasPlan!=='any'?' LEFT JOIN job_action_plans p ON p.job_id=j.id':'')+(q.personalFit!=='all'?' LEFT JOIN job_screen k ON k.job_id=j.id':''),from=listingFrom+searchJoin+joins,orderJoin=!options.rank&&q.sort==='recommended'&&q.personalFit==='all'?' LEFT JOIN job_screen k ON k.job_id=j.id':'';
  const settings=begin({...options,now});
  const filters=preparePoolFilters(db,{q,from,now,stamp,match,options,listingTotal});
  if(filters.directory)return filters.directory;
  const {clauses,args,add,deadlineEnd,broadRegion}=filters;
  const {counts,condition,localStart,wholePoolScope,aggregateFor}=createPoolCounter(db,filters,{
   q,stamp,from,joins,companyMode,metricsOnly:options.metricsOnly,anyIgnored,ignoredJobs,listingTotal
  });
  if(options.metricsOnly)return {poolMetrics:metrics(aggregateFor())};
  const simpleScope=wholePoolScope();
  const metricScope=q.poolMetric==='all'||options.companyJobs?null:aggregateFor();
  if(q.poolMetric==='company')add("j.company!=''");
  if(q.poolMetric==='deadline')add('s.valid_through BETWEEN ? AND ?',stamp,deadlineEnd);
  if(q.poolMetric==='recent')add('j.discovered>? AND j.discovered<=?',stamp-86400000,stamp);
  let order,groupOrder;
  /** @type {RankOrder|undefined} */
  let rankOrder;
  if(options.rank){order='pool_rank(j.id),j.seq';groupOrder='min(pool_rank(j.id))';}
  else if(q.sort==='recommended'){order='pool_score(k.body) DESC,coalesce(j.published,j.discovered) DESC,j.id';groupOrder='max(pool_score(k.body)) DESC,max(coalesce(j.published,j.discovered)) DESC';}
  else{
   const field=q.sort==='titleAZ'?'j.title_sort':q.sort==='updatedDesc'?'s.updated':q.sort.startsWith('published')?'j.published':'j.discovered';
   const asc=q.sort.endsWith('Asc')||q.sort==='titleAZ';
   order=(['j.title_sort','j.discovered'].includes(field)?'':field+' IS NULL,')+field+(asc?' ASC':' DESC')+(field==='j.discovered'?',j.id':',j.discovered DESC,j.id');
   rankOrder={field,extreme:asc?'min':'max',direction:asc?'ASC':'DESC'};
   groupOrder=rankOrder.extreme+'('+field+') '+rankOrder.direction+' NULLS LAST,max(j.discovered) DESC';
  }
  const companyData={notices:options.companyNotices??new Map(),applyLinks:options.companyApplyLinks??new Map()};
  if(options.companyJobs)return readCompanyJobs(db,{from,orderJoin,condition:condition(),args,order,q,scope:options.companyJobs,...companyData});
  const where=condition();
  const needsSearch=companyMode||order.includes('s.')||clauses.some(clause=>clause.includes('s.'));
  const pageScope=clauses.length===1&&clauses[0]===activeCondition?` WHERE j.id NOT IN (${ignoredJobs})`:where;
  const table=(needsSearch?from:listingFrom+joins)+orderJoin+pageScope;
  const summary=companyMode&&options.companySummary&&metricScope;
  let grouped=null;
  if(summary){
   const page=Math.min(q.page,Math.max(1,Math.ceil(summary.companyTotal/q.pageSize)));
   const rankTable=simpleScope&&q.poolMetric==='company'&&!options.rank&&q.sort!=='recommended'&&
    !groupOrder.includes('s.')&&listingTotal()>=10000?listingFrom+' NOT INDEXED'+pageScope:null;
   const shared={table,where:pageScope,args,order,groupOrder,pageSize:q.pageSize,
    page,stamp,localStart,...companyData,fullCounts:summary};
   grouped=readCompanySummaries(db,rankTable&&rankOrder
    ?{...shared,rankTable,rankOrder}
    :{...shared,rankTable:null,rankOrder});
  }
  const aggregate=grouped&&summary
   ?{...summary,...grouped,companyGroupTotal:summary.companyTotal,companyTotal:summary.companyTotal}
   :aggregateFor();
  const hasIgnoredJobs=!!(grouped&&summary?summary.namedIgnored:aggregate.includedIgnored);
  // The immutable round order also contains positions which have since left the live pool.
  // Only apply live-only facets to rows for which the pool still has the corresponding data.
  const snapshotPage=!companyMode&&match.ids&&options.poolMatch?.scope&&
    [...params].every(([key,value])=>['sort','page','pageSize'].includes(key)||key==='status'&&['all','active'].includes(value));
  let snapshotIds=snapshotPage?match.ids:null;
  if(snapshotIds&&q.status[0]==='active'&&anyIgnored.get()){
   /** @type {Statement<[],IdRow>} */
   const ignoredRows=db.prepare(ignoredJobs);
   const ignored=new Set(ignoredRows.all().map(row=>row.id));
   snapshotIds=snapshotIds.filter(id=>!ignored.has(id));
  }
  const total=snapshotIds?snapshotIds.length:aggregate.n,cardCounts=metricScope??aggregate;
  const liveCount=aggregate.n;
  const scopedCounts=counts??cardCounts,riskCounts=filteredRiskCounts(scopedCounts.n,scopedCounts.high);
  const poolMetrics=metrics(cardCounts);
  if(snapshotIds)poolMetrics.all=total;
  let page=Math.min(q.page,Math.max(1,Math.ceil(total/q.pageSize)));
  /** @type {IdRow[]} */
  let bodyRows;
  const {companyGroupTotal,companyTotal}=aggregate;
  if(companyMode){
   page=Math.min(q.page,Math.max(1,Math.ceil(Number(companyGroupTotal)/q.pageSize)));
   if(grouped)bodyRows=[];
   else{
    const cte='WITH ordered AS (SELECT j.id,s.company_key,row_number() OVER(ORDER BY '+order+') rn'+table+'), selected AS (SELECT company_key,min(rn) first FROM ordered GROUP BY company_key ORDER BY first LIMIT ? OFFSET ?) ';
    /** @type {Statement<Value[],IdRow>} */
    const selected=db.prepare(cte+'SELECT o.id FROM ordered o JOIN selected x ON x.company_key=o.company_key ORDER BY o.rn');
    bodyRows=selected.all(...args,q.pageSize,(page-1)*q.pageSize);
   }
  }else if(snapshotIds&&match.rank){
   const ranks=match.rank;
   const sorted=snapshotIds.slice().sort((a,b)=>Number(ranks.get(a))-Number(ranks.get(b)));
   bodyRows=sorted.slice((page-1)*q.pageSize,page*q.pageSize).map(id=>({id}));
  }else{
   /** @type {Partial<Record<typeof q.sort,string>>} */
   const indexes={publishedDesc:'listing_published_desc',publishedAsc:'listing_published_asc',discoveredDesc:'listing_discovered_desc',discoveredAsc:'listing_discovered_asc',titleAZ:'listing_title'};
   const orderedIndex=indexes[q.sort];
   const orderedPage=broadRegion&&orderedIndex&&!options.rank&&!needsSearch&&!joins&&!options.allRecords&&
    total>=listingTotal()/40&&page*q.pageSize<=total/10;
   const pageTable=orderedPage?listingFrom+' INDEXED BY '+orderedIndex+pageScope:table;
   const offset=(page-1)*q.pageSize;
   /** @type {Statement<Value[],IdRow>} */
   const ordered=db.prepare('SELECT j.id'+pageTable+' ORDER BY '+order+(options.allRecords?'':' LIMIT ? OFFSET ?'));
   bodyRows=ordered.all(...args,...(options.allRecords?[]:[q.pageSize,offset]));
   if(snapshotIds&&bodyRows.length<q.pageSize){
     /** @type {Statement<[string,number,number],IdRow>} */
     const missing=db.prepare('SELECT value id FROM json_each(?) WHERE NOT EXISTS (SELECT 1 FROM job_listing WHERE id=value) ORDER BY key LIMIT ? OFFSET ?');
     bodyRows.push(...missing.all(JSON.stringify(snapshotIds),q.pageSize-bodyRows.length,Math.max(0,offset-liveCount)));
   }
  }
  const {items,pageOrder,companyGroups,userTags,userStates,plannedIds,suspectedDuplicates,sourceNames,filterOptions,matchLevels}=
   readPageDetails(db,bodyRows,{q,options,companyMode,grouped:!!grouped,globalOptions});
  const summaryRow={recruiting:aggregate.recruiting,discoveredToday:aggregate.discoveredToday};
  const result={items,hasIgnoredJobs,...(Object.keys(matchLevels).length?{matchLevels}:{}),...(options.poolMatch?.scope?{matchScope:options.poolMatch.scope}:{}),companyTotal,sourceCategories:Object.fromEntries(items.map(item=>[item.id,sourceCategory(item)])),riskCounts,poolMetrics,summary:{...summaryRow,timeZone:'Asia/Shanghai'},...jobPoolSignals(items,settings),suspectedDuplicates,userStates,plannedIds,userTags,total,page,pageSize:q.pageSize,poolTotal:listingTotal(),newIds:pageOrder.filter(item=>item.discoveredAt!==undefined&&isNewOpportunity(item,now)).map(item=>item.id),sourceNames,filterOptions:{...geographyOptions([],q.province),statuses:[...OPPORTUNITY_STATUSES],...filterOptions}};
  if(companyMode)return {...result,totalJobs:total,total:companyGroupTotal,grouping:'company',companies:grouped?.companies??companyGroups?.map(summarizeCompanyGroup)};
  return result;
 }
 return query;
}
