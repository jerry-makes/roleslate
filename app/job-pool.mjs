import {salaryLabel} from './public/job-presentation.mjs';
export const salaryDisclosed=item=>salaryLabel(item)!=='薪资未说明';
import {titleNeedles,titleMatches} from './job-title-search.mjs';
import {geography,geographyOptions,locationMatches,sourceCategory,education,experience} from './pool-facets.mjs';
// Read-only local query. No fetching, inference, state transitions or persisted fields.
import {recruitmentEnded} from './recruitment-verification.mjs';
import { OPPORTUNITY_STATUSES,RECRUITMENT_STATUSES,opportunityView,effectiveRecruitmentStatus } from './job-opportunities.mjs';
import { jobUserState } from './job-context.mjs';
import { hasJobActionPlan } from './job-action-plan.mjs';
import { discoveryRecommendation } from './discovery-preferences.mjs';
import {inspectJobRisk} from './job-risk.mjs';
import {localPersonalScreening} from './job-personal-screening.mjs';
import {matchesPoolMetric,namedPoolCompany,summarizePoolMetrics} from './pool-update-statistics.mjs';

const sorts = ['recommended','updatedDesc','discoveredDesc', 'discoveredAsc', 'publishedDesc', 'publishedAsc', 'titleAZ'];
const periods = ['any', 'today', '24h', '3', '7', '30', 'older', 'unknown'];
const fields = ['poolMetric','salaryDisclosure','deadlineWithin','employmentType','province','sourceCategory','education','experience','q', 'tag', 'hasPlan', 'status', 'recruitmentStatus','userState','location','city','recruitmentType','newOnly','risk','riskGroup','personalFit', 'company', 'source', 'publishedWithin', 'discoveredWithin', 'sort', 'page', 'pageSize'];
// Presentation grouping only. Preserve all four original risk states and evidence.
export const jobRiskGroup=risk=>risk?.findings?.some(row=>row.level==='signal'&&row.evidence?.kind==='text'&&row.evidence.quote?.trim())?'high':'non_high';
export function jobRiskCounts(items,options={}){
  const high=items.reduce((n,item)=>n+Number(jobRiskGroup(inspectJobRisk(item,options))==='high'),0);
  return {all:items.length,non_high:items.length-high,high,scope:'matching_filters_before_risk_group'};
}
export function jobPoolSignals(items,options={}){const riskHints=Object.fromEntries(items.map(item=>[item.id,inspectJobRisk(item,options)]));return {
  riskHints,riskGroups:Object.fromEntries(items.map(item=>[item.id,jobRiskGroup(riskHints[item.id])])),
  personalScreening:Object.fromEntries(items.map(item=>[item.id,localPersonalScreening(item,options)]))
};}
export const locationCities=value=>geography(value).places.map(p=>p.city);
export function recruitmentKind(item){const type=item.employmentType??'';return /实习/.test(type)?'internship':/校招|校园/.test(type)?'campus':/社招|社会招聘/.test(type)?'social':'unknown';}
export function employmentKinds(item){const text=item.employmentType??'',kinds=[];if(/全职|full[ -]?time/i.test(text))kinds.push('fulltime');if(/兼职|part[ -]?time/i.test(text))kinds.push('parttime');if(/实习|internship/i.test(text))kinds.push('internship');if(/劳务|合同工|contract/i.test(text))kinds.push('contract');const remote=text+' '+(item.location??'');if(/远程|remote/i.test(remote)&&!/不支持远程|非远程|no remote/i.test(remote))kinds.push('remote');if(/混合|hybrid/i.test(text))kinds.push('hybrid');return kinds.length?kinds:['unknown'];}
export const isNewOpportunity=(item,now=new Date())=>Number.isFinite(Date.parse(item.discoveredAt))&&Date.parse(item.discoveredAt)<=+now&&Date.parse(item.discoveredAt)>+now-86400000;
// A hint only: batches and original source records remain separate, never merged.
export function suspectedJobDuplicates(rows,items=rows){
  const groups=new Map(),key=item=>[item.company,item.title,item.location].map(value=>String(value??'').normalize('NFKC').replace(/\s+/g,'').toLowerCase()).join('\0');
  for(const row of rows){if(!row.company||!row.title||!row.location)continue;const value=key(row);if(!groups.has(value))groups.set(value,[]);groups.get(value).push(row);}
  return Object.fromEntries(items.flatMap(item=>{
    const matches=(groups.get(key(item))??[]).filter(row=>row.id!==item.id&&row.source!==item.source).map(row=>({id:row.id,sourceName:row.sourceName??row.source,publishedAt:row.publishedAt??null}));
    return matches.length?[[item.id,matches]]:[];
  }));
}
const invalid = () => { throw new Error('invalid_opportunity_query'); };
const compareText = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const timestamp = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? Date.parse(value) : null;

