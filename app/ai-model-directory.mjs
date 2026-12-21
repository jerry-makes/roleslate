import {bailianHost,workbenchModel} from './public/ai-model-options.mjs';
import {createHash,randomUUID} from 'node:crypto';

const TTL=6*60*60*1000, AUTO_RETRY=2*60*1000;
const MAX_PAGES=12, MAX_BYTES=4*1024*1024;
const methods=new Set(['generateContent','countTokens','embedContent','batchEmbedContents','bidiGenerateContent','predict','predictLongRunning']);
const errors=new Set(['missing_key','authentication','permission','rate_limit','unavailable','network','timeout','unsupported','redirect','invalid_response','limit','storage']);
const modelId=/^[a-z0-9][a-z0-9._:/-]{0,199}$/i;
const isModelId=id=>typeof id==='string'&&modelId.test(id)&&!id.includes('://')&&!/^(?:sk-|AIza)/.test(id);

// Exact documented HTTPS bases only. Never try a sibling host or forward a redirect.
const BASES={
  openai:['https://api.openai.com/v1'],
  deepseek:['https://api.deepseek.com','https://api.deepseek.com/v1'],
  gemini:['https://generativelanguage.googleapis.com/v1beta/openai'],
  kimi:['https://api.moonshot.cn/v1','https://api.moonshot.ai/v1'],
  minimax:['https://api.minimax.cn/v1','https://api.minimax.io/v1'],
};
export function directoryEndpoint(connection){
  if(connection.provider==='qwen'){
    let url;try{url=new URL(connection.baseUrl);}catch{return null;}
    if(url.protocol!=='https:'||url.port||url.username||url.password||url.search||url.hash||url.pathname.replace(/\/$/,'')!=='/compatible-mode/v1'||!bailianHost(url.hostname))return null;
    return {url:new URL('/api/v1/models',url.origin),bailian:true};
  }
  if(!Object.hasOwn(BASES,connection.provider)||!BASES[connection.provider].includes(connection.baseUrl))return null;
  const gemini=connection.provider==='gemini';
  return {url:new URL(gemini?'../models':connection.baseUrl+'/models',connection.baseUrl+'/'),gemini};
}
export const catalogFingerprint=c=>createHash('sha256').update(JSON.stringify([c.id,c.version,c.provider,c.baseUrl,c.protocol,c.secretRef])).digest('hex');

