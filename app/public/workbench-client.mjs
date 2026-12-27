import {workbenchRoute as route} from './workbench-paths.mjs';
import {autoSaveSetting,gearPreferences} from './gear-preferences.mjs';
import {pageState,returningToPage} from './session-navigation.mjs';
import {updateTourInventory} from './product-tour-examples.mjs';
import {tutorialPreview} from './product-tour-topics.mjs';
import {holdPanel,panelPlaceholder,revealPanelContent} from './panel-motion.mjs';
import {settlePageRead} from './read-state.mjs';
import {readViewState,writeViewState} from './view-state.mjs';
import {dialogCopy} from './dialog-copy.mjs';
import {createAutomationWorkspace,automationCount,automationResultSummary} from './automation-workspace.mjs';
import {setNotificationView} from './notification-center.mjs';
import {afterSurfaceExit,removeSurface,reducedSurfaceMotion} from './surface-motion.mjs';
import {openAISettings} from './ai-settings-surface.mjs';
import {createMailSyncPanel} from './mail-sync-panel.mjs';
import {createMailWorkspace} from './mail-workspace.mjs';
import {taskNames} from './automation-schedule.mjs';
import {createWorkbenchRefresh,createWorkbenchRequest,emptyMailCounts,createMailboxPages,createWorkbenchActions,createMailboxReader,mailStartupPreference,openLimitDialog,openDisconnectDialog,mountMailAccounts,mountConnectedAccount,mountMailConnection,providerNames,openPasteDialog,mountRunDetails,mountTaskEditor} from './appearance-page.mjs';
import {createDrawer,drawerFormAction} from './workbench-drawer.mjs';
import {requestJson} from './request-json.mjs';
import {aiError} from './ai-models-client.mjs';
import {node as el,emptyState,confirmAction,anchoredPopover,showResultToast,pagerAtListEnd} from './ui-surfaces.mjs';
import {withOperationFeedback} from './operation-feedback.mjs';
const $=id=>document.getElementById(id),root=$('workbench-content'),feedback=$('workbench-feedback'),isMail=location.pathname==='/mailbox';
const types={applied:'投递成功通知',screening:'简历筛选',assessment:'测评邀请',written_test:'笔试邀请',interview:'面试邀请',offer:'Offer通知',rejection:'拒信',recruitment:'招聘提醒',unknown:'待判断'};
const states={waiting_authorization:'未执行',never:'尚未执行',untested:'尚未测试',connecting:'正在连接',connected:'连接成功',connection_failed:'连接失败',reauthorize:'需要重新授权',syncing:'正在同步',sync_failed:'同步失败',running:'正在运行',completed:'已完成',partial:'部分完成',failed:'未完成',cancelled:'已停止',interrupted:'上次执行中断',missed:'已错过',deduplicated:'触发已合并，未重复执行',account_removed:'邮箱已移除'};
const resumedMail=pageState('mail',()=>isMail?{source:mailSource,filter,page}:null);
const savedMailView=returningToPage()?{...readViewState('mailbox'),...resumedMail}:readViewState('mailbox');
let data,busy=false,wizard=null,selected=new URLSearchParams(location.search).get('mail'),filter=isMail&&(!selected||returningToPage())&&Object.keys(emptyMailCounts()).includes(savedMailView.filter)?savedMailView.filter:'all',page=isMail&&(!selected||returningToPage())&&Number.isSafeInteger(savedMailView.page)&&savedMailView.page>0?savedMailView.page:1,detail=null;
let mailSource=resumedMail.source??'',validateReturnedMail=isMail&&returningToPage();
let assistantVisit=isMail&&new URLSearchParams(location.search).get('from')==='assistant';
let inboxViews;
let loadRead=0,mailReadError=false,mailAccountsPanel=null;
let accountFormOpener=null;
const mailSettingError=message=>showResultToast(message,{error:true});
const {bind:bindMailOption,paint:paintMailOption,saving:mailOptionPending}=mailStartupPreference({
 current:()=>data,
 write:input=>api(route.syncOnOpen,input),
 refresh:()=>api(),
 invalidate:()=>{++loadRead;},
 report:mailSettingError
});
const accountDrawer=isMail?createDrawer('管理邮箱',()=>{
 wizard?.element.querySelectorAll('input[data-mail-secret]').forEach(n=>n.value='');
 if(wizard?.release)afterSurfaceExit(accountDrawer.dialog,wizard.release);
 mailEntrance?.cancel();mailResize?.cancel();mailStep=null;
 wizard=null;accountFormOpener=null;
},feedback,{unsavedCopyId:"P124",centered:true,contextTools:true,saveOnClose:false,preserveScroll:true,canClose:()=>!busy&&!mailOptionPending()&&!wizard?.waiting}):null;
if(accountDrawer){accountDrawer.dialog.id='mail-account-dialog';accountDrawer.dialog.classList.add('suite-dialog','mail-management-dialog');accountDrawer.footer.hidden=true;}
const automationDrawer=!isMail?createDrawer('任务配置',()=>{},feedback,{unsavedCopyId:panel=>panel?.dataset.noteObject==='new-automation'?'P145':'P125',centered:true,contextTools:true,saveOnClose:false,preserveScroll:true,canClose:()=>!busy}):null;
if(automationDrawer){automationDrawer.dialog.id='automation-edit-dialog';automationDrawer.dialog.classList.add('suite-dialog');}
const automationLogs=!isMail?createDrawer('运行记录',()=>{},feedback,{centered:true,saveOnClose:false,preserveScroll:true,canClose:()=>!busy}):null;if(automationLogs){automationLogs.dialog.id='automation-history-dialog';automationLogs.dialog.classList.add('suite-dialog');}
const mailWorkspace=isMail?createMailWorkspace({
 root,get:()=>({data,detail,selected,filter,page,busy,readError:mailReadError}),
 controls:{el,field:(...args)=>field(...args),localButton:(...args)=>localButton(...args)},types,date:value=>date(value),
 render:()=>render(),onSelect:id=>reader.open(id),
 onSource:value=>{if(mailSource!==value)pages.change(value,filter,1);},
 onFilter:value=>pages.change(mailSource,value,1),
 onPage:(value,search)=>pages.change(mailSource,filter,value,search),
 hasSyncPending:()=>syncPanel?.pending()??false,onReadBody:id=>void action(()=>api(route.mailBody,{id,confirmed:true}),true),onManage:()=>manageMailbox(),onAdd:()=>openConnection(),onPaste:()=>openPastedMail(),onSync:()=>syncMailbox(),run:(...args)=>action(...args),perform:(...args)=>perform(...args),initialReader:!!selected,
 readAssociation:id=>api(route.association+'?id='+encodeURIComponent(id)),
 onReload:()=>void load().then(()=>{feedback.textContent='';}).catch(e=>{feedback.textContent=e.message;})
}):null;

