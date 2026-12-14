import {balanceRoute} from './public/ai-model-options.mjs';

const invalid=()=>Error('ai_balance_invalid_response');
function decimal(value){
 if(typeof value!=='string'||value.length>80)throw invalid();
 if(!/^-?\d+(?:\.\d+)?$/.test(value))throw invalid();
 return value;
}
function kimiAmount(n){
 if(!Number.isFinite(n)||Math.abs(n)>Number.MAX_SAFE_INTEGER)throw invalid();
 // Expand JSON scientific notation without rounding small positive balances to zero.
 return decimal(n.toLocaleString('en-US',{useGrouping:false,maximumSignificantDigits:17}));
}
function transportError(error){
 // Only use transport identifiers for classification. Raw errors may contain header values.
 const chromiumCode=/^net::(ERR_[A-Z0-9_]+)$/.exec(error?.message)?.[1];
 const code=chromiumCode??error?.cause?.code??error?.code??'';
 if(['TimeoutError','AbortError'].includes(error?.name)||/^(ERR_(CONNECTION_)?TIMED_OUT|ETIMEDOUT|UND_ERR_(CONNECT|HEADERS|BODY)_TIMEOUT)$/.test(code))return 'ai_balance_timeout';
 if(/^(ERR_(INVALID_(ARGUMENT|ARG_TYPE|ARG_VALUE|CHAR|HTTP_TOKEN|URL)|HTTP_INVALID_HEADER_VALUE)|UND_ERR_INVALID_ARG)$/.test(code))return 'ai_balance_request_invalid';
 if(['ERR_UNSAFE_REDIRECT','ERR_TOO_MANY_REDIRECTS'].includes(code)||error?.cause?.message==='unexpected redirect')return 'ai_balance_endpoint_unavailable';
 if(/^(ERR_(NAME_|DNS_|CONNECTION_|PROXY_|TUNNEL_|SOCKS_|SSL_|CERT_|NETWORK_|INTERNET_|ADDRESS_)|E(CONN|HOST|NET)|ENOTFOUND$|EAI_AGAIN$|EPIPE$|UND_ERR_SOCKET$|CERT_|DEPTH_ZERO_SELF_SIGNED_CERT$|UNABLE_TO_VERIFY_LEAF_SIGNATURE$)/.test(code))return 'ai_balance_network_failed';
 return 'ai_balance_unavailable';
}
function parseResult(provider,data,currency){
 if(provider==='deepseek'){
  if(!Array.isArray(data?.balance_infos))throw invalid();
  return data.balance_infos.map(r=>{if(!['CNY','USD'].includes(r?.currency))throw invalid();return {currency:r.currency,total:decimal(r.total_balance)};});
 }
 if(provider==='kimi'){
  if(data?.code!==0||data.status===false)throw invalid();
  return [{currency,total:kimiAmount(data.data?.available_balance),kind:'available'}];
 }
 throw invalid();
}
function balanceAccount(s,id,connectionId){
 if(connectionId!=null&&id!=null)throw Error('ai_invalid_settings');
 if(connectionId!=null){const c=s.connections?.find(c=>c.id===connectionId);if(!c)throw Error('ai_connection_required');return c;}
 const m=s.models.find(m=>m.id===(id??s.defaultId));if(!m)throw Error('ai_model_required');
 return m.connectionId?balanceAccount(s,null,m.connectionId):m;
}
export async function queryBalance({key,id,connectionId,revision,settings,vault,fetchImpl,now}){
 const s=await settings(key);if(revision!==undefined&&revision!==s.revision)throw Error('ai_configuration_changed');
 const c=balanceAccount(s,id,connectionId),route=balanceRoute(c);
 if(route==='gateway')return {status:'unsupported',reason:c.provider==='deepseek'?'custom_endpoint':'not_integrated'};
 if(route!=='query')return {status:'unsupported',reason:route};
 if(!vault?.available())throw Error('ai_encryption_unavailable');
 let secret;try{secret=await vault.read(key,c.secretRef);}catch{throw Error('ai_key_required');}if(!secret)throw Error('ai_key_required');
 const verify=async()=>{
  const latest=await settings(key);let current;
  try{current=balanceAccount(latest,id,connectionId);}catch{throw Error('ai_configuration_changed');}
  if(['id','provider','baseUrl','secretRef'].some(k=>current[k]!==c[k]))throw Error('ai_configuration_changed');
 };
 let url='https://api.deepseek.com/user/balance',currency;
 if(c.provider==='kimi'){
  const china=c.baseUrl==='https://api.moonshot.cn/v1';
  url=china?'https://api.moonshot.cn/v1/users/me/balance':'https://api.moonshot.ai/v1/users/me/balance';
  currency=china?'CNY':'USD';
 }
 const request={url,method:'GET',headers:{authorization:'Bearer '+secret}};
 await verify();
 try{
  const balances=await fetchBalances(request,c.provider,currency,fetchImpl);
  return {status:'available',updatedAt:new Date(now()).toISOString(),balances};
 }finally{await verify();}
}
async function fetchBalances(request,provider,currency,fetchImpl){
 let response;
 try{response=await fetchImpl(request.url,{method:request.method,headers:request.headers,credentials:'omit',redirect:'error',signal:AbortSignal.timeout(20000)});}
 catch(e){throw Error(transportError(e));}
 if(response.redirected||response.status>=300&&response.status<400)throw Error('ai_balance_endpoint_unavailable');
 if(!response.ok){
  const errors={401:'ai_balance_auth_failed',403:'ai_balance_forbidden',402:'ai_balance_payment_required',404:'ai_balance_endpoint_unavailable',429:'ai_rate_limited'};
  throw Error(errors[response.status]??(response.status>=500?'ai_balance_service_unavailable':'ai_balance_unavailable'));
 }
 let data;try{data=await response.json();}catch{throw invalid();}
 return parseResult(provider,data,currency);
}
