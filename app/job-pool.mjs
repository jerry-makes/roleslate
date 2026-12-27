// @ts-check
import {salaryLabel} from './public/job-presentation.mjs';
/**
 * @import {ScreeningJob, ScreeningOptions} from './job-personal-screening.mjs'
 * @import {RiskInput} from './job-risk.mjs'
 * @typedef {ScreeningJob & RiskInput & {
 *   id:string, source:string, sourceType:string, sourceName?:string, company:string,
 *   location:string, status:string, discoveredAt:string, updatedAt:string, fetchedAt?:string|null,
 *   salary?:string|null, sourceDetails?:{salary?:string|null}
 * }} PoolJob
 * @typedef {Pick<import('../ui/src/career-contract.ts').JobContext,'jobOpportunityId'|'tags'|'favorite'|'inMyJobs'>} JobContext
 * @typedef {Pick<import('../ui/src/career-contract.ts').JobPlan,'jobOpportunityId'|'nextAction'|'dueDate'> & {checklist:unknown[]}} ActionPlan
 * @typedef {ScreeningOptions & {contexts?:JobContext[], plans?:ActionPlan[],
 *   rank?:ReadonlyMap<string,number>, allRecords?:boolean}} PoolOptions
 * @typedef {import('./job-pool-query.mjs').PoolQuery} PoolQuery
 */
/** @param {{id:string, salary?:string|null, sourceDetails?:{salary?:string|null,validThrough?:string|null}}} item */
export const salaryDisclosed=item=>salaryLabel(item)!=='薪资未说明';
import {titleNeedles,titleMatches} from './job-title-search.mjs';
import {geography,geographyOptions,locationMatches,sourceCategory,education,experience} from './pool-facets.mjs';
// Read-only local query. No fetching, inference, state transitions or persisted fields.
import {recruitmentEnded} from './recruitment-verification.mjs';
import { OPPORTUNITY_STATUSES,opportunityView,effectiveRecruitmentStatus } from './job-opportunities.mjs';
import { jobUserState } from './job-context.mjs';
import { hasJobActionPlan } from './job-action-plan.mjs';
import {inspectJobRisk,filteredRiskCounts} from './job-risk.mjs';
import {localPersonalScreening, poolScorer, recognizedRecruitment} from './job-personal-screening.mjs';
import {matchesPoolMetric,namedPoolCompany,summarizePoolMetrics} from './pool-update-statistics.mjs';

import {parseJobPoolQuery, poolWindow, inPeriod, timestamp} from './job-pool-query.mjs';
export {parseJobPoolQuery};

// Presentation grouping only. Preserve all four original risk states and evidence.
/** @param {ReturnType<typeof inspectJobRisk>} risk */
export const jobRiskGroup=risk=>risk?.findings?.some(row=>row.level==='signal'&&row.evidence?.kind==='text'&&row.evidence.quote?.trim())?'high':'non_high';
/** @param {RiskInput[]} items @param {{now?:Date}} [options] */
export function jobRiskCounts(items,options={}){
  const high=items.reduce((n,item)=>n+Number(jobRiskGroup(inspectJobRisk(item,options))==='high'),0);
  return filteredRiskCounts(items.length,high);
}
/** @param {(ScreeningJob & RiskInput & {id:string})[]} items @param {ScreeningOptions} [options] */
export function jobPoolSignals(items,options={}){const riskHints=Object.fromEntries(items.map(item=>[item.id,inspectJobRisk(item,options)]));return {
  riskHints,riskGroups:Object.fromEntries(items.map(item=>[item.id,jobRiskGroup(riskHints[item.id])])),
  personalScreening:Object.fromEntries(items.map(item=>[item.id,localPersonalScreening(item,options)]))
};}
/** @param {unknown} value */
export const locationCities=value=>geography(value).places.map(p=>p.city);
import {recruitmentKind,groupCompanyJobs,summarizeCompanyGroup,suspectedJobDuplicates} from './job-pool-identity.mjs';
export {recruitmentKind,groupCompanyJobs,summarizeCompanyGroup,suspectedJobDuplicates};
/** @param {{employmentType?:string, location?:string}} item */
export function employmentKinds(item){const text=item.employmentType??'',kinds=[];if(/全职|full[ -]?time/i.test(text))kinds.push('fulltime');if(/兼职|part[ -]?time/i.test(text))kinds.push('parttime');if(/实习|internship/i.test(text))kinds.push('internship');if(/劳务|合同工|contract/i.test(text))kinds.push('contract');const remote=text+' '+(item.location??'');if(/远程|remote/i.test(remote)&&!/不支持远程|非远程|no remote/i.test(remote))kinds.push('remote');if(/混合|hybrid/i.test(text))kinds.push('hybrid');return kinds.length?kinds:['unknown'];}
/** @param {{discoveredAt:string}} item */
export const isNewOpportunity=(item,now=new Date())=>Number.isFinite(Date.parse(item.discoveredAt))&&Date.parse(item.discoveredAt)<=+now&&Date.parse(item.discoveredAt)>+now-86400000;
/** @param {string} a @param {string} b */
const compareText = (a, b) => a < b ? -1 : a > b ? 1 : 0;