function directoryChoices(models=[]){
  const visible=[],excludedIds=[];
  for(const model of models){
    if(model.text??workbenchModel(model.id))visible.push(model);
    else excludedIds.push(model.id);
  }
  return {models:visible,...(excludedIds.length?{excludedIds}:{})};
}
function textGeneration(raw,id,declared,bailian){
  if(declared&&!declared.includes('generateContent'))return false;
  const task=raw.pipeline_tag??raw.task??raw.type;
  if(['text-to-image','image-to-image','text-to-video','image-to-video','feature-extraction','text-embeddings','embedding','rerank','text-to-speech','automatic-speech-recognition','moderation'].includes(task))return false;
  const endpoints=raw.supported_endpoints;
  if(Array.isArray(endpoints)&&endpoints.length&&endpoints.every(e=>typeof e==='string'&&/^\/?(?:v1\/)?(?:images\/(?:generations|edits|variations)|videos|embeddings|rerank|moderations|audio\/(?:speech|translations|transcriptions))$/.test(e)))return false;
  // An ASR transcript is text, but its endpoint cannot answer a workbench prompt.
  if(/^(?:openai\/)?(?:whisper-\d+|gpt-4o(?:-mini)?-transcribe)(?:-|$)/i.test(id))return false;
  const outputs=raw.output_modalities??raw.outputModalities??raw.supportedOutputModalities??raw.architecture?.output_modalities;
  if(Array.isArray(outputs)&&outputs.length&&outputs.every(x=>typeof x==='string'))return outputs.some(x=>x.toLowerCase()==='text');
  if(bailian&&Array.isArray(raw.capabilities)&&raw.capabilities.length)return raw.capabilities.includes('TG');
  if(['text-generation','image-text-to-text','audio-text-to-text','text2text-generation'].includes(task))return true;
}
// A catalog may omit a saved deployment or stop publishing its output metadata.
// Keep explicit negative evidence for that deployment until the provider declares text output.
function retainExclusions(fresh,previous,configured){
  const byId=new Map(fresh.map(model=>[model.id,model]));
  for(const model of previous){
    if(model.text!==false||!configured.has(model.id))continue;
    const next=byId.get(model.id);
    if(next){if(next.text===undefined)next.text=false;}
    else byId.set(model.id,{id:model.id,text:false});
  }
  return [...byId.values()];
}
function narrowModel(model){
  if(!isModelId(model?.id))return null;
  const capacity={};
  for(const key of ['contextTokens','outputTokens'])if(Number.isSafeInteger(model[key])&&model[key]>0)capacity[key]=model[key];
  return {id:model.id,...capacity,...(typeof model.text==='boolean'?{text:model.text}:{}),...(model.imageInput===true?{imageInput:true}:{}),
    ...(Array.isArray(model.methods)?{methods:[...methods].filter(m=>model.methods.includes(m))}:{})};
}
export function validateCatalogCache(value){
  if(!value||typeof value!=='object'||!/^[a-f0-9]{64}$/.test(value.fingerprint??''))return null;
  const stamp=value=>Number.isSafeInteger(value)&&value>0&&value<8.64e15?value:null;
  const successAt=stamp(value.successAt);
  const models=successAt&&Array.isArray(value.models)?value.models.map(narrowModel).filter(Boolean):[];
  const p=value.cursor;
  const cursor=p&&Number.isSafeInteger(p.page)&&p.page>=0&&Number.isSafeInteger(p.received)&&p.received>=0&&
    typeof p.token==='string'&&p.token.length<=8192&&Array.isArray(p.visited)&&p.visited.every(v=>/^[a-f0-9]{64}$/.test(v))?
    {page:p.page,received:p.received,token:p.token,visited:p.visited}:null;
  return {fingerprint:value.fingerprint,models,...(cursor?{cursor}:{}),successAt,attemptAt:stamp(value.attemptAt),
    error:errors.has(value.error)?value.error:null,retryAt:stamp(value.retryAt)};
}
const fail=(code,retryAt)=>Object.assign(new Error(code),{retryAt});
const discard=response=>{void response.body?.cancel().catch(()=>{});};
async function boundedJson(response,budget){
  const declared=Number(response.headers.get('content-length'));
  if(declared>budget.remaining){discard(response);throw fail('limit');}
  if(!response.body)throw fail('invalid_response');
  const reader=response.body.getReader(),chunks=[];
  try{
    for(;;){
      const {done,value}=await reader.read();if(done)break;
      budget.remaining-=value.byteLength;if(budget.remaining<0)throw fail('limit');
      chunks.push(Buffer.from(value));
    }
    try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw fail('invalid_response');}
  }finally{void reader.cancel().catch(()=>{});}
}
function retryAfter(value,now){
  const time=/^\d+$/.test(value??'')?now+Number(value)*1000:Date.parse(value??'');
  return Number.isSafeInteger(time)&&time>now&&time<8.64e15?time:now+30_000;
}
function keepDirectoryProgress(previous, candidate, code) {
  if (!candidate.cursor || !['rate_limit','network','unavailable','timeout'].includes(code)) return false;
  // An interrupted fresh refresh must not displace a previously complete, usable catalog.
  return !!previous?.cursor || !(previous?.models?.length);
}