export function parseJobPoolQuery(params = new URLSearchParams()) {
  if ([...params.keys()].some(key => !fields.includes(key))) invalid();
  const single = (key, fallback, limit = 200) => {
    const values = params.getAll(key);
    if (values.length > 1 || (values[0]?.length ?? 0) > limit) invalid();
    return values[0]?.trim() || fallback;
  };
  const integer = (key, fallback, max) => {
    const value = single(key, String(fallback));
    if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) > max) invalid();
    return Number(value);
  };
  const choices = key => {
    const values = params.getAll(key).map(value => value.trim()).filter(Boolean);
    if (values.length > 20 || values.some(value => value.length > 200)) invalid();
    return [...new Set(values)];
  };
  const status = single('status', 'active', 100).split(',');
  if (!(status.length === 1 && ['all', 'active'].includes(status[0])) && status.some(value => !OPPORTUNITY_STATUSES.includes(value))) invalid();
  const result = {poolMetric:single('poolMetric','all'),salaryDisclosure:single('salaryDisclosure','all'),deadlineWithin:single('deadlineWithin','any'), q: single('q', ''),employmentType:single('employmentType','all'),province:single('province',''),sourceCategory:single('sourceCategory',''),education:single('education',''),experience:single('experience',''), tag: choices('tag'), hasPlan:single('hasPlan','any'), status,
    recruitmentStatus:single('recruitmentStatus','all'),userState:single('userState','all'),risk:single('risk','all'),riskGroup:single('riskGroup','all'),personalFit:single('personalFit','all'),location: choices('location'),city:single('city',''),recruitmentType:single('recruitmentType','all'),newOnly:single('newOnly','any'), company: choices('company'), source: choices('source'),
    publishedWithin: single('publishedWithin', 'any'), discoveredWithin: single('discoveredWithin', 'any'),
    sort: single('sort', 'discoveredDesc'), page: integer('page', 1, Number.MAX_SAFE_INTEGER), pageSize: integer('pageSize', 20, 100) };
  if(!['all','fulltime','parttime','internship','contract','remote','hybrid','unknown'].includes(result.employmentType))invalid();
  if(!['all','disclosed','undisclosed'].includes(result.salaryDisclosure))invalid();
  if(!['any','7'].includes(result.deadlineWithin))invalid();
  if(!['all','company','deadline','recent'].includes(result.poolMetric))invalid();
  if (!['all','campus','internship','social','unknown'].includes(result.recruitmentType)||!['any','yes'].includes(result.newOnly)||!['all','open',...RECRUITMENT_STATUSES].includes(result.recruitmentStatus)||!['all','unfollowed','saved','my_jobs'].includes(result.userState)||!sorts.includes(result.sort) || !['any','yes','no'].includes(result.hasPlan) || !periods.includes(result.publishedWithin) || !periods.includes(result.discoveredWithin)) invalid();
  if(!['all','attention','signals','verify','clear','insufficient'].includes(result.risk)||!['all','aligned','review','unknown'].includes(result.personalFit))invalid();
  if(result.city){const matches=geography(result.city).places;if(matches.length===1)result.city=matches[0].city;}
  if(!['all','non_high','high'].includes(result.riskGroup))invalid();
  if(!['','company','official','software','other'].includes(result.sourceCategory)||!['','any','school','college','bachelor','master','doctor','unknown'].includes(result.education)||!['','entry','1-3','3-5','5+','unknown'].includes(result.experience))invalid();
  return result;
}

function inPeriod(value, period, now) {
  if (period === 'any') return true;
  const time = timestamp(value);
  if (period === 'unknown') return time === null;
  if (time === null) return false;
  if(period==='24h')return time>=+now-86400000&&time<=+now;
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()), day = 86400000;
  if (period === 'older') return time < start - 29 * day;
  return time >= start - ((period === 'today' ? 1 : Number(period)) - 1) * day && time < start + day;
}