$('workbench-heading').textContent=isMail?'招聘邮箱':'自动化任务';document.title=(isMail?'招聘邮箱':'自动化任务')+' · RoleSlate 求职工作台';
const api=createWorkbenchRequest(()=>isMail?{page,filter,source:mailSource,q:mailWorkspace.query()}:null);
const date=v=>v?new Date(v).toLocaleString('zh-CN'):'未知';
const field=(parent,label,type='text',value='')=>{const l=el('label',label,parent),n=el(type==='select'?'select':type==='textarea'?'textarea':'input',undefined,l);n.setAttribute('aria-label',label);if(!['select','textarea'].includes(type))n.type=type;n.value=value;return n;};
const options=(n,rows,value)=>{n.replaceChildren(...rows.map(([v,label])=>new Option(label,v)));n.value=value??rows[0]?.[0];return n;};
const btn=(parent,label,run)=>{const n=el('button',label,parent);n.type='button';n.className='secondary';n.onclick=()=>void action(run,false,n);return n;};
const section=(parent,title)=>{const n=el('section',undefined,parent);n.className='workbench-section';if(title)el('h2',title,n);return n;};
async function action(fn,local=false,trigger,notice){
 if(busy)return;const restore=trigger===document.activeElement,key=trigger?.dataset.controlKey;if(trigger){trigger.disabled=true;trigger.setAttribute('aria-busy','true');}busy=true;mailWorkspace?.setBusy(true);let completed=false,syncStarted=false;
 const report=(text,error=false)=>{feedback.textContent='';if(notice)notice.textContent='';if(text&&text!=='正在处理…')showResultToast(text,{error});};
 report('正在处理…');
 try{
  const result=await fn();if(result===false){report('');return;}
  completed=true;syncStarted=!!result?.syncStarted;
  await load();
  if(result?.error)report(result.error,true);
  else if(result?.saved!==false&&!result?.cancelled&&!result?.canceled)report(result?.message??'');
 }
 catch(e){if(e.syncReported){feedback.textContent='';}else if(isMail&&completed&&syncStarted){feedback.textContent='';syncPanel.unavailable();schedulePoll();}else if(isMail&&completed){feedback.textContent='操作已完成，但邮箱暂时无法刷新。请重新读取。';mailWorkspace.refreshFailure();}else report(/^[a-z][a-z\d_]*$/i.test(e.message)?'操作未完成，请重新读取后重试。':e.message,true);}
 finally{busy=false;mailWorkspace?.setBusy(false);const current=key?root.querySelector('[data-control-key="'+CSS.escape(key)+'"]'):trigger;if(current?.isConnected){current.disabled=false;current.removeAttribute('aria-busy');if(restore&&document.activeElement===document.body&&!document.querySelector('dialog[open]'))current.focus({preventScroll:true});}}
}
const perform=createWorkbenchActions({
 isMail,detail:()=>detail,api,confirmAction,date,
 emit:name=>document.dispatchEvent(new Event(name)),
 feedback:withOperationFeedback
});
const stages={input:'正在检查邮箱信息…',dns:'正在查找邮箱服务器…',server:'正在连接邮箱服务器…',tls:'正在建立 TLS 安全连接…',greeting:'正在等待邮箱服务器欢迎消息…',authentication:'正在协商并验证邮箱授权…',readonly:'正在验证收件箱只读访问…',list:'正在读取邮件列表…',metadata:'正在读取邮件信息…',body:'正在读取邮件正文…',parsing:'正在整理邮件正文…',reading:'正在读取邮件…',saving:'正在保存…',stopping:'正在取消…'};
const localButton=(parent,label,fn)=>{const b=el('button',label,parent);b.type='button';b.onclick=fn;return b;};
function showFailure(parent,failure,fallback){
  const box=el('div',undefined,parent);box.className='mail-failure';box.setAttribute('role','alert');
  el('strong',failure?.message??fallback??'连接未完成，请重试。',box);
  if(failure?.nextAction)el('p',failure.nextAction,box);
  return box;
}
const syncPanel=isMail?createMailSyncPanel({stages,identity:(a,id)=>a?providerNames[a.provider]+' · '+a.email:'邮箱任务',stop:id=>api(route.stopMail,{accountId:id==='new'?null:id}),retry:id=>void action(()=>syncAccount(id)),refresh:async()=>{try{await load();}catch(e){syncPanel.unavailable();schedulePoll();throw e;}}}):null;
async function syncAccount(id){
 if(syncPanel.pending(id)){syncPanel.open(true);return false;}
 feedback.textContent='';accountDrawer?.close();const attempt=syncPanel.begin(id);
 try{await api(route.sync,{accountId:id,confirmed:true});syncPanel.accepted(id,attempt);}
 catch(error){syncPanel.rejected(id,error,attempt);error.syncReported=true;throw error;}
 finally{schedulePoll();}
 return {message:'',syncStarted:true};
}
function updateMailboxProgress(view=data){
 data.connections=view.connections??data.connections??[];data.syncs=view.syncs??data.syncs??[];
 syncPanel?.update(data);
 const operation=data.connections.find(f=>f.accountId===(wizard?.accountId??null));
 if(operation&&wizard?.progress)wizard.progress.textContent=stages[operation.stage]??'正在验证连接…';
 wizard?.refreshBusy?.();
}
function openConnection(account=null,reauthorize=false){
  accountFormOpener=document.activeElement;
  if(wizard?.waiting)return;feedback.textContent='';wizard={element:document.createElement('div'),waiting:false,accountId:account?.id??null};buildConnection(wizard,account,reauthorize);render(false);wizard.element.querySelector('select')?.focus();
}
function buildConnection(w,account,reauthorize){
  const box=w.element;box.className='mail-wizard';box.setAttribute('aria-label',account?'管理邮箱连接':'添加邮箱引导');
  box.dataset.connectionTitle=account?(reauthorize?'重新连接邮箱':'编辑邮箱连接'):'添加邮箱';
  const {form,email,code,show,result,connect,cancel,busyNote,stopCurrent,credentialState,payload,unmount}=
    mountMailConnection(box,account,reauthorize,data.secureStorage);
  w.release=()=>{unmount();w.release=null;};
  stopCurrent.onclick=async()=>{stopCurrent.disabled=true;try{await api(route.stopMail,{accountId:w.accountId});await load();}catch(e){feedback.textContent=e.message;}finally{stopCurrent.disabled=false;}};
  w.refreshBusy=()=>{const active=[...(data.syncs??[]),...(data.connections??[])].find(f=>f.accountId===w.accountId);connect.disabled=w.waiting||!!active||!data.secureStorage;busyNote.textContent=active&&!w.waiting?'此邮箱正在'+(active.kind==='sync'?'同步':active.kind==='body'?'读取正文':'测试连接')+'，请先停止当前任务。已填写内容会保留。':'';stopCurrent.hidden=!active||w.waiting;};
  cancel.onclick=async()=>{if(w.waiting){try{await api(route.stopMail,{accountId:w.accountId});}catch(e){feedback.textContent=e.message;}return;}code.value='';w.release?.();wizard=null;accountDrawer.release();manageMailbox();if(accountFormOpener?.isConnected)accountFormOpener.focus({preventScroll:true});};
  form.onsubmit=async event=>{
    event.preventDefault();if(w.waiting||!form.reportValidity())return;w.waiting=true;connect.disabled=true;cancel.textContent='取消本次测试';accountDrawer.footer.querySelector('button:not([data-form-primary])').textContent='取消本次测试';result.replaceChildren();const progress=el('p',stages.input,result);progress.setAttribute('role','status');w.progress=progress;
    const request=payload();
    let checking=false;const timer=setInterval(async()=>{if(checking)return;checking=true;try{const view=await api(route.connectionProgress);updateMailboxProgress(view);const f=view.connections?.find(f=>f.accountId===(account?.id??null));if(f)progress.textContent=stages[f.stage]??'正在验证连接…';}catch{}finally{checking=false;}},350);
    for(const input of form.querySelectorAll('input,select'))input.disabled=true;show.disabled=true;
    try{
      const connected=await api(route.connect,request);code.value='';w.release?.();box.replaceChildren();box.dataset.connectionTitle='邮箱已连接';
      const release=mountConnectedAccount(box,connected.accountId,email.value,{
        bind:bindMailOption,
        now(){if(mailOptionPending())return;wizard=null;void action(()=>syncAccount(connected.accountId));},
        later(){if(mailOptionPending())return;wizard=null;void load().then(()=>manageMailbox());}
      });
      accountDrawer.dialog.addEventListener('close',()=>afterSurfaceExit(accountDrawer.dialog,release),{once:true});
      await load();box.querySelector('[data-mail-on-open]')?.focus();
    }catch(error){result.replaceChildren();showFailure(result,error.failure,error.message);result.focus();try{const version=++loadRead,value=await api();if(version===loadRead){acceptWorkbenchView(value);render();}}catch{}}
    finally{clearInterval(timer);w.waiting=false;cancel.textContent='取消';accountDrawer.footer.querySelector('button:not([data-form-primary])').textContent='取消';for(const input of form.querySelectorAll('input,select'))input.disabled=false;show.disabled=false;credentialState();w.refreshBusy();}
  };
}
function openSyncSettings(account,trigger){
 return openLimitDialog(account,trigger,{
  createDrawer,autoSaveSetting,report:mailSettingError,
  save:input=>api(route.syncLimit,input)
 });
}
function openDisconnect(account){
 return openDisconnectDialog(account,{
  createDrawer,removeSurface,copy:dialogCopy,available:()=>!busy,
  closeAccounts:()=>accountDrawer.close(),
  remove:input=>api(route.removeAccount,input),
  run:(commit,button,notice)=>void action(commit,false,button,notice)
 });
}
let releaseAccounts;
function renderAccounts(){
 const s=section(root);s.classList.add('mail-accounts-layout');
 if(!data.accounts.length){emptyState(s,{title:'连接招聘邮箱',icon:'mail',primary:{label:'添加邮箱',onClick:()=>openConnection()}});}
 else releaseAccounts=mountMailAccounts(s,data,{
   date,labels:states,bind:bindMailOption,
   open:openConnection,settings:openSyncSettings,disconnect:openDisconnect,
   test:(id,button)=>void action(async()=>{
     await api(route.testAccount,{id});
     return {message:'连接测试完成。'};
   },false,button),
   sync:(id,button)=>void action(()=>syncAccount(id),false,button),
   progress(){accountDrawer.close();syncPanel.open(true);}
 });
 // The drawer restores its panel to its original DOM anchor on close.
 // A connection form is transient and must never have an anchor inside the account list.
 updateMailboxProgress();
}
function openPastedMail(){
 openPasteDialog({
   createDrawer,removeSurface,feedback,reload:load,
   submit:input=>api(route.paste,input),
   refreshFailure:()=>mailWorkspace.refreshFailure()
 });
}
const reader=createMailboxReader({
 root,feedback,workspace:mailWorkspace,hold:holdPanel,
 selected:()=>selected,detail:()=>detail,messages:()=>data.messages,
 currentSource:()=>mailSource===(data.mailPage?.source??''),
 changing:()=>!!pages?.changing,
 canMark:()=>!assistantVisit&&!tutorialPreview&&!document.documentElement.hasAttribute('data-roadmap-practice'),
 onSelect:()=>{assistantVisit=false;},
 show:(id,message,error)=>{selected=id;detail=message;mailReadError=error;},
 replace:message=>{detail=message;},
 rememberView:()=>{lastMailView=mailViewSignature();},
 read:id=>api(route.mail+'?id='+encodeURIComponent(id)),
 mark:mailId=>perform('read_mail',{mailId}),
 retry:(message,retry)=>showResultToast(message,{error:true,retry}),
 paged:()=>!!data.mailPage,
 refresh:()=>pages.readReceipt()
});
if(isMail)matchMedia('(max-width: 760px)').addEventListener('change',event=>{
 if(!event.matches&&!reader.opening)reader.markVisible(detail);
});
// A refresh can repaint the account list once per poll. Only animate an
// actual change of step, and cancel stale transitions on rapid reversals.
let mailStep,mailEntrance,mailResize;
function switchMailStep(step){
 const dialog=accountDrawer.dialog,content=accountDrawer.body;
 if(dialog.open&&mailStep===step)return;
 mailStep=step;
 const previous=dialog.open?dialog.getBoundingClientRect().height:0;
 mailEntrance?.cancel();mailResize?.cancel();
 if(!previous||reducedSurfaceMotion())return;
 const options={duration:170,easing:'cubic-bezier(.2,.65,.3,1)'};
 mailEntrance=content.animate([{opacity:.38,translate:'0 4px'},{opacity:1,translate:'0 0'}],options);
 const current=step;
 queueMicrotask(()=>{
  if(mailStep!==current||!dialog.open||reducedSurfaceMotion())return;
  const next=dialog.getBoundingClientRect().height;
  if(Math.abs(previous-next)>2)mailResize=dialog.animate([{height:previous+'px'},{height:next+'px'}],options);
 });
}
function manageMailbox(){
 if(!mailAccountsPanel)return;
 switchMailStep('accounts');
 accountDrawer.primaryObserver?.disconnect();
 accountDrawer.footer.querySelector('[data-form-primary]')?.remove();
 accountDrawer.footer.hidden=true;
 paintMailOption();
 accountDrawer.dialog.id='mail-account-dialog';
 accountDrawer.open(mailAccountsPanel,'管理邮箱');
}
function syncMailbox(){
 if(syncPanel.pending()||data.mailRunning.length){syncPanel.open(true);return;}
 const eligible=data.accounts.filter(a=>a.authorized&&a.active!==false&&!['untested','reauthorize','connection_failed','connecting','stopping'].includes(a.lastStatus));
 if(data.accounts.length===1&&eligible.length===1&&!data.mailRunning.length)void action(()=>syncAccount(eligible[0].id));else manageMailbox();
}
let lastMailView='';
function mailViewSignature(){
 const {connections,syncs,mailRunning,...view}=data;
 return JSON.stringify([view,Boolean(mailRunning.length),detail,mailReadError,selected,page,filter]);
}
function renderMail(keepReading=false){
 lastMailView=mailViewSignature();
 renderAccounts();mailAccountsPanel=root.lastElementChild;mailAccountsPanel.hidden=true;mailAccountsPanel.classList.add('mail-account-panel');
  mailWorkspace.render(keepReading,inboxViews);updateMailboxProgress();paintMailOption();
}
const zoneNames={'Asia/Shanghai':'北京时间','Asia/Tokyo':'东京时间','Asia/Singapore':'新加坡时间','Asia/Hong_Kong':'香港时间','Asia/Taipei':'台北时间','America/New_York':'纽约时间','America/Los_Angeles':'洛杉矶时间','Europe/London':'伦敦时间','Europe/Paris':'巴黎时间',UTC:'协调世界时'};
const zoneLabels=new Map();
const zoneLabel=z=>{if(!zoneLabels.has(z))zoneLabels.set(z,(zoneNames[z]??new Intl.DateTimeFormat('zh-CN',{timeZone:z,timeZoneName:'long'}).formatToParts(new Date()).find(p=>p.type==='timeZoneName')?.value??z)+'（'+z+'）');return zoneLabels.get(z);};
const modelAPI=async input=>{try{return await requestJson('/api/profile/ai-models',{method:input===undefined?'GET':'POST',headers:{'x-profile-key':localStorage.getItem('career-profile-local-key')??'',...(input===undefined?{}:{'content-type':'application/json'})},...(input===undefined?{}:{body:JSON.stringify(input)})});}catch(e){throw Error(aiError(e));}};

