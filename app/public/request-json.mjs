import { TASK_ACTIONS } from '../task-actions.mjs';

const materialsForAction={
  '/api/stage-a':'这次分析的职位描述',
  '/api/analyze':'职位描述、本次材料、与岗位相关的有效经历和本次补充',
  '/api/update':'原岗位判断、职位描述、本次材料、相关经历和本次补充',
  '/api/profile/analyze':'岗位描述和用于判断的简历、经历与事实',
  '/api/profile/answer':'原岗位判断、相关依据和此次回答',
  '/api/profile/proactive':'原岗位判断、相关依据和此次补充的事实',
  '/api/profile/refresh':'当前岗位及更新判断所需的经历与依据',
  '/api/profile/organization/extract':'本次待整理的原文，以及你在整理时补充的回答',
  '/api/profile/import':'本次导入的简历原文',
  '/api/profile/replace-resume':'本次替换的简历原文',
  '/api/profile/resumes/rewrite':'目标岗位、当前简历要点和相关事实',
  '/api/profile/agent/documents/generate':'本次指令、相关对话和用于生成或修改文档的内容',
};
export async function requireDesktopAI(path, options, {jobAnalysis = false, confirmLegacySend, authorizationSignal} = {}) {
  if (options?.method !== 'POST' ||
      !(TASK_ACTIONS.has(path) || ['/api/stage-a', '/api/analyze', '/api/update', '/api/profile/tasks','/api/profile/agent/message','/api/profile/agent/documents/generate','/api/profile/resumes/rewrite','/api/profile/resumes/optimize'].includes(path))) return;
  if(globalThis.document){
    const signal=authorizationSignal??options.signal;
    signal?.throwIfAborted();
    const headers={'x-profile-key':localStorage.getItem('career-profile-local-key')??''};
    const api=async(url,input)=>{const r=await fetch(url,{signal,method:input===undefined?'GET':'POST',headers:{...headers,...(input===undefined?{}:{'content-type':'application/json'})},...(input===undefined?{}:{body:JSON.stringify(input)})});const result=await r.json();if(!r.ok)throw Error(result.error);return result;};
    const materialsScope=globalThis.desktopAPI&&['/api/analyze','/api/update'].includes(path)?'analysisFacts':undefined;
    const combined=(jobAnalysis||materialsScope)&&globalThis.desktopAPI;
    const config=combined?await api('/api/profile/ai-models',{action:'describeJobAnalysis',materialsScope}):
      await (await fetch('/api/app-configuration',{headers,signal})).json();
    if (confirmLegacySend && !config.modelExecution) {
      if (config.error || !config.provider) throw Error(config.error || 'configuration_required');
      if (!await confirmLegacySend(config,signal)) throw Error('本次 AI 操作已取消，输入仍保留。');
      const current = await api('/api/app-configuration');
      if (current.modelExecution || current.provider !== config.provider || current.model !== config.model)
        throw Error('ai_configuration_changed');
    }
    if(config.modelExecution){
      let action=path,task;
      if(path==='/api/profile/tasks'){try{task=JSON.parse(options.body);action=task.action??path;}catch{}}
      const feature=action.includes('agent/')?'assistant':action.includes('roles/')?'exploration':/import|organization|replace-resume|preparation|resumes/.test(action)?'resume':'analysis';
      const {authorizeAI}=await import('./ai-models-client.mjs');
      const choice=action==='/api/profile/organization/extract'&&task?.input?.organizationModel;
      const description=choice?await api('/api/profile/ai-models',{action:'describe',feature:'organization',id:choice.id}):combined?config.description:undefined;
      if(!await authorizeAI(api,choice?'organization':feature,choice?.id,signal,{materials:materialsForAction[action],description,materialsScope}))throw Error('本次 AI 操作已取消，输入仍保留。');
      if(materialsScope)return {id:description.model.id,signature:description.configurationSignature};
      if(choice){task.input.organizationModel={id:description.model.id,signature:description.configurationSignature};options.body=JSON.stringify(task);}
      return;
    }
  }
  if(!globalThis.desktopAPI)return;
  if ((await globalThis.desktopAPI.status()).configured) return;
  throw new Error('请先配置 AI；当前输入仍保留。');
}

// Preserve structured error bodies for the caller's existing recovery UI.
export async function requestJson(path, options, fetchRequest = globalThis.fetch, authorization) {
  await requireDesktopAI(path, options, authorization);
  let response,value;
  try{response=await fetchRequest(path,options);value=await response.json();}
  catch(error){if(error?.name!=='AbortError')recordSafeRequestFailure('request_transport_or_format',response?.status);throw error;}
  if (!response.ok) {
    recordSafeRequestFailure(value.error,response.status);
    const error = new Error(value.error ?? "request_failed");
    error.body = value;
    throw error;
  }
  return value;
}

// Codes and HTTP status only; never retain URL queries, request bodies or error messages.
function recordSafeRequestFailure(value,status){if(!globalThis.document||typeof globalThis.CustomEvent!=='function')return;const code=typeof value==='string'&&/^[a-z][a-z0-9_]{0,79}$/i.test(value)?value:'request_failed';globalThis.dispatchEvent(new CustomEvent('career-safe-request-error',{detail:{code,...(Number.isInteger(status)&&status>=100&&status<=599?{httpStatus:status}:{})}}));}
