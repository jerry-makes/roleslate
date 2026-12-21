import {connectionGuide,providerGuides} from './ai-provider-guide.mjs';
import {modelPool,sameName,modelLabel,modelTitle} from './ai-model-pool.mjs';
import {pageState} from './session-navigation.mjs';
import {updateTourInventory} from './product-tour-examples.mjs';
import {tutorialPreview} from './product-tour-topics.mjs';
import {holdPanel,panelPlaceholder,revealPanelContent} from './panel-motion.mjs';
import {showReadPlaceholder,beginRegionRead} from './read-state.mjs';
import {removeSurface,reducedSurfaceMotion} from './surface-motion.mjs';
import {appendElement as node,showResultToast,protectNavigation} from './ui-surfaces.mjs';
import {pagerAtListEnd,closeIcon,confirmAction,emptyState} from './ui-surfaces.mjs';
import {QIANWEN_PLAN,modelSupport,effortLabel,effectiveEffort,allowedModelChoice,workbenchModel,pickerSuggestions,balanceRoute,billingConsole} from './ai-model-options.mjs';
const endpoint='/api/profile/ai-models';

const button=(p,s,fn,c='secondary')=>{const n=node(p,'button',s,c);n.type='button';n.onclick=fn;return n;};
const testLabels={chat:'文本响应',structured:'结构化输出',tools:'工具调用'};
export const aiError=e=>({ai_qianwen_binding:'千问 API、Token Plan 和百炼需分别添加连接。',ai_qianwen_endpoint:'请使用千问 API 的按量或 Token Plan 专属地址和对应密钥。',ai_test_only_local:'此测试档案只使用本地模拟模型，不连接外部服务。',ai_model_incompatible:'此模型不支持工作台的文本生成，请选择其他型号。',ai_preview_expired:'目录已过期，请刷新模型后保存。',ai_model_wrong_connection:'此模型不属于所选连接，请核对型号。',ai_provider_key_required:'更换服务商需填写对应 API Key；原密钥不会跨服务商沿用。',ai_effort_unsupported:'此型号、地址或协议不支持所选推理设置，请在当前模型下选择可用项。',ai_tools_unsupported:'该模型或接口不支持工具调用，请改用支持工具的模型。',ai_tools_protocol_required:'此型号调用工具需要 Responses 协议。',ai_feature_assignment_removed:'所有功能共用当前模型，请在服务连接中选择。',ai_connection_in_use:'此连接仍被模型使用，请重新打开服务商后删除。',ai_connection_required:'请选择有效服务商。',ai_key_required:'系统密钥不可用，请重新保存 API Key。',ai_configuration_changed:'模型或计划已改变，请核对后重试。',ai_automation_not_ready:'请前往 AI 配置检查当前模型。',ai_encryption_unavailable:'当前系统无法安全保存密钥，请在桌面应用中配置。',ai_invalid_url:'请输入无账号、查询参数的 HTTPS Base URL。',ai_model_required:'请在当前模型中选择可用的型号。',ai_strength_required:'请在当前模型中选择可用的强度并保存。',ai_test_confirmation_required:'请确认后开始能力测试。',ai_auth_failed:'认证失败，请检查 API Key。',ai_balance_insufficient:'提供商账户余额不足。',ai_rate_limited:'请求受限，请稍后重试。',ai_network_failed:'连接失败，请检查网络和 Base URL。',ai_capability_required:'该模型尚未通过所需能力测试。',ai_revision_conflict:'配置已在其他窗口更新，请刷新后重试。',ai_busy:'已有请求正在处理，请稍后重试。',ai_cancelled:'请求已停止。',ai_invalid_settings:'请填写完整配置。',ai_capability_failed:'未完成能力验证，请查看测试结果。',ai_invalid_response:'服务商返回的结果不符合本次测试要求。',ai_provider_failed:'服务商未接受请求，请查看测试结果或稍后重试。',ai_balance_auth_failed:'余额认证失败，请在服务连接检查 API Key。',ai_balance_forbidden:'余额访问被服务商拒绝，请核对账号权限或访问限制。',ai_balance_payment_required:'服务商报告账户计费受限，请到官方控制台核对。',ai_balance_endpoint_unavailable:'官方余额接口当前不可用，请稍后重试或到控制台查看。',ai_balance_request_invalid:'工作台未能构造余额请求，请打开官方账单查看。',ai_balance_timeout:'余额查询超时，请稍后重试。',ai_balance_network_failed:'无法连接余额服务，请检查网络后重试。',ai_balance_service_unavailable:'服务商余额服务暂时异常，请稍后重试。',ai_balance_invalid_response:'服务商未返回有效的余额数据，请稍后重试。',ai_balance_unavailable:'无法获取官方余额，请稍后重试。'})[e.message]??'操作未完成，请稍后重试。';
// The requested action starts the operation. Validate the exact recipient
// again when dispatching, including preloaded previews and cancel/replace.
export async function bindAIRequest(api,feature,id,signal,{description,materialsScope}={}){
  signal?.throwIfAborted();
  const info=description??await api(endpoint,{action:'describe',feature,id,materialsScope});
  signal?.throwIfAborted();
  if(!info.model.localSimulation){
    const latest=await api(endpoint,{action:'describe',feature,id:info.model.id,materialsScope});
    signal?.throwIfAborted();
    if(latest.model.id!==info.model.id||latest.configurationSignature!==info.configurationSignature||
       latest.consentGeneration!==info.consentGeneration)throw Error('ai_configuration_changed');
  }
  return info.configurationSignature;
}
export async function renderAIModels(root,api,{currentModelId,onModelChoice=null}={}){
 let renderingPreviewRead=false;
 await aiStyles();
 root.replaceChildren();root.classList.add('v3-ai-workspace','ai-config');
 const previous=location.pathname==='/api-config'&&!root.closest('dialog')?pageState('ai-settings',()=>({activeTab})):{};
 let data,activeTab=['connections','usage','balance'].includes(previous.activeTab)?previous.activeTab:'connections',mutation=false,usageTicket=0;
 const filters={connection:'',model:'',day:'',status:''},balanceState=new Map();
 let actionErrorNotice;
 const feedback=node(root,'div',undefined,'ai-config-feedback');feedback.role='alert';feedback.hidden=true;
 const heading=node(root,'div',undefined,'ai-config-toolbar'),tabs=node(heading,'nav',undefined,'ai-config-tabs');tabs.role='tablist';tabs.setAttribute('aria-label','AI 配置');tabs.inert=true;
 const environment=node(root,'div',undefined,'ai-config-environment');environment.role='note';environment.hidden=true;
 const body=node(root,'div',undefined,'ai-config-content'),panels=new Map();
 const readState=node(root,'section',undefined,'ai-config-read-state');readState.hidden=true;
 for(const[id,label]of [['connections','服务连接'],['usage','用量记录'],['balance','账户余额']]){
  const b=button(tabs,label,()=>show(id),'secondary');b.dataset.tab=id;b.role='tab';b.id='ai-config-tab-'+id;b.setAttribute('aria-selected',String(id===activeTab));b.tabIndex=id===activeTab?0:-1;
  const p=node(body,'section');p.id='ai-config-panel-'+id;p.role='tabpanel';p.setAttribute('aria-labelledby',b.id);b.setAttribute('aria-controls',p.id);panels.set(id,p);
 }
 tabs.onkeydown=e=>{const keys=['ArrowLeft','ArrowRight','Home','End'];if(!keys.includes(e.key))return;e.preventDefault();const list=[...tabs.children],index=list.indexOf(document.activeElement),next=e.key==='Home'?0:e.key==='End'?list.length-1:(index+(e.key==='ArrowRight'?1:-1)+list.length)%list.length;list[next].click();list[next].focus();};
 const providerName=c=>providerGuides[c.provider]?.name??c.provider;
 const connectionName=c=>{
  const generated=sameName(c.name,c.provider)||sameName(c.name,providerName(c))||c.provider==='qwen'&&c.name==='阿里云百炼（千问）';
  if(!generated)return c.name;
  return c.provider==='qianwen'&&c.baseUrl===QIANWEN_PLAN?'千问 Token Plan':providerName(c);
 };
 const getModel=id=>data.models.find(m=>m.id===id);
 const featureLabel=id=>data.features[id]??({test:'能力测试',sourceSearch:'AI 搜索来源'})[id]??id;
 const number=value=>Number.isSafeInteger(value)?value.toLocaleString():'未知';
 function report(error,parent=feedback,retry,retryLabel='重试'){const message=error.message==='ai_catalog_key_rebind'?'接收域名已变更，请填写新地址对应的 API Key。':aiError(error);if(parent===feedback||parent.classList.contains('ai-config-form-error')){parent.replaceChildren();parent.hidden=true;actionErrorNotice?.dismiss?.();const notice=showResultToast(message,{error:true,persistent:true,retry,retryLabel,code:error.message});actionErrorNotice=notice;parent.closest('dialog')?.addEventListener('close',()=>notice?.dismiss?.(),{once:true});return;}parent.replaceChildren();parent.hidden=false;node(parent,'span',message);if(retry)button(parent,'重试',()=>void retry(),'secondary small');}
 function clearReport(){actionErrorNotice?.dismiss?.();actionErrorNotice=null;feedback.replaceChildren();feedback.hidden=true;}
  async function send(input,options){const result=await api(endpoint,input,options);if(['saveConnection','deleteConnection','save','delete'].includes(input.action))balanceState.delete(input.id);document.dispatchEvent(new Event('ai-configuration-changed'));return result;}
 async function change(fn,message,redraw=true){if(mutation)return;mutation=true;clearReport();const locked=[...root.querySelectorAll('[data-write]')].map(n=>[n,n.disabled]);for(const[n]of locked)n.disabled=true;try{if(await fn()===false)return;if(redraw)draw();if(message)showResultToast(message);}catch(error){report(error,feedback,()=>change(fn,message,redraw));}finally{mutation=false;for(const[n,disabled]of locked)if(n.isConnected)n.disabled=disabled;}}
 function writeButton(parent,label,fn,css='secondary'){const b=button(parent,label,fn,css);b.dataset.write='';return b;}
 function reveal(target,reverse=false){
  if(reducedSurfaceMotion())return;
  target.animate([{opacity:.52,transform:'translateX('+(reverse?-4:4)+'px)'},{opacity:1,transform:'translateX(0)'}],{duration:170,easing:'ease-out'});
 }
 let waitingUsage;
 function show(id){
  waitingUsage?.();waitingUsage=null;
  const before=tabs.querySelector('[aria-selected=true]')?.dataset.tab;
  activeTab=id;
  const display=()=>{
   for(const[key,p]of panels){
    p.hidden=key!==id;
    const b=tabs.querySelector('[data-tab='+key+']');
    b.setAttribute('aria-selected',String(key===id));b.tabIndex=key===id?0:-1;
   }
  };
  const target=panels.get(id);
  if(id==='usage'&&before!==id){
   const finish=holdPanel(panels.get(before),tabs.querySelector('[data-tab=usage]'),()=>{
    display();
    panelPlaceholder(target,'正在读取用量');
   });
   waitingUsage=finish;
   void usage({entering:true}).finally(()=>{
    if(waitingUsage!==finish)return;
    finish();waitingUsage=null;display();revealPanelContent(target);
   });
   return;
  }
  display();
  if(before!==id){const ids=[...panels.keys()];reveal(target,ids.indexOf(before)>ids.indexOf(id));}
  if(id==='usage')void usage();
  else{usageTicket++;panels.get('usage').removeAttribute('aria-busy');}
 }
 async function refresh(){const previewAtRead=tutorialPreview;updateTourInventory('ai',undefined);const finishRead=beginRegionRead(root,{label:'正在读取配置',retain:!!data});try{data=await api(endpoint);tabs.inert=false;readState.hidden=true;heading.hidden=body.hidden=false;clearReport();renderingPreviewRead=previewAtRead;try{draw();}finally{renderingPreviewRead=false;}}catch(error){heading.hidden=body.hidden=true;readState.hidden=false;readState.replaceChildren();emptyState(readState,{title:'配置暂时无法读取',description:'已有配置未被修改。',icon:'settings',primary:{label:'重新读取',onClick:()=>void refresh()}});}finally{finishRead();}}
 const catalogErrors={missing_key:'无法读取连接密钥',authentication:'密钥未通过服务商验证',permission:'此账号或项目没有目录权限',
  rate_limit:'服务商限制刷新频率',unavailable:'服务商目录暂时不可用',network:'网络未能连接服务商',timeout:'读取服务商目录超时',
  unsupported:'此连接未提供已支持的目录',redirect:'服务商目录返回了跳转',invalid_response:'服务商目录格式异常',
  limit:'服务商目录超过读取上限',storage:'本机目录缓存暂时无法读取或保存',changed:'连接已变更，请重新打开当前页面'};
 function field(parent,label,name,value='',type='text'){const wrap=node(parent,'label',undefined,'ai-config-field');node(wrap,'span',label);const input=node(wrap,'input');input.name=name;input.type=type;input.value=value;return input;}
 function select(parent,label,name,options,value=''){const wrap=node(parent,'label',undefined,'ai-config-field');node(wrap,'span',label);const input=node(wrap,'select');input.name=name;for(const[id,text]of options){const o=node(input,'option',text);o.value=id;}input.value=value??'';return input;}
 function surface(title){
  const opener=document.activeElement,d=node(document.body,'dialog',undefined,'v3-ai-editor ai-config-dialog');
  d.setAttribute('aria-label',title);
  const head=node(d,'header',undefined,'ui-dialog-heading');
  node(head,'h2',title);
  closeIcon(button(head,'',()=>d.close()),'关闭'+title);
  const fields=node(node(d,'form'),'div',undefined,'ui-dialog-body');
  d.addEventListener('close',()=>{
   removeSurface(d);
   if(opener?.isConnected)opener.focus({preventScroll:true});
  },{once:true});
  return {d,fields,open:()=>d.showModal()};
 }
 const {providerHelp,showGuide}=connectionGuide({node,surface,select});
 function effortOptions(control,model,preferred='default'){
  const support=model?.modelId?modelSupport(model):{efforts:['default']};
  const next=model?effectiveEffort(model,preferred):'default';
  control.replaceChildren(...support.efforts.map(v=>new Option(effortLabel(v),v)));
  control.value=support.efforts.includes(next)?next:'default';
  control.disabled=support.efforts.length<2;
  const label=support.toggleOnly?'思考模式':'推理强度';
  control.closest('.ai-config-field').querySelector(':scope > span:first-child').textContent=label;
  control.setAttribute('aria-label',label);
  control.title=support.reason??'';
 }
 function facts(parent,values){const dl=node(parent,'dl',undefined,'ai-config-facts');for(const[label,value]of values){const pair=node(dl,'div');node(pair,'dt',label);node(pair,'dd',value);}return dl;}
 function draw(editingId){
  updateTourInventory('ai',(data.connections??[]).length+(data.models??[]).length);
  environment.hidden=!!data.encryptionAvailable;environment.textContent=data.encryptionAvailable?'':'当前环境无法安全保存密钥。可查看配置，请在桌面应用中更新凭据。';
  drawConnections(editingId);drawBalances();show(activeTab);
 }
 let activeTest;
 function drawConnections(editingId){
  activeTest?.dismiss();
  const p=panels.get('connections');
  p.replaceChildren();
  const form=node(p,'form',undefined,'ai-setup ai-config-connections');
  form.autocomplete='off';
  const currentPanel=node(form,'section',undefined,'ai-config-panel ai-config-current');
  const currentFields=node(currentPanel,'div',undefined,'ai-config-current-fields');
  const mainGroup=node(currentFields,'div',undefined,'ai-config-model-group');
  const top=node(mainGroup,'div',undefined,'ai-config-current-top');
  const heading=node(top,'header',undefined,'ai-config-current-heading');
  node(heading,'h2','当前模型');
  const capability=node(heading,'span','','capability-result');
  capability.setAttribute('role','status');
  function showCapability(record,local=false){
   const passed=record?.capabilities??[];
   const verified=Object.keys(testLabels).every(key=>passed.includes(key));
   const label=record?.status==='unavailable'?'连接不可用':
    record?.error==='ai_cancelled'?'测试已停止':record?.error||record?.failedCapability?'能力测试未通过':
    verified?'能力已验证':passed.length?'部分能力已验证':'能力未测试';
   capability.textContent=(local?'本机模拟 · ':'')+label;
  }
  const all=[...(data.connections??[]),...data.models.filter(m=>!m.connectionId).map(m=>({...m,id:'legacy:'+m.id,legacy:m}))];
  const current=getModel(onModelChoice?currentModelId??data.defaultId:data.defaultId);
  const owns=(c,m)=>c.legacy?m.id===c.legacy.id:m.connectionId===c.id;
  const unavailable=owner=>owner.keyUnavailable||data.models.some(m=>owns(owner,m)&&m.connection?.status==='unavailable');
  const active=all.find(c=>current&&owns(c,current));
  let editing=all.find(c=>c.id===editingId)??active??all[0];
  const canManage=!data.localModelOnly&&!onModelChoice&&!!data.encryptionAvailable;
  const uniqueName=c=>{
   const peers=all.filter(other=>connectionName(other)===connectionName(c));
   return connectionName(c)+(peers.length>1?' · '+(peers.indexOf(c)+1):'');
  };
  const defaultProtocol=id=>['deepseek','openai'].includes(id)?'responses':'chat_completions';
  function serviceMark(parent,id){
   const mark=node(parent,'span',id.slice(0,1).toUpperCase(),'ai-config-provider-mark');
   mark.setAttribute('aria-hidden','true');
  }
  const searchGroup=editing&&!onModelChoice?node(currentPanel,'div',undefined,'ai-config-model-group ai-config-search-group'):null;
  const searchHead=searchGroup&&node(searchGroup,'div',undefined,'ai-config-current-top');
  if(searchHead)node(searchHead,'h2','搜索模型');
  if(!onModelChoice)button(searchHead||top,'配置教程',()=>showGuide(editing?.provider),'secondary small');
  const list=node(form,'section',undefined,editing?'ai-config-panel ai-config-service-list':'ai-config-service-empty');
  const actions=editing?node(list,'header',undefined,'ai-config-section-head'):
   emptyState(list,{title:'还没有服务连接',icon:'connection'}).querySelector('.ui-empty-actions');
  if(editing)node(actions,'h2','连接 '+all.length);
  if(!data.localModelOnly&&!onModelChoice){
   const add=writeButton(actions,editing?'＋ 添加连接':'添加连接',()=>connectionEditor(),
    editing?'secondary small ai-setup-add':'primary ai-setup-add');
   add.disabled=!canManage;
  }
  const rows=editing?node(list,'div',undefined,'ai-config-service-rows'):null;
  const serviceButtons=new Map();
  for(const c of all){
   const b=button(rows,'',()=>{
    if(mutation||editing===c)return;
    const reverse=all.indexOf(editing)>all.indexOf(c);
    serviceButtons.get(editing.id).setAttribute('aria-pressed','false');
    editing=c;b.setAttribute('aria-pressed','true');
    paintDetail(c);reveal(detail,reverse);
    b.focus({preventScroll:true});
   },'ai-config-connection ai-service-row');
   serviceButtons.set(c.id,b);
   serviceMark(b,c.provider);
   const copy=node(b,'span',undefined,'ai-config-connection-copy');
   node(copy,'strong',uniqueName(c));
   b.dataset.connectionId=c.id;
   b.setAttribute('aria-pressed',String(editing===c));
   const count=data.models.filter(m=>owns(c,m)).length;
   const label=c.localSimulation?'本机模拟 · 无需密钥':c.legacy?'原有独立连接':!count?'已配置 · 未选模型':
    (sameName(connectionName(c),providerName(c))?'':providerName(c)+'，')+count+' 个模型 · 已配置';
   node(copy,'small',unavailable(c)?'连接不可用':label);
  }

  if(data.legacyConfigured&&!data.models.length){const old=node(list,'div',undefined,'ai-config-legacy');node(old,'span','原有本机配置');writeButton(old,'接入主配置',()=>void change(async()=>{if(!await confirmAction('沿用已有安全存储配置，无需重新填写密钥。接入不会自动发起 AI 请求。',{copyId:"P009",title:'接入已有 AI 配置',confirmLabel:'接入主配置'}))return;data=await send({action:'importLegacy',revision:data.revision});}),'secondary small');}
  if(!editing){
   const chooser=select(mainGroup,'当前模型','modelId',[['','请先添加连接']]);
   chooser.disabled=true;chooser.previousElementSibling.classList.add('sr-only');
   form.onsubmit=e=>e.preventDefault();return;
  }
  const detail=node(form,'section',undefined,'ai-config-panel ai-config-service-detail');
  let c=active??all[0];
  const source=()=>({provider:c.provider,baseUrl:c.baseUrl,protocol:c.protocol});
  const {directoryItems,populate}=modelPool({data,all,owns,onModelChoice,unavailable,providerName,uniqueName,providerGuides});
  function paintDetail(owner){
   detail.replaceChildren();
   const header=node(detail,'header',undefined,'ai-config-detail-head');
   const identity=node(header,'div',undefined,'ai-config-identity');
   const serviceActions=node(header,'div',undefined,'ai-config-actions');
   serviceMark(identity,owner.provider);
   const title=node(identity,'div');
   node(title,'h2',uniqueName(owner));
   if(!owner.localSimulation&&!sameName(connectionName(owner),providerName(owner)))node(title,'p',providerName(owner));
   const managed=canManage&&!owner.localSimulation;
   if(managed)writeButton(serviceActions,'编辑连接',()=>connectionEditor(owner),'secondary small');
   const info=node(detail,'p',undefined,'ai-config-note ai-config-directory-status');info.role='status';
   function status(){
    const dir=owner.directory;
    const count=directoryItems(owner).size;
    info.textContent=dir?.error&&dir.error!=='unsupported'?(catalogErrors[dir.error]??'暂时无法获取型号')+(count?'，当前显示已有选项。':'。'):
     count?(owner.provider==='qianwen'||owner.provider==='qwen'&&!dir?.updatedAt?'推荐模型（':'可选模型（')+count+'）':'此连接暂未提供可用的文本模型。';
   }
   status();
   if(managed&&!owner.legacy&&!['custom','qianwen'].includes(owner.provider)){
    const refresh=button(serviceActions,'刷新模型',async()=>{
     if(mutation||tutorialPreview||renderingPreviewRead||refresh.disabled)return;
     refresh.disabled=true;info.textContent='正在获取可用模型…';
     try{
      const result=await api(endpoint,{action:'refreshCatalog',id:owner.id,version:owner.version,force:true});
      if(!refresh.isConnected||mutation||result.connectionId!==owner.id||result.version!==owner.version)return;
      owner.directory=result;picker.refreshPool();status();
     }catch{if(info.isConnected)info.textContent='暂时无法刷新，已保留原有选项。';}
     finally{refresh.disabled=owner.directory?.canRefresh===false;}
    },'secondary small');
    refresh.dataset.tourAnchor='refresh-models';refresh.disabled=owner.directory?.canRefresh===false;
   }
   const pairs=[[owner.localSimulation?'服务模式':'接收地址',owner.localSimulation?'本机模拟（不联网、不计费）':owner.baseUrl],
    ['接口协议',owner.protocol==='responses'?'Responses':'Chat Completions']];
   if(unavailable(owner))pairs.push(['凭据','密钥不可用']);
   facts(detail,pairs).classList.add('ai-config-connection-facts');
   if(managed){
    const remove=writeButton(serviceActions,'删除服务商',()=>removeService(owner,remove),'danger small ai-setup-delete');
   }
  }
  paintDetail(editing);
  const picker=modelPicker(mainGroup,{saved:c,readSource:source,canRequest:()=>canManage,placeholder:'选择模型',
   update(id,saved,effort){
    if(activeTest&&(activeTest.modelId!==id||activeTest.reasoningEffort!==effort||activeTest.owner!==c.id))activeTest.dismiss();
    const missing=unavailable(c);
    capability.hidden=!id;
    showCapability(missing?{status:'unavailable'}:saved?.connection,c.localSimulation||data.localModelOnly);
    save.hidden=!id||(!onModelChoice&&(!canManage||c.localSimulation||saved&&saved.id===data.defaultId));
    save.disabled=save.hidden||!!missing;
    pendingTest.hidden=!id||!!onModelChoice;
    pendingTest.disabled=pendingTest.hidden||!!missing||!data.encryptionAvailable||!!data.localModelOnly&&!saved;
    pendingTest.title=missing?'请先更新此连接的 API Key':'';
   }});

  const modelActions=node(currentFields,'div',undefined,'ai-config-model-actions');
  const pendingTest=button(modelActions,'测试能力',offerTest,'secondary ai-setup-test');
  const save=node(modelActions,'button','保存','primary');save.type='submit';save.dataset.write='';
  picker.init();
  if(!onModelChoice){
   const options=[['','跟随当前模型']];
   for(const owner of all){
    const rows=data.models.filter(m=>owns(owner,m)&&m.sourceSearchAvailable);
    for(const m of rows)options.push(['model:'+m.id,uniqueName(owner)+' · '+m.modelId]);
    if(!rows.length&&owner.canAddSearchModel&&!owner.keyUnavailable)options.push(['connection:'+owner.id,uniqueName(owner)+' · DeepSeek Flash']);
   }
   const searchHelp='AI 搜索来源需要支持联网检索的连接。可选择 DeepSeek 官方 Flash（Responses）。';
   let assigned=data.searchModelId?'model:'+data.searchModelId:'';
   if(!options.some(([v])=>v===assigned))options.push([assigned,'原搜索模型不可用，请重新选择']);
   const search=select(searchGroup,'搜索模型','searchModelId',options,assigned);
   search.previousElementSibling.classList.add('sr-only');
   labelChoice(search);
   search.setAttribute('aria-label','搜索模型');search.dataset.write='';
   search.disabled=options.length===1;
   search.onchange=async()=>{
    const value=search.value;
    const input={action:'assignSearch',revision:data.revision,id:value.startsWith('model:')?value.slice(6):null};
    if(value.startsWith('connection:'))input.connectionId=value.slice(11);
    await change(async()=>{
     const next=await send(input);
     if(!form.isConnected)return;
     data=next;
     // Saving a separate search choice must not discard an unfinished main selection.
     assigned=data.searchModelId?'model:'+data.searchModelId:'';
     if(input.connectionId){
      const row=search.selectedOptions[0];row.value=assigned;
     }
     const note=searchGroup.querySelector('.ai-config-note');
     const needsHelp=!(data.searchModelId?getModel(data.searchModelId):current)?.sourceSearchAvailable;
     if(!needsHelp)note?.remove();
     if(needsHelp&&!note)node(searchGroup,'p',searchHelp,'ai-config-note');
    },'搜索模型已保存',false);
    if(search.isConnected)search.value=assigned;
   };
   if(!(data.searchModelId?getModel(data.searchModelId):current)?.sourceSearchAvailable)
    node(searchGroup,'p',searchHelp,'ai-config-note');
  }

  form.onsubmit=async event=>{
   event.preventDefault();
   if(mutation||save.disabled||!form.isConnected||!form.reportValidity())return;
   const choice=picker.selection(),id=choice.selection?.id;
   if(onModelChoice){if(id)onModelChoice(id);return;}
   if(!canManage||unavailable(c)||!choice.selection)return;
   picker.invalidate();
   const unchanged=c.legacy&&c.legacy.id===id&&c.legacy.strengthConfigured!==false&&
     choice.selection.reasoningEffort===(c.legacy.reasoningEffort??'default');
   const input=unchanged?{action:'assign',feature:'default',id,revision:data.revision}:
    {action:'saveConnection',revision:data.revision,...addressOf(c),name:c.name,...source(),apiKey:'',...choice};
   await persist(input,c,feedback,null,()=>picker.reset());
  };

  async function removeService(c,remove){
   if(!canManage||c.localSimulation||mutation)return;
   const n=data.models.filter(m=>owns(c,m)).length;
   const warning='删除“'+uniqueName(c)+'”的连接'+(n?'和 '+n+' 个模型选择':'')+'？其他连接与历史用量保留。'+(c===active?'当前模型将清空。':'');
   if(!await confirmAction(warning,{title:'删除服务商',confirmLabel:'删除服务商',danger:true,opener:remove}))return;
   if(!form.isConnected||mutation)return;
   const revision=data.revision;
   await change(async()=>{
    data=await send({action:'deleteConnection',revision,...(c.legacy?{legacyModelId:c.legacy.id}:{id:c.id}),confirmed:true,removeModels:true});
    if(filters.connection===c.id){filters.connection='';filters.model='';}
   },'已删除服务商');
  }
  function offerTest(){
   if(mutation||onModelChoice||pendingTest.disabled||pendingTest.hidden||activeTest?.d.open)return;
   const choice=picker.selection().selection;
   if(!choice?.modelId)return;
   const {modelId,reasoningEffort}=choice;
   // Only a matching, active configuration may receive persistent capabilities.
   const saved=choice.id===data.defaultId||data.localModelOnly?getModel(choice.id):null;
   const persistTest=saved&&saved.modelId===modelId&&(saved.reasoningEffort??'default')===reasoningEffort&&saved.strengthConfigured!==false;
   const selection={...(c.legacy?{legacyModelId:c.legacy.id}:{connectionId:c.id}),version:c.version,revision:data.revision,modelId,reasoningEffort};
   const local=c.localSimulation||data.localModelOnly;
   const {d,fields,open}=surface('测试能力');
   facts(fields,[['服务连接',uniqueName(c)],['接收方',local?'本机模拟':new URL(c.baseUrl).host],
    ['测试模型',modelId],[modelSupport({...source(),modelId}).toggleOnly?'思考模式':'推理强度',effortLabel(reasoningEffort)]]);
   node(fields,'p','依次检查文本响应、结构化输出和工具调用。只发送固定测试内容，不发送个人资料。'+
    (persistTest?'':'本次测试不会保存或切换模型。')+(local?'本机模拟不计费。':'手动测试可能计入服务商用量。'),'ai-setup-test-copy');
   const report=node(fields,'div');report.role='status';
   const footer=node(fields.parentElement,'div',undefined,'ui-dialog-footer');
   const start=button(footer,'重新测试',begin,'primary');
   let controller;
   const sameChoice=()=>{
    const next=picker.selection().selection;
    return form.isConnected&&d.open&&next?.modelId===modelId&&next.reasoningEffort===reasoningEffort;
   };
   const dismiss=()=>{controller?.abort();if(d.open)d.close();};
   activeTest={d,dismiss,modelId,reasoningEffort,owner:c.id};
   d.addEventListener('close',()=>{
    controller?.abort();
    if(activeTest?.d===d)activeTest=null;
   },{once:true});
   const matches=result=>result.model&&Object.entries({...selection,...source()}).every(([k,v])=>result.model[k]===v);
   async function begin(){
    if(start.disabled||!sameChoice())return;
    controller=new AbortController();
    const options={signal:controller.signal};
    start.hidden=start.disabled=true;report.textContent='正在测试…';
    try{
     let record;
     if(persistTest){
      const id=saved.id;
      const info=await api(endpoint,{action:'describe',feature:'test',id},options);
      if(!sameChoice())return;
      if(['id','provider','modelId','baseUrl','version'].some(k=>saved[k]!==info.model[k])||
          reasoningEffort!==info.model.reasoningEffort)throw Error('ai_configuration_changed');
      const result=await send({action:'test',id,confirmed:true,configurationSignature:info.configurationSignature},options);
      if(!sameChoice())return;
      record=result.models.find(m=>m.id===id)?.connection;
      if(!record)throw Error('ai_configuration_changed');
      data=result;
     }else{
      const info=await api(endpoint,{action:'describeSelection',selection},options);
      if(!sameChoice())return;
      if(!matches(info))throw Error('ai_configuration_changed');
      const result=await api(endpoint,{action:'testSelection',selection,confirmed:true,configurationSignature:info.configurationSignature},options);
      if(!sameChoice())return;
      if(!matches(result)||result.configurationSignature!==info.configurationSignature)throw Error('ai_configuration_changed');
      record=result.record;
     }
     showCapability(record,local);
     report.replaceChildren();
     const results=node(report,'dl',undefined,'ai-probe-results');
     for(const [key,label] of Object.entries(testLabels)){
      const item=node(results,'div');
      item.dataset.capability=key;
      node(item,'dt',label);
      const state=record.capabilities.includes(key)?'verified':record.error==='ai_cancelled'?'stopped':
       key===record.failedCapability?'failed':'untested';
      const badge=node(item,'dd',({verified:'通过',failed:'未通过',stopped:'已停止',untested:'未测试'})[state],'ai-config-badge');
      badge.dataset.status=state;
     }
     if(record.error){
      const step=testLabels[record.failedCapability];
      const message=step&&record.error==='ai_provider_failed'?('服务商未接受'+step+'测试请求。'):aiError({message:record.error});
      node(report,'p',message,'ai-config-inline-error');
      errorDetails(report,record,{capability:record.failedCapability});
     }
    }catch(error){
     if(d.open&&!controller.signal.aborted){
      report.replaceChildren();
      if(sameChoice())capability.textContent='能力测试未完成';
      node(report,'p','测试未完成。'+aiError(error),'ai-config-inline-error');
     }
    }finally{
     if(d.open)start.hidden=start.disabled=false;
    }
   }
   open();void begin();
  }

  function labelChoice(control){
   control.closest('label').title=control.selectedOptions[0]?.textContent??'';
  }

  // The picker belongs to one saved connection or a fresh dialog, never both.
  function modelPicker(parent,{saved,readSource,secret,canRequest,info,update,placeholder}){
   const draft=!!secret;
   const modelRow=draft?parent:node(parent,'div',undefined,'ai-setup-choices');
   const model=select(modelRow,draft?'模型（可选）':'当前模型','modelId',[]);
   if(!draft)model.previousElementSibling.classList.add('sr-only');
   model.parentElement.classList.add('ai-setup-model');
   if(!draft)model.setAttribute('aria-label','当前模型');
   const manual=field(modelRow,draft?'模型 ID（可选）':'当前模型','customModelId');
   manual.placeholder='填写模型 ID';manual.autocomplete='off';manual.spellcheck=false;
   const effort=select(modelRow,'推理强度','reasoningEffort',[]);
   effort.parentElement.classList.add('ai-setup-effort');
   if(!draft){model.dataset.write=manual.dataset.write=effort.dataset.write='';}
   if(!draft&&searchGroup)currentFields.append(effort.parentElement);
   const visibleRows=()=>data.models.filter(m=>saved&&owns(saved,m)&&m.workbenchUsable!==false);
   const best=id=>visibleRows().find(m=>m.modelId===id&&m.id===current?.id)??visibleRows().find(m=>m.modelId===id);
   const modelId=()=>manual.disabled?(draft?model.value:model.selectedOptions[0]?.dataset.model??''):manual.value.trim();
   let generation=0,previewId,draftId,directory;
   const savedChoice=()=>visibleRows().find(m=>m.modelId===modelId()&&(m.reasoningEffort??'default')===effort.value&&m.strengthConfigured!==false);
   function selection(){
    const id=modelId();
    if(!id||!draft&&model.selectedOptions[0]?.dataset.owner!==saved.id)return {connectionOnly:true};
    const row=savedChoice()??best(id);
    return {selection:{modelId:id,id:row?.id,reasoningEffort:effort.value||'default'},draftId,previewId};
   }
   function refreshSave(){
    const load=info?.querySelector('[data-load-models]');
    if(load)load.disabled=!canRequest();
    update(modelId(),savedChoice(),effort.value);
   }
   function syncEffort(value,notify=true){
    const id=modelId();
    effortOptions(effort,{...readSource(),modelId:id},value??best(id)?.reasoningEffort??'default');
    effort.closest('.ai-config-field').hidden=effort.disabled||!!onModelChoice;
    modelRow.classList.toggle('single',effort.closest('.ai-config-field').hidden);
    if(notify)refreshSave();
   }
   function showPool(preferred,preferredEffort){
    const manualMode=populate(model,c,preferred,placeholder);
    manual.disabled=!manualMode;manual.parentElement.hidden=!manualMode;
    manual.previousElementSibling.textContent='模型 ID · '+uniqueName(c);
    model.disabled=false;model.dataset.cascade='true';model.dataset.menuMinWidth='496';
    syncEffort(preferredEffort||undefined);
   }
   function showChoices(preferred=modelId(),preferredEffort=effort.value){
    if(!draft){showPool(preferred,preferredEffort);return;}
    const source=readSource(),items=new Map();
    if(!onModelChoice&&!data.localModelOnly){
     const choices=pickerSuggestions(source,directory);
     for(const m of choices)if(!items.has(m.id)&&allowedModelChoice(source,m.id,directory)&&workbenchModel(m.id,directory))items.set(m.id,modelTitle({...source,modelId:m.id}));
    }
    const canType=!onModelChoice&&!data.localModelOnly&&!!source.provider&&(!providerGuides[source.provider]||source.provider==='custom'||(!items.size&&(directory?.updatedAt||directory?.error==='unsupported')));
    const typeId=canType&&(!items.size||preferred===':manual'||!!preferred&&!items.has(preferred));
    const options=[new Option(placeholder||(!items.size?'暂无可用模型':'选择模型'),''),...[...items].map(([id,name])=>new Option(name,id))];
    if(canType&&items.size)options.push(new Option('手动填写模型 ID',':manual'));

    model.replaceChildren(...options);
    model.value=typeId&&items.size?':manual':items.has(preferred)?preferred:'';
    model.disabled=!items.size;

    model.closest('.ai-config-field').hidden=typeId&&!items.size;
    manual.disabled=!typeId;manual.parentElement.hidden=!typeId;
    manual.previousElementSibling.textContent='模型 ID（可选）';
    syncEffort(modelId()===preferred&&preferredEffort?preferredEffort:undefined,false);
    info.replaceChildren();info.hidden=true;
    if(directory?.error&&directory.error!=='unsupported'){
     info.hidden=false;
     node(info,'span',(catalogErrors[directory.error]??'暂时无法获取型号')+(items.size?'，当前显示已有选项。':'。'));
     button(info,'重试',()=>void lookup(true),'secondary small').dataset.loadModels='';
    }else if(directory?.updatedAt&&!items.size&&!typeId){
     info.hidden=false;node(info,'span','此服务商未返回可用的文本模型。');
     button(info,'重试',()=>void lookup(true),'secondary small').dataset.loadModels='';
    }else if(!items.size&&!typeId&&source.provider&&source.provider!=='qianwen'&&!onModelChoice&&!data.localModelOnly){
     info.hidden=false;
     button(info,'获取模型列表',()=>void lookup(true),'secondary small').dataset.loadModels='';
    }
    refreshSave();
   }
   const live=()=>form.isConnected&&(!draft||!!parent.closest('dialog[open]'));
   function reset(clear=false){
    generation++;draftId=crypto.randomUUID();previewId=undefined;directory=null;
    if(clear)manual.value='';
    showChoices(clear?'':modelId(),clear?'default':effort.value);
   }
   async function lookup(force=false){
    if(!live()||mutation||tutorialPreview||renderingPreviewRead||onModelChoice||!data.encryptionAvailable||data.localModelOnly||!canRequest())return;
    const c=saved,token=++generation;
    const accept=result=>{
     if(token!==generation||!live()||mutation)return false;
     if(result.connectionId&&(result.connectionId!==c?.id||result.version!==c?.version))return false;
     directory=result;previewId=result.previewId;showChoices();return true;
    };
    try{
     if(['custom','qianwen'].includes(readSource().provider))return;
      accept(await api(endpoint,{action:'previewCatalog',...readSource(),draftId,apiKey:secret.value.trim(),force}));
    }catch{accept({error:'network'});}
   }
   // The pool reads the already cached directory. Only a deliberate refresh
   // or the new-connection picker may initiate a provider directory request.
   if(draft){
    const openCatalog=()=>{if(!directory?.error&&(!directory?.updatedAt||directory.stale))void lookup();};
    const modelField=model.closest('.ai-config-field');
    modelField.addEventListener('pointerdown',openCatalog);
    modelField.addEventListener('keydown',e=>{if(['Enter',' ','ArrowDown','ArrowUp'].includes(e.key))openCatalog();});
   }
   model.onchange=()=>{
    if(draft){manual.value='';showChoices(model.value,'');return;}
    const option=model.selectedOptions[0],owner=all.find(o=>o.id===option?.dataset.owner);
    if(!owner||option.disabled||model.disabled||mutation)return;
    c=saved=owner;manual.value='';
    showPool(option.dataset.model,'');
    if(!manual.disabled)queueMicrotask(()=>manual.focus());
   };
   manual.oninput=()=>syncEffort();
   effort.onchange=refreshSave;
   function init(){
    draftId=crypto.randomUUID();
    const preferred=visibleRows().find(m=>m.id===current?.id)??(onModelChoice?visibleRows()[0]:undefined);
    showChoices(preferred?.modelId??'',preferred?.reasoningEffort??'default');
    if(!draft&&!preferred&&current)model.options[0].textContent='原模型不可用，请重新选择';
   }
   return {init,reset,selection,modelRow,refreshPool:()=>showPool(manual.disabled?modelId():':manual',effort.value),invalidate:()=>generation++,refreshSave};
  }

  function connectionEditor(existing){
   if(!canManage||mutation||!form.isConnected)return;
   const {d,fields,open}=surface(existing?'编辑服务连接':'添加服务连接');
   d.classList.add('ai-connection-editor');
   const editor=fields.parentElement;
   editor.autocomplete='off';
   const grid=node(fields,'div',undefined,'ai-config-editor-grid');
   const providers=Object.entries(providerGuides).map(([id,g])=>[id,g.name]);
   const provider=select(grid,'服务商','provider',existing?[[existing.provider,providerName(existing)]]:providers,existing?.provider??'deepseek');
   provider.disabled=!!existing;
   provider.parentElement.classList.add('ai-setup-provider');
   const secret=field(grid,'API Key','apiKey','','password');
   secret.autocomplete='new-password';secret.spellcheck=false;secret.maxLength=8192;secret.required=!existing;
   secret.parentElement.classList.add('ai-config-field-full','ai-setup-key');
   if(existing)secret.placeholder='留空保留现有密钥';
   const info=node(fields,'div',undefined,'ai-setup-info');info.role='status';info.hidden=true;
   const advanced=node(fields,'details',undefined,'ai-config-help ai-config-advanced ai-setup-advanced');
   const mode=node(node(advanced,'summary','高级设置'),'span');
   const address=node(advanced,'div',undefined,'ai-config-editor-grid');
   const name=field(existing?grid:address,'连接名称','name',existing?.name??'DeepSeek');
   name.maxLength=100;
   if(existing){name.required=true;grid.insertBefore(name.parentElement,secret.parentElement);}
   const url=field(address,'接口地址','baseUrl','','url');
   url.spellcheck=false;url.autocomplete='off';url.required=true;
   url.parentElement.classList.add('ai-config-field-full');
   url.oninvalid=()=>{advanced.open=true;};
   const protocol=select(address,'接入协议','protocol',[['chat_completions','Chat Completions'],['responses','Responses']]);
   const protocolHelp=node(advanced,'details',undefined,'ai-config-help');
   node(protocolHelp,'summary','接入协议怎么选');
   const protocolAdvice=node(protocolHelp,'p');
   node(protocolHelp,'p','编辑时保留原协议。自定义接口按服务商文档选择，与 /chat/completions 或 /responses 对应。');
   const help=node(fields,'details',undefined,'ai-config-help ai-provider-help');
   const error=node(fields,'div',undefined,'ai-config-form-error');error.hidden=true;
   const footer=node(editor,'div',undefined,'ui-dialog-footer');
   button(footer,'取消',()=>d.close());
   const save=node(footer,'button','保存连接','primary');save.type='submit';
   const source=()=>({provider:existing?.provider??provider.value,baseUrl:url.value.trim(),protocol:protocol.value});
   const valid=()=>!!url.value.trim()&&url.validity.valid&&!!(secret.value.trim()||(existing&&!secret.value));
   function update(id){
    const cfg=source(),custom=cfg.baseUrl!==providerGuides[cfg.provider]?.baseUrl||cfg.protocol!==defaultProtocol(cfg.provider);
    mode.textContent=!cfg.baseUrl?'请填写接口地址':custom?'已自定义':'';
    save.disabled=blocked||recheckKey||!valid()||!!existing&&!name.value.trim();
    save.textContent=id?'保存并启用':'保存连接';
   }
   const picker=existing?null:modelPicker(grid,{readSource:source,secret,canRequest:valid,info,update,placeholder:'仅保存连接'});
   if(picker){
    grid.insertBefore(grid.querySelector('.ai-setup-model'),secret.parentElement);
    const manual=grid.querySelector('[name=customModelId]').parentElement;
    grid.insertBefore(manual,secret.parentElement);
   }
   function loadProvider(){
    const id=source().provider,guide=providerGuides[id];
    if(!existing)name.value=id==='custom'?'':guide.name;
    secret.value='';
    url.value=existing?.baseUrl??guide?.baseUrl??'';
    protocol.value=existing?.protocol??defaultProtocol(id);
   protocol.disabled=id==='qianwen';
   url.readOnly=id==='qianwen'&&!!existing;
    protocolAdvice.textContent=guide&&id!=='custom'?guide.name+' 新连接默认使用 '+(defaultProtocol(id)==='responses'?'Responses':'Chat Completions')+'，通常无需调整。':'先核对服务商的接口地址与协议。';
    providerHelp(help,id,!!existing);
    advanced.open=id==='custom'&&!existing;
    if(picker)picker.reset(true);else update();
   }
   if(!existing)provider.onchange=loadProvider;
   name.oninput=()=>picker?picker.refreshSave():update();
   for(const input of [url,protocol,secret])input.oninput=()=>{
   if(input===secret&&recheckKey){recheckKey=false;info.textContent=conflictMessage();}
   if(input===url&&['qianwen','qwen'].includes(provider.value))secret.value='';
   if(picker)picker.reset(input!==secret);else update();
  };
   let revision=data.revision,baseline=existing,refreshed,blocked=false,recheckKey=false;
   // Credentials remain only in the password input. Never put them in a baseline or a draft.
   const signature=()=>JSON.stringify([provider.value,name.value,url.value,protocol.value,picker?.selection().selection]);
   let initial=signature();
   const dirty=()=>d.open&&(!!secret.value||signature()!==initial);
   const controls=[['name',name,'连接名称'],['baseUrl',url,'接口地址'],['protocol',protocol,'接入协议']];
   const conflicts=new Set();
   const conflictMessage=()=>conflicts.size?[...conflicts].join('、')+'存在冲突。保存使用当前填写，取消保留另一窗口的修改。':
    '已读取最新配置，填写内容保留。请核对后再次保存。';
   async function reloadEditor(){
    if(mutation||!d.open||!form.isConnected)return;
    mutation=true;editor.inert=true;
    try{
     const latest=await api(endpoint);
     if(!d.open||!form.isConnected)return;
     clearReport();refreshed=latest;
     const next=existing?.legacy?latest.models.find(m=>m.id===existing.legacy.id&&!m.connectionId):latest.connections?.find(c=>c.id===existing?.id);
     info.hidden=false;
     if(!latest.encryptionAvailable||latest.localModelOnly||existing&&(!next||next.provider!==baseline.provider||next.keyUnavailable||next.connection?.status==='unavailable')){
      blocked=true;
      info.textContent='连接已变更或不可编辑，无法保存。请取消后重新选择。';
      return;
     }
     revision=latest.revision;
     if(existing){
      const changedSource=next.baseUrl!==baseline.baseUrl||next.protocol!==baseline.protocol;
      const changedKey=next.secretRef!==baseline.secretRef;
      if(secret.value&&(changedKey||changedSource))recheckKey=true;
      for(const [key,control,label] of controls){
       if(control.value===baseline[key])control.value=next[key];
       else if(next[key]!==baseline[key])conflicts.add(label);
       if(control.value===next[key])conflicts.delete(label);
      }
      if(changedKey&&(url.value!==next.baseUrl||protocol.value!==next.protocol))conflicts.add('连接地址或协议');
      if(url.value!==baseline.baseUrl||protocol.value!==baseline.protocol)advanced.open=true;
      initial=JSON.stringify([provider.value,next.name,next.baseUrl,next.protocol,undefined]);
      baseline=next;
     }
     info.textContent=recheckKey?'密钥或接口已更改。请重新填写 API Key，或清空以保留最新密钥。':conflictMessage();
    }catch(e){if(d.open&&form.isConnected)report(e,error,reloadEditor,'重新读取');}
    finally{editor.inert=false;mutation=false;if(d.open){if(!picker||blocked)update();(recheckKey?secret:name).focus();}}
   }
   loadProvider();
   const release=protectNavigation(dirty);
   // Explicit cancel, X and Escape still clear this sensitive editor immediately.
   d.addEventListener('cancel',e=>{if(editor.inert)e.preventDefault();});
   d.addEventListener('close',()=>{release();secret.value='';picker?.invalidate();if(refreshed&&form.isConnected){data=refreshed;draw(existing?.id);}},{once:true});
   editor.onsubmit=async event=>{
    event.preventDefault();
    if(mutation||!d.open||save.disabled||!editor.reportValidity()||!form.isConnected)return;
    const cfg=source(),apiKey=secret.value.trim();
    const label=name.value.trim()||(cfg.provider==='custom'?new URL(cfg.baseUrl).hostname:providerGuides[cfg.provider].name);
    if(apiKey&&(cfg.baseUrl.includes(apiKey)||label.includes(apiKey))){report(Error('ai_invalid_settings'),error);return;}
    const input={action:'saveConnection',revision,...addressOf(existing),name:label,...cfg,apiKey,...(picker?.selection()??{connectionOnly:true})};
    const close=d.querySelector('header button');
    close.disabled=true;editor.inert=true;picker?.invalidate();
    try{
     await persist(input,existing,error,()=>{refreshed=null;secret.value='';d.close();},()=>picker?.reset(),reloadEditor);
    }finally{close.disabled=false;editor.inert=false;}
   };
   open();
  }
  function addressOf(c){
   return !c?{}:c.legacy?{legacyModelId:c.legacy.id}:{id:c.id};
  }
  async function persist(input,c,error,onSuccess,onExpired,onConflict=refresh){
   mutation=true;clearReport();form.inert=true;
   try{
    data=await send(input);
    onSuccess?.();
    const edited=c&&!c.legacy?c.id:data.connections?.find(v=>!serviceButtons.has(v.id))?.id;
    mutation=false;
    draw(input.selection?undefined:edited);
    p.querySelector('.ai-service-row[aria-pressed=true]')?.focus({preventScroll:true});
    showResultToast(input.connectionOnly?(current?'连接已保存，当前模型未切换':'连接已保存，选择模型后可使用'):'已保存');
   }catch(e){
    if(e.message==='ai_preview_expired')onExpired?.();
    if(e.message==='ai_revision_conflict')report(e,error,onConflict,'重新读取');else report(e,error);
   }finally{mutation=false;form.inert=false;}
  }
 }
 function errorDetails(parent,record,{capability}={}){
  const details=node(parent,'details',undefined,'ai-config-help ai-config-diagnostic');node(details,'summary','错误详情');const d=record.diagnostic,values=[];
  if(testLabels[capability])values.push(['测试步骤',testLabels[capability]]);
  if(Number.isInteger(d?.httpStatus))values.push(['HTTP 状态',String(d.httpStatus)]);
  if(d?.code)values.push(['错误代码',d.code]);if(d?.parameter)values.push(['相关参数',d.parameter]);if(values.length)facts(details,values);
  if(d?.kind==='network')node(details,'p',({timeout:'连接超时，请检查网络及代理是否可用。',dns:'无法解析服务地址，请检查网络或 DNS。',tls:'安全连接校验失败，请检查证书或代理配置；不要关闭证书验证。',proxy:'代理连接失败，请检查现有代理是否运行。',connection:'网络连接中断或被拒绝，请检查网络及代理。',unknown:'请求未取得可用响应，未保存原始错误内容。请检查网络及代理后重试。'})[d.reason]??'网络请求失败。');
  else if(!d)node(details,'p',['ai_tools_protocol_required','ai_effort_unsupported'].includes(record.error)?'此步骤在发出请求前停止。':'此记录未保存服务商错误详情，无法确定具体原因。');
  else if(d.reason==='thinking_tool_choice')node(details,'p','服务商反馈强制工具调用与思考模式冲突，需核对工具参数的兼容性。');
  else if(d.reason==='tool_schema')node(details,'p','服务商未接受工具参数结构，需检查产品与接口的兼容性。');
  else if(record.error==='ai_provider_failed')node(details,'p','请求可能受接口兼容性、模型权限或服务状态影响；此结果不能判定配置填写错误。');
 }
 function balanceView(connection,canQuery){
  const route=balanceRoute(connection);
  if(route!=='query')return {status:'unsupported',reason:route};
  const saved=balanceState.get(connection.id);
  return saved?.revision===data.revision?saved:{status:canQuery?'unqueried':'unavailable'};
 }
 const balanceLabel=b=>b.kind==='available'?'可用余额':'';
 function billLink(parent,c,label,url=billingConsole(c)){
  if(!url)return null;
  const a=node(parent,'a',label,'ui-action-link secondary small ai-config-balance-billing');a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;
 }
 function drawBalances(){
  const p=panels.get('balance');p.replaceChildren();
  const all=[...(data.connections??[]).map(c=>({c,m:data.models.find(m=>m.connectionId===c.id)})),...data.models.filter(m=>!m.connectionId).map(m=>({c:m,m}))];
  if(!all.length){emptyState(p,{title:'还没有服务连接',icon:'settings',primary:{label:'前往服务连接',onClick:()=>show('connections')}});return;}
  const panel=node(p,'div',undefined,'ai-config-panel ai-config-balances-panel'),table=node(panel,'table',undefined,'ai-config-balance-table');table.setAttribute('aria-label','账户余额');
  const header=node(node(table,'thead'),'tr');for(const label of ['服务账户','账户余额','查询状态','操作'])node(header,'th',label).scope='col';const body=node(table,'tbody');
  for(const {c,m}of all){
   const shared=(data.connections??[]).some(connection=>connection.id===c.id),canQuery=shared||!!m;
   const row=node(body,'tr',undefined,'ai-config-balance-row');row.dataset.balanceId=c.id;row.setAttribute('aria-label',connectionName(c));
   const identity=node(node(row,'td'),'div',undefined,'ai-config-identity'),mark=node(identity,'span',(c.provider??'?').slice(0,1).toUpperCase(),'ai-config-provider-mark');mark.setAttribute('aria-hidden','true');
   const copy=node(identity,'div');node(copy,'h3',connectionName(c));if(!sameName(connectionName(c),providerName(c)))node(copy,'p',providerName(c));
   const value=node(row,'td'),amount=node(value,'div',undefined,'ai-config-balance-amount'),updated=node(value,'small',undefined,'ai-config-balance-time');
   const diagnostic=node(row,'td'),status=node(diagnostic,'span',undefined,'ai-config-balance-status'),hint=node(diagnostic,'small',undefined,'ai-config-balance-hint');status.role='status';
   const actions=node(node(row,'td'),'div',undefined,'ai-config-actions ai-config-balance-actions');
   if(balanceRoute(c)==='billing_console'){
    node(amount,'span','—','ai-config-balance-unknown');updated.hidden=true;hint.hidden=true;
    status.textContent='在官方账单查看';billLink(actions,c,'官方账单');continue;
   }
   const query=button(actions,'查询',async()=>{
    if(!canQuery||balanceView(c,canQuery).status==='loading')return;
    const revision=data.revision,restore=document.activeElement===query,previous=balanceView(c,canQuery),pending={revision,status:'loading',balances:previous.balances??[],at:previous.at};balanceState.set(c.id,pending);paint();
    try{const result=await api(endpoint,{action:'balance',revision,...(shared?{connectionId:c.id}:{id:m.id})});if(data.revision!==revision){if(balanceState.get(c.id)===pending)balanceState.delete(c.id);drawBalances();return;}
     balanceState.set(c.id,{revision,status:result.status==='unsupported'?'unsupported':result.balances?.length?'success':'empty',reason:result.reason,balances:result.status==='unsupported'?[]:result.balances??[],at:result.status==='unsupported'?undefined:result.updatedAt??new Date().toISOString()});
    }catch(error){if(data.revision!==revision){if(balanceState.get(c.id)===pending)balanceState.delete(c.id);drawBalances();return;}if(error.message==='ai_configuration_changed'){balanceState.delete(c.id);await refresh();return;}
     balanceState.set(c.id,{revision,status:'failed',balances:[],at:new Date().toISOString(),error:aiError(error),errorCode:error.message});}
    finally{if(row.isConnected){paint();if(restore&&document.activeElement===document.body&&!document.querySelector('dialog[open]'))query.focus({preventScroll:true});}}
   },'secondary small');
   const billing=billLink(actions,c,'官方账单'),details=button(actions,'详情',()=>balanceDetail(c,m),'secondary small ai-config-balance-details');
   function paint(){const state=balanceView(c,canQuery),loading=state.status==='loading';amount.replaceChildren();
    if(state.balances?.length){for(const balance of state.balances){const line=node(amount,'div');if(balanceLabel(balance))node(line,'small',balanceLabel(balance),'ai-config-amount-label');node(line,'strong',balance.total);node(line,'span',' '+balance.currency);}}
    else node(amount,'span',state.status==='unsupported'?'暂不可查询':'—','ai-config-balance-unknown');
    updated.hidden=!state.at;updated.textContent=state.at?'查询于 '+balanceTime(state.at):'';status.dataset.status=state.status;status.textContent=balanceStatus(state.status,state.errorCode,state.reason);hint.textContent=state.status==='unqueried'||state.status==='unsupported'&&state.reason==='not_integrated'?'':balanceHint(state);hint.hidden=!hint.textContent;query.textContent=loading?'查询中…':state.status==='failed'?'重试':'查询';query.hidden=state.status==='unsupported';query.disabled=!canQuery||loading;if(billing)billing.hidden=false;query.setAttribute('aria-busy',String(loading));details.disabled=loading;
   }
   paint();
  }
 }
 function balanceStatus(status,code,reason){
  if(status==='unsupported')return reason==='custom_endpoint'?'当前地址未接入':'尚未接入查询';
  if(status==='failed')return ({ai_balance_auth_failed:'认证失败',ai_balance_forbidden:'访问被拒绝',ai_balance_payment_required:'账户计费受限',ai_rate_limited:'请求受限',ai_balance_request_invalid:'请求格式错误',ai_balance_timeout:'查询超时',ai_balance_network_failed:'连接失败',ai_balance_service_unavailable:'服务暂时异常',ai_balance_invalid_response:'返回数据无效',ai_balance_endpoint_unavailable:'接口暂不可用',ai_key_required:'密钥不可用',ai_encryption_unavailable:'密钥不可用'})[code]??'查询失败';
  return ({unqueried:'尚未查询',loading:'正在查询',success:'已更新',unavailable:'连接不可用',empty:'未返回余额'})[status];
 }
 function balanceHint(state){
  if(state.status==='unsupported')return ({gateway:'此网关未接入余额查询，请到网关控制台查看。',custom_endpoint:'当前服务地址未接入余额查询，请核对连接地址或到服务商控制台查看。',not_integrated:'请在官方账单查看账户余额。'})[state.reason];
  if(state.status==='failed')return state.error;
  return ({unqueried:'点击「查询」获取账户余额。',unavailable:'请先在服务连接检查账户配置。',empty:'服务商未返回余额，请到服务商控制台核对。'})[state.status]??'';
 }
 function balanceTime(time){return Number.isFinite(Date.parse(time))?new Date(time).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}):'时间未知';}
 function balanceDetail(c,m){
  const state=balanceView(c,m||(data.connections??[]).some(connection=>connection.id===c.id)),x=surface('查询详情');
  const identity=node(x.fields,'div',undefined,'ai-config-identity ai-config-balance-detail-identity'),mark=node(identity,'span',(c.provider??'?').slice(0,1).toUpperCase(),'ai-config-provider-mark');mark.setAttribute('aria-hidden','true');node(node(identity,'div'),'h3',connectionName(c));
  const status=node(x.fields,'span',balanceStatus(state.status,state.errorCode,state.reason),'ai-config-balance-status');status.dataset.status=state.status;
  facts(x.fields,[['服务商',providerName(c)],['余额',state.balances?.length?state.balances.map(b=>[balanceLabel(b),b.total,b.currency].filter(Boolean).join(' ')).join(' / '):'尚无可用结果'],['最近查询',state.at?balanceTime(state.at):'尚未查询']]).classList.add('ai-config-balance-facts');
  const message=balanceHint(state);if(message)node(x.fields,'p',message,'ai-config-note');billLink(x.fields,c,'打开官方账单');
  if(billingConsole(c)&&['minimax','zhipu'].includes(c.provider)){
   const site=c.provider==='zhipu'?'https://docs.bigmodel.cn/cn/coding-plan/overview':new URL(c.baseUrl).hostname==='api.minimax.io'?'https://platform.minimax.io/docs/m-plan/faq':'https://platform.minimax.cn/docs/m-plan/faq';
   billLink(x.fields,c,'套餐余量说明',site);
  }
  x.open();
 }
 async function usage({focusFrom=null,entering=false}={}){
  const ticket=++usageTicket,p=panels.get('usage'),requestedConnection=filters.connection,retained=!!p.querySelector('.ai-config-usage-layout'),finishRead=entering?()=>{}:beginRegionRead(p,{label:'正在读取用量',retain:retained});
  try{
   const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
   const query=new URLSearchParams({ledger:'',zone});if(filters.connection)query.set('connectionId',requestedConnection);
   const {records,summary:totals}=await api(endpoint+'?'+query);if(ticket!==usageTicket||activeTab!=='usage')return;
   const restoreFocus=focusFrom?.isConnected&&(document.activeElement===focusFrom||focusFrom.closest('.v3-select')?.contains(document.activeElement));p.replaceChildren();p.dataset.connection=requestedConnection;
   const {today,yesterday,current,previous,total,baseline}=totals,dayFormat=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}),day=value=>dayFormat.format(new Date(value));
   const metrics=node(p,'div',undefined,'ai-config-metrics');
   function card(label,value,comparison){
    const item=node(metrics,'section');node(item,'small',label);node(item,'strong',number(value));
    if(comparison!==undefined)node(item,'span',comparison===null?'—':'较昨日 '+(comparison>0?'+':comparison<0?'−':'')+number(Math.abs(comparison)));
   }
   const tokens=group=>group.calls&&group.calls===group.unknown?null:group.tokens;
   card(current.unknown&&current.unknown<current.calls?'今日已知 Token':'今日 Token',tokens(current),baseline&&!current.unknown&&!previous.unknown?current.tokens-previous.tokens:null);
   card('今日调用次数',current.calls,baseline?current.calls-previous.calls:null);
   card(total.unknown&&total.unknown<total.calls?'累计已知 Token':'累计 Token',tokens(total));
   card('累计调用次数',total.calls);
   const layout=node(p,'div',undefined,'ai-config-usage-layout'),listPanel=node(layout,'section',undefined,'ai-config-panel'),bar=node(listPanel,'header',undefined,'ai-config-section-head');node(bar,'h2','调用记录');const tools=node(bar,'div',undefined,'ai-config-actions');const refreshButton=button(tools,'刷新',()=>void usage({focusFrom:refreshButton}),'secondary small');const controls=node(listPanel,'div',undefined,'ai-config-usage-filters');
   const scope=select(controls,'服务连接','connection',[['','全部连接'],...(data.connections??[]).map(c=>[c.id,connectionName(c)])],filters.connection);scope.onchange=()=>{filters.connection=scope.value;scope.value=p.dataset.connection;void usage({focusFrom:scope});};
   const declared=new Map(data.models.map(m=>[m.id,m]));
   const recordModelKey=r=>{
    if(r.selectionTest)return JSON.stringify(['test',r.connectionId??r.legacyModelId,r.requestedModelId,r.reasoningEffort]);
    const m=declared.get(r.configurationId);
    if(m&&m.modelId===r.modelId&&(!r.connectionId||r.connectionId===m.connectionId))return m.id;
    return JSON.stringify([r.connectionId??null,r.configurationId??null,r.modelId]);
   };
   const applicable=data.models.filter(m=>!requestedConnection||m.connectionId===requestedConnection);
   const modelOptions=[['','全部模型'],...applicable.map(m=>[m.id,m.name])],known=new Set(modelOptions.map(([id])=>id));
   for(const r of records){
    const key=recordModelKey(r);
    if(r.modelId&&!known.has(key)){known.add(key);modelOptions.push([key,r.selectionTest?r.requestedModelId+'（测试 · '+effortLabel(r.reasoningEffort)+'）':r.modelId+'（已删除）']);}
   }
   if(!known.has(filters.model))filters.model='';
   const model=select(controls,'模型','model',modelOptions,filters.model),period=select(controls,'日期','day',[['','全部日期'],['today','今天'],['yesterday','昨天']],filters.day),status=select(controls,'结果','status',[['','全部结果'],['success','成功'],['failed','失败'],['cancelled','已取消']],filters.status),list=node(listPanel,'div',undefined,'ai-config-ledger');
   let page=0;const size=50;
   const count=node(bar,'span','','ai-config-usage-count');tools.before(count);
   const render=focus=>{
    const rows=records.filter(r=>(!model.value||recordModelKey(r)===model.value)&&(!status.value||r.status===status.value)&&(!period.value||day(r.time)===(period.value==='today'?today:yesterday))).slice().reverse();
    list.replaceChildren();count.textContent=rows.length+' 条';
    if(!rows.length){emptyState(list,{title:'没有符合条件的调用记录',icon:'search',compact:true});return;}
    const viewport=node(list,'div',undefined,'ai-usage-scroll');
    viewport.tabIndex=0;viewport.role='region';viewport.setAttribute('aria-label','调用记录明细');
    const table=node(viewport,'table',undefined,'ai-config-usage-table'),tr=node(node(table,'thead'),'tr');
    for(const label of ['用途 / 模型','总 Token','结果','时间','操作'])node(tr,'th',label).scope='col';
    const tbody=node(table,'tbody');
    for(const r of rows.slice(page*size,(page+1)*size)){
     const row=node(tbody,'tr'),info=node(row,'td');
     node(info,'strong',featureLabel(r.feature));node(info,'small',r.modelId);
     const tokens=node(row,'td',number(r.totalTokens),'ai-usage-value');
     tokens.dataset.label='Token';
     const result=node(row,'td'),badge=node(result,'span',({success:'成功',failed:'失败',cancelled:'已取消'})[r.status]??'未知','ai-config-badge');
     badge.dataset.status=r.status==='success'?'verified':r.status;
     const date=new Date(r.time),stamp=node(node(row,'td',undefined,'ai-config-time-col'),'time',date.toLocaleString('zh-CN',{hour12:false}));
     if(Number.isFinite(date.valueOf()))stamp.dateTime=date.toISOString();
     button(node(row,'td'),'详情',()=>ledgerDetail(r),'secondary small');
    }
    if(rows.length<=size)return;
    viewport.classList.add('is-paged');
    const nav=node(viewport,'nav',undefined,'ai-usage-pagination');
    nav.setAttribute('aria-label','用量分页');
    const previous=button(nav,'上一页',()=>{page--;render('previous');},'secondary small');
    const position=node(nav,'span','第 '+(page+1)+' / '+Math.ceil(rows.length/size)+' 页');
    position.tabIndex=-1;position.setAttribute('aria-live','polite');
    const next=button(nav,'下一页',()=>{page++;render('next');},'secondary small');
    previous.disabled=page===0;next.disabled=(page+1)*size>=rows.length;
    pagerAtListEnd(viewport,nav,{refocus:!!focus});
   };
   for(const[s,key]of [[model,'model'],[period,'day'],[status,'status']])s.onchange=()=>{filters[key]=s.value;page=0;render();};render();if(restoreFocus)queueMicrotask(()=>{if(ticket===usageTicket&&p.isConnected&&activeTab==='usage')(focusFrom.name==='connection'?(scope.closest('.v3-select')?.querySelector('.v3-select-trigger')??scope):refreshButton).focus({preventScroll:true});});

  }catch(error){if(ticket!==usageTicket)return;if(retained&&p.querySelector('.ai-config-usage-layout')){filters.connection=p.dataset.connection||'';showResultToast(aiError(error)+' 当前记录尚未更新。',{error:true,retry:()=>{filters.connection=requestedConnection;return usage();}});}else{p.replaceChildren();report(error,p,usage);}}finally{finishRead();}
 }
 function ledgerDetail(record){const x=surface('调用详情');facts(x.fields,[['用途',featureLabel(record.feature)],['模型',record.modelId],...(record.selectionTest?[['测试选择',record.requestedModelId+' · '+effortLabel(record.reasoningEffort)],['服务连接',data.connections?.find(c=>c.id===record.connectionId)?.name??getModel(record.legacyModelId)?.name??record.provider]]:[]),['时间',new Date(record.time).toLocaleString()],['结果',({success:'成功',failed:'失败',cancelled:'已取消'})[record.status]],['输入 Token',number(record.inputTokens)],['输出 Token',number(record.outputTokens)],['总 Token',number(record.totalTokens)]]);if(record.error){node(x.fields,'p',aiError(Error(record.error)),'ai-config-note');if(record.status==='failed')errorDetails(x.fields,record,{capability:record.testCapability});}if(!Number.isSafeInteger(record.totalTokens))node(x.fields,'p','服务商未返回完整用量，无法据此推算费用。','ai-config-note');x.open();}
 await refresh();
}

let aiStyleReady;
function aiStyles(){
 if(aiStyleReady)return aiStyleReady;
 aiStyleReady=new Promise((resolve,reject)=>{let link=document.querySelector('link[href="/ai-models.css"]');if(link?.sheet){resolve();return;}if(!link){link=document.createElement('link');link.rel='stylesheet';link.href='/ai-models.css';document.head.insertBefore(link,document.querySelector('link[href="/unified-surfaces.css"]'));}link.addEventListener('load',resolve,{once:true});link.addEventListener('error',()=>{aiStyleReady=null;reject(Error('ai_styles_unavailable'));},{once:true});});return aiStyleReady;
}
