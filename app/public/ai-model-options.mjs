// Offline documentation catalog, checked 2026-11-13. No key or account lookup.
const row=(id,name,efforts,extra={})=>({id,name,efforts,...extra});
// The China Qianwen compatibility API has no GET /models. These are suggestions, not grants.
export const QIANWEN_BASE='https://maas.qianwenaiapi.com/compatible-mode/v1';
export const QIANWEN_PLAN='https://token-plan.maas.qianwenaiapi.com/compatible-mode/v1';
export const isQianwenBase=url=>[QIANWEN_BASE,QIANWEN_PLAN].includes(url?.replace(/\/+$/,''));
const qwen38=()=>[row('qwen3.8-max','Qwen3.8 Max',['none','low','medium','xhigh']),row('qwen3.8-flash','Qwen3.8 Flash',['none','low','medium','xhigh'])];
export const MODEL_CATALOG={
 deepseek:[row('deepseek-flash','DeepSeek Flash',['none','low','high','max']),row('deepseek-v4-pro','DeepSeek V4 Pro',['none','low','high','max'])],
 openai:[row('gpt-6.3-astra','GPT-6.3 Astra',['low','medium','high','xhigh','max'],{chatTools:false}),
  row('gpt-6.2-sol','GPT-6.2 Sol',['low','medium','high','xhigh','max'],{chatTools:false}),
  row('gpt-5.5','GPT-5.5',['none','low','medium','high','xhigh']),
  row('gpt-6.1-sol','GPT-6.1 Sol',['low','medium','high','xhigh','max'],{chatTools:false}),row('gpt-6-astra','GPT-6 Astra',['low','medium','high','xhigh','max'],{chatTools:false}),row('gpt-6.1-terra','GPT-6.1 Terra',['none','low','medium','high','xhigh','max'],{chatTools:false}),row('gpt-6-luna','GPT-6 Luna',['none','low','medium','high','xhigh','max'],{chatTools:'none'})],
 qianwen:[row('qwen4-max','Qwen4 Max',['none','low','high','xhigh']),...qwen38()],
 qwen:qwen38(),
 zhipu:[row('glm-5.3','GLM-5.3',['low','high','max']),row('glm-5.2','GLM-5.2',['none','high','max']),row('glm-4.7','GLM-4.7',['none','enabled'],{toggleOnly:true})],
 gemini:[row('gemini-4-hydrogen','Gemini 4 Hydrogen',['low','medium','high','xhigh']),row('gemini-4-carbon','Gemini 4 Carbon',['low','medium','high']),row('gemini-4-argon','Gemini 4 Argon',['low','medium','high'])],
 kimi:[row('kimi-k3.1-pro','Kimi K3.1 Pro',['low','high','max']),row('kimi-k3.1-pro-highspeed','Kimi K3.1 Pro 高速版',['low','high','max']),row('kimi-k3','Kimi K3',['low','high','max'])],
 minimax:[row('MiniMax-M3.1-Flash','MiniMax M3.1 Flash',['low','medium','high','xhigh','max']),row('MiniMax-M3','MiniMax M3',['none','enabled'],{toggleOnly:true,protocols:['chat_completions']})]
};
export const REASONING_VALUES=['default','none','enabled','low','medium','high','xhigh','max'];
export const effortLabel=value=>({default:'服务商默认',none:'关闭思考',enabled:'开启思考',low:'低（low）',medium:'中（medium）',high:'高（high）',xhigh:'很高（xhigh）',max:'最高（max）'})[value]??value;
const official={deepseek:['api.deepseek.com'],openai:['api.openai.com'],qwen:['dashscope.aliyuncs.com','dashscope-intl.aliyuncs.com','dashscope-us.aliyuncs.com'],zhipu:['open.bigmodel.cn'],gemini:['generativelanguage.googleapis.com'],kimi:['api.moonshot.cn','api.moonshot.ai'],minimax:['api.minimax.cn','api.minimax.io']};
export const bailianHost=host=>official.qwen.includes(host)||/^[a-z0-9][a-z0-9-]{0,62}\.(cn-beijing|ap-southeast-1|cn-hongkong|ap-northeast-1|eu-central-1|us-east-1)\.maas\.aliyuncs\.com$/.test(host);
export function usesBailianBilling(connection){
 if(connection?.provider!=='qwen')return false;
 try{const url=new URL(connection.baseUrl);return url.protocol==='https:'&&!url.port&&!url.username&&!url.password&&bailianHost(url.hostname);}catch{return false;}
}
// Directory metadata describes model output. Image/audio inputs alone say nothing about text generation.
const specializedIds=[
 /^(?:dall-e-\d+|gpt-image-\d[\w.-]*|chatgpt-image-latest|imagen-[\d.]+|veo-[\d.]+|sora(?:-\d+|$)|cogview-\d+|cogvideo[x-]\w*|qwen-image|wan(?:x|[\d.]+)-(?:t2[iv]|i2[iv]|image|video)|hailuo-[\d.]+)(?:[-.:/]|$)/i,
 /^gemini-[\d.]+-(?:flash|pro)(?:-lite)?-(?:preview-)?(?:image|tts|native-audio)(?:-|$)/i,
 /^(?:text-embedding|gemini-embedding|embedding-\d+|omni-moderation|text-moderation|tts-\d+|whisper-\d+|gpt-(?:4o(?:-mini)?-(?:tts|transcribe|realtime)|realtime)|qwen[\d.]*-(?:embedding|reranker|tts|asr)|bge-(?:m3|large|base|small|reranker)|text-rerank|rerank-(?:v?\d+|english|multilingual)|image-0[1-9]|video-0[1-9]|t2a-(?:turbo|hd)|speech-0[12]|music-\d+)(?:[-.:/]|$)/i
];
export function workbenchModel(id,directory,configured){
 const entry=directory?.models?.find(m=>m.id===id);
 if(directory?.excludedIds?.includes(id)||entry?.text===false)return false;
 if(entry?.text===true)return true;
 // Gateways can reuse a vendor ID for a different deployment. A completed chat test is direct evidence for this saved configuration.
 if(configured?.modelId===id&&configured.connection?.capabilities?.includes('chat')&&!officialHost(configured))return true;
 const canonical=String(id).replace(/^(?:openai|google|google-genai|alibaba|qwen|baai|cohere|minimax)(?:\/)/i,'');
 return !specializedIds.some(pattern=>pattern.test(canonical));
}
export function catalogChoices(connection,directory){
 if(directory?.models?.length||directory?.updatedAt)return directory.models;
 if(!['unsupported','network','timeout','unavailable'].includes(directory?.error))return [];
 const presets=MODEL_CATALOG[connection?.provider]??[];
 return presets.filter(model=>workbenchModel(model.id,directory)&&modelSupport({...connection,modelId:model.id}).status==='supported');
}
// Limit only suggestions from verified official endpoints. Saved rows and gateways are independent.
export function suggestedModels(connection,directory){
 const choices=catalogChoices(connection,directory),preset=MODEL_CATALOG[connection?.provider];
 if(!preset||connection.provider==='qwen'||!officialHost(connection))return choices;
 const order=connection.provider==='openai'?['gpt-6.3-astra','gpt-6.2-sol','gpt-6.1-sol','gpt-5.5']:preset.map(r=>r.id);
 const available=new Map(choices.map(r=>[r.id,r]));
 return order.map(id=>available.get(id)).filter(Boolean);
}
export function pickerSuggestions(connection,directory){
 // Keep authenticated Bailian results (including an empty list) separate from offline presets.
 return suggestedModels(connection,directory?.updatedAt||connection?.provider==='qwen'&&directory?.error?directory:{error:'unsupported'});
}
function officialHost(connection){
 if(connection?.provider==='qianwen')return isQianwenBase(connection.baseUrl);
 try{const host=new URL(connection.baseUrl).hostname;return connection.provider==='qwen'?bailianHost(host):official[connection.provider]?.includes(host)===true;}catch{return false;}
}
const kimiChina='https://api.moonshot.cn/v1',kimiGlobal='https://api.moonshot.ai/v1';
export function balanceRoute(c){
 if(!c)return 'gateway';
 if(c.provider==='deepseek'&&['https://api.deepseek.com','https://api.deepseek.com/v1'].includes(c.baseUrl))return 'query';
 if(c.provider==='kimi'&&[kimiChina,kimiGlobal].includes(c.baseUrl))return 'query';
 if(c.provider==='qwen')return usesBailianBilling(c)?'billing_console':'gateway';
 if(!officialHost(c))return 'gateway';
 return ['deepseek','kimi'].includes(c.provider)?'custom_endpoint':'not_integrated';
}
export function billingConsole(c){
 if(!c||!officialHost(c))return null;
 const host=new URL(c.baseUrl).hostname;
 if(c.provider==='qwen'){
  if(!usesBailianBilling(c))return null;
  const mainland=host==='dashscope.aliyuncs.com'||host.endsWith('.cn-beijing.maas.aliyuncs.com');
  const site=c.billingSite??(mainland?'cn':'intl');
  return site==='intl'?'https://usercenter2-intl.console.alibabacloud.com/billing/':'https://billing-cost.console.aliyun.com/home';
 }
 if(c.provider==='minimax')return host==='api.minimax.io'?'https://platform.minimax.io/user-center/payment/balance':'https://platform.minimax.cn/user-center/payment/balance';
 return ({openai:'https://platform.openai.com/account/billing',gemini:'https://aistudio.google.com/billing',zhipu:'https://open.bigmodel.cn/finance/overview'})[c.provider]??null;
}
export function allowedModelChoice(connection,id,directory){
 if(!workbenchModel(id,directory))return false;
 if(connection?.provider==='qianwen')return modelSupport({...connection,modelId:id}).status==='supported';
 if(directory?.models?.some(model=>model.id===id))return true;
 if(directory?.updatedAt&&(directory.models?.length||directory.excludedIds?.length)&&!directory.error&&!directory.stale)return false;
 if(!connection||!['deepseek','openai','gemini','kimi','minimax','zhipu'].includes(connection.provider))return true;
 let host;try{host=new URL(connection.baseUrl).hostname;}catch{return true;}
 if(!official[connection.provider].includes(host))return true;
 const prefixes={deepseek:/^deepseek[-/]/i,openai:/^(gpt[-/]|o[1-9](?:-|$))/i,gemini:/^gemini[-/]/i,kimi:/^(kimi|moonshot)[-/]/i,minimax:/^minimax[-/]/i,zhipu:/^glm[-/]/i,qwen:/^qwen(?:[-/]|\d)/i};
 return !Object.entries(prefixes).some(([provider,pattern])=>provider!==connection.provider&&pattern.test(id));
}
export function modelSupport(model){
 const entry=MODEL_CATALOG[model?.provider]?.find(r=>r.id===model.modelId||model.provider==='openai'&&r.id===model.modelId?.replace(/-\d{4}-\d\d-\d\d$/,''));let path;try{const url=new URL(model.baseUrl);path=url.pathname.replace(/\/+$/,'');}catch{}
 const expectedPath={gemini:'/v1beta/openai',kimi:'/v1',minimax:'/v1'}[model?.provider];
 if(!officialHost(model)||expectedPath&&path!==expectedPath)return {status:'unknown',efforts:['default'],reason:'自定义服务地址的推理参数尚未核验，沿用服务商默认。'};
 if(!entry)return {status:'unknown',efforts:['default'],reason:'此型号的可调推理参数尚未核验，沿用服务商默认。'};
 if(!['responses','chat_completions'].includes(model.protocol)||['qianwen','qwen','zhipu','gemini','kimi'].includes(model.provider)&&model.protocol!=='chat_completions'||entry.protocols&&!entry.protocols.includes(model.protocol))return {status:'unknown',efforts:['default'],reason:'此接口协议的推理参数尚未核验，沿用服务商默认。'};
 return {status:'supported',...entry,efforts:['default',...entry.efforts]};
}
export function effectiveEffort(model,effort){
 return effort==='medium'&&model.provider==='deepseek'&&modelSupport(model).efforts.includes('high')?'high':effort;
}
export function reasoningParameters(model,{hasTools=false}={}){
 const effort=effectiveEffort(model,model.reasoningEffort??'default'),support=modelSupport(model);
 if(!support.efforts.includes(effort))throw Error('ai_effort_unsupported');
 if(hasTools&&model.protocol==='chat_completions'&&support.status==='supported'&&model.provider==='openai'&&(support.chatTools===false||support.chatTools==='none'&&effort!=='none'))throw Error('ai_tools_protocol_required');
 if(effort==='default')return {};
 if(model.provider==='deepseek'&&model.protocol==='chat_completions'&&effort==='none')return {thinking:{type:'disabled'}};
 if(model.provider==='deepseek'||model.provider==='openai')return model.protocol==='responses'?{reasoning:{effort}}:{reasoning_effort:effort};
 if(model.provider==='qwen'||model.provider==='qianwen')return effort==='none'?{enable_thinking:false}:{enable_thinking:true,reasoning_effort:effort};
 if(model.provider==='zhipu')return effort==='none'?{thinking:{type:'disabled'}}:effort==='enabled'?{thinking:{type:'enabled'}}:{thinking:{type:'enabled'},reasoning_effort:effort};
 if(model.provider==='gemini'||model.provider==='kimi')return {reasoning_effort:effort};
 if(model.provider==='minimax')return support.toggleOnly?{thinking:{type:effort==='none'?'disabled':'adaptive'}}:model.protocol==='responses'?{reasoning:{effort}}:{reasoning_effort:effort};
 throw Error('ai_effort_unsupported');
}
