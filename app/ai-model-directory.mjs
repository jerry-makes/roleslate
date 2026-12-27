// @ts-check
/**
 * @typedef {import('./ai-catalog-state.mjs').CachedDirectory} Directory
 * @typedef {{error:'storage'}} ReadFailure
 * @typedef {import('./ai-catalog-state.mjs').Progress} Progress
 * @typedef {import('./ai-directory-pages.mjs').Service & {protocol:string}} Target
 * @typedef {Target & {id:string, version:number, secretRef:string}} Connection
 * @typedef {Target & {draftId?:string,apiKey:string,force?:boolean}} Draft
 * @typedef {ReturnType<typeof directoryChoices> & {
 *   connectionId:string,version:number,hasMore?:boolean,canRefresh:boolean,
 *   updatedAt:number|null,stale:boolean,error:string|null,retryAt:number|null
 * }} DirectoryView
 * @typedef {Progress & {
 *   previewId:string, updatedAt:number|null, canRefresh:boolean,
 *   error:string|null, stale?:boolean, retryAt?:number|null
 * }} Preview
 * @typedef {{
 *   controller:AbortController, identity:string, expires:number, result?:Preview,
 *   pending?:Promise<Omit<Preview,'cursor'> & ReturnType<typeof directoryChoices> & {hasMore?:boolean}>
 * }} PreviewSession
 * @typedef {{
 *   store:{
 *     readAISettings:(key:string)=>Promise<{connections?:Connection[],models:{connectionId?:string,modelId:string}[]}>,
 *     readAIModelCatalog:(key:string)=>Promise<(Directory & {id:string})[]>,
 *     writeAIModelCatalog:(key:string,id:string,catalog:Directory)=>Promise<boolean>,
 *     pruneAIModelCatalog:(key:string)=>Promise<unknown>
 *   },
 *   vault:{read:(key:string,ref:string)=>Promise<string|null>,available:()=>boolean},
 *   fetchImpl:typeof fetch, now:()=>number, enabled:boolean
 * }} Dependencies
 * @typedef {{message?:string,retryAt?:number|null}} Failure
 */
import {directoryFailure} from './ai-catalog-state.mjs';
export {validateCatalogCache} from './ai-catalog-state.mjs';
import {directoryChoices,retainExclusions} from './ai-directory-choices.mjs';
import {directoryEndpoint, fail, fetchDirectory} from './ai-directory-pages.mjs';
export {directoryEndpoint};
import {createHash,randomUUID} from 'node:crypto';

/** @param {Directory|ReadFailure|null} value @returns {value is ReadFailure} */
const storageFailed=value=>value?.error==='storage';
const TTL=6*60*60*1000, AUTO_RETRY=2*60*1000;
/** @param {Connection} c */
export const catalogFingerprint=c=>createHash('sha256').update(JSON.stringify([c.id,c.version,c.provider,c.baseUrl,c.protocol,c.secretRef])).digest('hex');

/** @param {()=>boolean} paused */
function directoryQueue(paused){
  /** @typedef {{
   *   slot:string, fingerprint:string, controller:AbortController,
   *   run:()=>Promise<DirectoryView>, promise:Promise<DirectoryView>,
   *   resolve:(result:DirectoryView)=>void, reject:(reason:unknown)=>void
   * }} Job */
  /** @type {Map<string,Job>} */
  const pending=new Map();
  /** @type {Job[]} */
  const waiting=[];
  let active=0;
  // A replacement may already be in the same slot when an older request settles.
  /** @param {Job} job */
  function release(job){
    if(pending.get(job.slot)===job)pending.delete(job.slot);
  }
  function drain(){
    while(!paused()&&active<2&&waiting.length){
      const job=waiting.shift();
      if(!job)break;
      active++;
      job.run().then(job.resolve,job.reject).finally(()=>{
        active--;
        release(job);
        drain();
      });
    }
  }
  return {
    /** @param {string} slot @param {string} fingerprint */
    matching(slot,fingerprint){
      const job=pending.get(slot);
      if(job?.fingerprint===fingerprint)return job.promise;
    },
    full:()=>waiting.length>=16,
    drain,
    /** @param {string} slot @param {string} fingerprint @param {AbortController} controller @param {Job['run']} run */
    enqueue(slot,fingerprint,controller,run){
      const callbacks=/** @type {Pick<Job,'resolve'|'reject'>} */({});
      /** @type {Promise<DirectoryView>} */
      const promise=new Promise((resolve,reject)=>{callbacks.resolve=resolve;callbacks.reject=reject;});
      const job={slot,fingerprint,controller,run,promise,...callbacks};
      pending.set(slot,job);
      waiting.push(job);
      drain();
      return promise;
    },
    /** @param {string} slot @param {Connection|null|undefined} current */
    invalidate(slot,current){
      const job=pending.get(slot);
      if(job&&(!current||job.fingerprint!==catalogFingerprint(current)))job.controller.abort();
    },
    cancel(){
      for(const job of pending.values())job.controller.abort();
      for(const job of waiting.splice(0)){
        job.reject(Error('ai_configuration_changed'));
        release(job);
      }
      return Promise.allSettled([...pending.values()].map(job=>job.promise));
    }
  };
}