async function fetchDirectory(connection,endpoint,secret,fetchImpl,signal,now,previous,checkpoint){
  const {url,gemini,bailian}=endpoint,headers=gemini?{'x-goog-api-key':secret}:{authorization:'Bearer '+secret};
  const cursor=previous?.cursor;
  const budget={remaining:MAX_BYTES},seen=new Set(cursor?.visited),models=new Map((cursor?previous.models:[]).map(m=>[m.id,m]));
  const startPage=cursor?.page??0;
  if(gemini&&cursor?.token)url.searchParams.set('pageToken',cursor.token);
  const save=(page,received,token)=>checkpoint({models:[...models.values()],cursor:{page,received,token,visited:[...seen]}});

  if(gemini)url.searchParams.set('pageSize','100');
  let received=cursor?.received??0;
  if(bailian){url.searchParams.set('capabilities','TG');url.searchParams.set('page_size','100');}
  for(let page=startPage;page-startPage<MAX_PAGES;page++){
    if(bailian)url.searchParams.set('page_no',String(page+1));
    signal.throwIfAborted();
    const response=await fetchImpl(url.href,{method:'GET',redirect:'manual',credentials:'omit',headers,signal});
    if(response.redirected||response.type==='opaqueredirect'||response.status>=300&&response.status<400){discard(response);throw fail('redirect');}
    if(!response.ok){
      let code=({401:'authentication',403:'permission',429:'rate_limit',404:'unsupported',405:'unsupported',501:'unsupported'})[response.status]??(response.status>=500?'unavailable':'invalid_response');
      if(gemini&&response.status===400){
        const diagnostic=await boundedJson(response,{remaining:32*1024}).catch(()=>null);
        if(Array.isArray(diagnostic?.error?.details)&&diagnostic.error.details.some(d=>d?.reason==='API_KEY_INVALID'))code='authentication';
      }else discard(response);
      throw fail(code,code==='rate_limit'?retryAfter(response.headers.get('retry-after'),now()):null);
    }
    let body;
    try{body=await boundedJson(response,budget);}
    catch(e){if(e.message==='limit'&&page>startPage)return null;throw e;}
    signal.throwIfAborted();
    const rows=bailian?body?.output?.models:gemini?body?.models??(body&&Object.keys(body).every(k=>k==='nextPageToken')?[]:null):body?.data;
    if(!Array.isArray(rows))throw fail('invalid_response');
    for(const raw of rows){
      const id=bailian?raw?.model:gemini&&typeof raw?.name==='string'&&raw.name.startsWith('models/')?raw.name.slice(7):gemini?null:raw?.id;
      if(!isModelId(id)||id===secret||secret.length>=8&&id.includes(secret))throw fail('invalid_response');
      if(bailian&&models.has(id))throw fail('invalid_response');
      const declared=Array.isArray(raw.supportedGenerationMethods)?raw.supportedGenerationMethods:null;

      const deepseek=connection.provider==='deepseek';
      models.set(id,narrowModel({id,methods:gemini?declared:null,
        contextTokens:raw.context_length??raw.context_window??raw.inputTokenLimit,
        outputTokens:raw.max_output_tokens??raw.outputTokenLimit,
        text:textGeneration(raw,id,gemini?declared:null,bailian),
        imageInput:deepseek&&Array.isArray(raw.input_modalities)&&raw.input_modalities.includes('image')||connection.provider==='kimi'&&raw.supports_image_in===true}));
    }
    if(bailian){
      const {total,page_no}=body.output;
      if(body.success===false||!Number.isSafeInteger(total)||total<0||page_no!==undefined&&page_no!==page+1)throw fail('invalid_response');
      received+=rows.length;
      if(received>total)throw fail('invalid_response');
      if(received===total)return [...models.values()];
      if(!rows.length)throw fail('invalid_response');
      save(page+1,received,'');
      continue;
    }
    if(!gemini||body.nextPageToken===undefined||body.nextPageToken==='')return [...models.values()];
    const token=body.nextPageToken;
    if(typeof token!=='string'||!token||token.length>8192||seen.has(createHash('sha256').update(token).digest('hex'))||token===secret||secret.length>=8&&token.includes(secret))throw fail('invalid_response');
    seen.add(createHash('sha256').update(token).digest('hex'));url.searchParams.set('pageToken',token);save(page+1,received,token);
  }
  return null; // The existing refresh control requests the next group of pages.
}

