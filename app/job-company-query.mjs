// @ts-check
// Internal statements consume the same bindings and ranking fragments as the main job query.
import {titleIndexPending} from './job-title-index.mjs';
import {titleNeedles,shortTitleQuery} from './job-title-search.mjs';
import {
  COMPANY_PREVIEW_LIMIT,COMPANY_JOBS_PAGE_SIZE,companyJob,projectCompanyPage,companyNoticeKey
} from './job-company-view.mjs';

/**
 * @import Database, {Statement} from 'better-sqlite3'
 * @import {CompanyAggregate, CompanyPreview} from '../ui/src/company-contract.ts'
 * @import {NoticeIndex, ApplicationLinks} from './job-company-view.mjs'
 * @typedef {string|number|null} Value
 * @typedef {{args:Value[],notices:NoticeIndex,applyLinks:ApplicationLinks,order:string}} SearchContext
 * @typedef {Pick<CompanyAggregate,'n'|'recruiting'|'discoveredToday'>} Counts
 * @typedef {{field:string,extreme:'max'|'min',direction:'ASC'|'DESC'}} RankOrder
 * @typedef {{rankTable:string,rankOrder:RankOrder,fullCounts:Counts} |
 *           {rankTable:null,rankOrder?:RankOrder,fullCounts:Counts|null}} Plan
 * @typedef {SearchContext & Plan & {table:string,where:string,groupOrder:string,pageSize:number,page:number,
 *            stamp:number,localStart:number}} SummaryQuery
 * @typedef {SearchContext & {from:string,orderJoin:string,condition:string,q:{page:number},
 *            scope:{key:string,notice?:string,keyword?:string}}} GroupQuery
 * @typedef {{id:string,title:string,url:string,count:number}} Announcement
 */

function emptyPage() {
  return {companies:[],n:0,recruiting:0,discoveredToday:0};
}

/** @param {Database} db @param {SummaryQuery} query */
export function readCompanySummaries(db,query){
 const {table,where,args,order,groupOrder,pageSize,page,stamp,localStart,notices,applyLinks,rankTable,rankOrder,fullCounts}=query;
 /** @type {CompanyAggregate[]} */
 let groups;
 if(rankTable){
  // Rank all companies from the narrow listing projection. Read search details only for the visible companies.
  const {field,extreme,direction}=rankOrder;
  // Normalize each distinct employer name, not each vacancy. Combine aliases after aggregating the raw names.
  const blank=!!db.prepare("WITH names AS MATERIALIZED (SELECT DISTINCT company FROM job_listing WHERE company!='') SELECT 1 FROM names WHERE pool_company_key(company,'')='unknown:' LIMIT 1").get();
  const ranking=blank?'SELECT pool_company_key(j.company,j.id) key'+rankTable+' GROUP BY key ORDER BY '+groupOrder+',key':
   'WITH companies AS (SELECT j.company name,'+extreme+'('+field+') score,max(j.discovered) latest'+rankTable+' GROUP BY j.company) '+
   "SELECT pool_company_key(name,'') key FROM companies GROUP BY key ORDER BY "+extreme+'(score) '+direction+' NULLS LAST,max(latest) DESC,key';
  /** @type {Statement<Value[],{key:string}>} */
  const rankingQuery=db.prepare(ranking+' LIMIT ? OFFSET ?');
  const ranked=rankingQuery.all(...args,pageSize,(page-1)*pageSize);
  if(!ranked.length)return emptyPage();
  const keys=ranked.map(row=>row.key);
  /** @type {Statement<Value[],Omit<CompanyAggregate,keyof Counts>>} */
  const companyQuery=db.prepare('SELECT s.company_key key,min(j.company) name,count(*) count,group_concat(DISTINCT s.recruitment) kinds,'+
   'max(s.updated) updated,min(CASE WHEN s.valid_through>=? THEN s.valid_through END) deadline,max(j.published) published'+
   table+' AND s.company_key IN ('+keys.map(()=>'?').join(',')+') GROUP BY s.company_key');
  const values=companyQuery.all(stamp,...args,...keys);
  const byKey=new Map(values.map(row=>[row.key,row]));
  groups=keys.map(key=>({.../** @type {Omit<CompanyAggregate,keyof Counts>} */ (byKey.get(key)),n:fullCounts.n,recruiting:fullCounts.recruiting,discoveredToday:fullCounts.discoveredToday}));
 }else{
  /** @type {Statement<Value[],CompanyAggregate>} */
  const aggregated=db.prepare('SELECT s.company_key key,min(j.company) name,count(*) count,'+
  'group_concat(DISTINCT s.recruitment) kinds,max(s.updated) updated,'+
  'min(CASE WHEN s.valid_through >= ? THEN s.valid_through END) deadline,max(j.published) published,'+
  "sum(count(*)) OVER() n,sum(sum(s.recruitment_status='active')) OVER() recruiting,"+
  'sum(sum(j.discovered>=? AND j.discovered<?)) OVER() discoveredToday'+
  table+' GROUP BY s.company_key ORDER BY '+groupOrder+',s.company_key LIMIT ? OFFSET ?');
  groups=aggregated.all(stamp,localStart,localStart+86400000,...args,pageSize,(page-1)*pageSize);
 }
 if(!groups.length)return emptyPage();
 const keys=groups.map(group=>group.key);
 const sampleScope=table+(where?' AND ':' WHERE ')+'s.company_key IN ('+keys.map(()=>'?').join(',')+')';
 /** @type {Statement<Value[],CompanyPreview>} */
 const sample=db.prepare('WITH picked AS MATERIALIZED (SELECT j.id,s.company_key key,j.location,j.source,j.status,'+
  'row_number() OVER (PARTITION BY s.company_key ORDER BY '+order+') slot'+sampleScope+
  '),regions AS (SELECT key,company_provinces(location) provinces FROM picked GROUP BY key) '+
  "SELECT p.*,o.canonical,json_extract(o.body,'$.title') title,json_extract(o.body,'$.sourceUrl') sourceUrl,"+
  "json_extract(o.body,'$.metadata.workspaceId') workspaceId,r.provinces,"+
  "coalesce(json_extract(fc.body,'$.favorite'),p.status='saved') favorite "+
  'FROM picked p JOIN regions r ON r.key=p.key JOIN job_opportunities o ON o.id=p.id LEFT JOIN job_user_contexts fc ON fc.job_id=p.id '+
  'WHERE p.slot<=? ORDER BY p.key,p.slot');
 const previews=sample.all(...args,...keys,COMPANY_PREVIEW_LIMIT);
 return projectCompanyPage(groups,previews,notices,applyLinks);
}

