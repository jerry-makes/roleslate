// @ts-check
/**
 * @typedef {{
 *   id:string, name:string, enabled:boolean, status?:string, platform?:string,
 *   removed?:boolean, removedAt?:string|null, activationState?:string, searchOnly?:boolean,
 *   loginSupported?:boolean, needsLogin?:boolean, publicRead?:boolean, catalogDisabled?:boolean,
 *   connection?:{status?:string,transport?:string,loginError?:string}, connectionRestored?:boolean,
 *   policyUrl?:string, failureCode?:string, skipReason?:string, deferredReason?:string,
 *   waitingForRetry?:boolean, nextRetryAt?:string, freshness?:{status?:string}, verification?:{status?:string}
 * }} Source
 * @typedef {{state?:string, pending?:boolean, active?:boolean, platformOperation?:unknown}} Activity
 * @typedef {'action'|'ready'|'unavailable'|'available'|'waiting'|'progress'|'disabled'|'removed'} Group
 */
// Presentation only. Current actionable states determine ordering.
const supportedLoginPlatforms=new Set(['boss','zhilian','51job','liepin']);
/** @param {Source} source */
export const sourceLoginSupported=source=>source.loginSupported??supportedLoginPlatforms.has(source.platform??'');
/** @param {Source} source */
export function sourceLoginAction(source){
 if(!sourceLoginSupported(source)||source.removed||source.removedAt)return null;
 const connection=source.connection??{},state=connection.status;
 if(state==='login_pending')return {operation:'finish',label:'完成登录'};
 if(['busy','rate_limited'].includes(state??'')||source.failureCode==='source_rate_limited'||source.connectionRestored)return null;
 const guestBlocked=source.needsLogin&&['source_login_required','source_session_expired','source_verification_required'].includes(source.failureCode??'');
 if(state==='connected'&&!guestBlocked&&!connection.loginError)return null;
 if(state==='expired'&&connection.transport==='normal-edge-bridge')return {operation:'login',label:'重新连接'};
 if(['expired','verification_required'].includes(state??'')||guestBlocked||connection.loginError)return {operation:'login',label:'重新登录'};
 if(source.needsLogin||!source.publicRead)return {operation:'login',label:'登录 '+(source.platform==='boss'?'BOSS':source.name)};
 return null;
}
/** @param {Source} source @param {Activity} [activity] */
export function sourceActionState(source,{state=source.status,pending=false,active=false,platformOperation}={}){
 /** @param {number} priority @param {Group} group @param {string} [label] @param {string} [tone] */
 const result=(priority,group,label,tone)=>({priority,group,needsAction:group==='action',label,tone});
 if(source.removed||source.removedAt)return result(90,'removed');
 if(source.searchOnly){
  if(source.enabled)return result(60,'ready','仅搜索','never');
  return source.activationState==='setup'?result(60,'available','仅搜索','never'):result(60,'disabled','仅搜索','disabled');
 }
 if(source.catalogDisabled)return result(79,'disabled','目录已停用','disabled');
 const connection=source.connection?.status,canLogin=sourceLoginSupported(source);
 if(canLogin&&connection==='login_pending'&&!active&&!platformOperation){
  const error=source.connection?.loginError;
  const label=error==='source_browser_connector_outdated'?'等待更新扩展':
   ['source_browser_developer_mode_required','source_browser_extension_disabled'].includes(error??'')?'等待启用扩展':
   ['source_browser_bridge_unavailable','source_browser_connection_lost'].includes(error??'')?'等待 Edge 连接':'等待完成登录';
  return result(0,'action',label,'running');
 }
 if(active||platformOperation||['running','stopping'].includes(state??'')||connection==='busy')return result(3,'progress');
 if(!source.enabled&&source.activationState!=='setup')return result(80,'disabled','已停用','disabled');
 if(source.policyUrl)return result(25,'action','规则限制读取','stopped');
 if(source.waitingForRetry||connection==='rate_limited'||source.waitingForRetry===undefined&&(source.failureCode==='source_rate_limited'||source.deferredReason==='source_rate_limited'))return result(55,'waiting','等待重试','stopped');
 if(source.nextRetryAt&&source.waitingForRetry===false)return result(22,'action','可重试','stopped');
 if(source.freshness?.status==='expired')return result(53,'waiting','快照已过期','stopped');
 if(source.enabled&&source.needsLogin&&!canLogin)return result(65,'unavailable','登录未接入','unsupported');
 if(canLogin&&source.connectionRestored&&connection==='connected')return result(16,'action','可继续同步','stopped');
 if(sourceLoginAction(source)){
  if(connection==='expired')return result(10,'action',source.connection?.transport==='normal-edge-bridge'?'待重新连接':'登录已失效','stopped');
  if(connection==='verification_required')return result(10,'action','待验证','stopped');
  if(source.connection?.loginError)return result(10,'action',connection==='connected'?'重新登录未完成':'登录未完成','failed');
  return result(10,'action','待登录','stopped');
 }
 if(state==='skipped')return result(61,'ready',source.skipReason==='catalog_covered'?'备用来源':'按需同步','never');
 if(pending)return result(65,'unavailable','读取暂未接入','unsupported');
 if(source.failureCode==='discovery_source_unsupported')return result(65,'unavailable','读取暂未接入','unsupported');
 if(state==='unsupported')return result(62,'ready','暂不覆盖','never');
 if(source.failureCode==='source_policy_restricted')return result(55,'waiting','规则限制读取','stopped');
 if(source.failureCode==='source_rules_unverified')return result(55,'waiting','规则待核对','stopped');
 if(source.failureCode==='source_access_required')return result(20,'action','访问未完成','failed');
 if(state==='blocked'||state==='failed'||source.verification?.status==='failed')return result(20,'action',state==='blocked'?'同步受限':undefined,'failed');
 if(['partial','deferred','stopped','interrupted'].includes(state??''))return result(30,'action');
 if(source.activationState==='setup'&&!source.enabled)return result(70,'available','可启用','never');
 if(state==='verification')return result(56,'waiting','待核验','verification');
 return result(60,'ready');
}
/**
 * @template {Source} T
 * @param {T[]} sources
 * @param {{order?:Map<string,number>,stateFor?:(source:T)=>Activity}} [options]
 */
export function prioritizeSources(sources,{order=new Map(),stateFor=()=>({})}={}){
 return sources.map((source,index)=>({source,index:order.get(source.id)??index,priority:sourceActionState(source,stateFor(source)).priority}))
  .sort((a,b)=>a.priority-b.priority||a.index-b.index).map(row=>row.source);
}

/**
 * Keep each existing ordinal within its priority. Pinning and registration
 * recency are stable overlays and never override hidden/filtered membership.
 * @template {Source} T
 * @param {T[]} sources
 * @param {{order:Map<string,number>,stateFor:(source:T)=>Activity,
 *   pinned:(source:T)=>boolean,rank:(source:T)=>number}} rules
 */
export function orderSourceLedger(sources,{order,stateFor,pinned,rank}){
 const rows=prioritizeSources(sources,{order,stateFor});
 return rows.sort((a,b)=>Number(pinned(b))-Number(pinned(a))||rank(b)-rank(a));
}
