// @ts-check
/**
 * @typedef {Omit<RequestInit,'headers'|'body'> & {body?:string,headers?:Record<string,string>,optimizationSignature?:string}} RequestOptions
 * @typedef {{jobAnalysis?:boolean,verifyLegacyRecipient?:boolean,authorizationSignal?:AbortSignal}} Authorization
 * @typedef {typeof globalThis & {desktopAPI?:{status():Promise<{configured:boolean}>}}} DesktopHost
 */
import { TASK_ACTIONS } from '../task-actions.mjs';

// Editors can outlive a profile change in another tab. Bind each request
// to the profile whose records are on the screen, including deferred saves.
/** @param {string|null|undefined} owner */
export function checkedProfileKey(owner){
  if(!owner||owner!==localStorage.getItem('career-profile-local-key'))throw Object.assign(Error('档案已切换，未保存。请保留输入，重新打开原档案。'),{profileChanged:true});
  return owner;
}

/** @param {string} path @param {RequestOptions} [options] @param {Authorization} [context] */
export async function requireDesktopAI(path, options, {jobAnalysis = false, verifyLegacyRecipient, authorizationSignal} = {}) {
  if (options?.method !== 'POST' ||
      !(TASK_ACTIONS.has(path) || ['/api/stage-a', '/api/analyze', '/api/update', '/api/profile/tasks','/api/profile/agent/message','/api/profile/resumes/rewrite','/api/profile/resumes/optimize'].includes(path))) return;
  if(globalThis.document){
    const signal=authorizationSignal??options.signal;
    signal?.throwIfAborted();
    const headers={'x-profile-key':localStorage.getItem('career-profile-local-key')??''};
    /** @param {string} url @param {unknown} [input] */
    const api=async(url,input)=>{const r=await fetch(url,{signal,method:input===undefined?'GET':'POST',headers:{...headers,...(input===undefined?{}:{'content-type':'application/json'})},...(input===undefined?{}:{body:JSON.stringify(input)})});const result=await r.json();if(!r.ok)throw Error(result.error);return result;};
    const materialsScope=/** @type {DesktopHost} */(globalThis).desktopAPI&&['/api/analyze','/api/update'].includes(path)?'analysisFacts':undefined;
    const combined=(jobAnalysis||materialsScope)&&/** @type {DesktopHost} */(globalThis).desktopAPI;
    const config=combined?await api('/api/profile/ai-models',{action:'describeJobAnalysis',materialsScope}):
      await (await fetch('/api/app-configuration',{headers,signal})).json();
    if (verifyLegacyRecipient && !config.modelExecution) {
      if (config.error || !config.provider) throw Error(config.error || 'configuration_required');
      const current = await api('/api/app-configuration');
      if (current.modelExecution || current.provider !== config.provider || current.model !== config.model)
        throw Error('ai_configuration_changed');
    }
    if(config.modelExecution){
      let action=path,task;
      if(path==='/api/profile/tasks'){try{task=JSON.parse(/** @type {string} */(options.body));action=task.action??path;}catch{}}
      const feature=action.includes('agent/')?'assistant':action.includes('roles/')?'exploration':/import|organization|replace-resume|preparation|resumes/.test(action)?'resume':'analysis';

      const choice=action==='/api/profile/organization/extract'&&task?.input?.organizationModel;
      const description=choice?await api('/api/profile/ai-models',{action:'describe',feature:'organization',id:choice.id}):combined?config.description:feature==='assistant'?await api('/api/profile/ai-models',{action:'describe',feature}):undefined;
      if(choice?.signature&&(choice.signature!==description?.configurationSignature||choice.consentGeneration!==(description?.consentGeneration??null)))throw Error('ai_configuration_changed');
    if(action==='/api/profile/resumes/optimize'&&options.optimizationSignature){
        options.headers={...options.headers,'x-ai-transfer':options.optimizationSignature};
        return;
      }
      if(feature!=='assistant'&&action!=='/api/stage-a'){
        const {bindAIRequest}=await import('./ai-models-client.mjs');
        const signature=await bindAIRequest(api,choice?'organization':feature,choice?.id,signal,{description,materialsScope});
        if(headers['x-profile-key'])checkedProfileKey(headers['x-profile-key']);
        options.headers={...options.headers,'x-ai-transfer':signature};
      }
      if(feature==='assistant')return {signature:description.configurationSignature,generation:description.consentGeneration??null};
      if(materialsScope)return {id:description.model.id,signature:description.configurationSignature};
      if(choice){task.input.organizationModel={id:description.model.id,signature:description.configurationSignature};options.body=JSON.stringify(task);}
      return;
    }
  }
  if(!/** @type {DesktopHost} */(globalThis).desktopAPI)return;
  if ((await /** @type {DesktopHost} */(globalThis).desktopAPI.status()).configured) return;
  throw new Error('请先配置 AI；当前输入仍保留。');
}

// Preserve structured error bodies for the caller's existing recovery UI.
/**
 * @param {string} path @param {RequestOptions} [options]
 * @param {typeof fetch} [fetchRequest] @param {Authorization} [authorization]
 */
export async function requestJson(path, options, fetchRequest = globalThis.fetch, authorization) {
  await requireDesktopAI(path, options, authorization);
  let response,value;
  try{response=await fetchRequest(path,options);value=await response.json();}
  catch(error){if(/** @type {{name?:string}|null} */(error)?.name!=='AbortError')recordSafeRequestFailure('request_transport_or_format',response?.status);throw error;}
  if (!response.ok) {
    recordSafeRequestFailure(value.error,response.status);
    const error = new Error(value.error ?? "request_failed");
    /** @type {Error & {body?:unknown}} */ (error).body = value;
    throw error;
  }
  return value;
}

// Codes and HTTP status only; never retain URL queries, request bodies or error messages.
/** @param {unknown} value @param {number|undefined} status */
function recordSafeRequestFailure(value,status){if(!globalThis.document||typeof globalThis.CustomEvent!=='function')return;const code=typeof value==='string'&&/^[a-z][a-z0-9_]{0,79}$/i.test(value)?value:'request_failed';globalThis.dispatchEvent(new CustomEvent('career-safe-request-error',{detail:{code,...(Number.isInteger(status)&&/** @type {number} */(status)>=100&&/** @type {number} */(status)<=599?{httpStatus:status}:{})}}));}

// Read the current profile on each dispatch, including modal editors opened
// from another workspace. Sharing this code must not reuse the prefetched GET.
/** @type {import('./ai-models-client.mjs').Screen['api']} */
export const modelRequest=(path,input,options={})=>requestJson(path,{
  .../** @type {RequestOptions} */(options),
  method:input===undefined?'GET':'POST',
  headers:{
    'x-profile-key':localStorage.getItem('career-profile-local-key')??'',
    ...(input===undefined?{}:{'content-type':'application/json'})
  },
  ...(input===undefined?{}:{body:JSON.stringify(input)})
});