/** @param {Database} db @param {string[]} needles */
export function matchingTitleIds(db,needles){
 if(!titleIndexPending(db)&&needles.length===1&&shortTitleQuery(needles[0]))return {sql:'SELECT job_id FROM pool_title_keys WHERE instr(terms,?)>0 AND pool_short_title_match(title,?)',args:[needles[0],needles[0]]};
 const sql='SELECT job_id FROM pool_title_keys WHERE '+needles.map(()=>'instr(terms,?)>0').join(' OR ');
 if(!titleIndexPending(db))return {sql,args:needles};
 // During backfill literal titles remain searchable across every page and scope.
 return {sql:'SELECT id FROM job_listing WHERE instr(pool_compact_title(title_lower),?)>0',args:[needles[0]]};
}
/** @param {Database} db @param {GroupQuery} query */
export function readCompanyJobs(db,query){
 const {from,orderJoin,condition,args,order,q,scope,notices,applyLinks}=query;
 const where=condition+' AND s.company_key=?',withBodies=from+' JOIN job_opportunities o ON o.id=j.id';
 const values=[...args,scope.key];
 const table=withBodies+where;
 /** @type {Announcement[]} */
 const groups=[];
 if(notices.size){
  /** @type {Statement<Value[],{source:string,canonical:string,count:number}>} */
  const announcements=db.prepare('SELECT j.source,o.canonical,count(*) count'+table+' AND o.canonical IS NOT NULL GROUP BY j.source,o.canonical');
  for(const row of announcements.iterate(...values)){
   const notice=notices.get(companyNoticeKey(row.source,row.canonical));
   if(notice)groups.push({id:notice.id,title:notice.title,url:notice.url,count:row.count});
  }
 }
 let filtered=where;
 if(scope.notice){
  const notice=notices.get(scope.notice);
  if(!notice||!groups.some(group=>group.id===scope.notice))return {unavailableAnnouncement:true};
  filtered+=' AND j.source=? AND o.canonical=?';
  values.push(notice.source,notice.canonical);
 }
 if(scope.keyword){
  const needle=scope.keyword.toLowerCase(),titles=matchingTitleIds(db,titleNeedles(needle));
  filtered+=` AND (j.id IN (${titles.sql}) OR instr(j.location_lower,?)>0
   OR instr(CASE s.recruitment WHEN 'campus' THEN '校招' WHEN 'social' THEN '社招' WHEN 'internship' THEN '实习' ELSE '' END,?)>0
   OR instr(lower(json_extract(o.body,'$.education')),?)>0 OR instr(lower(json_extract(o.body,'$.experience')),?)>0
   OR EXISTS(SELECT 1 FROM job_places g WHERE g.job_id=j.id AND instr(g.province,?)>0))`;
  values.push(...titles.args,needle,needle,needle,needle,needle);
 }
 const total=(/** @type {{count:number}} */ (db.prepare('SELECT count(*) count'+withBodies+filtered).get(...values))).count;
 const page=Math.min(q.page,Math.max(1,Math.ceil(total/COMPANY_JOBS_PAGE_SIZE)));
 /** @type {Statement<Value[],{body:string,favorite:number|null}>} */
 const details=db.prepare("SELECT o.body,coalesce(json_extract(fc.body,'$.favorite'),j.status='saved') favorite"+withBodies+
  ' LEFT JOIN job_user_contexts fc ON fc.job_id=j.id'+orderJoin+filtered+' ORDER BY '+order+' LIMIT ? OFFSET ?');
 const jobs=details.all(...values,COMPANY_JOBS_PAGE_SIZE,(page-1)*COMPANY_JOBS_PAGE_SIZE).map(row=>companyJob(JSON.parse(row.body),notices,applyLinks,row.favorite));
 return {jobs,total,page,pageSize:COMPANY_JOBS_PAGE_SIZE,announcements:groups};
}
