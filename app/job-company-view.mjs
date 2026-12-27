// @ts-check
/** @import {CompanyAggregate, CompanyPreview, CompanySummary, SourceIdentity, CompanyDestination, Discovery, Notice, StoredRole} from '../ui/src/company-contract.ts' */
/** @typedef {ReadonlyMap<string, Notice>} NoticeIndex */
/** @typedef {ReadonlyMap<string | null | undefined, string>} ApplicationLinks */
import {recruitmentCheckSummary} from './recruitment-verification.mjs';
import {canonicalURL,sourceURL} from './job-source.mjs';
import {recruitmentKind} from './job-pool.mjs';
import {GEOGRAPHY_REGIONS,GEOGRAPHY_PLACES,normalizeGeographyText} from './geography-catalog.mjs';

export const COMPANY_PREVIEW_LIMIT=12;
export const COMPANY_JOBS_PAGE_SIZE=20;

const provinceNames=new Map(GEOGRAPHY_REGIONS.map(region=>[region.province,region.shortName]));
const provinceLabels=new Map(GEOGRAPHY_REGIONS.flatMap(region=>[[region.shortName,region.province],[region.province,region.province]]));
/** @type {Map<string,Set<string>>} */
const cityLabels=new Map();
/** @type {Map<string,string[]>} */
const knownLocations=new Map();
for(const {province,city} of GEOGRAPHY_PLACES){
  for(const name of [city,city.replace(/市$/,'')]){
    const labels=cityLabels.get(name);
    if(labels)labels.add(province);
    else cityLabels.set(name,new Set([province]));
  }
}
const fullCities=[...new Set(GEOGRAPHY_PLACES.map(place=>place.city))].sort((a,b)=>b.length-a.length);

/** @param {unknown} location @returns {string[]} */
export function companyProvinces(location){
  const raw=normalizeGeographyText(location);
  const cached=knownLocations.get(raw);
  if(cached)return cached;
  const names=new Set();
  for(const segment of raw.split(/[\s,，、/；;｜|（）()]+|或|及/)){
    const place=segment.replace(/^(?:工作地点|地点|城市)[:：]?/,'');
    if(!place)continue;
    const province=provinceLabels.get(place)??GEOGRAPHY_REGIONS.find(region=>place.startsWith(region.province))?.province;
    if(province){names.add(provinceNames.get(province));continue;}
    const fullCity=fullCities.find(city=>place.startsWith(city));
    const matches=cityLabels.get(fullCity??place);
    if(matches?.size===1){const [only]=matches;names.add(provinceNames.get(only));continue;}
    // A short province prefix is reliable only when followed by a city from that province.
    for(const region of GEOGRAPHY_REGIONS){
      if(!place.startsWith(region.shortName))continue;
      const rest=place.slice(region.shortName.length);
      const city=fullCities.find(name=>rest.startsWith(name));
      if(cityLabels.get(city??rest)?.has(region.province))names.add(region.shortName);
    }
  }
  const value=[...names];
  if(knownLocations.size>=10000)knownLocations.clear();
  knownLocations.set(raw,value);
  return value;
}

/** @param {unknown} value @returns {string | null} */
function publicLink(value){
  try{return value?sourceURL(value).href:null;}
  catch{return null;}
}

/** @param {string} source @param {string | null | undefined} canonical */
export function companyNoticeKey(source,canonical){
  return JSON.stringify([source,canonical]);
}

/** @param {Discovery | null | undefined} discovery @returns {Map<string,Notice>} */
export function companyNotices(discovery){
  /** @type {Map<string, Notice>} */
  const notices=new Map();
  const ambiguous=new Set(),last=discovery?.lastResult;
  for(const entry of [...last?.sources??[],last,...Object.values(discovery?.sourceStates??{})]){
    const source=entry?.source?.id;
    if(typeof source!=='string'||!source)continue;
    for(const notice of entry?.announcements??[]){
      const url=publicLink(notice?.sourceUrl);
      if(!url||typeof notice.title!=='string'||!notice.title.trim()||typeof notice.extractedRoles!=='number'||!Number.isSafeInteger(notice.extractedRoles)||notice.extractedRoles<1)continue;
      const canonical=canonicalURL(url),id=companyNoticeKey(source,canonical);
      const previous=notices.get(id);
      const title=notice.title.trim();
      if(previous&&previous.title!==title){ambiguous.add(id);notices.delete(id);continue;}
      if(!ambiguous.has(id))notices.set(id,{id,title,url,source,canonical});
    }
  }
  return notices;
}

