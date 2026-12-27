// @ts-check
import {awaitMail} from './operation-wait.mjs';
export {awaitMail};
import {isIP} from 'node:net';
// Deliberately allowlist diagnostics: never persist raw IMAP replies, exceptions or credentials.
export const MAIL_STAGES={input:'检查邮箱信息',dns:'查找邮箱服务器',server:'连接邮箱服务器',tls:'建立 TLS 安全连接',greeting:'等待邮箱服务器欢迎消息',authentication:'协商并验证邮箱授权',readonly:'验证只读访问',list:'读取邮件列表',metadata:'读取邮件信息',body:'读取邮件正文',parsing:'整理邮件正文',reading:'读取邮件',saving:'保存邮件',stopping:'取消中'};
export const MAIL_TIMEOUTS=Object.freeze({phaseMs:20000,authenticationMs:25000,operationMs:25000,idleMs:60000,testMs:30000,syncMs:600000});
/**
 * @typedef {{[K in keyof typeof MAIL_TIMEOUTS]?:number}} Timeouts
 * @typedef {{message?:string,code?:unknown,name?:string,responseText?:unknown,response?:unknown,
 *   authenticationFailed?:boolean,serverResponseCode?:unknown,responseStatus?:string}} Problem
 * @typedef {{server?:string,resolvedAddresses?:unknown[],family?:string,remoteAddress?:string}} Connection
 */