/** @param {PoolJob} a @param {PoolJob} b @param {(item:PoolJob)=>unknown} field @param {number} direction */
const dateCompare = (a, b, field, direction) => {
    const first = timestamp(field(a)), second = timestamp(field(b));
    if (first === null || second === null) return first === second ? 0 : first === null ? 1 : -1;
    return (first - second) * direction;
  };

/** @param {number} total @param {PoolQuery} query */
function pageNumber(total, query) {
  return Math.min(query.page, Math.max(1, Math.ceil(total / query.pageSize)));
}

/** @template T @param {T[]} rows @param {number} page @param {number} size */
function jobPage(rows, page, size) {
  return rows.slice((page - 1) * size, page * size);
}

/** @param {PoolQuery['sort']} sort @param {ReadonlyMap<string,number>} recommendations
 * @param {PoolOptions['rank']} rank @returns {(a:PoolJob,b:PoolJob)=>number} */
function jobOrder(sort, recommendations, rank) {
  return (a, b) => {
    if(rank)return (rank.get(a.id)??Infinity)-(rank.get(b.id)??Infinity);
    if(sort==='recommended')return (recommendations.get(b.id) ?? NaN) - (recommendations.get(a.id) ?? NaN)||dateCompare(a,b,item=>item.publishedAt??item.discoveredAt,-1)||compareText(a.id,b.id);
    const primary = sort === 'titleAZ' ? compareText(a.title.toLowerCase(), b.title.toLowerCase()) :
      dateCompare(a, b, sort==='updatedDesc'?item=>item.fetchedAt??item.updatedAt:sort.startsWith('published') ? item => item.publishedAt??item.sourceDetails?.publishedAt : item => item.discoveredAt,
        sort.endsWith('Asc') ? 1 : -1);
    return primary || dateCompare(a, b, item => item.discoveredAt, -1) || compareText(a.id, b.id);
  };
}

