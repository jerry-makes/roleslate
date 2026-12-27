// @ts-check
import {poolWindow} from './job-pool-query.mjs';
import {matchingTitleIds} from './job-company-query.mjs';
import {titleNeedles} from './job-title-search.mjs';
import {POOL_DEADLINE_DAYS} from './pool-update-statistics.mjs';
import {canonicalProvince,canonicalCity} from './geography-catalog.mjs';

/**
 * @import Database, {Statement} from 'better-sqlite3'
 * @import {PoolQuery} from './job-pool-query.mjs'
 * @import {PoolOptions} from './job-pool.mjs'
 * @import {NoticeIndex, ApplicationLinks} from './job-company-view.mjs'
 * @typedef {import('./job-company-query.mjs').Value} Value
 * @typedef {PoolOptions & {
 *   poolMatch?:Parameters<typeof import('./pool-match-results.mjs').poolMatchQueryOptions>[0],
 *   companyJobs?:import('./job-company-query.mjs').GroupQuery['scope'],
 *   companyNotices?:NoticeIndex,companyApplyLinks?:ApplicationLinks,
 *   matchOnly?:boolean,companyDirectory?:boolean,metricsOnly?:boolean,companySummary?:boolean,
 *   compactFacets?:boolean,assistantLookup?:{company?:string,reference?:string,words:string[]}
 * }} QueryOptions
 * @typedef {{q:PoolQuery, from:string, now:Date, stamp:number, options:QueryOptions,
 *   match:ReturnType<typeof import('./pool-match-results.mjs').poolMatchQueryOptions>,
 *   listingTotal:()=>number}} FilterRequest
 */

export const activeCondition="j.status!='ignored'";

