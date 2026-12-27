// @ts-check
import {createHash} from 'node:crypto';
import {bases,bailianHost} from './public/ai-model-options.mjs';
import {isModelId,narrowModel,retryAfter} from './ai-catalog-state.mjs';
import {advertisedModel} from './ai-directory-choices.mjs';

/**
 * @typedef {import('./ai-catalog-state.mjs').Progress} Progress
 * @typedef {import('./ai-catalog-state.mjs').Model} Model
 * @typedef {{baseUrl:string,provider:string}} Service
 * @typedef {{url:URL,gemini?:boolean,bailian?:boolean}} Endpoint
 * @typedef {import('../ui/src/catalog-contract.ts').ProviderFields & {model?:unknown,id?:unknown,name?:unknown}} Row
 * @typedef {{
 *   error?:{details?:{reason?:string}[]},data?:Row[],models?:Row[],
 *   output?:{models?:Row[],total:number,page_no?:number},
 *   success?:boolean,nextPageToken?:unknown
 * }} Page
 */
const MAX_PAGES=12, MAX_BYTES=4*1024*1024;
// Exact documented HTTPS bases only. Never try a sibling host or forward a redirect.
/** @type {Record<string,string[]>} */
const BASES={
  openai:[bases.openai],
  deepseek:[bases.deepseek,bases.deepseek+'/v1'],
  gemini:[bases.gemini],
  kimi:[bases.kimiChina,bases.kimiGlobal],
  minimax:[bases.minimaxChina,bases.minimaxGlobal],
};
/** @param {Service} connection @returns {Endpoint|null} */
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

/** @param {string} code @param {number|null} [retryAt] */
export const fail=(code,retryAt)=>Object.assign(new Error(code),{retryAt});
/** @param {Response} response */
const discard=response=>{void response.body?.cancel().catch(()=>{});};
/** @param {Response} response @param {{remaining:number}} budget @returns {Promise<Page>} */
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
const byStatus=/** @type {Record<number,string>} */({
  401:'authentication',403:'permission',429:'rate_limit',404:'unsupported',405:'unsupported',501:'unsupported'
});

/**
 * @param {Service} connection
 * @param {Endpoint} endpoint
 * @param {string} secret
 * @param {typeof fetch} fetchImpl
 * @param {AbortSignal} signal
 * @param {()=>number} now
 * @param {Progress|null|undefined} previous
 * @param {(step:Progress)=>void} checkpoint
 * @returns {Promise<Model[]|null>}
 */
export async function fetchDirectory(connection,endpoint,secret,fetchImpl,signal,now,previous,checkpoint){
  const {url,gemini,bailian}=endpoint;
  /** @type {Record<string,string>} */
  const headers=gemini?{'x-goog-api-key':secret}:{authorization:'Bearer '+secret};
  const cursor=previous?.cursor;
  const budget={remaining:MAX_BYTES},seen=new Set(cursor?.visited),models=new Map((cursor&&previous?previous.models:[]).map(m=>[m.id,m]));
  const startPage=cursor?.page??0;
  if(gemini&&cursor?.token)url.searchParams.set('pageToken',cursor.token);
  /** @param {number} page @param {number} received @param {string} token */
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
      let code=byStatus[response.status]??(response.status>=500?'unavailable':'invalid_response');
      if(gemini&&response.status===400){
        const diagnostic=await boundedJson(response,{remaining:32*1024}).catch(()=>null);
        if(Array.isArray(diagnostic?.error?.details)&&diagnostic.error.details.some(d=>d?.reason==='API_KEY_INVALID'))code='authentication';
      }else discard(response);
      throw fail(code,code==='rate_limit'?retryAfter(response.headers.get('retry-after'),now()):null);
    }
    let body;
    try{body=await boundedJson(response,budget);}
    catch(e){if(/** @type {Error} */(e).message==='limit'&&page>startPage)return null;throw e;}
    signal.throwIfAborted();
    const rows=bailian?body?.output?.models:gemini?body?.models??(body&&Object.keys(body).every(k=>k==='nextPageToken')?[]:null):body?.data;
    if(!Array.isArray(rows))throw fail('invalid_response');
    for(const raw of rows){
      const id=bailian?raw?.model:gemini&&typeof raw?.name==='string'&&raw.name.startsWith('models/')?raw.name.slice(7):gemini?null:raw?.id;
      if(!isModelId(id)||id===secret||secret.length>=8&&id.includes(secret))throw fail('invalid_response');
      if(bailian&&models.has(id))throw fail('invalid_response');
      // Identifier validation above guarantees the projection retains this row.
      const model=narrowModel(advertisedModel(raw,id,connection.provider,!!gemini,!!bailian));
      models.set(id,/** @type {Model} */(model));
    }
    if(bailian){
      const {total,page_no}=/** @type {NonNullable<Page['output']>} */(body.output);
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
