// @ts-check
import {readJson,sendJson} from './workbench-http.mjs';

/**
 * Accept raw wire values here. The session services own validation and
 * authorization and retain their own ordered error vocabulary.
 * @typedef {import('node:http').IncomingMessage & {url:string}} Request
 * @typedef {import('node:http').ServerResponse} Response
 * @typedef {(key:string, input:unknown)=>Promise<unknown>} Action
 * @typedef {{
 *   view:Action, plan:Action, create:Action, resolveContext:Action,
 *   manage:Action, reorder:Action, scheduleDecision:Action,
 *   send(key:string, input:unknown, mode?:{navigationOnly:true}|{localReview:true}):Promise<unknown>,
 *   transfer(key:string, input:unknown):unknown,
 *   stop(key:string, input:{sessionId:string,runId:string}|null):unknown
 * }} Agent
 * @typedef {{
 *   jobAgent:Agent,
 *   assistantDocs:{get(key:string,id:string|null):Promise<unknown>,list(key:string):Promise<unknown>},
 *   workspaceContext:{getStore():unknown}, roadmapPractice:boolean,
 *   requestGuard?:unknown, desktopProfileKey?:string, modelExecution?:unknown,
 *   configurationStatus?:()=>Promise<{configured:boolean}>,
 *   agentOptions:{model?:unknown}, beta:{allowPaid(cookie:string|undefined):boolean},
 *   documentErrors:Record<string,string>, AGENT_ERRORS:Record<string,string>
 * }} AgentServices
 */

/** @param {URLSearchParams} query */
function selection(query) {
  return {
    ...(query.has('context') ? {context:JSON.parse(/** @type {string} */(query.get('context')))} : {}),
    ...(query.has('index') ? {index:true} : {}),
    ...(query.has('session') ? {sessionId:query.get('session')} : {}),
    ...(query.has('before') ? {before:Number(query.get('before'))} : {})
  };
}

/** @param {unknown} input */
function stopTarget(input) {
  if (!input || Array.isArray(input) || typeof input !== 'object') throw Error('agent_invalid_arguments');
  const fields = Object.keys(input);
  if (!fields.length) return null;
  const target = /** @type {{sessionId:string,runId:string}} */(input);
  if (fields.length !== 2 || typeof target.runId !== 'string' || typeof target.sessionId !== 'string') {
    throw Error('agent_invalid_arguments');
  }
  return target;
}

/** @type {Record<string,string>} */
const modelErrors = {
  ai_model_missing:'请在 AI 配置选择求职助理使用的模型。',
  ai_model_required:'请在 AI 配置选择求职助理使用的模型。',
  ai_configuration_changed:'模型已改变，请重新确认生成。',
  ai_busy:'已有模型请求正在处理，请稍后重试。',
  ai_network_failed:'无法连接服务商，请检查网络后重试。',
  ai_provider_failed:'模型请求未完成，请核对模型上下文容量或连接后重试。',
  ai_rate_limited:'服务商限流，请稍后重试。',
  ai_balance_insufficient:'服务商余额不足。',
  ai_auth_failed:'服务商拒绝授权，请检查 AI 配置。'
};

/**
 * @param {Request} request
 * @param {Response} response
 * @param {string} key
 * @param {AgentServices} services
 */
export async function handleAgentRequest(request,response,key,services) {
  const {jobAgent,assistantDocs,workspaceContext,roadmapPractice,requestGuard,desktopProfileKey,
    configurationStatus,modelExecution,agentOptions,beta,documentErrors,AGENT_ERRORS} = services;
  const {pathname:path,searchParams:query} = new URL(request.url,'http://localhost');
  const post = request.method === 'POST';
  const get = request.method === 'GET';
  try {
    let body;
    if (get && path === '/api/profile/agent') {
      body = await jobAgent.view(key,selection(query));
    } else if (path.startsWith('/api/profile/agent/documents')) {
      if (workspaceContext.getStore()) throw Error('document_scope');
      if (!get || path !== '/api/profile/agent/documents') {
        sendJson(response,403,{error:'我可以在聊天里起草文字，但没有权限生成、编辑或导出文件。'});
        return;
      }
      body = query.has('id') ? await assistantDocs.get(key,query.get('id')) : await assistantDocs.list(key);
    } else if (post && path === '/api/profile/agent/history-plan') {
      body = await jobAgent.plan(key,await readJson(request));
    } else if (post && path === '/api/profile/agent/session') {
      body = await jobAgent.create(key,await readJson(request));
    } else if (get && path === '/api/profile/agent/context') {
      // Only the authenticated, separately seeded desktop practice origin may use GET.
      if (!roadmapPractice || !requestGuard || !desktopProfileKey || key !== desktopProfileKey) {
        sendJson(response,404,{error:'not_found'});
        return;
      }
      const values = query.getAll('context');
      if (values.length !== 1 || !values[0] || values[0].length > 2048) throw Error('agent_invalid_arguments');
      body = await jobAgent.resolveContext(key,JSON.parse(values[0]));
    } else if (post && path === '/api/profile/agent/context') {
      body = await jobAgent.resolveContext(key,await readJson(request));
    } else if (post && path === '/api/profile/agent/session/manage') {
      body = await jobAgent.manage(key,await readJson(request));
    } else if (post && path === '/api/profile/agent/session/reorder') {
      body = await jobAgent.reorder(key,await readJson(request));
    } else if (post && path === '/api/profile/agent/guide') {
      body = await jobAgent.send(key,await readJson(request),{navigationOnly:true});
      sendJson(response,202,body);
      return;
    } else if (post && path === '/api/profile/agent/experience-review') {
      body = await jobAgent.send(key,await readJson(request),{localReview:true});
      sendJson(response,202,body);
      return;
    } else if (post && path === '/api/profile/agent/message') {
      if (configurationStatus && !modelExecution && !(await configurationStatus()).configured && !agentOptions.model) {
        throw Error('agent_not_configured');
      }
      if (!beta.allowPaid(request.headers.cookie)) {
        sendJson(response,429,{error:'请求过于频繁，请稍后再试。'});
        return;
      }
      body = await jobAgent.send(key,await readJson(request));
      sendJson(response,202,body);
      return;
    } else if (post && path === '/api/profile/agent/transfer') {
      body = jobAgent.transfer(key,await readJson(request));
    } else if (post && path === '/api/profile/agent/schedule-decision') {
      body = await jobAgent.scheduleDecision(key,await readJson(request));
    } else if (path === '/api/profile/agent/decision') {
      sendJson(response,403,{error:'旧请求不能再确认。我可以帮你核对资料，但没有权限修改记录。请到相应页面手动操作。'});
      return;
    } else if (post && path === '/api/profile/agent/stop') {
      body = jobAgent.stop(key,stopTarget(await readJson(request)));
    } else {
      sendJson(response,404,{error:'not_found'});
      return;
    }
    sendJson(response,200,body);
  } catch (error) {
    const code = /** @type {Error} */(error).message;
    const status = ['agent_busy','document_conflict'].includes(code) ? 409 : 400;
    const message = documentErrors[code] ?? AGENT_ERRORS[code] ?? modelErrors[code] ?? '求职助理操作未完成，请刷新后重试。';
    sendJson(response,status,{error:message});
  }
}