/** @template {PoolJob} T @param {T[]} rows @param {URLSearchParams} [params] @param {PoolOptions} [options] */
export function queryJobPool(rows, params = new URLSearchParams(), { now = new Date(), contexts = [], plans = [], preferences,profile,rank,allRecords=false } = {}) {
  const query = parseJobPoolQuery(params), needle = query.q.toLowerCase(), titleQuery=titleNeedles(needle);
  const published = poolWindow(query.publishedWithin, now);
  const discovered = poolWindow(query.discoveredWithin, now);
  const score = poolScorer({preferences,profile,now});
  const recommendations = new Map(query.sort === 'recommended'
    ? rows.map(item => [item.id, score(item)]) : []);
  const tags = new Map(contexts.map(item => [item.jobOpportunityId, item.tags]));
  const contextMap=new Map(contexts.map(item=>[item.jobOpportunityId,item]));
  const states=new Map(rows.map(item=>[item.id,jobUserState(item,contextMap.get(item.id))]));
  const planned = new Set(plans.filter(hasJobActionPlan).map(item=>item.jobOpportunityId));
  /** @param {string[]} values @param {string} value */
  const exact = (values, value) => !values.length || values.includes(value);
  const scoped = rows.filter(item =>
    (query.risk==='all'||(query.risk==='attention'?inspectJobRisk(item,{now}).status!=='clear':inspectJobRisk(item,{now}).status===query.risk))&&
    (query.personalFit==='all'||localPersonalScreening(item,{preferences,profile,now}).status===query.personalFit)&&
    (query.status[0] === 'all' || (query.status[0] === 'active' ? item.status !== 'ignored' : query.status.includes(item.status))) &&
    (query.recruitmentStatus==='all'||(query.recruitmentStatus==='open'?!recruitmentEnded(effectiveRecruitmentStatus(item)):
      query.recruitmentStatus==='closed'?recruitmentEnded(effectiveRecruitmentStatus(item)):effectiveRecruitmentStatus(item)===query.recruitmentStatus))&&
    (query.salaryDisclosure==='all'||salaryDisclosed(item)===(query.salaryDisclosure==='disclosed'))&&
    (query.deadlineWithin==='any'||matchesPoolMetric(item,'deadline',now))&&
    (query.userState==='all'||query.userState==='saved'&&states.get(item.id)?.favorite||query.userState==='my_jobs'&&states.get(item.id)?.inMyJobs||query.userState==='unfollowed'&&states.get(item.id)?.status==='unfollowed')&&
    exact(query.location, item.location) && exact(query.company, item.company) &&
    locationMatches(item,query.province,query.city)&&(!query.sourceCategory||sourceCategory(item)===query.sourceCategory)&&(!query.education||education(item.education)===query.education)&&(!query.experience||experience(item.experience)===query.experience)&&
    (query.recruitmentType==='all'||recruitmentKind(item)===query.recruitmentType)&&(query.employmentType==='all'||employmentKinds(item).includes(query.employmentType))&&
    (query.newOnly!=='yes'||isNewOpportunity(item,now))&&
    (query.hasPlan==='any'||planned.has(item.id)===(query.hasPlan==='yes')) &&
    (!query.source.length || query.source.includes(item.source) || query.source.includes(item.sourceType)) &&
    (!query.tag.length || (tags.get(item.id) ?? []).some(tag => query.tag.some(value => value.toLowerCase() === tag.toLowerCase()))) &&
    inPeriod(item.publishedAt??item.sourceDetails?.publishedAt, published) && inPeriod(item.discoveredAt, discovered) &&
    (!needle || titleMatches(item,titleQuery) || [item.company, item.location, ...(tags.get(item.id) ?? [])].some(value => (value ?? '').toLowerCase().includes(needle))));
  const groups=new Map(scoped.map(item=>[item.id,jobRiskGroup(inspectJobRisk(item,{now}))]));
  const high=[...groups.values()].filter(group=>group==='high').length;
  const riskCounts=filteredRiskCounts(scoped.length,high);
  const metricScope=scoped.filter(item=>query.riskGroup==='all'||groups.get(item.id)===query.riskGroup);
  const poolMetrics=summarizePoolMetrics(metricScope,now);
  const filtered=query.poolMetric==='all'?metricScope:metricScope.filter(item=>matchesPoolMetric(item,query.poolMetric,now));
  filtered.sort(jobOrder(query.sort,recommendations,rank));
  const total = filtered.length, page = pageNumber(total,query);
  /** @param {'location'|'company'|'source'|'sourceType'} key */
  const distinct = key => [...new Set(rows.map(item => item[key]).filter(Boolean))].sort(compareText);
  /** @type {Map<string,string>} */
  const tagOptions = new Map();
  for (const values of tags.values()) for (const tag of values) if (!tagOptions.has(tag.toLowerCase())) tagOptions.set(tag.toLowerCase(), tag);
  /** @type {T[]} */
  const items = (allRecords?filtered:jobPage(filtered,page,query.pageSize)).map(opportunityView);
  const localStart=Math.floor((+now+8*3600000)/86400000)*86400000-8*3600000;
  return { items,hasIgnoredJobs:filtered.some(item=>item.status==='ignored'),companyTotal:new Set(filtered.map(namedPoolCompany).filter(Boolean)).size,sourceCategories:Object.fromEntries(items.map(item=>[item.id,sourceCategory(item)])),riskCounts,poolMetrics,summary:{recruiting:filtered.filter(item=>effectiveRecruitmentStatus(item)==='active').length,discoveredToday:filtered.filter(item=>{const value=timestamp(item.discoveredAt) ?? 0;return value>=localStart&&value<localStart+86400000;}).length,timeZone:'Asia/Shanghai'},...jobPoolSignals(items,{preferences,profile,now}),suspectedDuplicates:suspectedJobDuplicates(rows,items),userStates:Object.fromEntries(items.map(item=>[item.id,states.get(item.id)])), plannedIds:items.filter(item=>planned.has(item.id)).map(item=>item.id), userTags: Object.fromEntries(items.map(item => [item.id, tags.get(item.id) ?? []])), total, page, pageSize: query.pageSize,
    poolTotal: rows.length,newIds:items.filter(item=>isNewOpportunity(item,now)).map(item=>item.id),sourceNames:Object.fromEntries(rows.map(item=>[item.source,item.sourceName??item.source])), filterOptions: { ...geographyOptions(rows,query.province),statuses: [...OPPORTUNITY_STATUSES], companies: distinct('company'), locations: distinct('location'),
      tags: [...tagOptions.values()].sort(compareText), sources: [...new Set([...distinct('source'), ...distinct('sourceType')])].sort(compareText) } };
}

/** @param {PoolJob[]} rows @param {URLSearchParams} [params] @param {PoolOptions} [options] */
export function queryCompanyPool(rows,params=new URLSearchParams(),options={}){
 const result=queryJobPool(rows,params,{...options,allRecords:true}),query=parseJobPoolQuery(params),all=groupCompanyJobs(result.items),total=all.length,page=pageNumber(total,query),selected=jobPage(all,page,query.pageSize);
 return {...result,totalJobs:result.total,total,page,grouping:'company',companies:selected.map(summarizeCompanyGroup),items:selected.flatMap(g=>g.jobs)};
}
