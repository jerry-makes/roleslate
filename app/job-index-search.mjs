import {randomUUID} from 'node:crypto';
import {normalizeJobOpportunity} from './job-opportunities.mjs';
import {identifiesOpening} from './job-index-adapter.mjs';
import {queryJobPool} from './job-pool.mjs';

// One visible query per profile. Never keep profiles, upstream instructions or credentials in previews.
export function indexSearch({store,provider,enabled,now}){
 const current=new Map();
 let nextAllowed=0;
 function cancel(key){
  const prior=current.get(key);
  current.delete(key);
  if(prior){clearTimeout(prior.expiry);prior.controller.abort();}
 }
 async function source(key){
  if(!provider)return null;
  const state=await enabled(key);
  if(state==null)return null;
  const {name,id}=provider.source;
  return {id,name,enabled:state===true};
 }
 async function search(key,input,signal){
  if(typeof input?.q!=='string'||typeof input.filters!=='string'||Object.keys(input).sort().join()!=='filters,q'||
     !input.q.trim()||input.q.length>200||/[\r\n\0]/.test(input.q)||input.filters.length>8192)throw Error('invalid_opportunity_query');
  const filters=new URLSearchParams(input.filters);
  for(const field of ['q','page','pageSize','sort'])filters.delete(field);
  filters.set('pageSize','10');filters.set('sort','publishedDesc');
  // Normal local filters are applied here only. The connector gets the keyword alone.
  const context={now:new Date(now())};
  queryJobPool([],filters,context);
  const entry=await source(key);
  signal.throwIfAborted();
  if(!entry?.enabled)return {status:'disabled'};
  if(now()<nextAllowed)return {status:'limited',name:entry.name};
  cancel(key);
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
   // Distinct IDs may have a genuine detail alias, or just share a company portal.
   const direct=new Set();
   const unique=rows.filter((item,i)=>{
    if(found[i])return false;
    if(item.indexRecord.listingOnly||!item.indexRecord.officialUrl||!identifiesOpening(item.canonicalUrl))return true;
    if(direct.has(item.canonicalUrl))return false;
    direct.add(item.canonicalUrl);
    return true;
   });
   const selected=queryJobPool(unique,filters,context);
   session.items=new Map(selected.items.map(item=>[item.id,item]));
   session.expiry=setTimeout(()=>{if(current.get(key)===session)cancel(key);},15*60_000);
   session.expiry.unref?.();
   return {status:'ok',name:entry.name,token:session.token,items:selected.items,
     partial:page.partial,matched:page.items.length,duplicates:found.filter(Boolean).length};
  }catch(error){
   if(current.get(key)===session)current.delete(key);
   if(active.aborted)return {status:'cancelled'};
   if(error.message==='source_rate_limited'){
    const header=error.retryAfter;
    const delay=Number(header)*1000||Date.parse(header)-now()||60000;
    nextAllowed=now()+Math.max(60000,delay);
    return {status:'limited',name:entry.name};
   }
   return {status:'failed',name:entry.name};
  }
 }
 async function save(key,input){
  if(!input||Object.keys(input).sort().join()!=='id,token'||typeof input.token!=='string'||typeof input.id!=='string')throw Error('invalid_opportunity_query');
  const allowed=await source(key),session=current.get(key);
  const job=session?.items?.get(input.id);
  if(!allowed?.enabled||!job||session.token!==input.token||session.saving)throw Error('source_preview_expired');
  session.saving=true;
  try{
   const {imported,existing}=await store.importDiscoveryJobs(key,[job]);
   session.items.delete(job.id);
   return {id:imported[0]??existing[0],added:imported.length===1};
  }finally{session.saving=false;}
 }
 return {source,search,save,cancel};
}
