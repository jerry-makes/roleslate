import {configurationSurface,configurationFeedback,type OverlayServices} from './ConfigurationDialogs';
import {mountConfigurationWorkspace} from './ConfigurationWorkspace';
import {createConnectionTransactions} from './ConnectionTransactions';
import {mountAccountBalances} from './AccountBalances';
import {connectionIndex,mountServiceRows,type Account} from './ConnectionDirectory';
import {mountServiceDetail} from './ServiceDetail';
import {connectionPickers} from './ModelPicker';
import {createUsageController} from './UsagePanel';
import {openCapabilityProbe} from './CapabilityProbe';
import {capabilityLabel,type Check} from './CapabilityReport';
import {mountConfigurationGuide} from './ConfigurationGuide';
import {openConnectionEditor} from './ConnectionEditor';
import {bindCurrentModel} from './CurrentModel';
import {mountConnections} from './Connections';
import type {Configuration,ServiceRecord} from './configuration-contract';

type Editor=Parameters<typeof openConnectionEditor>[0];
type Probe=Parameters<typeof openCapabilityProbe>[0];
type Usage=Parameters<typeof createUsageController>[1];
type Transactions=Parameters<typeof createConnectionTransactions>[2];
type Rules=typeof import('../../app/public/ai-model-options.mjs');
type Pool=typeof import('../../app/public/ai-model-pool.mjs');
type Release=()=>void;
interface Host extends OverlayServices, Pick<Rules,'QIANWEN_PLAN'|'modelSupport'|'effortLabel'|'effectiveEffort'|'allowedModelChoice'|'workbenchModel'|'pickerSuggestions'|'balanceRoute'|'billingConsole'>,
                       Pick<Pool,'modelPool'|'sameName'|'modelTitle'> {
  providerGuides:Editor['providerGuides'];
  pageState(key:string,read:()=>{activeTab:string}):{activeTab?:string};
  updateTourInventory(key:'ai',count?:number):void;
  tutorialPreview():boolean;
  beginRegionRead:Usage['begin'];
  reducedSurfaceMotion():boolean;
  protectNavigation:Editor['protectNavigation'];
  pagerAtListEnd:Usage['pager'];
  emptyState:typeof import('../../app/public/ui-surfaces.mjs').emptyState;
  confirmAction:Transactions['confirm'] & ((message:string,options:{copyId:'P009';title:string;confirmLabel:string})=>Promise<boolean>);
  asset():Promise<unknown>;
  endpoint:string;
  api<T>(url:string,input?:unknown,options?:unknown):Promise<T>;
  currentModelId?:string;
  onModelChoice:((id:string)=>void)|null;
}