/**
 * @param {StoredRole} item
 * @param {NoticeIndex} notices
 * @param {ApplicationLinks} applyLinks
 * @param {number | boolean | null | undefined} favorite
 */
export function companyJob(item,notices,applyLinks,favorite){
  const notice=notices.get(companyNoticeKey(item.source,item.canonicalUrl));
  return {id:item.id,title:item.title,location:item.location,provinces:companyProvinces(item.location),favorite:!!favorite,type:recruitmentKind(item),
    education:item.education??null,experience:item.experience??null,sourceName:item.sourceName??null,
    recruitmentCheck:recruitmentCheckSummary(item),originalUrl:publicLink(item.sourceUrl),applyUrl:applyLinks.get(item.metadata?.workspaceId)??null,
    announcement:notice?{id:notice.id,title:notice.title,url:notice.url}:null};
}

/**
 * @param {SourceIdentity} identity
 * @param {NoticeIndex} notices
 * @param {ApplicationLinks} applyLinks
 * @returns {CompanyDestination | null}
 */
export function companyLink({source,canonical,sourceUrl,workspaceId},notices,applyLinks){
  const href=applyLinks.get(workspaceId);
  if(href)return {kind:'apply',url:href};
  const original=notices.get(companyNoticeKey(source,canonical))?.url??publicLink(sourceUrl);
  return original?{kind:'original',url:original}:null;
}

/**
 * @param {{job_workspace_id:string,application_url?:string|null}[] | null | undefined} applications
 * @returns {Map<string, string>}
 */
export function companyApplyLinks(applications){
  /** @type {Map<string,string>} */
  const links=new Map();
  for(const row of applications??[]){
    const href=publicLink(row.application_url);
    if(href)links.set(row.job_workspace_id,href);
  }
  return links;
}

/**
 * Both ranking strategies return ordered, nonempty groups. A shared notice is
 * evidence for the entire group only when every job is present in the preview.
 * @param {CompanyAggregate[]} groups
 * @param {CompanyPreview[]} previews
 * @param {NoticeIndex} notices
 * @param {ApplicationLinks} applyLinks
 */
export function projectCompanyPage(groups,previews,notices,applyLinks){
 /** @type {Map<string, CompanyPreview[]>} */
 const byKey=new Map();
 for(const row of previews){
  const bucket=byKey.get(row.key);
  if(bucket)bucket.push(row);
  else byKey.set(row.key,[row]);
 }
 /** @type {CompanySummary[]} */
 const companies=groups.map(group=>{
  const rows=byKey.get(group.key)??[],first=rows[0];
  const sharedNotice=first&&group.count===rows.length&&rows.every(row=>row.source===first.source&&row.canonical===first.canonical)
    ?notices.get(companyNoticeKey(first.source,first.canonical)):null;
  /** @type {string[]} */
  const provinces=first?JSON.parse(first.provinces):[];
  return {key:group.key,name:group.name,count:group.count,locations:provinces.slice(0,3),
   locationCount:provinces.length,types:group.kinds?.split(',').filter(type=>type!=='unknown')??[],
   favoriteJob:group.count===1&&first?{id:first.id,title:first.title,favorite:!!first.favorite}:null,
   updatedAt:group.updated==null?null:new Date(group.updated).toISOString(),deadline:group.deadline==null?null:new Date(group.deadline).toISOString(),
   publishedAt:group.published==null?null:new Date(group.published).toISOString(),
   titles:rows.map(row=>row.title),link:group.count===1&&first?companyLink(first,notices,applyLinks):sharedNotice?{kind:'original',url:sharedNotice.url}:null};
 });
 const {n,recruiting,discoveredToday}=groups[0];
 return {companies,n,recruiting,discoveredToday};
}
