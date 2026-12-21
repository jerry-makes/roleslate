import {retiredPlatform,allowCollection} from './recruitment-search-policy.mjs';
// Public indexes discover entry candidates, never job facts. All candidates require an ATS probe.
import {setTimeout as delay} from 'node:timers/promises';
import {sourceURL,plainText} from './job-source.mjs';
import {parseHustListing,articleBody} from './hust-campus-adapter.mjs';
import {identifyAutomaticSource,automaticSourceId,newDiscoverySource,DISCOVERY_LIMITS} from './discovery-source.mjs';
import catalog from './recruitment-sources.json' with {type:'json'};
import entryCatalog from './job-entry-catalog.json' with {type:'json'};
import {inflateSync} from 'node:zlib';

export const DIRECTORY_LIMITS=Object.freeze({articles:20,verify:12,runMs:110000,intervalMs:800,sourcesPerRun:18});
const stamp=now=>new Date(now()).toISOString();
const acceptable=value=>{try{allowCollection(value);const info=identifyAutomaticSource(value);return info.adapterId==='public_feed'?null:info;}catch{return null;}};
// Only public attribution parameters may be removed; tenant/job scope and auth parameters are never stripped.
export function directoryEntry(value){const url=sourceURL(value);if(url.hash&&!(url.hostname==='app.mokahr.com'&&url.hash==='#/jobs'))return null;
 if(url.search){if(!/^[-a-z\d]+\.zhiye\.com$/i.test(url.hostname)||!/^\/(?:campus|social|intern)(?:\/jobs)?\/?$/.test(url.pathname)||
  [...url.searchParams.keys()].some(key=>!['shareId','shareSource'].includes(key)))return null;url.search='';}
 if(/^[-a-z\d]+\.zhiye\.com$/i.test(url.hostname)&&/^\/(campus|social|intern)\/jobs\/?$/.test(url.pathname))url.pathname=url.pathname.replace(/\/jobs\/?$/,'');
 return acceptable(url.href);
}
export function parsePublicSheet(text,foundFrom,knownFields={}){
 const match=text.match(/^\s*clientVarsCallback\(([\s\S]+)\);?\s*$/);if(!match)throw Error('discovery_directory_jsonp_changed');
 const value=JSON.parse(match[1]),encoded=value.clientVars?.collab_client_vars?.initialAttributedText?.text?.[0]?.smartsheet;
 if(typeof encoded!=='string'||encoded.length>2000000)throw Error('discovery_directory_payload_changed');
 const sheet=JSON.parse(inflateSync(Buffer.from(encoded,'base64url'),{maxOutputLength:4*1024*1024}).toString('utf8'));
 const objects=[];const walk=(v,depth=0)=>{if(!v||typeof v!=='object'||depth>60||objects.length>60000)return;objects.push(v);for(const child of Object.values(v))if(typeof child==='object')walk(child,depth+1);};walk(sheet);
 const definitions=objects.flatMap(v=>Object.entries(v).filter(([,child])=>child&&typeof child==='object'&&typeof child.k30==='string'));
 const company=definitions.find(([,v])=>v.k30==='公司名称')?.[0]??knownFields.company,link=definitions.find(([,v])=>v.k30==='投递链接')?.[0]??knownFields.link;
 if(![company,link].every(v=>typeof v==='string'&&/^[a-z\d_-]{1,100}$/i.test(v)))throw Error('discovery_directory_fields_changed');
 const entries=new Map();let rows=0;
 for(const row of objects){const cells=row.k1;if(!cells||!Array.isArray(cells[company]?.k1))continue;rows++;
  const name=cells[company].k1.map(v=>typeof v.k2==='string'?v.k2:'').join('').slice(0,100);
  for(const item of cells[link]?.k8??[]){if(item.k1!=='url'||typeof item.k3!=='string')continue;
   try{const info=directoryEntry(item.k3);if(info)entries.set(info.sourceUrl,{url:info.sourceUrl,name,foundFrom});}catch{ /* Unsupported or authorized links stay outside the directory. */ }
  }
 }
 return {entries:[...entries.values()],rows,fields:{company,link}};
}
export function extractRecruitmentEntries(html,base,name='企业招聘官网'){
 const visible=String(html).replace(/<!--[\s\S]*?-->|<(script|style|xml)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'');
 const entries=new Map();
 for(const match of visible.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)){
  try{const url=sourceURL(new URL(plainText(match[1]),base).href);
   const info=directoryEntry(url.href);if(!info)continue;const label=plainText(match[2]);
   entries.set(info.sourceUrl,{url:info.sourceUrl,name:/公司|集团|科技|银行|电气/.test(label)&&label.length<=100?label:name.slice(0,100),foundFrom:base});
  }catch{ /* Invalid or unsupported links do not become trusted sources. */ }
 }
 return [...entries.values()];
}
export function recruitmentResponseEntries(response,name){
 if(/application\/json|text\/json/.test(response.type??'')){
  let json;try{json=JSON.parse(response.text);}catch{return [];}
  const entries=[];const walk=(value,depth=0)=>{if(!value||typeof value!=='object'||depth>8)return;
   for(const [key,item]of Object.entries(value)){
    if(['ApplyUrl','applyUrl','CareerUrl','recruitmentUrl'].includes(key)&&typeof item==='string'){const info=acceptable(item);if(info)entries.push({url:info.sourceUrl,name,foundFrom:response.url});}
    else if(['Describe','Require'].includes(key)&&typeof item==='string')entries.push(...extractRecruitmentEntries(item,response.url,name));
    else if(typeof item==='object')walk(item,depth+1);
   }};walk(json);return entries;
 }
 try{return /\/zpinfo1\/\d+\.htm$/.test(new URL(response.url).pathname)?extractRecruitmentEntries(articleBody(response.text),response.url,name):[];}catch{return [];}
}
export function createRecruitmentDirectory({store,registry,fetcher,now=Date.now,limits=DIRECTORY_LIMITS,directories=catalog.directories}={}){
 const builtin=new Set([...catalog.companies,...catalog.browserCompanies,...catalog.beisenCompanies,...entryCatalog.beisen,...entryCatalog.moka].map(c=>automaticSourceId({sourceUrl:c.url})));
 const identity=source=>automaticSourceId(source);
 async function register(key,entries){let added=0;
  await store.editDiscoverySources(key,rows=>{
   const known=new Set(rows.filter(r=>r.automatic).map(identity));
   for(const entry of entries){const info=acceptable(entry.url);if(!info)continue;const id=info.adapterId+':'+info.board;
    if(builtin.has(id)||known.has(id)||rows.length>=DISCOVERY_LIMITS.sources)continue;
    const existing=rows.find(r=>{try{return identity(r)===id;}catch{return false;}});
    if(existing){existing.automatic=true;existing.adapterId=info.adapterId;existing.sourceUrl=info.sourceUrl;
     existing.verification??={status:'pending',checkedAt:null,reason:null,sampleJobs:0};known.add(id);continue;}
    rows.push({...newDiscoverySource(info.sourceUrl,entry.name?.trim()||info.board,stamp(now),true),isNew:true,foundFrom:entry.foundFrom});known.add(id);added++;
   }return rows;
  });return added;
 }
 return {register,
  async runtimeSources(key,rows){return (rows??await store.readDiscoverySources(key,{includeRemoved:true})).filter(row=>!retiredPlatform(row.sourceUrl)&&row.automatic&&row.verification?.status==='verified').map(row=>{
   const adapter=registry.discovery(row.adapterId);return {id:row.migration?.originalId??identity(row),...(row.migration?{migration:row.migration}:{}),registrationId:row.id,adapterId:row.adapterId,name:row.name,sourceUrl:row.sourceUrl,sourceType:adapter.sourceType,
    category:'企业官方招聘',enabled:row.enabled,removed:!!row.removedAt,limits:adapter.limits,verification:row.verification,jobCount:row.jobCount??0,coverage:'未读完的岗位将在下次更新时续采。'};
  });},
  async scan(key,{signal:outer,force=false,onProgress=()=>{}}={}){
   const state=await store.readDiscoveryPreferences(key),old=state.directory??{},signal=AbortSignal.any([AbortSignal.timeout(limits.runMs),...(outer?[outer]:[])]);
   const result={checkedAt:old.checkedAt??stamp(now),discovered:0,verified:0,failed:0,requests:0,articles:0,failures:[],nextPages:{...old.nextPages}};
   const hosts=new Map();
   const fetch=async(url,options={})=>{for(let attempt=0;;attempt++){
    signal.throwIfAborted();
    const host=new URL(url).hostname,wait=(hosts.get(host)??0)+limits.intervalMs-Date.now();if(wait>0)await delay(wait,undefined,{signal});
    result.requests++;hosts.set(host,Date.now());onProgress(result);
    try{return await fetcher(url,{...options,signal});}catch(error){if(attempt||signal.aborted||!(error.httpStatus>=500))throw error;}
   }};
   try{
    if(!old.checkedAt||now()-Date.parse(old.checkedAt)>=(force?60000:6*3600000)){
     result.checkedAt=stamp(now);
     for(const directory of directories){
      if(directory.kind==='hust'&&result.articles>=limits.articles)continue;
      try{
       if(directory.kind==='tencent'){
        const html=await fetch(directory.url,{publicIndex:directory.url}),preload=[...html.text.matchAll(/<link\b[^>]*href=["']([^"']+)["'][^>]*>/gi)].map(m=>plainText(m[1])).find(url=>url.includes('/dop-api/opendoc'));
        if(!preload)throw Error('discovery_directory_structure_changed');
        const url=sourceURL(new URL(preload,directory.url).href);
        if(url.origin!=='https://docs.qq.com'||url.pathname!=='/dop-api/opendoc'||url.searchParams.get('xsrf'))throw Error('discovery_directory_restricted');
        const offset=Number.isInteger(result.nextPages[directory.url]?.offset)?result.nextPages[directory.url].offset:0;
        url.searchParams.set('startrow',String(offset));url.searchParams.set('endrow',String(offset+60));
        const response=await fetch(url.href,{publicIndex:directory.url});if(response.url!==url.href)throw Error('discovery_source_identity_mismatch');
        const parsed=parsePublicSheet(response.text,directory.url,result.nextPages[directory.url]?.fields);result.discovered+=await register(key,parsed.entries);
        result.nextPages[directory.url]={offset:parsed.rows>=60&&offset<1200?offset+60:0,fields:parsed.fields};continue;
       }
       if(directory.kind!=='hust')continue;
       const valid=url=>{try{const u=sourceURL(url);return u.origin==='https://job.hust.edu.cn'&&/^\/searchJob_\d+\.do$/.test(u.pathname)&&u.search==='?fbsj=&type=2';}catch{return false;}};
       let page=valid(result.nextPages[directory.url]?.url)?result.nextPages[directory.url].url:directory.url,offset=result.nextPages[directory.url]?.offset??0;
       if(!valid(page))throw Error('discovery_source_unsupported');
       const response=await fetch(page);if(response.url!==page)throw Error('discovery_source_identity_mismatch');const rows=parseHustListing(response.text);
       for(;offset<rows.length&&result.articles<limits.articles;offset++){
        const row=rows[offset];result.articles++;try{
         const article=await fetch(row.sourceUrl);if(article.url!==row.sourceUrl)throw Error('discovery_source_identity_mismatch');
         result.discovered+=await register(key,extractRecruitmentEntries(articleBody(article.text),article.url,row.title));
        }catch(error){if(signal.aborted||error.httpStatus===429||error.message==='source_rate_limited')throw error;result.failures.push({source:row.sourceUrl,reason:error.message});}
        result.nextPages[directory.url]={url:page,offset:offset+1};
       }
       if(offset>=rows.length){const current=Number(new URL(page).pathname.match(/_(\d+)\./)[1]),next='searchJob_'+(current+1)+'.do?fbsj=&type=2';
        result.nextPages[directory.url]={url:current<50&&response.text.includes(next)?new URL(next,page).href:directory.url,offset:0};}
      }catch(error){if(outer?.aborted)throw error;result.failures.push({source:directory.url,reason:/^(source_|discovery_)/.test(error.message)?error.message:'source_fetch_failed'});}
     }
    }
    const candidates=(await store.readDiscoverySources(key)).filter(row=>!retiredPlatform(row.sourceUrl)&&row.automatic&&row.enabled&&state.sourceRemoved?.[identity(row)]!==true&&row.verification?.status!=='verified'&&
      (!row.verification?.checkedAt||now()-Date.parse(row.verification.checkedAt)>=(force?60000:86400000)))
      .sort((a,b)=>Number(a.verification?.status==='failed')-Number(b.verification?.status==='failed')).slice(0,limits.verify);
    for(const row of candidates){signal.throwIfAborted();let verification,name=row.name;
     try{
      const capture=await registry.discovery(row.adapterId).discover(row,{fetch,signal,probe:true,retryManaged:true,beforeBrowserRequest:()=>{
       signal.throwIfAborted();result.requests++;onProgress(result);
      }});
      if(!capture.items.length&&!(capture.diagnostics.sourceTotal===0&&capture.diagnostics.failed===0&&!capture.diagnostics.hasMore))throw Error(capture.diagnostics.failureReason??'discovery_source_unverified');
      verification={status:'verified',checkedAt:stamp(now),reason:null,sampleJobs:Math.min(capture.items.length,5)};
      if(capture.diagnostics.companyName)name=capture.diagnostics.companyName.slice(0,200);result.verified++;
     }catch(error){if(outer?.aborted)throw error;
      if(signal.aborted){result.failures.push({source:'directory',reason:'source_timeout'});break;}
      verification={status:'failed',checkedAt:stamp(now),reason:/^(source_|discovery_)/.test(error.message)?error.message:'source_fetch_failed',sampleJobs:0};result.failed++;}
     await store.editDiscoverySources(key,rows=>rows.map(r=>r.id===row.id?{...r,name,verification,updatedAt:stamp(now)}:r));
    }
   }catch(error){if(outer?.aborted)throw error;result.failures.push({source:'directory',reason:/^(source_|discovery_)/.test(error.message)?error.message:'source_timeout'});}
   await store.saveRecruitmentDirectory(key,result,state.revision);return result;
  }
 };
}