// One session per configuration screen, including temporary model pickers.
// Workspace keeps the three panels. Replacing a connection disposes nested
// detail and field roots first, before it clears the owning form.
export function mountModelConfiguration(root:HTMLElement, host:Host){
 const {api,endpoint,currentModelId,onModelChoice,providerGuides,modelPool,sameName,modelTitle,
   pageState,updateTourInventory,tutorialPreview,beginRegionRead,reducedSurfaceMotion,
   showResultToast,protectNavigation,pagerAtListEnd,confirmAction,emptyState,aiError,
   QIANWEN_PLAN,modelSupport,effortLabel,effectiveEffort,allowedModelChoice,workbenchModel,
   pickerSuggestions,balanceRoute,billingConsole}=host;
 let renderingPreviewRead=false;
 let removeBalanceTable:Release|undefined;
 const previous=location.pathname==='/api-config'&&!root.closest('dialog')?pageState('ai-settings',()=>({activeTab:workspace.active})):{};
 let data:Configuration;
 const balanceState:Parameters<typeof mountAccountBalances>[1]['entries']=new Map();
 const workspace=mountConfigurationWorkspace(root,previous.activeTab,{
  reveal,
  usage(selected,entering){if(selected)return usage.read(undefined,entering);usage.leave();}
 });
 const {feedback}=workspace;
 const surface=(title:string)=>configurationSurface(title,host);
 const {report,clearReport}=configurationFeedback(feedback,host);
 const providerName=(c:ServiceRecord)=>providerGuides[c.provider]?.name??c.provider;
 const connectionName=(c:ServiceRecord)=>{
  const generated=sameName(c.name,c.provider)||sameName(c.name,providerName(c))||c.provider==='qwen'&&c.name==='阿里云百炼（千问）';
  if(!generated)return c.name;
  return c.provider==='qianwen'&&c.baseUrl===QIANWEN_PLAN?'千问 Token Plan':providerName(c);
 };
 const getModel=(id?:string|null)=>data.models.find(m=>m.id===id);
 const usage=createUsageController(workspace.panel('usage'),{
  source:()=>data,active:()=>workspace.active==='usage',title:connectionName,effort:effortLabel,
  read:query=>Promise.all([api<Awaited<ReturnType<Usage['read']>>[0]>(endpoint+'?'+query),host.asset()]),
  begin:beginRegionRead,showFailure:report,message:aiError,notify:showResultToast,
  empty:emptyState,pager:pagerAtListEnd,open:()=>surface('调用详情')
 });
 const transactions=createConnectionTransactions(root,feedback,{
  request:(input,options)=>api(endpoint,input,options),
  source:()=>data,replace:value=>{data=value;},balance:balanceState,forget:id=>usage.forget(id),
  clear:clearReport,report,refresh,notify:showResultToast,redraw:draw,confirm:confirmAction
 });
 const {send,change}=transactions;
 function reveal(target:HTMLElement,reverse=false){
  if(reducedSurfaceMotion())return;
  target.animate([{opacity:.52,transform:'translateX('+(reverse?-4:4)+'px)'},{opacity:1,transform:'translateX(0)'}],{duration:170,easing:'ease-out'});
 }
 async function refresh(){
  const previewAtRead=tutorialPreview();
  updateTourInventory('ai',undefined);
  const finishRead=beginRegionRead(root,{label:'正在读取配置',retain:!!data});
  try{
   data=await api<Configuration>(endpoint);
   workspace.loaded();clearReport();
   renderingPreviewRead=previewAtRead;
   try{draw();}finally{renderingPreviewRead=false;}
  }catch{
   emptyState(workspace.failed(),{title:'配置暂时无法读取',description:'已有配置未被修改。',icon:'settings',
    primary:{label:'重新读取',onClick:()=>void refresh()}});
  }finally{finishRead();}
 }
 function showGuide(id?:string){
  const {fields,open,releaseAfterExit}=surface('AI 配置教程');
  releaseAfterExit(mountConfigurationGuide(fields,providerGuides,id));
  open();
 }
 function draw(editingId?:string){
  updateTourInventory('ai',(data.connections??[]).length+(data.models??[]).length);
  workspace.drawEnvironment(data.encryptionAvailable);
  drawConnections(editingId);drawBalances();workspace.select(workspace.active);
 }
 let activeTest:Parameters<Probe['opened']>[0]|null|undefined;
 let releaseConnections:Release|undefined,releaseCurrentModel:Release|undefined;
 let releaseServiceRows:Release|undefined,releaseServiceDetail:Release|undefined;
 function drawConnections(editingId?:string){
  activeTest?.dismiss();
  releaseServiceDetail?.();releaseServiceDetail=undefined;
  releaseServiceRows?.();releaseServiceRows=undefined;
  releaseCurrentModel?.();releaseCurrentModel=undefined;
  releaseConnections?.();releaseConnections=undefined;
  const p=workspace.panel('connections');
  p.replaceChildren();
  function showCapability(record:Partial<Check>,local=false){
   capability.textContent=capabilityLabel(record,local);
  }
  const current=getModel(onModelChoice?currentModelId??data.defaultId:data.defaultId);
  const {all,owns,unavailable,active,initial,uniqueName,rows:serviceRows}=connectionIndex({
   models:()=>data.models,connections:data.connections,current,editingId,
   accountName:connectionName,providerName,sameName
  });
  let editing=initial;
  const canManage=!data.localModelOnly&&!onModelChoice&&!!data.encryptionAvailable;
  const {form,currentFields,mainGroup,capability,searchGroup,rows,detail,release:unmount}=mountConnections(p,{
   count:all.length,configured:!!editing,picking:!!onModelChoice,canManage,
   localOnly:data.localModelOnly,legacy:!!data.legacyConfigured&&!data.models.length,
   guide:()=>showGuide(editing?.provider),add:()=>connectionEditor(),
   empty:()=>emptyState(null,{title:'还没有服务连接',icon:'connection'}),
   importLegacy:()=>void change(async()=>{if(!await confirmAction('沿用已有安全存储配置，无需重新填写密钥。接入不会自动发起 AI 请求。',{copyId:"P009",title:'接入已有 AI 配置',confirmLabel:'接入主配置'}))return;data=await send({action:'importLegacy',revision:data.revision});})
  });
  releaseConnections=unmount;
  const {removeService,persist}=transactions.bind({
   form,panel:p,all,current,active,owns,name:uniqueName,canManage
  });
  if(editing){
   releaseServiceRows=mountServiceRows(rows!,{
    rows:serviceRows,initial:all.indexOf(editing),locked:()=>transactions.busy,
    onChoose(index,reverse){
     editing=all[index];
     paintDetail(editing);reveal(detail!,reverse);
    }
   });
  }

  // The first connection dialog needs a picker even when the pool is empty.
  let c=active??all[0];
  const source=()=>({provider:c.provider,baseUrl:c.baseUrl,protocol:c.protocol});
  const {directoryItems,populate}=modelPool({data,all,owns,onModelChoice,unavailable,providerName,uniqueName,providerGuides});
  const modelPicker=connectionPickers({
   form,current,all,owns,uniqueName,populate,providerGuides,modelTitle,
   modelSupport,effortLabel,effectiveEffort,pickerSuggestions,allowedModelChoice,workbenchModel,
   choosing:!!onModelChoice,state:()=>data,busy:()=>transactions.busy,
   showingGuide:()=>tutorialPreview()||renderingPreviewRead,
   owner:()=>c,choose:owner=>{c=owner;},request:input=>api(endpoint,input)
  });
  if(!editing)return;
  function paintDetail(owner:Account){
   releaseServiceDetail?.();
   releaseServiceDetail=mountServiceDetail(detail!,{
    owner,title:uniqueName(owner),
    subtitle:!owner.localSimulation&&!sameName(connectionName(owner),providerName(owner))?providerName(owner):undefined,
    managed:canManage&&!owner.localSimulation,
    unavailable:unavailable(owner),
    count:()=>directoryItems(owner).size,
    edit:()=>connectionEditor(owner),
    remove:button=>removeService(owner,button),
    locked:()=>transactions.busy,
    preview:()=>tutorialPreview()||renderingPreviewRead,
    refresh:input=>api(endpoint,input),
    refreshPool:()=>picker.refreshPool()
   });
  }
  paintDetail(editing);
  const {picker,pendingTest,release}=bindCurrentModel({
   form,mainGroup,currentFields,searchGroup,capability,modelPicker,canManage,
   unavailable,source,transactions,onModelChoice,feedback,persist,current,all,owns,uniqueName,
   owner:()=>c,read:()=>data,replace:next=>{data=next;},activeTest:()=>activeTest,offerTest
  });
  releaseCurrentModel=release;

  function offerTest(){
   if(transactions.busy||onModelChoice||pendingTest.disabled||pendingTest.hidden||activeTest?.d.open)return;
   openCapabilityProbe({
    configuration:data,owner:c,form,label:capability,name:uniqueName(c),source,
    choice:()=>picker.selection().selection,effort:effortLabel,
    toggleOnly:model=>modelSupport(model).toggleOnly,
    api:(input,options)=>api(endpoint,input,options),send,replace:next=>{data=next;},
    show:showCapability,message:aiError,surface,
    opened:test=>{activeTest=test;},
    closed:d=>{if(activeTest?.d===d)activeTest=null;}
   });
  }

  function connectionEditor(existing?:Account){
   openConnectionEditor({
    form,canManage,transactions,persist,modelPicker,providerName,providerGuides,
    surface,protectNavigation,clearReport,report,revision:data.revision,
    read:()=>api(endpoint),
    replace(snapshot,id){data=snapshot;draw(id);}
   },existing);
  }

 }
 function drawBalances(){
  const host=workspace.panel('balance');
  removeBalanceTable?.();
  removeBalanceTable=undefined;
  host.replaceChildren();
  removeBalanceTable=mountAccountBalances(host,{
   entries:balanceState,revision:()=>data.revision,request:input=>api(endpoint,input),
   refresh,redraw:drawBalances,message:aiError,source:()=>data,
   channel:balanceRoute,billing:billingConsole,title:connectionName,provider:providerName,sameName,
   open:()=>surface('查询详情'),
   empty:()=>emptyState(host,{title:'还没有服务连接',icon:'settings',primary:{label:'前往服务连接',onClick:()=>workspace.select('connections')}})
  });
 }
 return refresh();
}
