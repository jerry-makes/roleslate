import {agentHttpRetry,agentNetworkRetry} from './agent-model-request.mjs';
import {assertSameRoute,checkAgentBudget,memoryRoute} from './agent-memory.mjs';
import {extractionFailureCode,supportsDirectExtraction,extractionRetryLimit} from './extraction-response.mjs';
import {queryBalance} from './provider-balance.mjs';
import {diagnosticEvidence} from './public/troubleshooting-data.mjs';
import {randomUUID,createHash} from 'node:crypto';
import {automationPlanSignature,scheduleDestination,taskConfirmation} from './automation-tasks.mjs';
import {REASONING_VALUES,reasoningParameters,allowedModelChoice,workbenchModel,balanceRoute,QIANWEN_BASE,QIANWEN_PLAN,isQianwenBase,usesBailianBilling} from './public/ai-model-options.mjs';
import {createModelDirectory,directoryEndpoint,catalogFingerprint} from './ai-model-directory.mjs';
import {containsCredential,createSelectionProbe} from './ai-selection-probe.mjs';

export const AI_FEATURES={matching:'AI 智能匹配',analysis:'岗位分析',resume:'简历生成与润色',assistant:'求职助手',exploration:'方向探索',automation:'自动化任务'};
export const emptyAI=()=>({revision:0,models:[],defaultId:null,overrides:{}});
const aiScope=(feature,materials)=>feature==='analysis' && materials==='analysisFacts'?'analysisFacts':feature==='test'||feature==='sourceSearch'?feature:'career';
const supportsSourceSearch=m=>m.provider==='deepseek'&&m.baseUrl==='https://api.deepseek.com'&&m.protocol==='responses'&&m.modelId==='deepseek-flash';
const text=(v,n=200)=>typeof v==='string'&&v.trim().length>0&&v.length<=n&&!/[\r\n]/.test(v);
export function baseURL(value){
  let u;try{u=new URL(value);}catch{throw Error('ai_invalid_url');}
  if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash)throw Error('ai_invalid_url');
  // Custom endpoints are explicit HTTPS destinations; never silently redirect credentials.
  return u.href.replace(/\/+$/,'');
}
// Stored "qwen" connections belong to Bailian. Never move an account (or its active
// model) across the new provider / plan boundary, even when a new key is supplied.
const qianwenHosts=new Set([QIANWEN_BASE,QIANWEN_PLAN].map(url=>new URL(url).hostname));
const targetsQianwen=c=>qianwenHosts.has(new URL(c.baseUrl).hostname.replace(/\.+$/,''));
function checkQianwenBinding(c,prior,secret){
 const direct=c.provider==='qianwen',reserved=targetsQianwen(c),same=prior&&prior.provider===c.provider&&prior.baseUrl===c.baseUrl;
 const changingAccount=prior&&(direct||prior.provider==='qianwen'||targetsQianwen(prior));
 if(!same&&(changingAccount||!direct&&reserved))throw Error('ai_qianwen_binding');
 if(reserved&&secret!=null&&(!/^sk-\S+$/.test(secret)||secret.startsWith('sk-sp-')!==(c.baseUrl===QIANWEN_PLAN)))throw Error('ai_qianwen_endpoint');
 if(direct){
  if(!isQianwenBase(c.baseUrl)||c.protocol!=='chat_completions')throw Error('ai_qianwen_endpoint');
  if(c.modelId&&!allowedModelChoice(c,c.modelId))throw Error('ai_model_wrong_connection');
 }else if(usesBailianBilling(c)&&String(secret).trim().startsWith('sk-sp-'))throw Error('ai_qianwen_endpoint');
}
export function effectiveAIModel(state,model){
  if(!model?.connectionId)return model;
  const connection=state.connections?.find(c=>c.id===model.connectionId);
  if(!connection)throw Error('ai_connection_required');
  return {...model,provider:connection.provider,baseUrl:connection.baseUrl,protocol:connection.protocol,secretRef:connection.secretRef,connectionVersion:connection.version};
}
export function validateAI(state){
  if(!state||!Number.isSafeInteger(state.revision)||state.revision<0||!Array.isArray(state.models)||new Set(state.models.map(m=>m.id)).size!==state.models.length)throw Error('ai_invalid_settings');
  for(const m of state.models)if(!text(m.id)||!text(m.name,100)||!text(m.provider,80)||!text(m.modelId)||!['responses','chat_completions'].includes(m.protocol)||baseURL(m.baseUrl)!==m.baseUrl||!text(m.secretRef)||!Number.isSafeInteger(m.version)||m.version<1||m.apiKey!==undefined||m.strengthConfigured!==undefined&&typeof m.strengthConfigured!=='boolean'||m.reasoningEffort!==undefined&&!REASONING_VALUES.includes(m.reasoningEffort))throw Error('ai_invalid_settings');
  if(state.connections!==undefined){
    if(!Array.isArray(state.connections)||new Set(state.connections.map(c=>c.id)).size!==state.connections.length)throw Error('ai_invalid_settings');
    for(const c of state.connections)if(!text(c.id)||!text(c.name,100)||!text(c.provider,80)||baseURL(c.baseUrl)!==c.baseUrl||!['responses','chat_completions'].includes(c.protocol)||!text(c.secretRef)||!Number.isSafeInteger(c.version)||c.version<1||c.apiKey!==undefined)throw Error('ai_invalid_settings');
    for(const m of state.models)if(m.connectionId&&!state.connections.some(c=>c.id===m.connectionId))throw Error('ai_connection_required');
  }
  for(const owner of [...state.models,...(state.connections??[])]){
    if(owner.billingSite!==undefined&&(!owner.billingRef||!['cn','intl'].includes(owner.billingSite)))throw Error('ai_invalid_settings');
    if(owner.secretRef.startsWith('billing:')||owner.billingRef!==undefined&&(!/^billing:[0-9a-f-]{36}$/.test(owner.billingRef)||owner.connectionId||balanceRoute(owner)!=='billing_console'))throw Error('ai_invalid_settings');
  }
  if(state.searchModelId!=null&&!text(state.searchModelId))throw Error('ai_invalid_settings');
  if(state.defaultId!==null&&!text(state.defaultId)||!state.overrides||Array.isArray(state.overrides)||Object.entries(state.overrides).some(([k,v])=>!AI_FEATURES[k]||v!==null&&!text(v)))throw Error('ai_invalid_settings');
  return state;
}
export function validateLedger(rows){
  if(!Array.isArray(rows)||new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('ai_invalid_ledger');
  for(const r of rows)if(!text(r.id)||!text(r.modelId)||!text(r.provider)||!Number.isFinite(Date.parse(r.time))||!['success','failed','cancelled'].includes(r.status)||['inputTokens','outputTokens','totalTokens'].some(k=>r[k]!==null&&(!Number.isSafeInteger(r[k])||r[k]<0)))throw Error('ai_invalid_ledger');
  return rows;
}
export function ledgerSummary(rows,timeZone,now=Date.now()){
  const dates=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'});
  const today=dates.format(now),yesterday=new Date(Date.parse(today+'T12:00:00Z')-86400000).toISOString().slice(0,10);
  const bucket=()=>({calls:0,tokens:0,unknown:0});
  const current=bucket(),previous=bucket(),total=bucket();
  let baseline=false;
  function count(group,row){
    group.calls++;
    if(Number.isSafeInteger(row.totalTokens))group.tokens+=row.totalTokens;
    else group.unknown++;
  }
  for(const row of rows){
    const day=dates.format(new Date(row.time));
    count(total,row);
    if(day===today)count(current,row);
    if(day===yesterday)count(previous,row);
    if(day<=yesterday)baseline=true;
  }
  return {today,yesterday,current,previous,total,baseline};
}
export function officialUsage(raw){
  const token=v=>Number.isSafeInteger(v)&&v>=0?v:null;
  return {inputTokens:token(raw?.input_tokens??raw?.prompt_tokens),outputTokens:token(raw?.output_tokens??raw?.completion_tokens),totalTokens:token(raw?.total_tokens)};
}
const assistantAccount=m=>createHash('sha256').update(JSON.stringify([m.protocol,m.secretRef])).digest('hex');
const signature=m=>createHash('sha256').update(JSON.stringify([m.id,m.version,m.baseUrl,m.provider,m.modelId,m.secretRef,...(m.connectionVersion?[m.connectionVersion]:[]),...(m.reasoningEffort&&m.reasoningEffort!=='default'?['reasoningEffort',m.reasoningEffort]:[])])).digest('hex');
// Persist only known protocol metadata, never a provider's free-form message/body.
// Error messages can echo credentials, prompts or other private request fields.
const diagnosticCodes=new Set(['invalid_request_error','invalid_request','bad_request','invalid_model','model_not_found','unsupported_parameter','invalid_api_key','authentication_error','permission_denied','insufficient_balance','rate_limit_exceeded','server_error','invalid_function_parameters','invalid_tool_choice']);
const diagnosticParameters=new Set(['model','tool_choice','tools','tools.parameters','reasoning','reasoning.effort','thinking','thinking.type','response_format','text.format']);
function providerDiagnostic(status,data){
  const result={};if(Number.isInteger(status)&&status>=100&&status<=599)result.httpStatus=status;
  const error=data?.error,message=typeof error?.message==='string'?error.message.slice(0,4000).toLowerCase():'';
  if(diagnosticCodes.has(error?.code))result.code=error.code;
  if(diagnosticParameters.has(error?.param))result.parameter=error.param;
  if(/thinking|reasoning/.test(message)&&/tool[_ -]?choice|required|forced/.test(message)&&/not support|unsupported|disable|cannot|invalid/.test(message))result.reason='thinking_tool_choice';
  else if(/schema|parameters/.test(message)&&/tool|function/.test(message)&&/invalid|not support|unsupported|required/.test(message))result.reason='tool_schema';
  return result;
}
// Only allowlisted transport metadata may leave the exception. Never persist raw messages.
// Some transports acknowledge an abort only after the provider replies. Release the
// local analysis slot even when either the headers or the body never arrive.
function waitForAnalysisIO(pending,signal){
  return new Promise((resolve,reject)=>{
    const abort=()=>reject(signal.reason);
    signal.addEventListener('abort',abort,{once:true});
    Promise.resolve(pending).then(resolve,reject).finally(()=>signal.removeEventListener('abort',abort));
    if(signal.aborted)abort();
  });
}

async function readProviderJson(response, signal, onActivity) {
  if (!response.body?.getReader) return waitForAnalysisIO(response.json(), signal);
  const reader = response.body.getReader(), decoder = new TextDecoder(), chunks = [];
  try {
    for (;;) {
      const {done,value} = await waitForAnalysisIO(reader.read(), signal);
      if (done) break;
      if (value.byteLength) {
        onActivity();
        chunks.push(decoder.decode(value, {stream:true}));
      }
    }
    chunks.push(decoder.decode());
    return JSON.parse(chunks.join(''));
  } finally {
    if (signal.aborted) void reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
}

export function networkDiagnostic(error){
 const groups={timeout:['UND_ERR_CONNECT_TIMEOUT','ETIMEDOUT','ERR_CONNECTION_TIMED_OUT','ERR_TIMED_OUT'],dns:['ENOTFOUND','EAI_AGAIN','ERR_NAME_NOT_RESOLVED'],tls:['CERT_HAS_EXPIRED','DEPTH_ZERO_SELF_SIGNED_CERT','UNABLE_TO_VERIFY_LEAF_SIGNATURE','ERR_CERT_AUTHORITY_INVALID','ERR_CERT_DATE_INVALID','ERR_SSL_PROTOCOL_ERROR'],proxy:['ERR_PROXY_CONNECTION_FAILED','ERR_TUNNEL_CONNECTION_FAILED','ERR_NO_SUPPORTED_PROXIES'],connection:['ECONNRESET','ECONNREFUSED','ENETUNREACH','EHOSTUNREACH','ERR_CONNECTION_RESET','ERR_CONNECTION_REFUSED','ERR_INTERNET_DISCONNECTED']};
 const seen=new Set();let current=error;
 for(let depth=0;current&&depth<4&&!seen.has(current);depth++,current=current.cause){seen.add(current);for(const[reason,codes]of Object.entries(groups))for(const code of codes){if(current.code===code||typeof current.message==='string'&&new RegExp('(?:^|\\s)net::'+code+'(?:$|\\s)').test(current.message))return {kind:'network',reason,code};}}
 return {kind:'network',reason:'unknown'};
}
export function createAIModels({store,vault,fetchImpl=fetch,now=Date.now,legacyStatus,legacyProvider,enabled=false,localSimulation}){
  const running=new Map(),syntheticPermits=new WeakSet();let active=0,closed=false,suspended=false;
  // Only two requests may use the transport at once. Waiting keeps its own abort signal.
  const waiting = new Set();
  function acquire(signal) {
    signal.throwIfAborted();
    if (active < 2) { active++; return; }
    return new Promise((resolve, reject) => {
      const enter = () => { signal.removeEventListener('abort', cancel); resolve(); };
      const cancel = () => { waiting.delete(enter); reject(signal.reason); };
      waiting.add(enter);
      signal.addEventListener('abort', cancel, {once:true});
    });
  }
  function release() {
    const next = waiting.values().next().value;
    if (!next) { active--; return; }
    waiting.delete(next);
    next();
  }
  const catalog=createModelDirectory({store,vault,fetchImpl,now,enabled});
  const available=()=>!!vault?.available();
  const settings=key=>store.readAISettings(key);
  const local=m=>localSimulation?.(m)===true;
  const sourceSearchAvailable=m=>local(m)||supportsSourceSearch(m);
  const catalogRows=(key,s)=>s.connections?.length&&store.readAIModelCatalog?store.readAIModelCatalog(key):[];
  function usable(s,raw,rows){
    const c=raw.connectionId&&s.connections?.find(c=>c.id===raw.connectionId);
    const directory=c&&rows.find(row=>row.id===c.id&&row.fingerprint===catalogFingerprint(c));
    return workbenchModel(raw.modelId,directory,effectiveAIModel(s,raw));
  }
  const selected=async(key,feature,id)=>{
    if(!AI_FEATURES[feature]&&!['test','sourceSearch','organization'].includes(feature))throw Error('ai_invalid_feature');
    const s=await settings(key),explicit=feature==='test'||feature==='organization',modelId=explicit?(id??s.defaultId):feature==='sourceSearch'?(s.searchModelId??s.defaultId):s.defaultId;
    // Legacy per-feature overrides remain stored for history, never for routing.
    // Only a test or the experience organizer can choose a model for one operation.
    if(!explicit&&id!=null&&id!==modelId)throw Error('ai_configuration_changed');
    const m=s.models.find(m=>m.id===modelId);
    if(!m)throw Error('ai_model_required');
    const directories=await catalogRows(key,s);
    if(!usable(s,m,directories))throw Error('ai_model_incompatible');
    if(m.strengthConfigured===false)throw Error('ai_strength_required');
    const model={...effectiveAIModel(s,m),consentGeneration:s.consentGeneration??null};
    if(['matching','assistant'].includes(feature)&&m.connectionId){
      const connection=s.connections.find(c=>c.id===m.connectionId);
      const directory=connection&&directories.find(d=>d.id===connection.id&&d.fingerprint===catalogFingerprint(connection));
      const capacity=directory?.models.find(entry=>entry.id===m.modelId);
      if(capacity)model.matchingCapacity={contextTokens:capacity.contextTokens,outputTokens:capacity.outputTokens};
    }
    return model;
  };
  const troubleshoot=async key=>{
    let model;
    try{model=await selected(key,'analysis');}catch(error){
      return diagnosticEvidence({code:['ai_model_required','ai_strength_required'].includes(error.message)?error.message:'ai_diagnosis_unavailable'});
    }
    if(!available())return diagnosticEvidence({code:'ai_encryption_unavailable'});
    try{if(!await vault.read(key,model.secretRef))return diagnosticEvidence({code:'ai_key_required'});}
    catch(error){return diagnosticEvidence({code:['EACCES','EPERM'].includes(error.code)?'ai_diagnosis_file_permission':'ai_diagnosis_unavailable'});}
    const end=now(),start=end-7*86400000;
    const recent=(await store.readAILedger(key)).filter(row=>{
      const at=Date.parse(row.time);
      return row.configurationId===model.id&&row.status!=='cancelled'&&at>=start&&at<=end&&
       (row.configurationVersion===undefined||row.configurationVersion===model.version&&row.connectionVersion===model.connectionVersion);
    });
    const last=recent.reduce((previous,row)=>!previous||Date.parse(row.time)>=Date.parse(previous.time)?row:previous,null);
    if(last?.status!=='failed')return {};
    const network=last.diagnostic?.kind==='network'?last.diagnostic.reason:undefined,httpStatus=last.diagnostic?.httpStatus;
    const recorded=recent.filter(row=>row.status==='failed'&&row.error===last.error&&row.diagnostic?.httpStatus===httpStatus&&
      (row.diagnostic?.kind==='network'?row.diagnostic.reason:undefined)===network).length;
    return diagnosticEvidence({code:last.error,at:last.time,httpStatus,network,recorded,
      windowStart:new Date(start).toISOString(),windowEnd:new Date(end).toISOString()});
  };

  const stop=id=>{for(const c of running.get(id)??[])c.abort();};
  const publicOwner=owner=>{
    if(!owner.billingRef)return owner;
    const {billingRef,...visible}=owner;return visible;
  };
  const view=async key=>{
    const s=await settings(key),rows=await catalogRows(key,s);
    s.models=await Promise.all(s.models.map(async raw=>{
      const m=publicOwner({...effectiveAIModel(s,raw)});if(!usable(s,raw,rows))m.workbenchUsable=false;
      let present=false;try{present=available()&&!!await vault.read(key,m.secretRef);}catch{}
      if(local(m))m.localSimulation=true;
      m.sourceSearchAvailable=present&&m.workbenchUsable!==false&&m.strengthConfigured!==false&&sourceSearchAvailable(m);
      return present?m:{...m,connection:{...m.connection,status:'unavailable',error:'ai_key_required'}};
    }));
    if(s.connections)s.connections=await Promise.all(s.connections.map(async owner=>{
      const c=publicOwner(owner),saved=s.models.find(m=>m.connectionId===c.id);
      // A connection can exist before its first model. Expose only availability.
      let present=saved&&saved.connection?.status!=='unavailable';
      if(!saved)try{present=available()&&!!await vault.read(key,c.secretRef);}catch{}
      const sourceDirectory=rows.find(d=>d.id===owner.id&&d.fingerprint===catalogFingerprint(owner));
      // Reuse the verified directory for this exact connection. Opening the pool
      // neither enumerates accounts over the network nor sends any credentials.
      c.directory=catalog.summary(owner,sourceDirectory);
      c.canAddSearchModel=supportsSourceSearch({...c,modelId:'deepseek-flash'})&&allowedModelChoice(c,'deepseek-flash',sourceDirectory);
      return present?c:{...c,keyUnavailable:true};
    }));

    return {...s,defaultId:s.models.find(m=>m.id===s.defaultId)?.workbenchUsable===false?null:s.defaultId,encryptionAvailable:available(),legacyConfigured:!!legacyStatus?.(),...(localSimulation?{localModelOnly:true}:{}),features:AI_FEATURES};
  };
  const describe=async(key,feature,id,materials)=>{
    const m=await selected(key,feature,id),scope=aiScope(feature,materials);
    if(feature==='sourceSearch'&&!sourceSearchAvailable(m))throw Error('discovery_ai_search_unsupported');

    return {model:{...(feature==='assistant'?{connectionId:m.connectionId,accountStamp:assistantAccount(m),matchingCapacity:m.matchingCapacity}:{}),id:m.id,name:m.name,provider:m.provider,baseUrl:m.baseUrl,modelId:m.modelId,reasoningEffort:m.reasoningEffort??'default',version:m.version,...(local(m)?{localSimulation:true}:{})},
      configurationSignature:signature(m),consentGeneration:m.consentGeneration,scope};
  };
  const automationAccess=async key=>{
    const m=await selected(key,'automation');

    const structured=!!m.connection?.capabilities?.includes('structured');
    let ready=false;
    if(available())try{ready=!!await vault.read(key,m.secretRef);}catch{}
    return {model:{id:m.id,name:m.name},configurationSignature:signature(m),consentGeneration:m.consentGeneration,
      destination:scheduleDestination(m),confirmation:taskConfirmation(m),ready:ready&&structured,needsStructured:ready&&!structured};
  };
  const automationInfo=async(key,taskId)=>{
    const task=(await store.readAssistantData(key)).automations.find(t=>t.id===taskId);
    if(!task||task.type!=='summarize_jobs'||!task.aiModelId)throw Error('ai_automation_task_required');
    return {...await automationAccess(key),planSignature:automationPlanSignature(task),revision:task.revision};
  };

  const edit=async(key,input)=>{
    if(localSimulation&&input.action!=='assignSearch')throw Error('ai_test_only_local');
    if(input.action==='setBillingCredential')throw Error('ai_billing_web_only');
    if(input.action==='importLegacy'){if(!legacyProvider||!legacyStatus?.())throw Error('ai_model_required');const p=await legacyProvider();return edit(key,{action:'save',revision:input.revision,name:'已有 DeepSeek 配置',provider:p.provider,modelId:p.model,baseUrl:p.endpoint.replace(/\/responses\/?$/,''),protocol:'responses',apiKey:await p.getApiKey()});}

    if(input.action==='previewCatalog'){
      const draft={...input,baseUrl:baseURL(input.baseUrl)};
      checkQianwenBinding(draft,null,input.apiKey);
      return catalog.preview(key,draft);
    }
    // The settings form can persist a credential without selecting a model or contacting the provider.
    // Keep catalog refresh semantics for older clients that do not send this intent.
    const connectionOnly=input.action==='saveConnection'&&input.connectionOnly===true;
    if(connectionOnly&&(input.selection!==undefined||input.modelIds!==undefined||input.useModelId!==undefined||input.previewId))throw Error('ai_invalid_settings');
    if(input.action==='saveConnection'&&input.apiKey){
      const keyValue=input.apiKey;
      if(typeof keyValue!=='string'||!keyValue.trim()||keyValue.length>8192||/[\r\n]/.test(keyValue)||
        keyValue.length>=8&&[input.name,input.provider,input.baseUrl].some(v=>typeof v==='string'&&v.includes(keyValue)))throw Error('ai_invalid_settings');
    }
    const preview=input.action==='saveConnection'&&input.previewId?catalog.previewResult(key,{...input,baseUrl:baseURL(input.baseUrl)}):null;
    const savedDirectoryId=input.action==='assignSearch'?input.connectionId:input.action==='save'?input.connectionId:input.action==='saveConnection'&&input.selection&&!input.apiKey?input.id:null;
    const bound=savedDirectoryId?await catalog.read(key,savedDirectoryId):null;
    if(['assignSearch','assign'].includes(input.action)&&input.id!=null)await selected(key,'test',input.id);
    let secretRef=null;
    if(['save','saveConnection'].includes(input.action)&&input.apiKey){if(!available())throw Error('ai_encryption_unavailable');secretRef=randomUUID();await vault.save(key,secretRef,input.apiKey);}
    let oldRef,savedConnection,previousConnection,retiredBilling=[];
    try{await store.editAISettings(key,s=>{
      if(input.revision!==s.revision)throw Error('ai_revision_conflict');
      const billingRefs=()=>new Set([...s.models,...(s.connections??[])].map(c=>c.billingRef).filter(Boolean));
      const previousBilling=billingRefs(),previousDefault=s.defaultId;
      const old=s.models.find(m=>m.id===input.id);
      if(input.action==='saveConnection'){
        const previous=s.connections?.find(c=>c.id===input.id),legacy=s.models.find(m=>m.id===input.legacyModelId&&!m.connectionId);
        if(input.id&&!previous||input.legacyModelId&&(!legacy||previous))throw Error('ai_connection_required');
        if(!secretRef&&(previous??legacy)&&(previous??legacy).provider!==input.provider?.trim())throw Error('ai_provider_key_required');
        if(!text(input.name,100)||!text(input.provider,80)||!['responses','chat_completions'].includes(input.protocol)||!secretRef&&!previous&&!legacy)throw Error('ai_invalid_settings');
        const c={id:previous?.id??randomUUID(),name:input.name.trim(),provider:input.provider.trim(),baseUrl:baseURL(input.baseUrl),protocol:input.protocol,secretRef:secretRef??previous?.secretRef??legacy.secretRef,version:(previous?.version??0)+1};
        const prior=previous??legacy;
        checkQianwenBinding(c,prior,input.apiKey||null);
        if(prior&&!secretRef&&new URL(prior.baseUrl).origin!==new URL(c.baseUrl).origin)throw Error('ai_catalog_key_rebind');
        const changed=!previous||['provider','baseUrl','protocol','secretRef'].some(k=>c[k]!==previous[k]);
        if(!changed)c.version=previous.version;
        s.connections??=[];if(previous){s.connections[s.connections.indexOf(previous)]=c;oldRef=previous.secretRef;}else s.connections.push(c);
        if(prior?.billingRef&&prior.provider===c.provider&&prior.baseUrl===c.baseUrl&&prior.secretRef===c.secretRef){c.billingRef=prior.billingRef;c.billingSite=prior.billingSite;}
        if(legacy){oldRef=legacy.secretRef;delete legacy.billingRef;delete legacy.billingSite;legacy.connectionId=c.id;}
        for(const m of s.models.filter(m=>m.connectionId===c.id)){Object.assign(m,{provider:c.provider,baseUrl:c.baseUrl,protocol:c.protocol,secretRef:c.secretRef});if(changed){m.version++;m.connection={status:'untested',capabilities:[]};stop(key+':'+m.id);}}
        if(input.selection!==undefined){
          // Save the connection, its scoped choice and the active pointer in one revision.
          const {modelId:id,id:rowId,reasoningEffort:effort='default'}=input.selection??{};
          if(!text(id)||id!==id.trim()||input.modelIds!==undefined||id===input.apiKey||input.apiKey?.length>=8&&[id,c.name,c.provider,c.baseUrl].some(v=>v.includes(input.apiKey)))throw Error('ai_invalid_settings');
          if(input.previewId&&!preview)throw Error('ai_preview_expired');
          const directory=preview??(!changed&&bound?.version===c.version?bound:null);
          const owned=s.models.filter(m=>m.connectionId===c.id&&m.modelId===id);
          let model=rowId?owned.find(m=>m.id===rowId):owned.find(m=>(m.reasoningEffort??'default')===effort)??owned.find(m=>m.id===s.defaultId)??owned[0];
          if(rowId&&!model)throw Error('ai_model_wrong_connection');
          if(!workbenchModel(id,directory,model))throw Error('ai_model_incompatible');
          if(!model&&!allowedModelChoice(c,id,directory))throw Error('ai_model_wrong_connection');
          if(!REASONING_VALUES.includes(effort))throw Error('ai_effort_unsupported');
          if(!model){
            model={id:randomUUID(),name:id.slice(0,100),provider:c.provider,baseUrl:c.baseUrl,modelId:id,protocol:c.protocol,secretRef:c.secretRef,connectionId:c.id,version:1,connection:{status:'untested',capabilities:[]}};
            s.models.push(model);
          }else if(model.strengthConfigured===false||(model.reasoningEffort??'default')!==effort){
            if(!changed)model.version++;
            model.connection={status:'untested',capabilities:[]};
            stop(key+':'+model.id);
          }
          delete model.strengthConfigured;
          if(effort==='default')delete model.reasoningEffort;else model.reasoningEffort=effort;
          reasoningParameters(model);
          s.defaultId=model.id;
        }else if(input.modelIds!==undefined){
          if(previous||legacy||!Array.isArray(input.modelIds))throw Error('ai_invalid_settings');
          if(input.useModelId!==undefined&&!input.modelIds.includes(input.useModelId))throw Error('ai_model_required');
          if(input.previewId&&!preview)throw Error('ai_preview_expired');
          for(const id of new Set(input.modelIds)){
            if(!text(id)||id!==id.trim()||id===input.apiKey)throw Error('ai_invalid_settings');
            if(!workbenchModel(id,preview))throw Error('ai_model_incompatible');
            if(!allowedModelChoice(c,id,preview))throw Error('ai_model_wrong_connection');
            const model={id:randomUUID(),name:id.slice(0,100),provider:c.provider,baseUrl:c.baseUrl,modelId:id,protocol:c.protocol,secretRef:c.secretRef,connectionId:c.id,version:1,connection:{status:'untested',capabilities:[]}};
            if(id===input.useModelId){
              const effort=input.reasoningEffort??'default';
              if(!REASONING_VALUES.includes(effort))throw Error('ai_effort_unsupported');
              if(effort!=='default')model.reasoningEffort=effort;
              reasoningParameters(model);
              s.defaultId=model.id;
            }
            s.models.push(model);if(s.defaultId===null&&s.models.length===1)s.defaultId=model.id;
          }
        }
        savedConnection=c;previousConnection=previous;
      }else if(input.action==='deleteConnection'){
        const c=s.connections?.find(c=>c.id===input.id);
        const legacy=!input.id&&input.legacyModelId&&s.models.find(m=>!m.connectionId&&m.id===input.legacyModelId);
        if((!c&&!legacy)||input.confirmed!==true)throw Error('ai_delete_confirmation_required');
        const owned=new Set(s.models.filter(m=>c?m.connectionId===c.id:m===legacy).map(m=>m.id));
        if(owned.size&&input.removeModels!==true)throw Error('ai_connection_in_use');
        for(const id of owned)stop(key+':'+id);
        s.models=s.models.filter(m=>!owned.has(m.id));
        if(owned.has(s.defaultId))s.defaultId=null;
        for(const [feature,id]of Object.entries(s.overrides))if(owned.has(id))delete s.overrides[feature];
        if(c){s.connections=s.connections.filter(v=>v!==c);previousConnection=c;}
        oldRef=(c||legacy).secretRef;
      }else if(input.action==='save'){
        if(!text(input.name,100)||!text(input.provider,80)||!text(input.modelId)||!['responses','chat_completions'].includes(input.protocol)||!secretRef&&!old&&!input.connectionId)throw Error('ai_invalid_settings');
        const connection=input.connectionId?s.connections?.find(c=>c.id===input.connectionId):null;if(input.connectionId&&!connection)throw Error('ai_connection_required');
        const sameDeployment=old&&old.connectionId===(connection?.id)&&old.provider===input.provider&&old.baseUrl===baseURL(input.baseUrl)&&old.protocol===input.protocol&&!secretRef;
        if(!workbenchModel(input.modelId.trim(),bound,sameDeployment?old:null))throw Error('ai_model_incompatible');
        if(connection&&(!old||old.connectionId!==connection.id||old.modelId!==input.modelId.trim())){
          if(old?.connectionId&&old.connectionId!==connection.id)throw Error('ai_model_wrong_connection');
          if(!allowedModelChoice(connection,input.modelId.trim(),bound))throw Error('ai_model_wrong_connection');
        }
        if(old&&!connection&&!secretRef&&old.provider!==input.provider.trim())throw Error('ai_provider_key_required');
        if(old&&!connection&&!secretRef&&new URL(baseURL(input.baseUrl)).origin!==new URL(old.baseUrl).origin)throw Error('ai_catalog_key_rebind');
        const m={id:old?.id??randomUUID(),name:input.name.trim(),provider:input.provider.trim(),baseUrl:baseURL(input.baseUrl),modelId:input.modelId.trim(),protocol:input.protocol,secretRef:secretRef??connection?.secretRef??old?.secretRef,version:(old?.version??0)+1,connection:{status:'untested',capabilities:[]}};
        if(connection){Object.assign(m,{connectionId:connection.id,provider:connection.provider,baseUrl:connection.baseUrl,protocol:connection.protocol,secretRef:connection.secretRef});}
        checkQianwenBinding(m,old,input.apiKey||null);
        const effort=input.reasoningEffort??old?.reasoningEffort??'default';if(!REASONING_VALUES.includes(effort))throw Error('ai_effort_unsupported');if(effort!=='default')m.reasoningEffort=effort;if(input.reasoningEffort!==undefined)reasoningParameters(m);
        const changed=!old||old.strengthConfigured===false||['connectionId','provider','baseUrl','modelId','protocol','secretRef','reasoningEffort'].some(k=>m[k]!==old[k]);
        if(old?.billingRef&&!connection&&m.baseUrl===old.baseUrl&&m.provider===old.provider&&m.secretRef===old.secretRef){m.billingRef=old.billingRef;m.billingSite=old.billingSite;}
        if(!changed){m.version=old.version;m.connection=old.connection;}
        if(old){s.models[s.models.indexOf(old)]=m;oldRef=old.secretRef;if(changed)stop(key+':'+old.id);}else s.models.push(m);
        if(input.makeCurrent===true||(!old&&s.defaultId===null&&s.models.length===1))s.defaultId=m.id;
      }else if(input.action==='deleteStrength'){
        if(!old||input.confirmed!==true)throw Error('ai_delete_confirmation_required');
        if(old.strengthConfigured===false)throw Error('ai_strength_required');
        if(input.reasoningEffort!==(old.reasoningEffort??'default'))throw Error('ai_revision_conflict');
        const group=m=>JSON.stringify([m.connectionId??('legacy:'+m.secretRef),m.provider,m.baseUrl,m.protocol,m.modelId]);
        const peers=s.models.filter(m=>m.id!==old.id&&m.strengthConfigured!==false&&group(m)===group(old));

        stop(key+':'+old.id);if(s.defaultId===old.id)s.defaultId=null;
        if(peers.length){s.models=s.models.filter(m=>m.id!==old.id);oldRef=old.secretRef;}
        else{const retained={...old,strengthConfigured:false,version:old.version+1,connection:{status:'untested',capabilities:[]}};delete retained.reasoningEffort;s.models[s.models.indexOf(old)]=retained;}
      }else if(input.action==='delete'){
        if(!old||input.confirmed!==true)throw Error('ai_delete_confirmation_required');s.models=s.models.filter(m=>m!==old);oldRef=old.secretRef;stop(key+':'+old.id);
        // Keep assignments pointing to the deleted ID: callers must reselect, never fall back silently.
      }else if(input.action==='assignSearch'){
        if(input.id!==null&&(!text(input.id)||input.connectionId)||input.connectionId!==undefined&&!text(input.connectionId))throw Error('ai_invalid_settings');
        let id=input.id;
        if(input.connectionId){
          const c=s.connections?.find(c=>c.id===input.connectionId);
          const modelId='deepseek-flash';
          if(!c||!supportsSourceSearch({...c,modelId}))throw Error('discovery_ai_search_unsupported');
          let m=s.models.find(m=>m.connectionId===c.id&&m.modelId===modelId&&m.strengthConfigured!==false);
          if(!m){
            if(!allowedModelChoice(c,modelId,bound?.version===c.version?bound:null))throw Error('discovery_ai_search_unsupported');
            m={id:randomUUID(),name:modelId,provider:c.provider,baseUrl:c.baseUrl,modelId,protocol:c.protocol,
              secretRef:c.secretRef,connectionId:c.id,version:1,connection:{status:'untested',capabilities:[]}};
            s.models.push(m);
          }
          id=m.id;
        }
        const target=s.models.find(m=>m.id===id);
        if(id!==null&&(!target||target.strengthConfigured===false||!sourceSearchAvailable(effectiveAIModel(s,target))))throw Error('discovery_ai_search_unsupported');
        if(id!==s.searchModelId){
          const previousSearch=s.searchModelId??s.defaultId,nextSearch=id??s.defaultId;
          if(previousSearch!==nextSearch)for(const c of running.get(key+':'+previousSearch)??[]){
            if(c.aiScope==='sourceSearch'&&(!nextSearch||!c.mayFinishOnSwitch))c.abort();
          }
          s.searchModelId=id;
        }
      }else if(input.action==='assign'){
        if(input.id!==null&&!s.models.some(m=>m.id===input.id))throw Error('ai_model_required');if(s.models.find(m=>m.id===input.id)?.strengthConfigured===false)throw Error('ai_strength_required');
        if(input.feature!=='default')throw Error(AI_FEATURES[input.feature]?'ai_feature_assignment_removed':'ai_invalid_feature');
        s.defaultId=input.id;
      }else throw Error('ai_invalid_action');
      if(previousDefault!==s.defaultId){
        s.consentGeneration=randomUUID();
        for(const c of running.get(key+':'+previousDefault)??[]){
          if(c.aiScope==='test'||(c.aiScope==='sourceSearch'&&s.searchModelId))continue;
          if(!s.defaultId||!c.mayFinishOnSwitch)c.abort();
        }
      }
      const kept=billingRefs();retiredBilling=[...previousBilling].filter(ref=>!kept.has(ref));
      s.revision++;return validateAI(s);
    });}catch(e){if(secretRef)await vault.remove(key,secretRef);throw e;}
    // Selection probes are bound to an exact revision. Do not spend another request after a change.
    for(const set of running.values())for(const c of set)if(c.selectionKey===key)c.abort();
    for(const ref of retiredBilling)await vault.remove(key,ref);
    if(enabled&&(savedConnection||previousConnection))await catalog.changed(key,savedConnection,previousConnection);
    if(oldRef){const current=await settings(key);if(!current.models.some(m=>m.secretRef===oldRef)&&!current.connections?.some(c=>c.secretRef===oldRef))await vault.remove(key,oldRef);}
    if(savedConnection&&preview)await catalog.adopt(key,savedConnection,preview).catch(()=>{});
    else if(savedConnection&&!connectionOnly&&enabled&&directoryEndpoint(savedConnection))void catalog.refresh(key,savedConnection.id,{version:savedConnection.version,afterSave:true}).catch(()=>{});
    return view(key);
  };
  const request=async(key,{feature,id,messages,format,tools,toolChoice,signal,testCapability,configurationSignature,taskId=null,automaticAuthorization=null,requireCapability=null,syntheticPermit=null,materialsScope=null,organizationImport=false,onActivity,parseReply,sourceBudget,maxOutputTokens,extractionSignature,agentRoute})=>{
    const resolve=feature==='test'&&syntheticPermits.has(syntheticPermit)&&syntheticPermit.key===key?syntheticPermit.resolve:null;
    const m=resolve?await resolve():await selected(key,feature,id),scope=aiScope(feature,materialsScope),sourceSearch=feature==='sourceSearch';
    if(sourceSearch&&!sourceSearchAvailable(m))throw Error('discovery_ai_search_unsupported');
    if(closed||suspended)throw Error('ai_closed');
    if(configurationSignature&&configurationSignature!==signature(m))throw Error('ai_configuration_changed');
    const checkAutomation=async()=>{
      const info=await automationInfo(key,automaticAuthorization.taskId);
      if(feature!=='automation'||!info.ready||info.model.id!==m.id||info.configurationSignature!==signature(m)||
        info.consentGeneration!==m.consentGeneration)throw Error('ai_automation_not_ready');
      for(const field of ['configurationSignature','consentGeneration','planSignature','revision']){
        if(automaticAuthorization[field]!==info[field])throw Error('ai_configuration_changed');
      }
    };
    const syntheticAllowed=feature==='test'&&syntheticPermit&&syntheticPermits.has(syntheticPermit)&&syntheticPermit.key===key&&syntheticPermit.signature===signature(m);
    if(feature==='test'&&!syntheticAllowed)throw Error('ai_test_confirmation_required');
    if(feature==='automation'&&!automaticAuthorization)throw Error('ai_automation_task_required');
    if(automaticAuthorization!==null)await checkAutomation();
    if(requireCapability&&!m.connection?.capabilities?.includes(requireCapability))throw Error('ai_capability_required');
    const c=new AbortController(),rid=key+':'+m.id,set=running.get(rid)??new Set();c.aiScope=scope;set.add(c);running.set(rid,set);
    if(resolve)c.selectionKey=key;
    const abort=()=>c.abort();signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)c.abort();
    const chatTransport=feature==='assistant'&&!!agentRoute;
    let received=false,retry;
    let timer,acquired=false;let usage=null,status='failed',error=null,diagnostic,actualModelId=m.modelId,dispatched=false,reservation,extractionRetry,extractionUsage;
    try{
      await acquire(c.signal);
      acquired=true;
      c.signal.throwIfAborted();
      if(closed||suspended)throw Error('ai_closed');
      if(feature==='test'&&!syntheticPermits.has(syntheticPermit))throw Error('ai_test_confirmation_required');
      if(!sourceSearch)timer=setTimeout(()=>c.abort(),120000);
      const extraction=['resume','organization'].includes(feature)&&format?.json_schema?.name==='career_x';
      const direct=extraction&&!tools?.length&&format.type==='json_schema'&&m.connection?.capabilities?.includes('structured')&&
        supportsDirectExtraction({provider:m.provider,model:m.modelId,endpoint:m.baseUrl+'/responses'});
      if(extractionSignature&&(!direct||signature(m)!==extractionSignature))throw Error('ai_configuration_changed');
      const reasoning=reasoningParameters(direct?{...m,reasoningEffort:'none'}:m,{hasTools:!!tools?.length});
      let secret;try{secret=await vault.read(key,m.secretRef);}catch{throw Error('ai_key_required');}if(!secret)throw Error('ai_key_required');
      if(m.provider==='qianwen')checkQianwenBinding(m,null,secret);
      if(resolve&&containsCredential(m.modelId,secret))throw Error('ai_invalid_settings');
      const current=resolve?await resolve():await selected(key,feature,m.id);
      if(signature(current)!==signature(m)||current.consentGeneration!==m.consentGeneration)throw Error('ai_configuration_changed');
      if(automaticAuthorization)await checkAutomation();
      c.signal.throwIfAborted();
      let body;
      if(m.protocol==='chat_completions')body={model:m.modelId,messages,stream:false,...(format?{response_format:format}:{}),...(tools?{tools,tool_choice:toolChoice??'auto'}:{})};
      else body={model:m.modelId,input:messages.flatMap(msg=>msg.role==='tool'?[{type:'function_call_output',call_id:msg.tool_call_id,output:msg.content}]:msg.tool_calls?[...(msg.content?[{role:'assistant',content:msg.content}]:[]),...msg.tool_calls.map(t=>({type:'function_call',call_id:t.id,name:t.function.name,arguments:t.function.arguments}))]:[msg]),store:false,...(format?{text:{format:format.type==='json_schema'?{type:'json_schema',...format.json_schema}:format}}:{}),...(tools?{tools:tools.map(t=>({type:'function',...t.function})),tool_choice:toolChoice??'auto'}:{})};
      Object.assign(body,reasoning);
      if(direct&&maxOutputTokens!==undefined)body[m.protocol==='responses'?'max_output_tokens':'max_tokens']=maxOutputTokens;
      if(sourceSearch){
        body.tools=[{type:'deepseek_web_search'}];
        if(sourceBudget){
          reservation=sourceBudget.reserve(body);
          body.max_output_tokens=reservation.outputLimit;
        }
      }
      if(feature==='assistant'&&tools?.length&&m.protocol==='responses'&&new URL(m.baseUrl).hostname==='api.openai.com'){
        if(m.provider==='openai')body.include=['reasoning.encrypted_content'];
        // Responses can otherwise promote optional arguments to required.
        // Local schemas validate every returned call, including version bindings.
        for(const tool of body.tools)tool.strict??=false;
      }
      const wait=pending=>waitForAnalysisIO(pending,c.signal);
      if(agentRoute){
        assertSameRoute(agentRoute,memoryRoute({model:{...current,accountStamp:assistantAccount(current)},configurationSignature:signature(current),consentGeneration:current.consentGeneration}));
        checkAgentBudget(agentRoute,body);
      }
      // Only a dispatched, ordinary request can finish on its original connection.
      // Keep it in running so editing/removing that connection still stops it.
      // Queued requests, assistant tools and automation retain the original consent checks.
      c.mayFinishOnSwitch=!agentRoute&&!tools?.length&&!automaticAuthorization&&
        ['analysis','resume','organization','exploration','matching','sourceSearch'].includes(feature);
      dispatched=true;const response=await wait(fetchImpl(m.baseUrl+(m.protocol==='responses'?'/responses':'/chat/completions'),{method:'POST',redirect:'error',headers:{'content-type':'application/json',authorization:'Bearer '+secret},body:JSON.stringify(body),signal:c.signal}));
      c.signal.throwIfAborted();
      received=true;
      const activity=()=>{timer?.refresh();onActivity?.();};
      activity();
      let data;try{data=await readProviderJson(response,c.signal,activity);}catch{c.signal.throwIfAborted();if(response.ok)throw Error('ai_invalid_response');data={};}usage=data?.usage??null;
      if(!response.ok||m.protocol==='responses'&&data?.status==='failed'){
        diagnostic=providerDiagnostic(response.status,data);
        if(feature==='assistant'&&tools?.length&&([400,422].includes(response.status)||response.ok&&data?.status==='failed')){
          const {code,param,message}=data?.error??{};
          // A rejected schema, account, rate limit or network failure says nothing about support.
          if(['tools_not_supported','unsupported_tools','function_calling_not_supported'].includes(code)||
            param==='tools'&&['unsupported_parameter','unsupported_feature'].includes(code)||
            (!param||param==='tools')&&/\b(?:does not support|doesn't support) (?:the )?(?:tools\b|function calling\b)|\b(?:tools|function calling) (?:are |is )?not supported\b|不支持(?:工具调用|函数调用)/i.test(message??''))throw Error('ai_tools_unsupported');
        }
        if(organizationImport&&['context_length_exceeded','context_window_exceeded'].includes(data?.error?.code))throw Error('ai_organization_context_exceeded');
        if(feature==='assistant'&&tools?.length&&['context_length_exceeded','context_window_exceeded'].includes(data?.error?.code))throw Error('ai_agent_context_exceeded');
        if(feature==='matching'&&([400,413,422].includes(response.status)||response.ok&&data?.status==='failed')){
          const code=data?.error?.code;
          if(['context_length_exceeded','context_window_exceeded'].includes(code))throw Error('ai_matching_context_exceeded');
          if(response.status===413)throw Error('ai_matching_request_size');
          if(['missing_required_parameter','required_parameter_missing'].includes(code)&&['max_tokens','max_completion_tokens','max_output_tokens'].includes(data?.error?.param))throw Error('ai_matching_output_required');
        }
        if(chatTransport&&!response.ok&&!usage)retry=agentHttpRetry(response.status,response.headers.get('retry-after'));
        throw Error([401,403].includes(response.status)?'ai_auth_failed':response.status===402?'ai_balance_insufficient':response.status===429?'ai_rate_limited':'ai_provider_failed');
      }
      if(extraction){
        const failure=extractionFailureCode(data,m.protocol);
        if(failure){
          extractionUsage=officialUsage(usage);
          const limit=direct&&!c.signal.aborted&&extractionRetryLimit(data,m.protocol,failure,extractionUsage,maxOutputTokens);
          if(limit)extractionRetry={limit,signature:signature(m)};
          throw Error(failure);
        }
      }
      const boundedReply=feature==='matching'&&format?.json_schema?.name==='bounded_job_fits';
      const capped=(boundedReply||feature==='assistant'&&tools?.length)&&(m.protocol==='responses'
        ?data?.status==='incomplete'&&data.incomplete_details?.reason==='max_output_tokens'
        :data?.choices?.[0]?.finish_reason==='length');
      if(feature==='assistant'&&!tools?.length&&data?.choices?.[0]?.finish_reason==='length')throw Error('ai_invalid_response');
      const boundedSourceReply=sourceSearch&&data?.status==='incomplete'&&['max_output_tokens','max_tokens'].includes(data.incomplete_details?.reason);
      if(!data||typeof data!=='object'||Array.isArray(data)||m.protocol==='responses'&&data.status==='incomplete'&&!capped&&!boundedSourceReply)throw Error('ai_invalid_response');
      if(text(data.model)&&!containsCredential(data.model,secret))actualModelId=data.model;
      c.signal.throwIfAborted();
      if(sourceSearch){
        if(data.status!=='completed'&&!boundedSourceReply||!Array.isArray(data.output))throw Error('ai_invalid_response');
        const searches=data.output.filter(item=>item?.type==='web_search_call'&&item.action?.type==='search');
        const completed=searches.filter(item=>item.status==='completed');
        if(!completed.length)throw Error(searches.length?'discovery_ai_search_failed':'discovery_ai_search_not_run');
        const sources=completed.flatMap(item=>Array.isArray(item.action.sources)?item.action.sources:[]);
        const citations=data.output.filter(item=>item?.type==='message'&&Array.isArray(item.content)).flatMap(item=>item.content)
          .filter(part=>part?.type==='output_text'&&Array.isArray(part.annotations)).flatMap(part=>part.annotations)
          .filter(annotation=>annotation?.type==='url_citation').map(annotation=>annotation.url);
        const text=data.output.filter(item=>item?.type==='message'&&Array.isArray(item.content)).flatMap(item=>item.content).filter(item=>item?.type==='output_text'&&typeof item.text==='string').map(item=>item.text).join('\n');
        if(boundedSourceReply&&!sources.length&&!citations.length)throw Error('ai_invalid_response');
        status='success';return {sources,citations,text:boundedSourceReply?'':text};
      }
      const content=m.protocol==='chat_completions'?data.choices?.[0]?.message?.content:data.output?.filter(o=>o.type==='message').flatMap(o=>o.content??[]).filter(o=>o.type==='output_text').map(o=>o.text).join('');
      const calls=m.protocol==='chat_completions'?(data.choices?.[0]?.message?.tool_calls??[]):(data.output??[]).filter(o=>o.type==='function_call').map(o=>({id:o.call_id,type:'function',function:{name:o.name,arguments:o.arguments}}));
      if(typeof content!=='string'&&!calls.length&&!capped)throw Error('ai_invalid_response');
      let parsedReply;
      if (parseReply) {
        if (['length','content_filter'].includes(data.choices?.[0]?.finish_reason)) throw Error('ai_invalid_response');
        parsedReply = parseReply(content);
      }
      const continuationItems=feature==='assistant'&&tools?.length?(m.protocol==='responses'?data.output:[data.choices[0].message]):undefined;
      status=capped?'failed':'success';if(capped)error=boundedReply?'match_output_limit':'ai_assistant_output_incomplete';return {...(parseReply?{parsedReply}:{}),...(capped?{outputLimited:true}:{}),text:content??'',toolCalls:calls,...(continuationItems?{continuationItems}:{}),usage:officialUsage(usage),model:{id:m.id,version:m.version,provider:m.provider,modelId:actualModelId,name:m.name,reasoningEffort:m.reasoningEffort??'default'}};
    }catch(e){status=c.signal.aborted?'cancelled':'failed';error=/^ai_/.test(e.message)||sourceSearch&&/^discovery_ai_search_/.test(e.message)?e.message:status==='cancelled'?'ai_cancelled':'ai_network_failed';if(error==='ai_network_failed'&&!diagnostic)diagnostic=networkDiagnostic(e);
      // Forward only in-memory hints to the bounded assistant loop. Never retry
      // a cancelled attempt, an accounted response or a decoding error.
      if(chatTransport&&dispatched&&!received&&error==='ai_network_failed'&&agentNetworkRetry(e))retry={retryable:true};
      throw Object.assign(Error(error),!c.signal.aborted&&retry?.retryable?retry:{},diagnostic?{diagnostic}:{},extractionUsage?{extractionUsage}:{},extractionRetry&&!c.signal.aborted?{extractionRetry}:{});}
    finally{
      reservation?.settle(officialUsage(usage));clearTimeout(timer);signal?.removeEventListener('abort',abort);
      set.delete(c);if(set.size===0)running.delete(rid);
      try{
        if(dispatched)await store.appendAILedger(key,{
          id:randomUUID(),time:new Date(now()).toISOString(),
          ...(resolve?{selectionTest:true,requestedModelId:m.modelId,reasoningEffort:m.reasoningEffort,
            ...(m.legacyModelId?{legacyModelId:m.legacyModelId}:{})}:{configurationId:m.id,configurationVersion:m.version}),
          ...(m.connectionId?{connectionId:m.connectionId}:{}),...(m.connectionVersion?{connectionVersion:m.connectionVersion}:{}),
          modelId:actualModelId,provider:m.provider,feature:feature==='organization'?'resume':feature,taskId,status,error,
          ...(diagnostic?{diagnostic}:{}),...(feature==='test'&&['chat','structured','tools'].includes(testCapability)?{testCapability}:{}),
          ...officialUsage(usage)
        });
      }finally{if(acquired)release();}
    }
  };
  const organizationReadiness=async(key,id)=>{
    const model=await selected(key,'organization',id);
    if(!available())throw Error('ai_encryption_unavailable');
    if(!await vault.read(key,model.secretRef).catch(()=>null))throw Error('ai_key_required');
    return {modelId:model.id,configurationSignature:signature(model),structuredVerified:!!model.connection?.capabilities?.includes('structured')};
  };
  // This permit is private to the three fixed prompts. It grants no session
  // authorization and cannot be used by a business request or arbitrary chat.
  const runProbes=async(key,m,signal,resolve,capability)=>{
    const capabilities=[];let error=null,diagnostic,step='chat';
    const permit={key,signature:signature(m),resolve};syntheticPermits.add(permit);
    const probe=input=>request(key,{...input,feature:'test',id:m.id,signal,configurationSignature:permit.signature,syntheticPermit:permit});
    try{
      if(!capability){const basic=await probe({testCapability:step,messages:[{role:'user',content:'Reply with OK only.'}]});if(!basic.text.trim())throw Error('ai_invalid_response');capabilities.push('chat');}
      step='structured';const structured=await probe({testCapability:step,messages:[{role:'user',content:'Return JSON {"ok":true}.'}],format:{type:'json_schema',json_schema:{name:'connection_test',strict:true,schema:{type:'object',properties:{ok:{type:'boolean'}},required:['ok'],additionalProperties:false}}}});if(JSON.parse(structured.text).ok!==true)throw Error('ai_invalid_response');capabilities.push('structured');
      if(!capability){step='tools';const tools=await probe({testCapability:step,messages:[{role:'user',content:'Call connection_test with ok=true.'}],tools:[{type:'function',function:{name:'connection_test',description:'Test only; no side effects.',parameters:{type:'object',properties:{ok:{type:'boolean'}},required:['ok'],additionalProperties:false}}}],toolChoice:'auto'});if(tools.toolCalls.some(t=>t.function.name==='connection_test'&&JSON.parse(t.function.arguments).ok===true))capabilities.push('tools');else throw Error('ai_invalid_response');}
    }catch(e){if(signal?.aborted)throw Error('ai_cancelled');error=/^ai_/.test(e.message)?e.message:'ai_capability_failed';diagnostic=e.diagnostic;}
    finally{syntheticPermits.delete(permit);}
    if(signal?.aborted)throw Error('ai_cancelled');
    return {capabilities,error,diagnostic,failedCapability:error?step:undefined};
  };
  const selectionProbe=createSelectionProbe({settings,catalog,available,enabled,localSimulation,signature,run:runProbes,vault});
  const test=async(key,id,{signal,confirmed=false,configurationSignature,capability}={})=>{
    if(capability!==undefined&&capability!=='structured')throw Error('ai_invalid_settings');
    const m=await selected(key,'test',id);
    if(confirmed===true){if(configurationSignature!==signature(m))throw Error('ai_configuration_changed');}
    else throw Error('ai_test_confirmation_required');
    const {capabilities,error,diagnostic,failedCapability:step}=await runProbes(key,m,signal,null,capability);
    await store.editAISettings(key,s=>{if(signal?.aborted)throw Error('ai_cancelled');const row=s.models.find(x=>x.id===id);if(!row||signature(effectiveAIModel(s,row))!==signature(m))throw Error('ai_configuration_changed');const previous=row.connection;
      const passed=capability?[...new Set([...(previous?.capabilities??[]).filter(name=>name!==capability),...capabilities])]:capabilities;
      const otherFailure=capability&&previous?.failedCapability!==capability&&previous?.error;
      const failure=error?{error,failedCapability:step,...(diagnostic?{diagnostic}:{})}:otherFailure?{error:previous.error,failedCapability:previous.failedCapability,...(previous.diagnostic?{diagnostic:previous.diagnostic}:{})}:{error:null};
      row.connection={status:passed.length===3&&!failure.error?'verified':'partial',capabilities:passed,...failure,testedAt:new Date(now()).toISOString()};
      s.revision++;return s;});return view(key);
  };
  const balance=(key,id,{connectionId,revision}={})=>queryBalance({key,id,connectionId,revision,settings,vault,fetchImpl,now});
  return {hasActiveWork:()=>active>0,view,edit,describe,troubleshoot,automationAccess,automationInfo,request,test,selectionProbe,organizationReadiness,balance,selected,catalog,ledger:key=>store.readAILedger(key),async usage(key,zone,connectionId){const all=await store.readAILedger(key),records=connectionId?all.filter(row=>row.connectionId===connectionId):all;return {records,summary:ledgerSummary(records,zone,now())};},async suspend(){suspended=true;const catalogs=catalog.pause();for(const set of running.values())for(const c of set)c.abort();const deadline=Date.now()+5000;while(active){if(Date.now()>deadline)throw Error('ai_busy');await new Promise(r=>setTimeout(r,10));}await catalogs;},resume(){suspended=false;catalog.resume();},close(){closed=true;catalog.close();for(const set of running.values())for(const c of set)c.abort();}};
}

export function currentAISeal(settings){
  const m=settings?.models?.find(row=>row.id===settings.defaultId);
  return m?signature(effectiveAIModel(settings,m)):null;
}