export function queryJobPool(rows, params = new URLSearchParams(), { now = new Date(), contexts = [], plans = [], preferences,profile,rank,allRecords=false } = {}) {
  const query = parseJobPoolQuery(params), needle = query.q.toLowerCase(), titleQuery=titleNeedles(needle);
  const wishes=preferences?.directions.length?preferences:profile?.personalInformation?.targetRole?{...preferences,directions:[profile.personalInformation.targetRole],cities:preferences?.cities??[],recruitmentType:preferences?.recruitmentType??''}:preferences;
  const recommendations=new Map(query.sort==='recommended'?rows.map(item=>{
    const conditions=localPersonalScreening(item,{profile,preferences,now}).checks.filter(row=>['education','experience'].includes(row.dimension));
    return [item.id,discoveryRecommendation(item,wishes).score+conditions.reduce((n,row)=>n+(row.state==='related'?1:row.state==='review'?-1:0),0)];
  }):[]);
  const tags = new Map(contexts.map(item => [item.jobOpportunityId, item.tags]));
  const contextMap=new Map(contexts.map(item=>[item.jobOpportunityId,item]));
  const states=new Map(rows.map(item=>[item.id,jobUserState(item,contextMap.get(item.id))]));
  const planned = new Set(plans.filter(hasJobActionPlan).map(item=>item.jobOpportunityId));
  const exact = (values, value) => !values.length || values.includes(value);
  const scoped = rows.filter(item =>
    (query.risk==='all'||(query.risk==='attention'?inspectJobRisk(item,{now}).status!=='clear':inspectJobRisk(item,{now}).status===query.risk))&&
    (query.personalFit==='all'||localPersonalScreening(item,{preferences,profile,now}).status===query.personalFit)&&
    (query.status[0] === 'all' || (query.status[0] === 'active' ? item.status !== 'ignored' : query.status.includes(item.status))) &&
    (query.recruitmentStatus==='all'||(query.recruitmentStatus==='open'?!recruitmentEnded(effectiveRecruitmentStatus(item)):
      query.recruitmentStatus==='closed'?recruitmentEnded(effectiveRecruitmentStatus(item)):effectiveRecruitmentStatus(item)===query.recruitmentStatus))&&
    (query.salaryDisclosure==='all'||salaryDisclosed(item)===(query.salaryDisclosure==='disclosed'))&&
    (query.deadlineWithin==='any'||matchesPoolMetric(item,'deadline',now))&&
    (query.userState==='all'||query.userState==='saved'&&states.get(item.id).favorite||query.userState==='my_jobs'&&states.get(item.id).inMyJobs||query.userState==='unfollowed'&&states.get(item.id).status==='unfollowed')&&
    exact(query.location, item.location) && exact(query.company, item.company) &&
    locationMatches(item,query.province,query.city)&&(!query.sourceCategory||sourceCategory(item)===query.sourceCategory)&&(!query.education||education(item.education)===query.education)&&(!query.experience||experience(item.experience)===query.experience)&&
    (query.recruitmentType==='all'||recruitmentKind(item)===query.recruitmentType)&&(query.employmentType==='all'||employmentKinds(item).includes(query.employmentType))&&
    (query.newOnly!=='yes'||isNewOpportunity(item,now))&&
    (query.hasPlan==='any'||planned.has(item.id)===(query.hasPlan==='yes')) &&
    (!query.source.length || query.source.includes(item.source) || query.source.includes(item.sourceType)) &&
    (!query.tag.length || (tags.get(item.id) ?? []).some(tag => query.tag.some(value => value.toLowerCase() === tag.toLowerCase()))) &&
    inPeriod(item.publishedAt??item.sourceDetails?.publishedAt, query.publishedWithin, now) && inPeriod(item.discoveredAt, query.discoveredWithin, now) &&
    (!needle || titleMatches(item,titleQuery) || [item.company, item.location, ...(tags.get(item.id) ?? [])].some(value => (value ?? '').toLowerCase().includes(needle))));
  const groups=new Map(scoped.map(item=>[item.id,jobRiskGroup(inspectJobRisk(item,{now}))]));
  const high=[...groups.values()].filter(group=>group==='high').length;
  const riskCounts={all:scoped.length,non_high:scoped.length-high,high,scope:'matching_filters_before_risk_group'};
  const metricScope=scoped.filter(item=>query.riskGroup==='all'||groups.get(item.id)===query.riskGroup);
  const poolMetrics=summarizePoolMetrics(metricScope,now);
  const filtered=query.poolMetric==='all'?metricScope:metricScope.filter(item=>matchesPoolMetric(item,query.poolMetric,now));
  const dateCompare = (a, b, field, direction) => {
    const first = timestamp(field(a)), second = timestamp(field(b));
    if (first === null || second === null) return first === second ? 0 : first === null ? 1 : -1;
    return (first - second) * direction;
  };
  filtered.sort((a, b) => {
    if(rank)return (rank.get(a.id)??Infinity)-(rank.get(b.id)??Infinity);
    if(query.sort==='recommended')return recommendations.get(b.id)-recommendations.get(a.id)||dateCompare(a,b,item=>item.publishedAt??item.discoveredAt,-1)||compareText(a.id,b.id);
    const primary = query.sort === 'titleAZ' ? compareText(a.title.toLowerCase(), b.title.toLowerCase()) :
      dateCompare(a, b, query.sort==='updatedDesc'?item=>item.fetchedAt??item.updatedAt:query.sort.startsWith('published') ? item => item.publishedAt??item.sourceDetails?.publishedAt : item => item.discoveredAt,
        query.sort.endsWith('Asc') ? 1 : -1);
    return primary || dateCompare(a, b, item => item.discoveredAt, -1) || compareText(a.id, b.id);
  });
  const total = filtered.length, page = Math.min(query.page, Math.max(1, Math.ceil(total / query.pageSize)));
  const distinct = key => [...new Set(rows.map(item => item[key]).filter(Boolean))].sort(compareText);
  const tagOptions = new Map();
  for (const values of tags.values()) for (const tag of values) if (!tagOptions.has(tag.toLowerCase())) tagOptions.set(tag.toLowerCase(), tag);
  const items = (allRecords?filtered:filtered.slice((page - 1) * query.pageSize, page * query.pageSize)).map(opportunityView);
  const localStart=Math.floor((+now+8*3600000)/86400000)*86400000-8*3600000;
  return { items,hasIgnoredJobs:filtered.some(item=>item.status==='ignored'),companyTotal:new Set(filtered.map(namedPoolCompany).filter(Boolean)).size,sourceCategories:Object.fromEntries(items.map(item=>[item.id,sourceCategory(item)])),riskCounts,poolMetrics,summary:{recruiting:filtered.filter(item=>effectiveRecruitmentStatus(item)==='active').length,discoveredToday:filtered.filter(item=>timestamp(item.discoveredAt)>=localStart&&timestamp(item.discoveredAt)<localStart+86400000).length,timeZone:'Asia/Shanghai'},...jobPoolSignals(items,{preferences,profile,now}),suspectedDuplicates:suspectedJobDuplicates(rows,items),userStates:Object.fromEntries(items.map(item=>[item.id,states.get(item.id)])), plannedIds:items.filter(item=>planned.has(item.id)).map(item=>item.id), userTags: Object.fromEntries(items.map(item => [item.id, tags.get(item.id) ?? []])), total, page, pageSize: query.pageSize,
    poolTotal: rows.length,newIds:items.filter(item=>isNewOpportunity(item,now)).map(item=>item.id),sourceNames:Object.fromEntries(rows.map(item=>[item.source,item.sourceName??item.source])), filterOptions: { ...geographyOptions(rows,query.province),statuses: [...OPPORTUNITY_STATUSES], companies: distinct('company'), locations: distinct('location'),
      tags: [...tagOptions.values()].sort(compareText), sources: [...new Set([...distinct('source'), ...distinct('sourceType')])].sort(compareText) } };
}