/** @param {{signal?:AbortSignal,testOnly?:boolean,timeouts?:Timeouts}} [options] */
export function mailDeadline({signal:outer,testOnly=false,timeouts={}}={}) {
  const limits={...MAIL_TIMEOUTS,...timeouts};
  const controller=new AbortController();
  const signal=outer?AbortSignal.any([outer,controller.signal]):controller.signal;
  /** @type {string|undefined} */ let phase;
  /** @type {ReturnType<typeof setTimeout>|undefined} */ let phaseTimer;
  /** @type {ReturnType<typeof setTimeout>|undefined} */ let idleTimer;

  /** @param {string} code */
  const fail=code=>controller.abort(Object.assign(Error(code),{code}));
  const totalTimer=setTimeout(()=>fail('MAIL_TOTAL_TIMEOUT'),testOnly?limits.testMs:limits.syncMs);
  function progress() {
    clearTimeout(idleTimer);
    if (!signal.aborted) idleTimer=setTimeout(()=>fail('MAIL_IDLE_TIMEOUT'),limits.idleMs);
  }
  /** @param {string} value */
  function stage(value) {
    if (phase===value||signal.aborted) return;
    phase=value;
    clearTimeout(phaseTimer);
    progress();
    if (['dns','server','tls','greeting','authentication','readonly'].includes(value)) {
      phaseTimer=setTimeout(()=>fail('MAIL_PHASE_TIMEOUT'),
        value==='authentication'?limits.authenticationMs:limits.phaseMs);
    }
  }
  /** @template T @param {()=>T|PromiseLike<T>} run */
  const wait=run=>awaitMail(run,signal);
  progress();
  return {
    signal,stage,progress,wait,
    /** @template T @param {()=>T|PromiseLike<T>} run @param {string} name */
    async operation(run,name) {
      stage(name);
      const timer=setTimeout(()=>fail('MAIL_OPERATION_TIMEOUT'),limits.operationMs);
      try {
        const result=await wait(run);
        progress();
        return result;
      } finally {
        clearTimeout(timer);
      }
    },
    dispose() {
      clearTimeout(totalTimer);
      clearTimeout(phaseTimer);
      clearTimeout(idleTimer);
    },
  };
}
/** @type {Record<string,[string,string]>} */
const reasons={
  invalid_email:['邮箱地址格式不正确。','请填写完整邮箱地址，例如 name@163.com。'],
  unreachable:['暂时无法连接邮箱服务器。','检查网络；自定义邮箱请核对服务器地址，然后重试。'],
  timeout:['连接超时。','检查网络或稍后重试。'],
  cancelled:['邮箱操作已取消。','已保存邮件仍保留，可稍后重新测试连接或继续同步。'],
  no_progress:['邮箱长时间没有返回可确认的进展，已结束本次等待。','已保存邮件仍保留，可检查网络后继续同步；不必重新添加邮箱。'],
  time_limit:['本次邮箱操作已达到时间上限。','已保存邮件仍保留；可稍后继续增量同步，不会重复保存同一邮件。'],
  authentication:['邮箱服务器拒绝了身份验证。','请在邮箱官网核对客户端服务和授权码，也可能是账号安全限制；必要时重新生成授权码。'],
  access_disabled:['邮箱服务器明确拒绝了 IMAP / 客户端访问。','请到邮箱官网开启 IMAP 或第三方客户端服务，并完成安全验证。'],
  tls:['无法验证邮箱服务器的安全连接。','检查系统时间、服务器地址或网络证书；软件不会忽略证书错误。'],
  unsupported:['当前邮箱要求不兼容的认证方式。','目前仅支持 TLS 993 的授权码 / 应用密码，不支持仅 OAuth 登录的账号；请联系邮箱管理员。'],
  reauthorize:['需要此邮箱的新授权码。','修改邮箱地址、服务商或服务器后必须重新授权；原授权码不会用于另一个账号。'],
  blocked:['此服务器不在允许连接的公开互联网范围。','请使用公开邮箱服务器；不支持本地或内网地址。'],
  capacity:['本地邮件缓存已达到容量限制。','已有邮件已保留；可先备份，再从管理连接中选择清除不再需要的邮箱缓存。'],
  unknown:['邮箱操作未完成，暂时无法确定原因。','可重试；若持续失败，请提供下方安全诊断信息，不要提供授权码。'],
};
const knownCodes=new Set(['ENOTFOUND','EAI_AGAIN','ECONNREFUSED','ECONNRESET','ENETUNREACH','EHOSTUNREACH','ETIMEDOUT','ETIMEOUT','CONNECT_TIMEOUT','GREETING_TIMEOUT','SOCKET_TIMEOUT','LockTimeout','NoConnection','EConnectionClosed','ClosedAfterConnectTLS','CERT_HAS_EXPIRED','CERT_NOT_YET_VALID','DEPTH_ZERO_SELF_SIGNED_CERT','SELF_SIGNED_CERT_IN_CHAIN','UNABLE_TO_VERIFY_LEAF_SIGNATURE','ERR_TLS_CERT_ALTNAME_INVALID','AUTHENTICATIONFAILED','AuthenticationFailure']);
/** @param {Problem} error @param {string} [stage] @param {Connection} [connection] */
export function mailFailure(error,stage='server',connection={}){
  const code=String(error?.code??''),reply=[error?.responseText,error?.response,error?.message,error?.serverResponseCode].filter(x=>typeof x==='string').join(' ');
  let kind='unknown';
  if(error?.message==='mail_invalid_email')kind='invalid_email';
  else if(error?.message==='mail_reauthorize')kind='reauthorize';
  else if(error?.message==='mail_host_blocked')kind='blocked';
  else if(error?.message==='mail_capacity')kind='capacity';
  else if(error?.name==='AbortError')kind='cancelled';
  else if(code==='MAIL_IDLE_TIMEOUT')kind='no_progress';
  else if(code==='MAIL_TOTAL_TIMEOUT')kind='time_limit';
  else if(/TIMEOUT|ETIMEDOUT/i.test(code)||error?.name==='TimeoutError')kind='timeout';
  else if(/^(?:CERT_|ERR_TLS_|ERR_SSL_)|SELF_SIGNED_CERT|UNABLE_TO_VERIFY|UNABLE_TO_GET_ISSUER/.test(code))kind='tls';
  else if(['ENOTFOUND','EAI_AGAIN','ECONNREFUSED','ECONNRESET','ENETUNREACH','EHOSTUNREACH'].includes(code))kind='unreachable';
  else if(/(?:IMAP|client|客户端)\s*(?:service\s*)?(?:is\s*)?(?:not enabled|disabled|未开启|未开通|已关闭)|(?:not enabled|disabled|未开启|未开通)\s*(?:IMAP|client)|IMAP.*(?:access denied|不允许访问)|NO\s+Permission|Unsafe Login/i.test(reply))kind='access_disabled';
  else if(/No matching authentication method|Login is disabled|OAuth.*(?:required|only)|(?:requires|requires?d?) OAuth/i.test(reply))kind='unsupported';
  else if(error?.authenticationFailed||error?.serverResponseCode==='AUTHENTICATIONFAILED')kind='authentication';
  if(kind==='authentication'||kind==='unsupported')stage='authentication';
  if(kind==='invalid_email'||kind==='reauthorize')stage='input';
  if(kind==='tls')stage='tls';
  if(['ENOTFOUND','EAI_AGAIN'].includes(code))stage='dns';
  if(code==='GREETING_TIMEOUT')stage='greeting';
  let [message,nextAction]=reasons[kind];
  if(kind==='timeout')message=/** @type {Record<string,string>} */({dns:'查找邮箱服务器超时。',server:'连接邮箱服务器 TCP 端口超时。',tls:'邮箱 TLS 安全握手超时。',greeting:'安全连接已建立，但未及时收到邮箱服务器欢迎消息。',authentication:'邮箱授权协商超时；尚不能判断授权码是否正确。'})[stage]??message;
  /** @type {Connection & {port?:number,tls?:boolean}} */ const target={};
  if(typeof connection.server==='string'&&/^[a-z0-9.-]{1,253}$/i.test(connection.server))Object.assign(target,{server:connection.server,port:993,tls:true});
  if(Array.isArray(connection.resolvedAddresses))target.resolvedAddresses=connection.resolvedAddresses.filter(a=>typeof a==='string'&&isIP(a)).slice(0,16);
  if(typeof connection.remoteAddress==='string'&&isIP(connection.remoteAddress))target.remoteAddress=connection.remoteAddress;
  if(['IPv4','IPv6'].includes(/** @type {string} */(connection.family)))target.family=connection.family;
  return {kind,stage:MAIL_STAGES[/** @type {keyof typeof MAIL_STAGES} */(stage)]?stage:'server',message,nextAction,technical:{...target,code:knownCodes.has(code)||['MAIL_PHASE_TIMEOUT','MAIL_OPERATION_TIMEOUT','MAIL_IDLE_TIMEOUT','MAIL_TOTAL_TIMEOUT'].includes(code)?code:'UNCLASSIFIED',responseStatus:['NO','BAD','BYE'].includes(/** @type {string} */(error?.responseStatus))?error.responseStatus:null}};
}
/** @param {Problem} error @param {string} [stage] @param {Connection} [connection] */
export function connectionError(error,stage,connection){const failure=mailFailure(error,stage,connection);return Object.assign(Error(failure.kind==='blocked'?'mail_host_blocked':'mail_'+failure.kind),{failure});}
