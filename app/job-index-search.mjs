// @ts-check
import {randomUUID} from 'node:crypto';
import {normalizeJobOpportunity} from './job-opportunities.mjs';
import {identifiesOpening} from './job-index-adapter.mjs';
import {queryJobPool} from './job-pool.mjs';

/**
 * @typedef {{id:string,name:string,enabled:boolean}} IndexSource
 * @typedef {{q:string,filters:string}} IndexRequest
 * @typedef {{id:string,token:string}} SaveRequest
 * @typedef {{siteUrl:string|null,officialUrl:string|null,listingOnly:boolean,firstSeenAt:string|null}} Attribution
 * @typedef {{title:string,sourceUrl:string,indexRecord:Attribution}} Listing
 * @typedef {ReturnType<typeof normalizeJobOpportunity> & {indexRecord:Attribution}} Opening
 * @typedef {{id:string,name:string,enabled?:boolean}} CatalogEntry
 * @typedef {{source:CatalogEntry,search:(query:string,signal:AbortSignal)=>Promise<{items:Listing[],partial:boolean}>}} Provider
 * @typedef {{
 *   discoveryDuplicates:(key:string,items:Opening[])=>Promise<(string|null)[]>,
 *   importDiscoveryJobs:(key:string,items:Opening[])=>Promise<{imported:string[],existing:string[]}>
 * }} IndexStore
 * @typedef {{status:'ok',name:string,token:string,items:Opening[],partial:boolean,
 *   matched:number,duplicates:number}|{status:'disabled'|'cancelled'}|{status:'limited'|'failed',name:string}} IndexReply
 * @typedef {{controller:AbortController,token:string,items?:Map<string,Opening>,expiry?:NodeJS.Timeout,saving?:boolean}} Session
 */

// Preserve distinct job IDs on a shared listing. Only a direct job URL can be an alias.
/** @param {Opening[]} rows @param {(string|null)[]} found */
function unsavedOpenings(rows,found){
 const direct=new Set();
 return rows.filter((item,i)=>{
  if(found[i])return false;
  if(item.indexRecord.listingOnly||!item.indexRecord.officialUrl||!identifiesOpening(item.canonicalUrl))return true;
  if(direct.has(item.canonicalUrl))return false;
  direct.add(item.canonicalUrl);
  return true;
 });
}

/** @param {IndexRequest} input */
function localFilters(input){
 if(typeof input?.q!=='string'||typeof input.filters!=='string'||Object.keys(input).sort().join()!=='filters,q'||
    !input.q.trim()||input.q.length>200||/[\r\n\0]/.test(input.q)||input.filters.length>8192)throw Error('invalid_opportunity_query');
 const filters=new URLSearchParams(input.filters);
 for(const field of ['q','page','pageSize','sort'])filters.delete(field);
 filters.set('pageSize','10');
 filters.set('sort','publishedDesc');
 return filters;
}

// One visible query per profile. Never keep profiles, upstream instructions or credentials in previews.
/** @param {{store:IndexStore,provider?:Provider|null,enabled:(key:string)=>Promise<boolean|null>,now:()=>number}} options */
export function indexSearch({store,provider,enabled,now}){
 /** @type {Map<string,Session>} */
 const current=new Map();
 let nextAllowed=0;
 /** @param {string} key */
 function cancel(key){
  const prior=current.get(key);
  current.delete(key);
  if(prior){clearTimeout(prior.expiry);prior.controller.abort();}
 }
 /** @param {string} key @returns {Promise<IndexSource|null>} */
 async function source(key){
  if(!provider)return null;
  const state=await enabled(key);
  if(state==null)return null;
  const {name,id}=provider.source;
  return {id,name,enabled:state===true};
 }
 /** @param {string} key @param {IndexRequest} input @param {AbortSignal} signal @returns {Promise<IndexReply>} */
 async function search(key,input,signal){
  const filters=localFilters(input);
  // Normal local filters are applied here only. The connector gets the keyword alone.
  const context={now:new Date(now())};
  queryJobPool([],filters,context);
  const entry=await source(key);
  signal.throwIfAborted();
  if(!entry?.enabled||!provider)return {status:'disabled'};
  if(now()<nextAllowed)return {status:'limited',name:entry.name};
  cancel(key);
  /** @type {Session} */
  const session={controller:new AbortController(),token:randomUUID()};
  const active=AbortSignal.any([signal,session.controller.signal]);
  current.set(key,session);
  try{
   const page=await provider.search(input.q.trim(),active);
   active.throwIfAborted();
   const stamp=new Date(now()).toISOString();
   const rows=page.items.map(record=>({
    ...normalizeJobOpportunity({...record,fetchedAt:stamp,lastVerifiedAt:null},{sourceId:entry.id,sourceType:'api',now:stamp}),
    indexRecord:record.indexRecord
   }));
   const found=await store.discoveryDuplicates(key,rows);
   active.throwIfAborted();
   const unique=unsavedOpenings(rows,found);
   /** @type {{items:Opening[]}} */
   const selected=queryJobPool(unique,filters,context);
   session.items=new Map(selected.items.map(item=>[item.id,item]));
   session.expiry=setTimeout(()=>{if(current.get(key)===session)cancel(key);},15*60_000);
   session.expiry.unref?.();
   return {status:'ok',name:entry.name,token:session.token,items:selected.items,
     partial:page.partial,matched:page.items.length,duplicates:found.filter(Boolean).length};
  }catch(error){
   if(current.get(key)===session)current.delete(key);
   if(active.aborted)return {status:'cancelled'};
   const problem=/** @type {{message:string,retryAfter:string}} */(error);
   if(problem.message==='source_rate_limited'){
    const header=problem.retryAfter;
    const delay=Number(header)*1000||Date.parse(header)-now()||60000;
    nextAllowed=now()+Math.max(60000,delay);
    return {status:'limited',name:entry.name};
   }
   return {status:'failed',name:entry.name};
  }
 }
 /** @param {string} key @param {SaveRequest} input */
 async function save(key,input){
  if(!input||Object.keys(input).sort().join()!=='id,token'||typeof input.token!=='string'||typeof input.id!=='string')throw Error('invalid_opportunity_query');
  const allowed=await source(key),session=current.get(key);
  const job=session?.items?.get(input.id);
  if(!allowed?.enabled||!job||!session?.items||session.token!==input.token||session.saving)throw Error('source_preview_expired');
  session.saving=true;
  try{
   const {imported,existing}=await store.importDiscoveryJobs(key,[job]);
   session.items.delete(job.id);
   return {id:imported[0]??existing[0],added:imported.length===1};
  }finally{session.saving=false;}
 }
 return {source,search,save,cancel};
}