export function groupCompanyJobs(items){
 const groups=new Map();
 for(const item of items){const name=item.company?.normalize('NFKC').replace(/\s+/g,' ').trim(),key=name||'unknown:'+item.id;let group=groups.get(key);if(!group){group={key,name:name||'公司未说明',jobs:[],locations:[],types:[]};groups.set(key,group);}group.jobs.push(item);if(item.location&&!group.locations.includes(item.location))group.locations.push(item.location);const type=recruitmentKind(item);if(!group.types.includes(type))group.types.push(type);}
 return [...groups.values()];
}
export const summarizeCompanyGroup=g=>({...g,jobIds:g.jobs.map(j=>j.id),count:g.jobs.length,jobs:undefined});
export function queryCompanyPool(rows,params=new URLSearchParams(),options={}){
 const result=queryJobPool(rows,params,{...options,allRecords:true}),query=parseJobPoolQuery(params),all=groupCompanyJobs(result.items),total=all.length,page=Math.min(query.page,Math.max(1,Math.ceil(total/query.pageSize))),selected=all.slice((page-1)*query.pageSize,page*query.pageSize);
 return {...result,totalJobs:result.total,total,page,grouping:'company',companies:selected.map(summarizeCompanyGroup),items:selected.flatMap(g=>g.jobs)};
}