function automationForm(parent,task){
 const account=options(field(document.createElement('div'),'同步邮箱','select'),[['','请选择邮箱'],...data.accounts.filter(a=>a.active).map(a=>[a.id,a.email])],task?.accountId??'');
 const {form:f,title,type,aiModel,enabled,paintAI,schedule,readConditions,requiresAccount}=mountTaskEditor(parent,{
  task,account,labels:types,zones:Object.keys(zoneNames),zoneLabel,
  copySearch:(copy,daysField,limitField)=>void action(async()=>{
   const gear=await gearPreferences(localStorage.getItem('career-profile-local-key')??'').read();
    if(!copy.isConnected)return;
    daysField.value=gear.searchFiltersEnabled!==false&&gear.searchDaysEnabled?gear.searchDays??'':'';
    const maximum=Number(gear.searchLimit??10);
    if(Number.isSafeInteger(maximum)&&maximum>0&&maximum<=500000)limitField.value=String(maximum);
    f.dispatchEvent(new Event('input',{bubbles:true}));
    return {message:maximum?'已复制手动搜索设置':'已复制日期，保留当前任务的入库上限'};
   },true),
  copyMail(limitField){
   const configured=data.accounts.find(a=>a.id===account.value)?.manualSyncLimit;
   if(!account.value)return;
   limitField.value=String(configured??200);
   limitField.dispatchEvent(new Event('input',{bubbles:true}));
  }
 });
 void modelAPI().then(s=>{if(!f.isConnected)return;const selected=s.models.find(m=>m.id===s.defaultId),rows=[['','本地汇总（不调用 AI）']];if(selected)rows.push([selected.id,'AI 汇总：'+selected.name]);if(task?.aiModelId&&!selected)rows.push([task.aiModelId,'AI 汇总：请选择模型']);options(aiModel,rows,task?.aiModelId?(selected?.id??task.aiModelId):'');const link=el('a','管理主 AI 配置',aiModel.closest('label'));link.href='/api-config';link.className='workbench-text-link';paintAI();}).catch(()=>{if(f.isConnected)el('p','主 AI 配置暂时无法读取，可使用本地汇总。',aiModel.closest('label')).role='status';});
 f.onsubmit=event=>{event.preventDefault();void action(async()=>{let currentModelId;if(type.value==='summarize_jobs'&&aiModel.value){const s=await modelAPI();if(!s.models.some(m=>m.id===s.defaultId))throw Error('请先在 AI 配置选择当前模型。');currentModelId=s.defaultId;}const result=await perform('save_automation',{...(task?{id:task.id}:{}),title:title.value,type:type.value,...(currentModelId?{aiModelId:currentModelId}:{}),...schedule(),conditions:readConditions(),enabled:enabled.checked,...(requiresAccount()?{accountId:account.value}:{})},task?.targetVersion);if(result?.saved===true&&!result.error)automationDrawer.close();return result;});};
}

