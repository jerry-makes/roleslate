import {recruitmentCheckSummary} from './recruitment-verification.mjs';
import {canonicalURL,sourceURL} from './job-source.mjs';
import {recruitmentKind} from './job-pool.mjs';
import {GEOGRAPHY_REGIONS,GEOGRAPHY_PLACES,normalizeGeographyText} from './geography-catalog.mjs';

export const COMPANY_PREVIEW_LIMIT=12;
export const COMPANY_JOBS_PAGE_SIZE=20;

const provinceNames=new Map(GEOGRAPHY_REGIONS.map(region=>[region.province,region.shortName]));
const provinceLabels=new Map(GEOGRAPHY_REGIONS.flatMap(region=>[[region.shortName,region.province],[region.province,region.province]]));
const cityLabels=new Map();
const knownLocations=new Map();
for(const {province,city} of GEOGRAPHY_PLACES){
  for(const name of [city,city.replace(/市$/,'')]){
    if(!cityLabels.has(name))cityLabels.set(name,new Set());
    cityLabels.get(name).add(province);
  }
}
const fullCities=[...new Set(GEOGRAPHY_PLACES.map(place=>place.city))].sort((a,b)=>b.length-a.length);

export function companyProvinces(location){
  const raw=normalizeGeographyText(location);
  if(knownLocations.has(raw))return knownLocations.get(raw);
  const names=new Set();
  for(const segment of raw.split(/[\s,，、/；;｜|（）()]+|或|及/)){
    const place=segment.replace(/^(?:工作地点|地点|城市)[:：]?/,'');
    if(!place)continue;
    const province=provinceLabels.get(place)??GEOGRAPHY_REGIONS.find(region=>place.startsWith(region.province))?.province;
    if(province){names.add(provinceNames.get(province));continue;}
    const fullCity=fullCities.find(city=>place.startsWith(city));
    const matches=cityLabels.get(fullCity??place);
    if(matches?.size===1){names.add(provinceNames.get(matches.values().next().value));continue;}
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

function publicLink(value){
  try{return value?sourceURL(value).href:null;}
  catch{return null;}
}

export function companyNoticeKey(source,canonical){
  return JSON.stringify([source,canonical]);
}

export function companyNotices(discovery){
  const notices=new Map(),ambiguous=new Set(),last=discovery?.lastResult;
  for(const entry of [...last?.sources??[],last,...Object.values(discovery?.sourceStates??{})]){
    const source=entry?.source?.id;
    if(typeof source!=='string'||!source)continue;
    for(const notice of entry.announcements??[]){
      const url=publicLink(notice?.sourceUrl);
      if(!url||typeof notice.title!=='string'||!notice.title.trim()||!Number.isSafeInteger(notice.extractedRoles)||notice.extractedRoles<1)continue;
      const canonical=canonicalURL(url),id=companyNoticeKey(source,canonical);
      const previous=notices.get(id);
      const title=notice.title.trim();
      if(previous&&previous.title!==title){ambiguous.add(id);notices.delete(id);continue;}
      if(!ambiguous.has(id))notices.set(id,{id,title,url,source,canonical});
    }
  }
  return notices;
}

export function companyJob(item,notices,applyLinks,favorite){
  const notice=notices.get(companyNoticeKey(item.source,item.canonicalUrl));
  return {id:item.id,title:item.title,location:item.location,provinces:companyProvinces(item.location),favorite:!!favorite,type:recruitmentKind(item),
    education:item.education??null,experience:item.experience??null,sourceName:item.sourceName??null,
    recruitmentCheck:recruitmentCheckSummary(item),originalUrl:publicLink(item.sourceUrl),applyUrl:applyLinks.get(item.metadata?.workspaceId)??null,
    announcement:notice?{id:notice.id,title:notice.title,url:notice.url}:null};
}

export function companyLink({source,canonical,sourceUrl,workspaceId},notices,applyLinks){
  const href=applyLinks.get(workspaceId);
  if(href)return {kind:'apply',url:href};
  const original=notices.get(companyNoticeKey(source,canonical))?.url??publicLink(sourceUrl);
  return original?{kind:'original',url:original}:null;
}

export function companyApplyLinks(applications){
  const links=new Map();
  for(const row of applications??[]){
    const href=publicLink(row.application_url);
    if(href)links.set(row.job_workspace_id,href);
  }
  return links;
}

