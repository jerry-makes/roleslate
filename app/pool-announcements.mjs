// @ts-check
import {officialArticleUrl,publicNoticeLink} from './public-notice.mjs';
import {isIP} from 'node:net';
import {canonicalURL,isPublicAddress,sourceURL} from './job-source.mjs';

/** @typedef {import('../ui/src/announcement-contract').Poster} Poster */
/** @typedef {import('../ui/src/announcement-contract').Origin} Origin */
/** @typedef {import('../ui/src/announcement-contract').NoticeSnapshot} NoticeSnapshot */
/** @typedef {import('../ui/src/announcement-contract').NoticeSource} NoticeSource */
/** @typedef {import('../ui/src/announcement-contract').AnnouncementRecord} AnnouncementRecord */
/** @typedef {import('../ui/src/announcement-contract').AnnouncementPage} AnnouncementPage */
/** @typedef {Map<string, AnnouncementRecord>} NoticeIndex */
/** @param {unknown} value */
const clean=value=>typeof value==='string'?value.trim():'';
// Date.parse coerces missing dates to invalid timestamps. Retain the stored fallback order.
/** @param {string | null | undefined} value */
const timestamp=value=>Number.isFinite(Date.parse(/** @type {string} */ (value)))?value:null;

/** @param {NoticeSnapshot | null | undefined} state @returns {Record<string, NoticeSource>} */
export function preserveLegacyAnnouncementSources(state){
  const sourceStates={...state?.sourceStates};
  for(const entry of [...state?.lastResult?.sources??[],state?.lastResult]){
    const id=entry?.source?.id;
    if(entry&&typeof id==='string'&&/^[-_a-zA-Z0-9:]{1,100}$/.test(id)&&Array.isArray(entry.announcements)&&entry.announcements.length&&
      !Object.hasOwn(sourceStates,id))sourceStates[id]=entry;
  }
  return sourceStates;
}

/** @param {NoticeSnapshot | null | undefined} state @returns {NoticeIndex} */
function rawAnnouncements(state){
  const last=state?.lastResult;
  const shared={source:{id:'shared-article',name:'手动分享'},announcements:state?.sharedArticles};
  const ai={source:{id:"ai-recruitment-notice",name:"\u0041\u0049 \u68c0\u7d22"},announcements:state?.aiRecruitmentNotices};
  const sources=[shared,ai,...last?.sources??[],last,...Object.values(state?.sourceStates??{})];
  /** @type {NoticeIndex} */
  const records=new Map();
  /** @type {Set<string>} */
  const parsed=new Set();
  /** @type {Map<string, Map<string, Poster[]>>} */
  const posterSources=new Map();
  for(const entry of sources){
    if(!Array.isArray(entry?.announcements))continue;
    const source=clean(entry?.source?.id)||clean(entry?.source?.name);
    const sourceName=clean(entry?.source?.name);
    if(['public-recruitment-article-index','jiachen-recruitment-articles'].includes(source)&&state?.sourceStates?.[source]&&entry!==state.sourceStates[source])continue;
    for(const notice of entry.announcements){
      const title=clean(notice?.title);
      if(!title)continue;
      const publishedAt=timestamp(notice.publishedAt);
      let url=null,canonical=null;
      try{
        const original=sourceURL(notice.sourceUrl);
        const host=original.hostname.replace(/^\[|\]$/g,'').replace(/\.$/,'');
        if(isIP(host)?!isPublicAddress(host):!host.includes('.')||/\.(localhost|local|internal|lan|home|corp)$/.test(host))throw Error('invalid_source_url');
        const article=officialArticleUrl(original.href);
        url=article??original.href;
        const normalized=new URL(canonicalURL(url));
        normalized.hash=original.hash;
        canonical=article??normalized.href;
      }catch{}
      const id=canonical??JSON.stringify([source,clean(notice.id)||[title,publishedAt]]);
      const articles=/** @type {string[]} */ ((Array.isArray(notice.articles)?notice.articles:[]).map(s=>officialArticleUrl(s,url)).filter(Boolean));
      const direct=officialArticleUrl(url);
      if(direct)articles.push(direct);
      const offered=(Array.isArray(notice.posterChecks)?notice.posterChecks:[]).filter(p=>
        p&&publicNoticeLink(p.url)&&Array.isArray(p.roles)&&p.roles.length&&p.roles.every(title=>typeof title==='string'&&title.length<=200)
        &&/** @type {readonly (string | undefined)[]} */ (['https://creativecommons.org/publicdomain/zero/1.0/','https://creativecommons.org/licenses/by/4.0/']).includes(p.license)
      ).map(({url,license,credit,roles,evidence})=>({url,license,credit,roles,...(typeof evidence==='string'&&evidence?{evidence}:{})}));
      /** @type {Map<string, Poster[]>} */
      const bySource=posterSources.get(id)??new Map();
      if(offered.length)bySource.set(source,offered);else bySource.delete(source);
      if(bySource.size)posterSources.set(id,bySource);else posterSources.delete(id);
      const posters=[...new Map([...bySource.values()].flat().map(p=>[p.url,p])).values()];
      if(Number.isSafeInteger(notice.extractedRoles)&&/** @type {number} */ (notice.extractedRoles)>0&&!articles.length&&!posters.length){
        parsed.add(id);
        records.delete(id);
        continue;
      }
      if(parsed.has(id)&&!articles.length&&!posters.length)continue;
      const previous=records.get(id);
      const labels=new Map(previous?.labels);
      if(source&&sourceName)labels.set(source,sourceName);
      const originMap=new Map((previous?.origins??[]).map(item=>[item.url,item]));
      for(const found of Array.isArray(notice.origins)?notice.origins:[]){
        const link=publicNoticeLink(found?.url);
        if(link)originMap.set(link,{url:link,title:clean(found.title),publishedAt:timestamp(found.publishedAt)});
      }
      records.set(id,{id,title,...(originMap.size?{origins:[...originMap.values()]}:{}),...(posters.length?{posters,posterSources:bySource}:{}),sourceName:sourceName||previous?.sourceName||null,
        publishedAt:publishedAt??previous?.publishedAt??null,sourceUrl:url??previous?.sourceUrl??null,
        ...((previous?.articles?.length||articles.length)?{articles:[...new Set([...previous?.articles??[],...articles])]}:{}),
        ...(Array.isArray(notice.applications)&&notice.applications.length?{applications:[...new Set(/** @type {string[]} */ (notice.applications.map(s=>publicNoticeLink(s,url)).filter(Boolean)))]}:{}),labels});
    }
  }
  return records;
}