export function createModelDirectory({store,vault,fetchImpl,now,enabled}){
  const pending=new Map(),queue=[];let active=0,suspended=false,closed=false;
  const current=async(key,id,version)=>{
    const connection=(await store.readAISettings(key)).connections?.find(c=>c.id===id);
    if(!connection)throw Error('ai_connection_required');
    if(version!=null&&connection.version!==version)throw Error('ai_configuration_changed');
    return connection;
  };
  const slot=(key,id)=>JSON.stringify([key,id]);
  const cached=async(key,c)=>store.readAIModelCatalog(key).then(rows=>
    rows.find(row=>row.id===c.id&&row.fingerprint===catalogFingerprint(c))??null,()=>({error:'storage'}));
  const available=c=>enabled&&vault?.available()&&directoryEndpoint(c);
  function summary(c,value,error=value?.error??null){
    return {connectionId:c.id,version:c.version,...(value?.cursor?{hasMore:true}:{}),canRefresh:!!available(c),...directoryChoices(value?.models),updatedAt:value?.successAt??null,
      stale:!!value?.successAt&&(!!error||now()-value.successAt>=TTL),error,retryAt:value?.retryAt??null};
  }
  async function read(key,id,version){
    const c=await current(key,id,version),value=await cached(key,c);
    return summary(c,value,!directoryEndpoint(c)?'unsupported':!enabled||!vault?.available()?'missing_key':value?.error??null);
  }
  function drain(){
    while(!closed&&!suspended&&active<2&&queue.length){
      const job=queue.shift();active++;
      job.run().then(job.resolve,job.reject).finally(()=>{
        active--;if(pending.get(job.slot)===job)pending.delete(job.slot);drain();
      });
    }
  }
  async function refresh(key,id,{version,force=false,afterSave=false}={}){
    const c=await current(key,id,version),value=await cached(key,c);
    if(!available(c))return summary(c,value,!directoryEndpoint(c)?'unsupported':'missing_key');
    if(closed||suspended)return summary(c,value,'unavailable');
    if(value?.error==='storage')return summary(c,value);
    const fingerprint=catalogFingerprint(c),identity=slot(key,id),existing=pending.get(identity);
    if(existing?.fingerprint===fingerprint)return existing.promise;
    if(value?.retryAt>now()||!force&&!afterSave&&value&&(value.error?now()-value.attemptAt<AUTO_RETRY:now()-value.successAt<TTL))return summary(c,value);
    if(queue.length>=16)return summary(c,value,'unavailable');
    const controller=new AbortController();
    const assertCurrent=async()=>{
      controller.signal.throwIfAborted();
      if(catalogFingerprint(await current(key,id,version))!==fingerprint)throw Error('ai_configuration_changed');
      controller.signal.throwIfAborted();
    };
    const run=async()=>{
      await assertCurrent();
      const timeout=AbortSignal.timeout(9000),signal=AbortSignal.any([controller.signal,timeout]);
      let next={...value,fingerprint,models:value?.models??[],successAt:value?.successAt??null,error:null,retryAt:null};
      try{
        const secret=await vault.read(key,c.secretRef).catch(()=>null);
        if(!secret)throw fail('missing_key');
        await assertCurrent();
        const fresh=await fetchDirectory(c,directoryEndpoint(c),secret,fetchImpl,signal,now,value,step=>{
          Object.assign(next,step,{successAt:now()});
        });
        if(fresh)delete next.cursor;
        if(!fresh){/* bounded batch with a saved continuation */}
        else if(value?.models?.some(model=>model.text===false)){
          const saved=await store.readAISettings(key).catch(()=>{throw fail('storage');});
          const configured=new Set(saved.models.filter(model=>model.connectionId===c.id).map(model=>model.modelId));
          next.models=retainExclusions(fresh,value.models,configured);
        }else next.models=fresh;
        next.successAt=now();
      }catch(error){
        if(controller.signal.aborted)throw Error('ai_configuration_changed');
        const code=timeout.aborted?'timeout':errors.has(error?.message)?error.message:'network';
        if(!keepDirectoryProgress(value,next,code))next={...value,fingerprint,successAt:value?.successAt??null,models:value?.models??[]};
        next.error=code;
        next.retryAt=next.error==='rate_limit'?error.retryAt:null;
      }
      await assertCurrent();
      next.attemptAt=now();
      let written;
      try{written=await store.writeAIModelCatalog(key,id,next);}catch{return summary(c,value,'storage');}
      if(!written)throw Error('ai_configuration_changed');
      return summary(c,next);
    };
    let resolve,reject;
    const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
    const job={slot:identity,fingerprint,controller,run,promise,resolve,reject};
    pending.set(identity,job);queue.push(job);drain();
    return promise;
  }
  async function changed(key,c,previous){
    const id=c?.id??previous?.id,old=pending.get(slot(key,id));
    if(old&&(!c||old.fingerprint!==catalogFingerprint(c)))old.controller.abort();
    await store.pruneAIModelCatalog(key).catch(()=>{});
  }
  const previews=new Map();
  const previewIdentity=(key,input)=>createHash('sha256').update(JSON.stringify([key,input.draftId??null,input.provider,input.baseUrl,input.protocol,input.apiKey])).digest('hex');
  const cleanPreviews=()=>{for(const [id,item] of previews)if(item.expires<=now())previews.delete(id);};
  async function preview(key,input){
    cleanPreviews();
    const endpoint=directoryEndpoint(input);
    if(!endpoint||!enabled||!vault?.available())return {error:endpoint?'missing_key':'unsupported',models:[],canRefresh:!!endpoint};
    if(typeof input.apiKey!=='string'||!input.apiKey.trim()||input.apiKey.length>8192)throw Error('ai_key_required');
    const identity=previewIdentity(key,input);
    let previous;
    for(const [id,item] of previews)if(item.identity===identity){
      if(!input.force||!item.result||item.result.retryAt>now())return item.pending;
      previous=item.result;previews.delete(id);
    }
    if(closed||suspended||previews.size>=32||[...previews.values()].filter(p=>!p.result).length>=2)return {error:'unavailable',models:[],canRefresh:true};
    const id=randomUUID(),controller=new AbortController(),item={identity,controller,expires:now()+600000};previews.set(id,item);
    const timeout=AbortSignal.timeout(9000);
    item.pending=(async()=>{
      const result={previewId:id,models:[],error:null,updatedAt:null,canRefresh:true};
      try{
        const fresh=await fetchDirectory(input,endpoint,input.apiKey,fetchImpl,AbortSignal.any([controller.signal,timeout]),now,previous,step=>Object.assign(result,step,{updatedAt:now()}));
        if(fresh){result.models=fresh;delete result.cursor;}
        result.updatedAt=now();
      }catch(error){const code=timeout.aborted?'timeout':errors.has(error?.message)?error.message:'network';if(!keepDirectoryProgress(previous,result,code)){result.models=previous?.models??[];result.updatedAt=previous?.updatedAt??null;result.cursor=previous?.cursor;}if(result.updatedAt)result.stale=true;result.error=code;result.retryAt=error.retryAt??null;}
      item.result=result;
      const {cursor,...visible}=result;return {...visible,...(cursor?{hasMore:true}:{}),...directoryChoices(result.models)};
    })();
    return item.pending;
  }
  function previewResult(key,input){
    cleanPreviews();const found=previews.get(input.previewId);
    return found?.identity===previewIdentity(key,input)?found.result:null;
  }
  async function adopt(key,c,result){
    const value={fingerprint:catalogFingerprint(c),models:result.models,...(result.cursor?{cursor:result.cursor}:{}),successAt:result.updatedAt,attemptAt:now(),error:result.error,retryAt:result.retryAt??null};
    await store.writeAIModelCatalog(key,c.id,value);previews.delete(result.previewId);
  }
  function pause(){
    for(const item of previews.values())item.controller.abort();
    previews.clear();
    suspended=true;
    for(const job of pending.values())job.controller.abort();
    for(const job of queue.splice(0)){
      job.reject(Error('ai_configuration_changed'));
      if(pending.get(job.slot)===job)pending.delete(job.slot);
    }
    return Promise.allSettled([...pending.values()].map(job=>job.promise));
  }
  return {summary,read,refresh,preview,previewResult,adopt,changed,pause,resume(){suspended=false;drain();},close(){closed=true;void pause();}};
}