function openAutomation(task){const panel=document.createElement('section');panel.dataset.noteObject=task?.id??'new-automation';automationForm(panel,task);automationDrawer.open(panel,task?'编辑任务':'新建任务');drawerFormAction(automationDrawer,panel.querySelector('form'),panel.querySelector('button[type=submit]'));automationDrawer.footer.querySelector('[data-form-primary]').classList.add('primary');}
const automationWorkspace=!isMail?createAutomationWorkspace({root,automationLogs,controls:{el,localButton,btn,options,field,emptyState,mutate:(button,run)=>void action(run,false,button)},actions:{
 history:params=>api(route.history+'?'+params),error:text=>{feedback.textContent=text;},
 create:()=>openAutomation(),edit:task=>openAutomation(task),toggle:task=>perform('toggle_automation',{id:task.id,enabled:!task.enabled},task.targetVersion),remove:task=>perform('delete_automation',{id:task.id},task.targetVersion),
 run:task=>runAutomation(task),stop:runId=>api(route.stop,{runId}),result:run=>openAutomationHistory(run),configureAI:()=>openAISettings(),
 clean:async (count,revision)=>{if(!await confirmAction('删除全部 '+count+' 条已错过记录？任务计划与其他状态记录保留。',{copyId:"P082",copyValues:{context:[['本次清理',count+' 条已错过记录']]},title:'清理已错过记录',confirmLabel:'确认删除 '+count+' 条'}))return false;return perform('delete_missed_runs',{count,revision});}
}}):null;
async function runAutomation(task){
 await api(route.run,{id:task.id,confirmed:true,localOnly:!task.aiModelId,confirmedRevision:task.revision,...(task.aiModelId?{confirmedDestination:task.runDestination}:{})});return {message:'任务已启动。'};
}
function automationRunDetails(container,run){
 mountRunDetails(container,run,{
  display:{summary:automationResultSummary,count:automationCount,date,mailLabels:types},
  dialog:automationLogs.dialog,afterSurfaceExit,pagerAtListEnd,taskNames,
  readPage:(id,page)=>api(route.summaryPage+'?'+new URLSearchParams({run:id,page})),
  header:automationLogs.header,footer:automationLogs.footer,labels:states,
  task:data.automations.find(t=>t.id===run.taskId),
  running:data.running,runningIds:data.runningIds,
  retry:(button,task)=>void action(()=>runAutomation(task),false,button),
  edit:task=>{automationLogs.close();openAutomation(task);},
  remove:button=>void action(async()=>{
   if(!await confirmAction('',{copyId:'P084',danger:true,parent:automationLogs.dialog}))return false;
   const result=await perform('delete_run',{id:run.id});
   automationLogs.close();
   return result;
  },false,button)
 });
}
function openAutomationHistory(run){
 if(!run)return automationWorkspace.showHistory();
 const panel=document.createElement('section');panel.className='automation-run-history';automationRunDetails(panel,run);setNotificationView(panel,'automation:'+run.id);
 automationLogs.open(panel,run.title+'的运行明细');
}
function renderAutomations(){
 automationWorkspace.render(data);
}