// Keep the stored notices intact. Assign each shared article one owner in the
// requested view, preserving the other upstreams and their source filters.
/** @param {NoticeIndex} records @returns {NoticeIndex} */
function distinctArticles(records){
 /** @type {NoticeIndex} */
 const result=new Map();
 /** @type {Map<string, string>} */
 const owners=new Map();
 /** @type {Map<string, Map<string, Origin>>} */
 const origins=new Map();
 const ordered=[...records.values()].sort((a,b)=>Number(!!officialArticleUrl(b.sourceUrl))-Number(!!officialArticleUrl(a.sourceUrl))||a.id.localeCompare(b.id));
 for(const record of ordered){
  if(!record.articles?.length){result.set(record.id,record);continue;}
  const remaining=[];
  for(const url of record.articles){
   if(!owners.has(url)){owners.set(url,record.id);remaining.push(url);}
   /** @type {Map<string, Origin>} */
   const evidence=origins.get(url)??new Map();
   if(record.sourceUrl&&record.sourceUrl!==url)evidence.set(record.sourceUrl,{url:record.sourceUrl,title:record.title,publishedAt:record.publishedAt});
   for(const origin of record.origins??[])evidence.set(origin.url,origin);
   origins.set(url,evidence);
  }
  if(remaining.length||record.posters?.length||record.applications?.length)result.set(record.id,{...record,articles:remaining});
 }
 for(const [url,id] of owners){
  // Each owner kept at least one article and created its evidence map above.
  const record=/** @type {AnnouncementRecord} */ (result.get(id));
  const evidence=/** @type {Map<string, Origin>} */ (origins.get(url));
  if(!evidence.size)continue;
  record.articleOrigins??=/** @type {Record<string, Origin[]>} */ (Object.create(null));
  record.articleOrigins[url]=[...evidence.values()];
 }
 return result;
}
/** @param {NoticeSnapshot | null | undefined} state @returns {NoticeIndex} */
export function poolAnnouncements(state){return distinctArticles(rawAnnouncements(state));}

/** @param {NoticeSnapshot | null | undefined} state @param {URLSearchParams} params @returns {AnnouncementPage} */
export function queryPoolAnnouncements(state,params){
  const allowed=['q','source','page','pageSize'];
  const query=clean(params.get('q')),source=clean(params.get('source'));
  const requested=Number(params.get('page')??1),pageSize=Number(params.get('pageSize')??20);
  if([...params.keys()].some(key=>!allowed.includes(key)||params.getAll(key).length!==1)||
    query.length>200||source.length>200||!Number.isSafeInteger(requested)||requested<1||
    !Number.isSafeInteger(pageSize)||pageSize<1||pageSize>100)throw Error('invalid_opportunity_query');
  const records=rawAnnouncements(state);
  /** @type {Map<string, string>} */
  const sources=new Map();
  /** @type {NoticeIndex} */
  const matching=new Map();
  const needle=query.normalize('NFKC').toLowerCase();
  for(const record of records.values()){
    for(const [id,label] of record.labels)sources.set(id,label);
    if(source&&!record.labels.has(source))continue;
    const {posterSources,posters:allPosters,...base}=record;
    const posters=source?posterSources?.get(source):allPosters;
    if(needle&&![record.title,...(posters??[]).flatMap(p=>p.roles)].some(text=>text.normalize('NFKC').toLowerCase().includes(needle)))continue;
    matching.set(record.id,{...base,...(posters?.length?{posters}:{})});
  }
  const distinct=[...distinctArticles(matching).values()];
  /** @param {AnnouncementRecord} item */
  const sortTime=item=>Date.parse(/** @type {string} */ (item.publishedAt))||Date.parse(/** @type {string} */ (item.origins?.[0]?.publishedAt))||0;
  distinct.sort((a,b)=>sortTime(b)-sortTime(a)||a.id.localeCompare(b.id));
  const page=Math.min(requested,Math.max(1,Math.ceil(distinct.length/pageSize)));
  const items=distinct.slice((page-1)*pageSize,page*pageSize).map(({labels,...record})=>record);
  return {items,page,pageSize,total:distinct.length,announcementCount:distinctArticles(records).size,
    sources:[...sources].map(([id,name])=>({id,name})).sort((a,b)=>a.name.localeCompare(b.name,'zh-CN'))};
}
