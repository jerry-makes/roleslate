// @ts-check
import {activeCondition} from './job-query-filters.mjs';

/**
 * @import Database, {Statement} from 'better-sqlite3'
 * @import {PoolQuery} from './job-pool-query.mjs'
 * @import {Value,preparePoolFilters} from './job-query-filters.mjs'
 * @typedef {Extract<ReturnType<typeof preparePoolFilters>, {clauses:string[]}>} Filters
 * @typedef {{q:PoolQuery,stamp:number,from:string,joins:string,companyMode:boolean,metricsOnly?:boolean,
 *   anyIgnored:Statement<[],unknown>,ignoredJobs:string,listingTotal:()=>number}} AggregateRequest
 * @typedef {{n:number,companyTotal:number,companyGroupTotal?:number,discoveredToday:number,
 *   includedIgnored?:number|boolean,namedIgnored?:number|boolean,recent:number,
 *   high:number,recruiting:number,deadline:number}} Aggregate
 */

/** COUNT without GROUP BY always returns a row, even for an empty scope.
 * @param {Database} db @param {string} sql @param {...Value} values
 */
function readCount(db,sql,...values){
  const row=/** @type {{n:number}} */ (db.prepare(sql).get(...values));
  return row.n;
}

/** @param {Pick<Aggregate,'n'|'companyTotal'|'deadline'|'recent'>} counts */
export function metrics({n,companyTotal,deadline,recent}){
  return {all:n,company:companyTotal,deadline,recent};
}