// Preserve binding order. Directory queries intentionally stop after the user-state filters.
/** @param {Database} db @param {FilterRequest} request */
export function preparePoolFilters(db,{q,from,now,stamp,match,options,listingTotal}){
  let broadRegion=false,regionClauseCount=0;
  /** @type {string[]} */
  const clauses=[];
  /** @type {Value[]} */
  const args=[];
  /** @param {string} sql @param {...Value} values */
  function add(sql,...values){
   clauses.push(sql);
   args.push(...values);
  }
  /** @param {string} column @param {readonly string[]} values */
  function inValues(column,values){
   if(values.length)add(column+' IN ('+values.map(()=>'?').join(',')+')',...values);
  }
  if(match.ids&&(!match.excluded||match.ids.length))add('j.id '+(match.excluded?'NOT IN':'IN')+' (SELECT value FROM json_each(?))',JSON.stringify(match.ids));
  if(options.matchOnly)add('pool_rank(j.id)<1e30');
  const risk=`CASE WHEN s.risk_base IN ('signals','insufficient') THEN s.risk_base WHEN s.risk_base='verify' OR j.published>${stamp} OR j.published<${stamp-90*86400000} OR s.valid_through<${stamp} OR s.recruitment_status IN ('expired','closed') THEN 'verify' ELSE 'clear' END`;
  if(q.risk!=='all')add(q.risk==='attention'?`(${risk})!='clear'`:`(${risk})=?`,...(q.risk==='attention'?[]:[q.risk]));
  if(q.personalFit!=='all')add('pool_personal(k.body)=?',q.personalFit);
  if(q.status[0]==='active')add(activeCondition);else if(q.status[0]!=='all')inValues('j.status',q.status);
  const endedJobs="SELECT job_id FROM job_search WHERE recruitment_status IN ('closed','expired')";
  const openCondition='j.id NOT IN ('+endedJobs+')';
  if(q.recruitmentStatus==='closed')add('j.id IN ('+endedJobs+')');
  else if(q.recruitmentStatus==='open'){
   // Keep the usual indexed fast path until there is an ended job to hide.
   if(db.prepare(endedJobs+' LIMIT 1').get())add(openCondition);
  }else if(q.recruitmentStatus!=='all')add('s.recruitment_status=?',q.recruitmentStatus);
  const deadlineEnd=stamp+POOL_DEADLINE_DAYS*86400000;
  if(q.deadlineWithin!=='any')add('s.valid_through BETWEEN ? AND ?',stamp,deadlineEnd);
  if(q.userState==='saved'||q.userState==='my_jobs'){
   // Personal collections are usually much smaller than the pool. Explicit false overrides legacy status.
   const [field,status]=q.userState==='saved'?['favorite','saved']:['inMyJobs','converted'];
   add(`j.id IN (SELECT job_id FROM job_user_contexts WHERE json_extract(body,'$.${field}')=1
     UNION ALL SELECT legacy.id FROM job_listing legacy LEFT JOIN job_user_contexts c ON c.job_id=legacy.id
     WHERE legacy.status=? AND json_extract(c.body,'$.${field}') IS NULL)`,status);
  }else if(q.userState==='unfollowed'){
   add("NOT coalesce(json_extract(c.body,'$.favorite'),j.status='saved') AND NOT coalesce(json_extract(c.body,'$.inMyJobs'),j.status='converted')");
  }
  if(options.companyDirectory){
   add("j.company!=''");
   if(q.q)add('instr(j.company_lower,?)>0',q.q.toLowerCase());
   /** @type {Statement<Value[],{name:string}>} */
   const directory=db.prepare('SELECT min(j.company) name'+from+' WHERE '+clauses.join(' AND ')+
    ' GROUP BY s.company_key ORDER BY count(*) DESC,s.company_key LIMIT ? OFFSET ?');
   const rows=directory.all(...args,q.pageSize+1,(q.page-1)*q.pageSize);
   return {directory:{names:rows.slice(0,q.pageSize).map(row=>row.name),hasMore:rows.length>q.pageSize}};
  }
  if(q.salaryDisclosure!=='all')add('j.id '+(q.salaryDisclosure==='disclosed'?'IN':'NOT IN')+' (SELECT job_id FROM job_salary_disclosed)');
  inValues('j.location',q.location);inValues('j.company',q.company);
  if(q.province||q.city){
   const province=canonicalProvince(q.province),city=canonicalCity(q.city,province),parts=[],values=[];
   if(province){parts.push('g.province=?');values.push(province);}
   if(city){parts.push('g.city=?');values.push(city);}else if(province)parts.push("g.city=''");
   if(parts.length){
    const place=parts.join(' AND ');
     if(!options.companyJobs&&q.poolMetric==='all'&&q.riskGroup==='all'&&(!clauses.length||clauses.length===1&&clauses[0]===activeCondition)&&listingTotal()>=10000){
      /** @type {Statement<string[],{n:number}>} */
      const placeCount=db.prepare('SELECT count(*) n FROM job_places g WHERE '+place);
      const regional=/** @type {{n:number}} */ (placeCount.get(...values)).n;
      broadRegion=regional>=listingTotal()/20;
     }
    add(options.companyJobs?'(s.national=1 OR EXISTS(SELECT 1 FROM job_places g WHERE g.job_id=j.id AND '+place+'))':
     '(j.id IN (SELECT g.job_id FROM job_places g WHERE '+place+' UNION ALL SELECT job_id FROM job_search WHERE national=1))',...values);
     regionClauseCount=clauses.length;
   }
  }
  for(const [value,column]of [[q.sourceCategory,'s.category'],[q.education,'s.education'],[q.experience,'s.experience']])if(value)add(column+'=?',value);
  if(q.recruitmentType!=='all')add('s.recruitment=?',q.recruitmentType);
  if(q.employmentType!=='all')add('instr(s.employment,?)>0',JSON.stringify(q.employmentType));
  if(q.newOnly==='yes')add('j.discovered>? AND j.discovered<=?',stamp-86400000,stamp);
  if(q.hasPlan!=='any')add('coalesce(p.has_plan,0)=?',q.hasPlan==='yes'?1:0);
  if(q.source.length)add('(j.source IN ('+q.source.map(()=>'?').join(',')+') OR j.source_type IN ('+q.source.map(()=>'?').join(',')+'))',...q.source,...q.source);
  if(q.tag.length)add('EXISTS(SELECT 1 FROM job_tags t WHERE t.job_id=j.id AND t.label_lower IN ('+q.tag.map(()=>'?').join(',')+'))',...q.tag.map(s=>s.toLowerCase()));
  /** @param {'j.published'|'j.discovered'} column @param {PoolQuery['publishedWithin']} value */
  const period=(column,value)=>{
   const window=poolWindow(value,now);
   if(window.kind==='any')return;
   if(window.kind==='unknown')return add(column+' IS NULL');
   if(window.kind==='older')return add(column+'<?',window.end);
   add(column+'>=? AND '+column+(window.inclusive?'<=?':'<?'),window.start,window.end);
  };
  period('j.published',q.publishedWithin);period('j.discovered',q.discoveredWithin);
  // Assistant searches can identify a requisition independently of a company's listing order.
  if(options.assistantLookup){
   const {company,reference,words}=options.assistantLookup;
   if(company)add('instr(j.company_lower,?)>0',company);
   if(reference){
    add("j.id IN (SELECT id FROM job_opportunities WHERE lower(id)=? OR lower(external_id)=? UNION ALL SELECT id FROM job_listing WHERE instr(title_lower,?)>0 AND pool_title_reference(title_lower,?))",reference,reference,reference,reference);
   }
   for(const word of words){
    const titles=matchingTitleIds(db,titleNeedles(word));
    add('(j.id IN ('+titles.sql+') OR instr(j.company_lower,?)>0 OR instr(j.location_lower,?)>0 OR j.id IN (SELECT job_id FROM job_tags WHERE instr(label_lower,?)>0))',...titles.args,word,word,word);
   }
  }
  if(q.q){
   const needle=q.q.toLowerCase(),titles=matchingTitleIds(db,titleNeedles(needle));
   add('j.id IN ('+titles.sql+
    ' UNION ALL SELECT id FROM job_listing WHERE instr(company_lower,?)>0 OR instr(location_lower,?)>0'+
    ' UNION ALL SELECT job_id FROM job_tags WHERE instr(label_lower,?)>0)',...titles.args,needle,needle,needle);
  }
  broadRegion=broadRegion&&clauses.length===regionClauseCount+Number(!!q.q);
  return {clauses,args,add,endedJobs,openCondition,deadlineEnd,broadRegion};
}