function render(refreshContent=true,priorView){
 const reopenAccounts=accountDrawer?.dialog.open&&accountDrawer.dialog.id==='mail-account-dialog'&&!wizard;
 if(isMail&&refreshContent){
  // A paging button loses focus when its old layout becomes inert.
  // Restore it to the list unless the user already focused another control.
  const view=priorView&&document.activeElement===document.body?priorView:mailWorkspace.capture();
  accountDrawer.release();releaseAccounts?.();releaseAccounts=null;root.replaceChildren();renderMail(refreshContent==='receipt');mailWorkspace.restore(view);
 }else if(!isMail){renderAutomations();}
 if(wizard){
  switchMailStep(wizard.element.dataset.connectionTitle??'connect');
  accountDrawer.dialog.id='mail-connection-dialog';
  accountDrawer.footer.hidden=false;
  accountDrawer.open(wizard.element,wizard.element.dataset.connectionTitle??'邮箱连接');
  paintMailOption();
  const form=wizard.element.querySelector('form'),submit=form?.querySelector('button[type=submit]');
  const cancel=accountDrawer.footer.querySelector('button:not([data-form-primary])');cancel.hidden=!form;
  if(submit){drawerFormAction(accountDrawer,form,submit);accountDrawer.footer.querySelector('[data-form-primary]').classList.add('primary');const bodyCancel=submit.closest('.workbench-actions').querySelector('button[type=button]');cancel.onclick=()=>bodyCancel.click();cancel.textContent=wizard.waiting?'取消本次测试':'取消';submit.closest('.workbench-actions').hidden=true;}
  else{accountDrawer.footer.hidden=true;accountDrawer.primaryObserver?.disconnect();accountDrawer.footer.querySelector('[data-form-primary]')?.remove();}
 }else if(reopenAccounts){manageMailbox();}else if(accountDrawer?.dialog.open){accountDrawer.close();}
}
const pages=isMail?createMailboxPages({
 root,feedback,reader,workspace:mailWorkspace,holdPanel,panelPlaceholder,revealPanelContent,
 data:()=>data,receive:value=>{data=value;},selected:()=>selected,
 position:()=>({source:mailSource,filter,page}),
 move:position=>{({source:mailSource,filter,page}=position);},
 clearSelection:()=>{selected=null;detail=null;mailReadError=false;},
 request:()=>api(),begin:()=>++loadRead,current:()=>loadRead,
 render,remember:state=>writeViewState('mailbox',state),
 refreshSignature:()=>{lastMailView=mailViewSignature();}
}):null;
function acceptWorkbenchView(value){
 if(isMail)pages.accept(value);
 else data=value;
}
if(!isMail)document.addEventListener('ai-configuration-changed',()=>{
 if(root.isConnected&&!busy)void load().catch(error=>{feedback.textContent=error.message;});
});
const {load,schedulePoll}=createWorkbenchRefresh({
 isMail,root,feedback,reader,pages,workspace:mailWorkspace,syncPanel,accountDrawer,automationDrawer,automationLogs,
 automationWorkspace,manageMailbox,render,request:api,accept:acceptWorkbenchView,updateMailboxProgress,
 preview:()=>tutorialPreview,inventory:name=>updateTourInventory(name,undefined),
 begin:()=>++loadRead,current:()=>loadRead,data:()=>data,
 views:()=>import('./appearance-page.mjs'),setViews:value=>{inboxViews=value;},
 validateReturnedMail,resumedSource:resumedMail.source??'',source:()=>mailSource,
 assistant:()=>assistantVisit,selected:()=>selected,select:id=>{selected=id;},
 detail:()=>detail,setDetail:message=>{detail=message;},readError:value=>{mailReadError=value;},
 wizard:()=>wizard,mailOptionPending,accountPanel:()=>mailAccountsPanel,
 viewChanged:()=>mailViewSignature()!==lastMailView
});
void load().catch(e=>{feedback.textContent=e.message;const box=emptyState(root,{title:isMail?'招聘邮箱暂时无法读取':'任务暂时无法读取',description:'当前数据尚未确认，可以重新读取。已有记录不会更改。',icon:isMail?'mail':'task',primary:{label:'重新读取',onClick:async()=>{const retry=box.querySelector('button');retry.disabled=true;try{await load();feedback.textContent='';}catch(error){feedback.textContent=error.message;retry.disabled=false;}}}});box.dataset.state='error';box.setAttribute('role','alert');}).finally(()=>settlePageRead(['/mailbox','/automations']));