// Counts for the risk controls precede their own restriction. Re-evaluate
// the live clauses after the selected dashboard card is applied.
/** @param {Database} db @param {Filters} filters @param {AggregateRequest} request */
export function createPoolCounter(db,filters,request){
  const {q,stamp,from,joins,companyMode,metricsOnly,anyIgnored,ignoredJobs,listingTotal}=request;
  const {clauses,args,add,endedJobs,openCondition,deadlineEnd,broadRegion}=filters;
  const condition=()=>clauses.length?' WHERE '+clauses.join(' AND '):'';
  const counts=metricsOnly||q.riskGroup==='all'?null:
   /** @type {{n:number,high:number}} */ (db.prepare('SELECT count(*) n,coalesce(sum(s.risk_group=\'high\'),0) high'+from+condition()).get(...args));
  if(q.riskGroup!=='all')add('s.risk_group=?',q.riskGroup);
  const localStart=Math.floor((stamp+8*3600000)/86400000)*86400000-8*3600000;
  const recentParams=[localStart,localStart+86400000,stamp-86400000,stamp];
  const listingCounts='count(*) n,coalesce(sum(j.discovered>=? AND j.discovered<?),0) discoveredToday,coalesce(sum(j.discovered>? AND j.discovered<=?),0) recent';
  const searchCounts="coalesce(sum(s.risk_group='high'),0) high,coalesce(sum(s.recruitment_status='active'),0) recruiting,coalesce(sum(s.valid_through BETWEEN ? AND ?),0) deadline";
  const checkIgnored=!metricsOnly&&(q.status.includes('all')||q.status.includes('ignored'))&&!!anyIgnored.get();
  const namedStatus=q.poolMetric==='company'&&companyMode;
  const ignoreStats=checkIgnored?",max(j.status='ignored') includedIgnored"+(namedStatus?",max(j.status='ignored' AND j.company!='') namedIgnored":''):'';
  const sparseIgnored=()=>{
   // The unrestricted fast paths use the existing status index, not a second broad scan.
   if(!checkIgnored)return {};
   const subset='SELECT 1 FROM job_listing j INDEXED BY listing_status WHERE '+["j.status='ignored'",...clauses].join(' AND ');
   return {includedIgnored:!!db.prepare(subset+' LIMIT 1').get(),...(namedStatus?{namedIgnored:!!db.prepare(subset+" AND j.company!='' LIMIT 1").get()}:{})};
  };
  const groupCount=companyMode?',count(DISTINCT s.company_key) companyGroupTotal':'';
  const wholePoolScope=()=>clauses.every(clause=>clause===activeCondition||clause===openCondition);
  // On large pools a few employers can account for many listings. Seek
  // directly to the next distinct key in search_company, with the same
  // exclusions and transaction as the ordinary count. Bound the work on
  // high-cardinality pools and fall back to the complete scan.
  const companyCount=(where='1')=>{
   if(listingTotal()>=50000){
    const n=readCount(db,`WITH RECURSIVE companies(k) AS (
     SELECT min(company_key) FROM job_search WHERE ${where}
     UNION ALL
     SELECT (SELECT min(company_key) FROM job_search WHERE company_key>companies.k AND ${where})
     FROM companies WHERE k IS NOT NULL LIMIT 4097
    ) SELECT count(k) n FROM companies`);
    if(n<=4096)return n;
   }
   return readCount(db,'SELECT count(*) n FROM (SELECT DISTINCT company_key FROM job_search WHERE '+where+')');
  };
  /** @returns {Aggregate} */
  const aggregateFor=()=>{
   // Listing and search projections have one row each per job. Scan them independently for the default scope.
   if(!clauses.length||clauses.length===1&&clauses[0]===activeCondition){
    const noIgnored=!clauses.length||!db.prepare("SELECT 1 FROM job_listing WHERE status='ignored' LIMIT 1").get();
    if(noIgnored&&!db.prepare("SELECT 1 FROM job_listing WHERE company='' LIMIT 1").get()){
     const companies=companyCount();
     const search=/** @type {Pick<Aggregate,'high'|'recruiting'|'deadline'>} */ (db.prepare("SELECT (SELECT count(*) FROM job_search WHERE risk_group='high') high,"+
      "(SELECT count(*) FROM job_search WHERE recruitment_status='active') recruiting,"+
      '(SELECT count(*) FROM job_search WHERE valid_through BETWEEN ? AND ?) deadline').get(stamp,deadlineEnd));
     const today=readCount(db,'SELECT count(*) n FROM job_listing WHERE discovered>=? AND discovered<?',localStart,localStart+86400000);
     const recent=readCount(db,'SELECT count(*) n FROM job_listing WHERE discovered>? AND discovered<=?',stamp-86400000,stamp);
     return {...search,...sparseIgnored(),n:listingTotal(),discoveredToday:today,recent,companyTotal:companies,...(companyMode?{companyGroupTotal:companies}:{})};
    }
   }
   if(wholePoolScope()){
    // These filters remove IDs, so the one-row-per-job projections do not need a full join.
    const excluded=[clauses.includes(activeCondition)&&db.prepare(ignoredJobs+' LIMIT 1').get()?ignoredJobs:null,clauses.includes(openCondition)?endedJobs:null].filter(Boolean);
    /** @param {'job_id'|'id'} column @param {string[]} [extra] */
    const except=(column,extra=[])=>[...excluded,...extra].map(sql=>column+' NOT IN ('+sql+')').join(' AND ')||'1';
    const listing=except('id'),search=except('job_id');
    const named=except('job_id',["SELECT id FROM job_listing WHERE company=''"]);
    /** @param {'job_search'|'job_listing'} table @param {string} where @param {...Value} values */
    const count=(table,where,...values)=>readCount(db,'SELECT count(*) n FROM '+table+' WHERE '+where,...values);
    // Count the sparse indexed groups directly; keep timestamps and exclusions exact.
    const n=listingTotal()-(excluded.length?readCount(db,'SELECT count(*) n FROM ('+excluded.join(' UNION ')+')'):0);
    const companyTotal=companyCount(named);
    const companyGroupTotal=companyMode?(named===search?companyTotal:companyCount(search)):undefined;
    return {n,companyTotal,...sparseIgnored(),...(companyMode?{companyGroupTotal}:{}),
     high:count('job_search',"risk_group='high' AND "+search),recruiting:count('job_search',"recruitment_status='active' AND "+search),
     deadline:count('job_search','valid_through BETWEEN ? AND ? AND '+search,stamp,deadlineEnd),
     discoveredToday:count('job_listing','discovered>=? AND discovered<? AND '+listing,localStart,localStart+86400000),
     recent:count('job_listing','discovered>? AND discovered<=? AND '+listing,stamp-86400000,stamp)};
   }
   const aggregateTable=broadRegion&&!joins&&q.company.length===0&&q.location.length===0&&q.userState==='all'?
    ' FROM job_listing j NOT INDEXED CROSS JOIN job_search s ON s.job_id=j.id':from;
   return /** @type {Aggregate} */ (db.prepare(`SELECT ${listingCounts},${searchCounts},count(DISTINCT CASE WHEN j.company!='' THEN s.company_key END) companyTotal${groupCount}${ignoreStats}`+aggregateTable+condition())
    .get(...recentParams,stamp,deadlineEnd,...args));
  };
  return {counts,condition,localStart,wholePoolScope,aggregateFor};
}