/** @param {Dependencies} dependencies */
export function createModelDirectory({store,vault,fetchImpl,now,enabled}){
  let suspended=false,closed=false;
  const jobs=directoryQueue(()=>closed||suspended);
  /** @param {string} key @param {string} id @param {number} [version] */
  const current=async(key,id,version)=>{
    const connection=(await store.readAISettings(key)).connections?.find(c=>c.id===id);
    if(!connection)throw Error('ai_connection_required');
    if(version!=null&&connection.version!==version)throw Error('ai_configuration_changed');
    return connection;
  };
  /** @param {string} key @param {string|undefined} id */
  const slot=(key,id)=>JSON.stringify([key,id]);
  /** @param {string} key @param {Connection} c @returns {Promise<Directory|null|ReadFailure>} */
  const cached=async(key,c)=>store.readAIModelCatalog(key).then(rows=>
    rows.find(row=>row.id===c.id&&row.fingerprint===catalogFingerprint(c))??null,()=>({error:'storage'}));
  /** @param {Connection} c */
  const available=c=>enabled&&vault?.available()&&directoryEndpoint(c);
  /** @param {Connection} c @param {Partial<Directory>|null|undefined} value @param {string|null} [error] @returns {DirectoryView} */
  function summary(c,value,error=value?.error??null){
    return {connectionId:c.id,version:c.version,...(value?.cursor?{hasMore:true}:{}),canRefresh:!!available(c),...directoryChoices(value?.models),updatedAt:value?.successAt??null,
      stale:!!value?.successAt&&(!!error||now()-value.successAt>=TTL),error,retryAt:value?.retryAt??null};
  }
  /** @param {string} key @param {string} id @param {number} [version] */
  async function read(key,id,version){
    const c=await current(key,id,version),value=await cached(key,c);
    return summary(c,value,!directoryEndpoint(c)?'unsupported':!enabled||!vault?.available()?'missing_key':value?.error??null);
  }
  /** @param {string} key @param {string} id @param {{version?:number,force?:boolean,afterSave?:boolean}} [options] */
  async function refresh(key,id,{version,force=false,afterSave=false}={}){
    const c=await current(key,id,version),value=await cached(key,c);
    if(!available(c))return summary(c,value,!directoryEndpoint(c)?'unsupported':'missing_key');
    if(closed||suspended)return summary(c,value,'unavailable');
    if(storageFailed(value))return summary(c,value);
    const fingerprint=catalogFingerprint(c),identity=slot(key,id),existing=jobs.matching(identity,fingerprint);
    if(existing)return existing;
    if(Number(value?.retryAt)>now()||!force&&!afterSave&&value&&(value.error?now()-Number(value.attemptAt)<AUTO_RETRY:now()-Number(value.successAt)<TTL))return summary(c,value);
    if(jobs.full())return summary(c,value,'unavailable');
    const controller=new AbortController();
    const assertCurrent=async()=>{
      controller.signal.throwIfAborted();
      if(catalogFingerprint(await current(key,id,version))!==fingerprint)throw Error('ai_configuration_changed');
      controller.signal.throwIfAborted();
    };
    const run=async()=>{
      await assertCurrent();
      const timeout=AbortSignal.timeout(9000),signal=AbortSignal.any([controller.signal,timeout]);
      /** @type {Omit<Directory,'attemptAt'|'error'|'retryAt'> & Partial<Directory>} */
      let next={...value,fingerprint,models:value?.models??[],successAt:value?.successAt??null,error:null,retryAt:null};
      try{
        const secret=await vault.read(key,c.secretRef).catch(()=>null);
        if(!secret)throw fail('missing_key');
        await assertCurrent();
        const fresh=await fetchDirectory(c,/** @type {import('./ai-directory-pages.mjs').Endpoint} */(directoryEndpoint(c)),secret,fetchImpl,signal,now,value,step=>{
          Object.assign(next,step,{successAt:now()});
        });
        // A bounded batch retains its continuation until all pages are available.
        if(fresh){
          delete next.cursor;
          if(value?.models?.some(model=>model.text===false)){
            const saved=await store.readAISettings(key).catch(()=>{throw fail('storage');});
            const configured=new Set(saved.models.filter(model=>model.connectionId===c.id).map(model=>model.modelId));
            next.models=retainExclusions(fresh,value.models,configured);
          }else next.models=fresh;
        }
        next.successAt=now();
      }catch(cause){
        const error=/** @type {Failure} */(cause);
        if(controller.signal.aborted)throw Error('ai_configuration_changed');
        const {code,keep}=directoryFailure(value,next,error,timeout.aborted);
        if(!keep)next={...value,fingerprint,successAt:value?.successAt??null,models:value?.models??[]};
        next.error=code;
        next.retryAt=next.error==='rate_limit'?error.retryAt:null;
      }
      await assertCurrent();
      next.attemptAt=now();
      let written;
      try{written=await store.writeAIModelCatalog(key,id,/** @type {Directory} */(next));}catch{return summary(c,value,'storage');}
      if(!written)throw Error('ai_configuration_changed');
      return summary(c,next);
    };
    return jobs.enqueue(identity,fingerprint,controller,run);
  }
  /** @param {string} key @param {Connection|null|undefined} c @param {Connection|null|undefined} previous */
  async function changed(key,c,previous){
    jobs.invalidate(slot(key,c?.id??previous?.id),c);
    await store.pruneAIModelCatalog(key).catch(()=>{});
  }
  /** @type {Map<string,PreviewSession>} */
  const previews=new Map();
  /** @param {string} key @param {Draft} input */
  const previewIdentity=(key,input)=>createHash('sha256').update(JSON.stringify([key,input.draftId??null,input.provider,input.baseUrl,input.protocol,input.apiKey])).digest('hex');
  const cleanPreviews=()=>{for(const [id,item] of previews)if(item.expires<=now())previews.delete(id);};
  /** @param {string} key @param {Draft} input */
  async function preview(key,input){
    cleanPreviews();
    const endpoint=directoryEndpoint(input);
    if(!endpoint||!enabled||!vault?.available())return {error:endpoint?'missing_key':'unsupported',models:[],canRefresh:!!endpoint};
    if(typeof input.apiKey!=='string'||!input.apiKey.trim()||input.apiKey.length>8192)throw Error('ai_key_required');
    const identity=previewIdentity(key,input);
    let previous;
    for(const [id,item] of previews)if(item.identity===identity){
      if(!input.force||!item.result||Number(item.result.retryAt)>now())return item.pending;
      previous=item.result;previews.delete(id);
    }
    if(closed||suspended||previews.size>=32||[...previews.values()].filter(p=>!p.result).length>=2)return {error:'unavailable',models:[],canRefresh:true};
    const id=randomUUID(),controller=new AbortController();
    /** @type {PreviewSession} */
    const item={identity,controller,expires:now()+600000};
    previews.set(id,item);
    const timeout=AbortSignal.timeout(9000);
    item.pending=(async()=>{
      /** @type {Preview} */
      const result={previewId:id,models:[],error:null,updatedAt:null,canRefresh:true};
      try{
        const fresh=await fetchDirectory(input,endpoint,input.apiKey,fetchImpl,AbortSignal.any([controller.signal,timeout]),now,previous,step=>Object.assign(result,step,{updatedAt:now()}));
        if(fresh){result.models=fresh;delete result.cursor;}
        result.updatedAt=now();
      }catch(cause){
        const error=/** @type {Failure} */(cause);
        const {code,keep}=directoryFailure(previous,result,error,timeout.aborted);
        if(!keep){
          result.models=previous?.models??[];
          result.updatedAt=previous?.updatedAt??null;
          result.cursor=previous?.cursor;
        }
        if(result.updatedAt)result.stale=true;
        result.error=code;
        result.retryAt=error.retryAt??null;
      }
      item.result=result;
      const {cursor,...visible}=result;return {...visible,...(cursor?{hasMore:true}:{}),...directoryChoices(result.models)};
    })();
    return item.pending;
  }
  /** @param {string} key @param {Draft & {previewId:string}} input */
  function previewResult(key,input){
    cleanPreviews();const found=previews.get(input.previewId);
    return found?.identity===previewIdentity(key,input)?found.result:null;
  }
  /** @param {string} key @param {Connection} c @param {Preview} result */
  async function adopt(key,c,result){
    const value={fingerprint:catalogFingerprint(c),models:result.models,...(result.cursor?{cursor:result.cursor}:{}),successAt:result.updatedAt,attemptAt:now(),error:result.error,retryAt:result.retryAt??null};
    await store.writeAIModelCatalog(key,c.id,value);previews.delete(result.previewId);
  }
  function pause(){
    for(const item of previews.values())item.controller.abort();
    previews.clear();
    suspended=true;
    return jobs.cancel();
  }
  return {summary,read,refresh,preview,previewResult,adopt,changed,pause,resume(){suspended=false;jobs.drain();},close(){closed=true;void pause();}};
}
