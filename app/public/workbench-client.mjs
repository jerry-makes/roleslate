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
import {removeSurface,reducedSurfaceMotion} from './surface-motion.mjs';
import {openAISettings} from './ai-settings-surface.mjs';
import {createMailSyncPanel} from './mail-sync-panel.mjs';
import {createMailWorkspace} from './mail-workspace.mjs';
import {taskNames,nextSchedule,systemTimeZone,effectiveZone} from './automation-schedule.mjs';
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
let data,busy=false,polling=false,wizard=null,selected=new URLSearchParams(location.search).get('mail'),filter=isMail&&(!selected||returningToPage())&&['all','relevant','unread','read','ignored','actions'].includes(savedMailView.filter)?savedMailView.filter:'all',page=isMail&&(!selected||returningToPage())&&Number.isSafeInteger(savedMailView.page)&&savedMailView.page>0?savedMailView.page:1,detail=null;
let mailSource=resumedMail.source??'',validateReturnedMail=isMail&&returningToPage();
let assistantVisit=isMail&&new URLSearchParams(location.search).get('from')==='assistant';
let openingMail=0,mailRead=0,loadRead=0,mailReadError=false,mailAccountsPanel=null;
let accountFormOpener=null,mailOptionSaving=null;
function paintMailOption(){
 for(const action of document.querySelectorAll('.mail-connection-success button'))action.disabled=!!mailOptionSaving;
 for(const field of document.querySelectorAll('[data-mail-on-open]')){
  const id=field.dataset.mailOnOpen;
  const value=mailOptionSaving?.id===id?mailOptionSaving.enabled:data.mailOnOpenIds?.includes(id);
  field.disabled=!!mailOptionSaving||value==null;
  field.checked=value===true;
  field.indeterminate=value==null;
  field.closest('label').title=value==null?'设置读取失败，请重新打开邮箱页面':'';
 }
}
function addMailOption(parent,accountId){
 const label=el('label',undefined,parent);label.className='mail-on-open';label.dataset.transientControl='';
 const box=el('input',undefined,label);box.type='checkbox';box.dataset.mailOnOpen=accountId;
 el('span','每次打开工作台时自动同步此邮箱',label);
 box.checked=data.mailOnOpenIds?.includes(accountId)===true;
 box.disabled=!!mailOptionSaving||data.mailOnOpenIds==null;
 box.indeterminate=data.mailOnOpenIds==null;
 box.onchange=async()=>{
  if(mailOptionSaving||data.mailOnOpenIds==null){paintMailOption();return;}
  const enabled=box.checked;
  mailOptionSaving={id:accountId,enabled};paintMailOption();
  try{
   const saved=await api('/account/sync-on-open',{accountId,enabled,confirmed:true});
   if(saved.accountId!==accountId||saved.enabled!==enabled)throw Object.assign(Error(),{uncertain:true});
   ++loadRead;
   const ids=new Set(data.mailOnOpenIds);
   if(enabled)ids.add(accountId);else ids.delete(accountId);
   data.mailOnOpenIds=[...ids];
  }catch(error){
   if(error.uncertain){
    ++loadRead;data.mailOnOpenIds=await api().then(v=>v.mailOnOpenIds).catch(()=>null);
   }
   showResultToast(error.uncertain?'暂未确认启动同步设置，请重新核对。':'启动同步设置未保存，请重试。',{error:true});
  }finally{
   mailOptionSaving=null;paintMailOption();
   if(box.isConnected&&box.closest('dialog[open]')&&document.activeElement===document.body)box.focus({preventScroll:true});
  }
 };
}
const accountDrawer=isMail?createDrawer('管理邮箱',()=>{
 wizard?.element.querySelectorAll('input[data-mail-secret]').forEach(n=>n.value='');
 mailEntrance?.cancel();mailResize?.cancel();mailStep=null;
 wizard=null;accountFormOpener=null;
},feedback,{unsavedCopyId:"P124",centered:true,contextTools:true,saveOnClose:false,preserveScroll:true,canClose:()=>!busy&&!mailOptionSaving&&!wizard?.waiting}):null;
if(accountDrawer){accountDrawer.dialog.id='mail-account-dialog';accountDrawer.dialog.classList.add('suite-dialog','mail-management-dialog');accountDrawer.footer.hidden=true;}
const automationDrawer=!isMail?createDrawer('任务配置',()=>{},feedback,{unsavedCopyId:panel=>panel?.dataset.noteObject==='new-automation'?'P145':'P125',centered:true,contextTools:true,saveOnClose:false,preserveScroll:true,canClose:()=>!busy}):null;
if(automationDrawer){automationDrawer.dialog.id='automation-edit-dialog';automationDrawer.dialog.classList.add('suite-dialog');}
const automationLogs=!isMail?createDrawer('运行记录',()=>{},feedback,{centered:true,saveOnClose:false,preserveScroll:true,canClose:()=>!busy}):null;if(automationLogs){automationLogs.dialog.id='automation-history-dialog';automationLogs.dialog.classList.add('suite-dialog');}
const mailWorkspace=isMail?createMailWorkspace({
 root,get:()=>({data,detail,selected,filter,page,busy,readError:mailReadError}),
 controls:{el,field:(...args)=>field(...args),options:(...args)=>options(...args),localButton:(...args)=>localButton(...args)},types,date:value=>date(value),
 render:()=>render(),onSelect:id=>openMail(id),
 onSource:value=>{if(mailSource!==value)changeMailPage(value,filter,1);},
 onFilter:value=>changeMailPage(mailSource,value,1),
 onPage:(value,search)=>changeMailPage(mailSource,filter,value,search),
 hasSyncPending:()=>syncPanel?.pending()??false,onReadBody:id=>void action(()=>api('/mail/body',{id,confirmed:true}),true),onManage:()=>manageMailbox(),onAdd:()=>openConnection(),onPaste:()=>openPastedMail(),onSync:()=>syncMailbox(),run:(...args)=>action(...args),perform:(...args)=>perform(...args),initialReader:!!selected,
 readAssociation:id=>api('/mail/association?id='+encodeURIComponent(id)),
 onReload:()=>void load().then(()=>{feedback.textContent='';}).catch(e=>{feedback.textContent=e.message;})
}):null;

$('workbench-heading').textContent=isMail?'招聘邮箱':'自动化任务';document.title=(isMail?'招聘邮箱':'自动化任务')+' · RoleSlate 求职工作台';
const api=async(path='',body)=>{let r,d;if(!path)path=isMail?'?'+new URLSearchParams({page,filter,source:mailSource,q:mailWorkspace.query()}):'?page=1&screen=tasks';try{r=await fetch('/api/profile/workbench'+path,{method:body===undefined?'GET':'POST',signal:AbortSignal.timeout(['/account/connect','/account/test','/mail/body'].includes(path)?40000:15000),headers:{'x-profile-key':localStorage.getItem('career-profile-local-key')??'',...(body===undefined?{}:{'content-type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});d=await r.json();}catch{throw Object.assign(Error('暂未收到服务响应，操作结果尚未确认。请检查当前状态，不要重复提交。'),{uncertain:true});}if(!r.ok)throw Object.assign(Error(d.error??'操作未完成，请重试。'),{failure:d.failure});return d;};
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
let mailMutations=Promise.resolve();
function perform(action,args,targetVersion){
 if(!isMail)return performAction(action,args,targetVersion);
 if(action!=='read_mail'&&detail?.id===args.mailId)targetVersion??=detail.targetVersion;
 const result=mailMutations.then(()=>performAction(action,args,targetVersion));
 mailMutations=result.catch(()=>{});
 return result;
}
async function performAction(action,args,targetVersion){const proposal=await api('/preview',{action,args,targetVersion});if(proposal.scheduleConfirmation&&!await confirmAction('将按计划通过 '+proposal.preview.汇总模型+' 汇总岗位。发送岗位编号、标题、公司和城市，可能产生费用。',{title:'启用这项计划？',confirmLabel:'启用计划',danger:false}))return false;if(action==='mail_todo'&&args.stageId&&args.timePurpose==='start'&&proposal.preview.原时间!=='未设置'&&proposal.preview.原时间!==proposal.preview.新时间&&!await confirmAction('将'+proposal.preview.轮次+'由 '+date(proposal.preview.原时间)+' 改为 '+date(proposal.preview.新时间)+'。岗位进度和日程将一起更新。',{copyId:"P079",copyValues:{context:[['轮次',proposal.preview.轮次],['原时间',date(proposal.preview.原时间)],['新时间',date(proposal.preview.新时间)]]},title:'更新本轮时间？',confirmLabel:'更新本轮时间',danger:false}))return false;if(action==='delete_automation'&&!await confirmAction('将删除此任务及其执行计划，无法恢复。已有邮件、岗位和日程不会删除。',{copyId:"P080",title:'删除自动化任务？',confirmLabel:'确认删除任务'}))return false;const result=await api('/action',{action,args,expectedRevision:proposal.revision,confirmed:true,scheduleConfirmation:proposal.scheduleConfirmation});document.dispatchEvent(new Event('career-data-changed'));if(['correct_mail','handle_mail','mail_todo','ignore_mail'].includes(action))document.dispatchEvent(new Event('mail-events-updated'));return withOperationFeedback(action,args,result);}
const providerNames={gmail:'Gmail',qq:'QQ 邮箱','163':'网易 163 邮箱','126':'网易 126 邮箱',custom:'其他邮箱'};
const stages={input:'正在检查邮箱信息…',dns:'正在查找邮箱服务器…',server:'正在连接邮箱服务器…',tls:'正在建立 TLS 安全连接…',greeting:'正在等待邮箱服务器欢迎消息…',authentication:'正在协商并验证邮箱授权…',readonly:'正在验证收件箱只读访问…',list:'正在读取邮件列表…',metadata:'正在读取邮件信息…',body:'正在读取邮件正文…',parsing:'正在整理邮件正文…',reading:'正在读取邮件…',saving:'正在保存…',stopping:'正在取消…'};
const localButton=(parent,label,fn)=>{const b=el('button',label,parent);b.type='button';b.onclick=fn;return b;};
function showFailure(parent,failure,fallback){
  const box=el('div',undefined,parent);box.className='mail-failure';box.setAttribute('role','alert');
  el('strong',failure?.message??fallback??'连接未完成，请重试。',box);
  if(failure?.nextAction)el('p',failure.nextAction,box);
  return box;
}
const syncPanel=isMail?createMailSyncPanel({stages,identity:(a,id)=>a?providerNames[a.provider]+' · '+a.email:'邮箱任务',stop:id=>api('/mail-stop',{accountId:id==='new'?null:id}),retry:id=>void action(()=>syncAccount(id)),refresh:async()=>{try{await load();}catch(e){syncPanel.unavailable();schedulePoll();throw e;}}}):null;
async function syncAccount(id){
 if(syncPanel.pending(id)){syncPanel.open(true);return false;}
 feedback.textContent='';accountDrawer?.close();const attempt=syncPanel.begin(id);
 try{await api('/sync',{accountId:id,confirmed:true});syncPanel.accepted(id,attempt);}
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
  const form=el('form',undefined,box);form.className='mail-connect-form';
  const provider=options(field(form,'邮箱服务商','select'),Object.entries(providerNames),account?.provider??'qq');
  const tutorial=el('details',undefined,form);tutorial.open=false;tutorial.className='mail-tutorial';el('summary','获取授权码教程',tutorial);const guidance=el('div',undefined,tutorial);guidance.className='mail-help';
  const email=field(form,'邮箱地址','email',account?.email??'');email.required=true;email.autocomplete='username';form.insertBefore(email.closest('label'),tutorial);
  const advanced=el('details',undefined,form);advanced.className='mail-custom-server';advanced.open=true;el('summary','服务器设置',advanced);
  const host=field(advanced,'IMAP 服务器','text',account?.host??'');const port=field(advanced,'加密端口','number','993');port.readOnly=true;
  el('p','TLS 安全连接。仅支持 993 端口及授权码 / 应用密码，暂不支持仅 OAuth 登录的邮箱。',advanced).className='workbench-muted';
  const reuse=account?field(form,'沿用已安全保存的授权码','checkbox'):null;if(reuse){reuse.checked=account.authorized&&!reauthorize;reuse.closest('label').className='mail-reuse-credential';reuse.closest('label').prepend(reuse);}
  const code=field(form,'邮箱授权码','password');code.dataset.mailSecret='';code.autocomplete='new-password';code.maxLength=4096;
  const show=localButton(form,'显示授权码',()=>{code.type=code.type==='password'?'text':'password';show.textContent=code.type==='password'?'显示授权码':'隐藏授权码';});show.className='secondary mail-code-toggle';code.closest('label').classList.add('mail-code-field');const codeControls=el('div',undefined,code.closest('label'));codeControls.className='mail-code-controls';codeControls.append(code,show);
  let overridden=!!account;
  function update(){
    guidance.replaceChildren();const p=provider.value;advanced.hidden=p!=='custom';host.required=p==='custom';
    if(p!=='gmail')el('p','先在邮箱官网开启第三方客户端服务并取得授权码；本软件无法代为开启。',guidance);
    if(p==='163'||p==='126')el('p','登录网页版邮箱 → 设置 → POP/SMTP/IMAP → 开启 IMAP，按官网要求验证并生成客户端授权码。',guidance);
    else if(p==='gmail'){el('p','在 Google 账号中开启两步验证，再为本应用生成应用密码。填写完整 Gmail 地址和应用密码。',guidance);el('p','若账号没有应用密码入口，可能受到组织或账号安全策略限制，当前无法连接；请勿填写 Google 登录密码。',guidance);}
    else if(p==='qq')el('p','登录 QQ 邮箱 → 右上角头像 → 设置 → 账号与安全 → 安全设置 → 开启服务 → 生成授权码。',guidance);
    else el('p','向邮箱服务商确认 IMAP 地址及应用密码。若只能使用 OAuth 登录，当前无法连接。',guidance);
    el('p','如需手机或安全验证，请在邮箱官网完成。',guidance).className='workbench-muted';
    const links=el('div',undefined,guidance);links.className='workbench-actions';
    const home={gmail:'https://mail.google.com/',qq:'https://mail.qq.com/','163':'https://mail.163.com/','126':'https://mail.126.com/'}[p];
    if(home){const a=el('a','打开邮箱官网',links);a.className='ui-action-link secondary';a.href=home;a.target='_blank';a.rel='noopener noreferrer';const help=el('a',p==='gmail'?'Google 应用密码帮助':p==='qq'?'QQ 官方帮助（查找授权码）':'查看官方设置教程',links);help.className='ui-action-link secondary';help.href=p==='gmail'?'https://support.google.com/mail/answer/185833?hl=zh-Hans':p==='qq'?'https://help.mail.qq.com/detail/106/985':'https://help.mail.126.com/faqDetail.do?code=d7a5dc8471cd0c0e8b4b8f4f8e49998b374173cfe9171305fa1ce630d7f67ac286624f309a1a7089';help.target='_blank';help.rel='noopener noreferrer';}
    credentialState();
  }
  function credentialState(){const identitySame=account&&email.value.trim().toLowerCase()===account.email.toLowerCase()&&provider.value===account.provider&&(provider.value!=='custom'||host.value.trim().toLowerCase()===account.host);if(reuse){reuse.disabled=!identitySame||!account.authorized;if(reuse.disabled)reuse.checked=false;}const existing=!!reuse?.checked;code.disabled=existing;code.required=!existing;show.disabled=existing;}
  provider.onchange=()=>{overridden=true;update();};email.oninput=()=>{if(!overridden){const domain=email.value.trim().split('@')[1]?.toLowerCase(),p=({'qq.com':'qq','foxmail.com':'qq','163.com':'163','126.com':'126','gmail.com':'gmail','googlemail.com':'gmail'})[domain];if(p&&p!==provider.value){provider.value=p;update();}}credentialState();};host.oninput=credentialState;if(reuse)reuse.onchange=credentialState;update();
  const result=el('div',undefined,form);result.tabIndex=-1;result.setAttribute('aria-live','polite');
  result.className='mail-connection-result';if(!data.secureStorage)el('p','请使用正常桌面应用连接邮箱；本机安全存储不可用，不能保存授权码。',result);
  const actions=el('div',undefined,form);actions.className='workbench-actions';const connect=el('button','测试并连接',actions);connect.type='submit';connect.className='primary';connect.disabled=!data.secureStorage;
  const busyNote=el('p','',form);busyNote.className='workbench-muted';busyNote.setAttribute('role','status');
  const stopCurrent=localButton(form,'停止当前任务',async()=>{stopCurrent.disabled=true;try{await api('/mail-stop',{accountId:w.accountId});await load();}catch(e){feedback.textContent=e.message;}finally{stopCurrent.disabled=false;}});stopCurrent.className='secondary';stopCurrent.hidden=true;
  w.refreshBusy=()=>{const active=[...(data.syncs??[]),...(data.connections??[])].find(f=>f.accountId===w.accountId);connect.disabled=w.waiting||!!active||!data.secureStorage;busyNote.textContent=active&&!w.waiting?'此邮箱正在'+(active.kind==='sync'?'同步':active.kind==='body'?'读取正文':'测试连接')+'，请先停止当前任务。已填写内容会保留。':'';stopCurrent.hidden=!active||w.waiting;};
  const cancel=localButton(actions,'取消',async()=>{if(w.waiting){try{await api('/mail-stop',{accountId:w.accountId});}catch(e){feedback.textContent=e.message;}return;}code.value='';wizard=null;accountDrawer.release();manageMailbox();if(accountFormOpener?.isConnected)accountFormOpener.focus({preventScroll:true});});cancel.className='secondary';
  form.onsubmit=async event=>{
    event.preventDefault();if(w.waiting||!form.reportValidity())return;w.waiting=true;connect.disabled=true;cancel.textContent='取消本次测试';accountDrawer.footer.querySelector('button:not([data-form-primary])').textContent='取消本次测试';result.replaceChildren();const progress=el('p',stages.input,result);progress.setAttribute('role','status');w.progress=progress;
    const payload={...(account?{id:account.id}:{}),provider:provider.value,email:email.value.trim(),...(provider.value==='custom'?{host:host.value.trim()}:{}),port:993,...(!reuse?.checked?{authorizationCode:provider.value==='gmail'?code.value.replace(/\s/g,''):code.value}:{})};
    let checking=false;const timer=setInterval(async()=>{if(checking)return;checking=true;try{const view=await api('/connection-progress');updateMailboxProgress(view);const f=view.connections?.find(f=>f.accountId===(account?.id??null));if(f)progress.textContent=stages[f.stage]??'正在验证连接…';}catch{}finally{checking=false;}},350);
    for(const input of form.querySelectorAll('input,select'))input.disabled=true;show.disabled=true;
    try{
      const connected=await api('/account/connect',payload);code.value='';box.replaceChildren();box.dataset.connectionTitle='邮箱已连接';el('h3','已连接 '+email.value,box);el('p','首次读取收件箱最近 30 天，默认最多 200 封；仅读取，不发送、不删除、不改变已读状态。',box).className='workbench-muted';
      addMailOption(box,connected.accountId);
      const row=el('div',undefined,box);row.className='workbench-actions mail-connection-success';localButton(row,'开始同步邮件',()=>{if(mailOptionSaving)return;wizard=null;void action(()=>syncAccount(connected.accountId));});localButton(row,'稍后同步',()=>{if(mailOptionSaving)return;wizard=null;void load().then(()=>manageMailbox());}).className='secondary';
      await load();box.querySelector('[data-mail-on-open]')?.focus();
    }catch(error){result.replaceChildren();showFailure(result,error.failure,error.message);result.focus();try{const version=++loadRead,value=await api();if(version===loadRead){acceptWorkbenchView(value);render();}}catch{}}
    finally{clearInterval(timer);w.waiting=false;cancel.textContent='取消';accountDrawer.footer.querySelector('button:not([data-form-primary])').textContent='取消';for(const input of form.querySelectorAll('input,select'))input.disabled=false;show.disabled=false;credentialState();w.refreshBusy();}
  };
}
function openSyncSettings(account,trigger){
 const drawer=createDrawer('同步设置',()=>{},null,{centered:true,saveOnClose:false,isDirty:()=>false,beforeClose:async()=>{try{await save.commit();return true;}catch{return false;}},restoreFocus:()=>trigger});
 drawer.dialog.classList.add('suite-dialog','mail-sync-settings');
 drawer.dialog.addEventListener('close',()=>void drawer.destroy(),{once:true});
 const form=document.createElement('form');
 const input=field(form,'单次同步上限','number',account.manualSyncLimit??'');
 input.min='1';input.max=String(Number.MAX_SAFE_INTEGER);input.step='1';input.placeholder='默认 200 封';
 const save=autoSaveSetting(()=>input.validity.valid?(input.value===''?null:input.valueAsNumber):undefined,
  async limit=>{
   await api('/account/sync-limit',{id:account.id,limit,confirmed:true});
   if(limit===null)delete account.manualSyncLimit;else account.manualSyncLimit=limit;
  },()=>showResultToast('同步设置未保存，请重试。',{error:true}));
 save.reset(account.manualSyncLimit??null);
 input.onchange=()=>void save.commit();
 form.onsubmit=event=>{event.preventDefault();if(form.reportValidity())drawer.footer.querySelector('button').click();};
 drawer.dialog.addEventListener('close',()=>void save.commit(),{once:true});
 drawer.open(form);drawer.footer.querySelector('button').textContent='关闭';input.focus({preventScroll:true});
}
function openDisconnect(account){
 const panel=document.createElement('section');panel.className='mail-disconnect-panel';el('strong',providerNames[account.provider]+' · '+account.email,panel);
 const scopeCopy=el('p',dialogCopy('P130').message,panel);scopeCopy.style.whiteSpace='pre-line';
 const clear=field(panel,'同时删除此邮箱的本地邮件缓存','checkbox');clear.closest('label').className='mail-cache-option';clear.closest('label').prepend(clear);
 const notice=el('p','',panel);notice.role='status';notice.className='mail-form-feedback';
 const drawer=createDrawer('断开邮箱连接',()=>removeSurface(drawer.dialog),null,{centered:true,saveOnClose:false,isDirty:()=>false,canClose:()=>!busy});drawer.dialog.id='mail-disconnect-dialog';drawer.dialog.classList.add('suite-dialog','mail-action-dialog','confirmation-surface');
 accountDrawer.close();drawer.open(panel);drawer.footer.querySelector('button').textContent='取消';
 const submit=localButton(drawer.footer,'断开连接',()=>void action(async()=>{await api('/account/remove',{id:account.id,removeCache:clear.checked,confirmed:true});drawer.close();removeSurface(drawer.dialog);return {message:'已断开邮箱连接。'};},false,submit,notice));submit.className='danger';const paintScope=()=>{const copy=dialogCopy(clear.checked?'P131':'P130');scopeCopy.textContent=copy.message;drawer.header.querySelector('h2').textContent=copy.title;drawer.footer.querySelector('button').textContent=copy.buttons[0];submit.textContent=copy.buttons.at(-1);};clear.addEventListener('change',paintScope);paintScope();
}
function renderAccounts(){
 const s=section(root);s.classList.add('mail-accounts-layout');
 if(!data.accounts.length){emptyState(s,{title:'连接招聘邮箱',icon:'mail',primary:{label:'添加邮箱',onClick:()=>openConnection()}});}
 else{
  const tools=el('div',undefined,s);tools.className='mail-accounts-toolbar';el('strong',data.accounts.length+' 个邮箱',tools);localButton(tools,'添加邮箱',()=>openConnection()).className='secondary';
 }

 for(const a of data.accounts){
  const row=el('article',undefined,s);row.className='mail-account';row.dataset.accountId=a.id;
  const heading=el('header',undefined,row);heading.className='mail-account-heading';const mark=el('span','',heading);mark.className='mail-account-mark';mark.setAttribute('aria-hidden','true');mark.textContent=a.provider==='custom'?'@':a.provider==='qq'?'QQ':a.provider;
  const identity=el('div',undefined,heading);identity.className='mail-account-identity';el('h3',providerNames[a.provider],identity);el('span',a.email,identity);
  const status=el('span',data.mailRunning.includes(a.id)?'正在同步':!a.authorized?'需要重新授权':a.lastStatus==='completed'?'连接成功':states[a.lastStatus]??'尚未测试',heading);status.className='mail-status '+(!a.authorized||a.lastFailure?'pending':a.lastStatus==='connected'?'done':'quiet');
  const metrics=el('dl',undefined,row);metrics.className='mail-account-metrics';
  const partial=a.lastSync?.status==='partial'&&a.lastSync.finishedAt;
  const values=[[partial?'最近部分同步':'最近同步',partial?date(partial):a.lastSyncedAt?date(a.lastSyncedAt):'尚未同步'],['已缓存',(a.mailCounts?.all??data.messages.filter(m=>m.accountId===a.id).length)+' 封'],['待处理',(a.mailCounts?.pending??data.messages.filter(m=>m.accountId===a.id&&m.relevant&&!m.ignored&&m.status==='pending').length)+' 封']];
  for(const [label,value]of values){const item=el('div',undefined,metrics);el('dt',label,item);el('dd',value,item);}
  if(a.hasMore)el('p','仍有邮件未同步，可继续读取。',row).className='mail-account-note';
  if(a.lastFailure)showFailure(row,a.lastFailure);else if(a.lastError)el('p',a.lastError,row).className='mail-account-note';
  addMailOption(row,a.id);
  const actions=el('div',undefined,row);actions.className='mail-account-actions';const active=[...(data.syncs??[]),...(data.connections??[])].some(f=>f.accountId===a.id);
  const settings=localButton(actions,'',()=>openSyncSettings(a,settings));
  settings.className='secondary mail-sync-gear';settings.setAttribute('aria-label','同步设置');settings.title='同步设置';
  settings.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M9.5 3.5 10 2h4l.5 1.5 1.8 1 1.6-.3 2 3.5-1 1.2v2.2l1 1.4-2 3.5-1.7-.3-1.7 1-.5 1.8h-4l-.5-1.8-1.7-1-1.7.3-2-3.5 1-1.4V9l-1-1.3 2-3.5 1.6.3z" transform="translate(0 1)"/><circle cx="12" cy="11.5" r="3"/></svg>';
  if(!a.authorized||a.lastStatus==='reauthorize')localButton(actions,'重新连接',()=>openConnection(a,true)).className='secondary';
  else if(['connection_failed','failed','untested','interrupted'].includes(a.lastStatus))btn(actions,'重新测试',async()=>{await api('/account/test',{id:a.id});return {message:'连接测试完成。'};});
  else {const sync=active?localButton(actions,'查看同步详情',()=>{accountDrawer.close();syncPanel.open(true);}):btn(actions,a.hasMore||['partial','cancelled','sync_failed'].includes(a.lastStatus)?'继续同步':'同步邮件',()=>syncAccount(a.id));sync.disabled=false;}
  const edit=localButton(actions,'编辑连接',()=>openConnection(a));edit.className='secondary';edit.disabled=active;
  const remove=localButton(actions,'断开连接',()=>openDisconnect(a));remove.className='secondary mail-disconnect-action';remove.disabled=active;
 }
 // The drawer restores its panel to its original DOM anchor on close.
 // A connection form is transient and must never have an anchor inside the account list.
 updateMailboxProgress();
}
function openPastedMail(){
 const panel=document.createElement('section'),f=el('form',undefined,panel),subject=field(f,'邮件主题'),sender=field(f,'发件人'),body=field(f,'邮件正文','textarea'),received=field(f,'收件时间','datetime-local');subject.required=body.required=true;subject.maxLength=500;sender.maxLength=500;body.maxLength=30000;
 const result=el('p','',f);result.role='status';let saving=false,written=false;const drawer=createDrawer('粘贴招聘邮件',()=>{},result,{unsavedCopyId:"P126",centered:true,saveOnClose:false,canClose:()=>!saving});const save=localButton(drawer.footer,'保存邮件',()=>f.requestSubmit());save.className='primary';drawer.dialog.classList.add('mail-action-dialog');drawer.dialog.id='mail-paste-dialog';drawer.open(panel);drawer.dialog.addEventListener('close',()=>removeSurface(drawer.dialog),{once:true});
 f.onsubmit=async e=>{e.preventDefault();if(saving||!f.reportValidity())return;saving=true;written=false;save.disabled=true;try{const r=await api('/mail/paste',{subject:subject.value,sender:sender.value,body:body.value,...(received.value?{receivedAt:new Date(received.value).toISOString()}:{}),confirmed:true});written=true;drawer.close();await load();feedback.textContent=r.duplicate?'这封邮件已存在。':'邮件已保存，关联岗位和时间前请核对。';}catch(e){if(written){feedback.textContent='邮件已保存，但列表暂时无法刷新。请重新读取，不必重复保存。';mailWorkspace.refreshFailure();}else result.textContent=e.message;}finally{saving=false;save.disabled=false;}};
}
let readWrites=Promise.resolve();
function markVisibleMailRead(value){
 if(value&&!assistantVisit&&!tutorialPreview&&!document.documentElement.hasAttribute('data-roadmap-practice')&&selected===value.id&&mailWorkspace.showsMessage(value.id))void markRead(value);
}
if(isMail)matchMedia('(max-width: 760px)').addEventListener('change',event=>{
 if(!event.matches&&!openingMail)markVisibleMailRead(detail);
});
function markRead(value){
 if(value.readAt)return;
 const write=async()=>{
  const confirmed=value.readAt??data.messages.find(m=>m.id===value.id)?.readAt;
  if(confirmed){
   value.readAt=confirmed;
   if(detail?.id===value.id){detail.readAt=confirmed;mailWorkspace.updateReadBadges();}
   return;
  }
  try{
   const result=await perform('read_mail',{mailId:value.id});
   value.readAt=result.readAt;
   if(detail?.id===value.id)detail.readAt=result.readAt;
  }catch(e){showResultToast('已读状态未保存：'+e.message,{error:true,retry:()=>markRead(value)});return;}
  if(data.mailPage&&!changingPage)await loadMailPage('read');
 };
 readWrites=readWrites.then(write,write);
 return readWrites;
}
// Message bodies stay in this view's memory. Every selection still checks the current local record.
const recentMail = new Map();
function mailKey(message) {
 return JSON.stringify([message.accountId ?? null, message.id]);
}
function rememberMail(message) {
 const key = mailKey(message);
 recentMail.delete(key);
 recentMail.set(key, message);
 if (recentMail.size > 8) recentMail.delete(recentMail.keys().next().value);
}
let waitingReader,changingPage;
function cancelReader(){
  ++mailRead;
  openingMail=0;
  waitingReader?.();
  waitingReader=null;
}
async function openMail(id) {
 const row = data.messages.find(message => message.id === id);
 if (changingPage || !row || mailSource !== (data.mailPage?.source ?? '')) return;
 assistantVisit=false; // A user selected a message in the mailbox.
 cancelReader();
 const key = mailKey(row), version = mailRead;
 openingMail = version;
 const current = () => version === mailRead;
 const cached=recentMail.get(key);
 let shown=false;
 function present(message,error=false){
   if(!current())return;
   waitingReader?.();waitingReader=null;
   if(!message&&!error){
     // A slow placeholder is not a committed message. Cancelling it must
     // leave a complete record for a later list redraw or failed filter.
     mailWorkspace.showReader(true,id);
     shown=true;
     return;
   }
   selected=id;
   detail=message;
   mailReadError=error;
   if(shown)mailWorkspace.paintReader();
   else mailWorkspace.showReader();
   shown=true;
   mailWorkspace.revealReader();
 }
 // Keep the visible record and its action targets together until handoff.
 if(cached)present(cached);
 else waitingReader=holdPanel(root.querySelector('.mail-reading-pane'),
   root.querySelector('[data-mail-id="'+CSS.escape(id)+'"]'),()=>present(null));
 feedback.textContent = '';
 try {
   const value = await api('/mail?id=' + encodeURIComponent(id));
   if (!current()) return;
   if (mailKey(value) !== key) throw Error('这封邮件暂时无法读取');
   const changed = !cached || JSON.stringify(cached) !== JSON.stringify(value);
   rememberMail(value);
   const url = new URL(location.href);
   url.searchParams.set('mail', id);
   history.replaceState(history.state, '', url);
   if(!cached)present(value);
   else{
     detail=value;
     if(changed)mailWorkspace.paintReader();
   }
   if (value.readAt) lastMailView = mailViewSignature();
   else markVisibleMailRead(value);
 } catch (error) {
   if (current()) {
     recentMail.delete(key);
     present(null,true);
     feedback.textContent = error.message;
   }
 } finally {
   if (openingMail === version) openingMail = 0;
 }
}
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
  mailWorkspace.render(keepReading);updateMailboxProgress();paintMailOption();
}
const zoneNames={'Asia/Shanghai':'北京时间','Asia/Tokyo':'东京时间','Asia/Singapore':'新加坡时间','Asia/Hong_Kong':'香港时间','Asia/Taipei':'台北时间','America/New_York':'纽约时间','America/Los_Angeles':'洛杉矶时间','Europe/London':'伦敦时间','Europe/Paris':'巴黎时间',UTC:'协调世界时'};
const zoneLabels=new Map();
const zoneLabel=z=>{if(!zoneLabels.has(z))zoneLabels.set(z,(zoneNames[z]??new Intl.DateTimeFormat('zh-CN',{timeZone:z,timeZoneName:'long'}).formatToParts(new Date()).find(p=>p.type==='timeZoneName')?.value??z)+'（'+z+'）');return zoneLabels.get(z);};
const modelAPI=async input=>{try{return await requestJson('/api/profile/ai-models',{method:input===undefined?'GET':'POST',headers:{'x-profile-key':localStorage.getItem('career-profile-local-key')??'',...(input===undefined?{}:{'content-type':'application/json'})},...(input===undefined?{}:{body:JSON.stringify(input)})});}catch(e){throw Error(aiError(e));}};

function automationForm(parent,task){
 const f=el('form',undefined,parent);f.className='workbench-form automation-editor';
 const identity=el('section',undefined,f);identity.className='automation-editor-section';el('h3','任务设置',identity);
 const title=field(identity,'任务名称','text',task?.title??'');title.required=true;
 const type=options(field(identity,'执行内容','select'),Object.entries(taskNames),task?.type??'check_followups');
 const aiModel=options(field(identity,'汇总方式','select'),[['','本地汇总（不调用 AI）'],...(task?.aiModelId?[[task.aiModelId,'AI 汇总：正在读取模型']]:[])],task?.aiModelId??'');aiModel.dataset.automationModel='';
 const paintAI=()=>{aiModel.closest('label').hidden=type.value!=='summarize_jobs';};
 void modelAPI().then(s=>{if(!f.isConnected)return;const selected=s.models.find(m=>m.id===s.defaultId),rows=[['','本地汇总（不调用 AI）']];if(selected)rows.push([selected.id,'AI 汇总：'+selected.name]);if(task?.aiModelId&&!selected)rows.push([task.aiModelId,'AI 汇总：请选择模型']);options(aiModel,rows,task?.aiModelId?(selected?.id??task.aiModelId):'');const link=el('a','管理主 AI 配置',aiModel.closest('label'));link.href='/api-config';link.className='workbench-text-link';paintAI();}).catch(()=>{if(f.isConnected)el('p','主 AI 配置暂时无法读取，可使用本地汇总。',aiModel.closest('label')).role='status';});
 const range=el('section',undefined,f);range.className='automation-editor-section';el('h3','检查范围',range);const config=el('div',undefined,range);config.className='automation-condition-fields';
 const account=options(field(document.createElement('div'),'同步邮箱','select'),[['','请选择邮箱'],...data.accounts.filter(a=>a.active).map(a=>[a.id,a.email])],task?.accountId??'');
 const plan=el('section',undefined,f);plan.className='automation-editor-section automation-schedule';el('h3','执行计划',plan);
 const triggerBar=el('div',undefined,plan);triggerBar.className='automation-trigger-choices';
 const timing=el('div',undefined,plan);timing.className='automation-timing-fields';
 const triggers=['startup','daily','weekly'].map(value=>{const check=field(triggerBar,({startup:'启动应用时',daily:'每天',weekly:'每周'})[value],'checkbox');check.checked=(task?.triggers??[task?.frequency??'daily']).includes(value);return {value,check};});
 const when=field(timing,'每天时间','time',task?.dailyTime??task?.time??'21:00'),weeklyWhen=field(timing,'每周时间','time',task?.weeklyTime??task?.time??'21:00');
 when.setAttribute('aria-label','每天执行时间');weeklyWhen.setAttribute('aria-label','每周执行时间');const weeklyTimeBox=weeklyWhen.closest('label');weeklyTimeBox.classList.add('automation-weekly-time');
 const weeklyReveal=el('div',undefined,plan);weeklyReveal.className='automation-weekly-reveal';const weeklyClip=el('div',undefined,weeklyReveal);weeklyClip.className='automation-reveal-clip';const days=el('fieldset',undefined,weeklyClip);days.className='automation-weekdays';days.id='automation-weekdays-'+(task?.id??'new');triggers[2].check.setAttribute('aria-controls',days.id);el('legend','执行日',days);const weekdays=[1,2,3,4,5,6,0].map(day=>{const check=field(days,'周'+['日','一','二','三','四','五','六'][day],'checkbox');check.checked=(task?.weekdays??[1]).includes(day);return {day,check};});
 const chosen=task?(task.timeZoneMode==='system'?'__system__':task.timeZone):'__system__',zones=[...new Set([...Object.keys(zoneNames),...(Intl.supportedValuesOf?.('timeZone')??[]),task?.timeZone??systemTimeZone()])];
 const zone=options(field(timing,'时区','select'),[['__system__','系统时区（'+zoneLabel(systemTimeZone())+'）'],...zones.map(z=>[z,zoneLabel(z)])],chosen);
 timing.prepend(zone.closest('label'));
 zone.dataset.searchable='true';zone.dataset.searchLabel='搜索时区';zone.dataset.searchPlaceholder='搜索城市或时区';
 const bottom=el('div',undefined,f);bottom.className='automation-editor-footer';const enabled=field(bottom,'启用任务','checkbox');enabled.checked=task?.enabled??true;const preview=el('p','',bottom);preview.className='automation-preview';preview.role='status';
 const schedule=()=>{const selected=triggers.filter(t=>t.check.checked).map(t=>t.value);return {time:when.value,dailyTime:when.value,weeklyTime:weeklyWhen.value,timeZone:zone.value==='__system__'?systemTimeZone():zone.value,timeZoneMode:zone.value==='__system__'?'system':'fixed',triggers:selected,...(selected.includes('weekly')?{weekdays:weekdays.filter(d=>d.check.checked).map(d=>d.day)}:{})};};
 const previewTime=()=>{const s=schedule(),weekly=s.triggers.includes('weekly');when.closest('label').hidden=!s.triggers.includes('daily');weeklyTimeBox.dataset.open=String(weekly);weeklyTimeBox.inert=!weekly;weeklyTimeBox.setAttribute('aria-hidden',String(!weekly));weeklyWhen.disabled=!weekly;weeklyReveal.dataset.open=String(weekly);weeklyReveal.inert=!weekly;weeklyReveal.setAttribute('aria-hidden',String(!weekly));days.disabled=!weekly;triggers[2].check.setAttribute('aria-expanded',String(weekly));zone.closest('label').hidden=!s.triggers.some(t=>t!=='startup');when.required=s.triggers.includes('daily');weeklyWhen.required=weekly;triggers[0].check.setCustomValidity(s.triggers.length?'':'请至少选择一个自动触发条件。');weekdays[0].check.setCustomValidity(weekly&&!s.weekdays.length?'请至少选择一个每周执行日。':'');try{const next=nextSchedule(Date.now(),s);preview.textContent=next?'下次定时：'+new Date(next).toLocaleString('zh-CN',{timeZone:s.timeZone}):'下次启动应用时运行';}catch{preview.textContent='请检查触发条件、时间和每周执行日。';}};
 let copyMailLimit=null;
 const conditionFields={},drafts=new Map(task?[[task.type,task.conditions??{}]]:[]);let activeType=null;
 const readConditions=()=>{const c={};for(const [key,n]of Object.entries(conditionFields)){if(Array.isArray(n))c[key]=n.filter(x=>x.check.checked).map(x=>x.value);else if(n.type==='checkbox')c[key]=n.checked;else if(n.type==='number'){if(!n.disabled&&n.value!=='')c[key]=Number(n.value);}else if(n.value.trim())c[key]=['directions','cities'].includes(key)?n.value.split(/[,，、]/).map(s=>s.trim()).filter(Boolean):n.value.trim();}return c;};
 const requiresAccount=()=>type.value==='sync_mail'||conditionFields.syncFirst?.checked===true;
 const accountVisibility=()=>{const needed=requiresAccount();if(conditionFields.mailLimit){conditionFields.mailLimit.closest('label').hidden=!needed;conditionFields.mailLimit.disabled=!needed;}account.closest('label').hidden=!needed;account.required=needed;if(copyMailLimit){copyMailLimit.hidden=!needed;copyMailLimit.disabled=!needed||!account.value;}};
 const typeChange=()=>{
  if(activeType)drafts.set(activeType,readConditions());activeType=type.value;copyMailLimit=null;f.dataset.taskType=type.value;config.replaceChildren();for(const key of Object.keys(conditionFields))delete conditionFields[key];const c=drafts.get(type.value)??{};
  const number=(key,label,initial,min,max)=>{const n=field(config,label,'number',String(c[key]??initial));n.min=String(min);n.max=String(max);n.step='1';n.required=true;conditionFields[key]=n;};
  const optionalNumber=(key,label,placeholder,max)=>{const n=field(config,label,'number',c[key]??'');n.min='1';n.max=String(max);n.step='1';n.placeholder=placeholder;conditionFields[key]=n;return n;};
  if(type.value==='search_public_jobs'){
   const q=field(config,'岗位关键词（可选）','text',c.query??'');q.placeholder='例如：软件测试；留空则不限岗位';q.maxLength=120;conditionFields.query=q;
   if(c.cities?.length){
    const city=field(config,'工作城市','text',c.cities[0]);
    city.readOnly=true;conditionFields.cities=city;
   }
   const daysField=optionalNumber('recentDays','最近发布天数','不限制发布时间',Number.MAX_SAFE_INTEGER);
   number('searchLimit','本次入库岗位上限',10,1,500000);
   const limitField=conditionFields.searchLimit;
   const copy=localButton(config,'复制搜索设置',()=>void action(async()=>{
    const gear=await gearPreferences(localStorage.getItem('career-profile-local-key')??'').read();
    if(!copy.isConnected)return;
    daysField.value=gear.searchFiltersEnabled!==false&&gear.searchDaysEnabled?gear.searchDays??'':'';
    const maximum=Number(gear.searchLimit??10);
    if(Number.isSafeInteger(maximum)&&maximum>0&&maximum<=500000)limitField.value=String(maximum);
    f.dispatchEvent(new Event('input',{bubbles:true}));
    return {message:maximum?'已复制手动搜索设置':'已复制日期，保留当前任务的入库上限'};
   },true));copy.className='secondary small';
  }
  if(type.value==='update_jobs')optionalNumber('maxNewJobs','本次新增岗位上限','沿用岗位池设置',500000);
  if(type.value==='summarize_jobs'){conditionFields.directions=field(config,'岗位方向','text',(c.directions??[]).join('，'));conditionFields.directions.placeholder='不限；多个方向用逗号分隔';conditionFields.cities=field(config,'城市','text',(c.cities??[]).join('，'));conditionFields.cities.placeholder='不限；多个城市用逗号分隔';conditionFields.recruitmentType=options(field(config,'招聘类型','select'),[['','全部'],['校园招聘','校园招聘'],['社会招聘','社会招聘'],['实习','实习']],c.recruitmentType??'');conditionFields.salaryDisclosure=options(field(config,'薪资说明','select'),[['','全部'],['disclosed','薪资已说明'],['undisclosed','薪资未说明']],c.salaryDisclosure??'');number('lookbackDays','首次检查最近几天新增岗位',7,1,90);}
  if(type.value==='check_mail'){const choices=el('fieldset',undefined,config);el('legend','需要检查的通知',choices);conditionFields.mailTypes=['interview','written_test','assessment','offer','screening','applied','rejection','recruitment'].map(value=>{const check=field(choices,types[value],'checkbox');check.checked=(c.mailTypes??['interview','written_test','assessment','offer']).includes(value);return {value,check};});const validate=()=>conditionFields.mailTypes[0].check.setCustomValidity(conditionFields.mailTypes.some(v=>v.check.checked)?'':'请至少选择一种通知。');for(const entry of conditionFields.mailTypes)entry.check.onchange=validate;validate();const sync=field(config,'检查前先同步选定邮箱','checkbox');sync.checked=c.syncFirst??false;sync.onchange=accountVisibility;conditionFields.syncFirst=sync;}
  if(['check_calendar','check_followups','daily_overview'].includes(type.value))number('reminderDays','提前查看几天内的日程',task?.type===type.value&&type.value==='check_followups'&&!task.conditions?7:3,0,90);
  if(['check_applications','check_followups','daily_overview'].includes(type.value))number('staleDays','多少天未跟进时提醒',7,1,365);
  if(type.value==='sync_mail'||type.value==='check_mail'){config.append(account.closest('label'));const limitField=optionalNumber('mailLimit','每次同步邮件上限','默认 200 封',Number.MAX_SAFE_INTEGER);copyMailLimit=localButton(config,'复制邮箱同步上限',()=>{const configured=data.accounts.find(a=>a.id===account.value)?.manualSyncLimit;if(!account.value)return;limitField.value=String(configured??200);limitField.dispatchEvent(new Event('input',{bubbles:true}));});copyMailLimit.className='secondary small';}
  range.hidden=!config.childElementCount;accountVisibility();paintAI();previewTime();
 };
 account.onchange=accountVisibility;type.onchange=typeChange;for(const t of triggers)t.check.onchange=previewTime;when.onchange=weeklyWhen.onchange=zone.onchange=previewTime;for(const day of weekdays)day.check.onchange=previewTime;typeChange();
 const save=el('button',task?'保存任务':'创建任务',f);save.type='submit';f.onsubmit=event=>{event.preventDefault();void action(async()=>{let currentModelId;if(type.value==='summarize_jobs'&&aiModel.value){const s=await modelAPI();if(!s.models.some(m=>m.id===s.defaultId))throw Error('请先在 AI 配置选择当前模型。');currentModelId=s.defaultId;}const result=await perform('save_automation',{...(task?{id:task.id}:{}),title:title.value,type:type.value,...(currentModelId?{aiModelId:currentModelId}:{}),...schedule(),conditions:readConditions(),enabled:enabled.checked,...(requiresAccount()?{accountId:account.value}:{})},task?.targetVersion);if(result?.saved===true&&!result.error)automationDrawer.close();return result;});};
}

function openAutomation(task){const panel=document.createElement('section');panel.dataset.noteObject=task?.id??'new-automation';automationForm(panel,task);automationDrawer.open(panel,task?'编辑任务':'新建任务');drawerFormAction(automationDrawer,panel.querySelector('form'),panel.querySelector('button[type=submit]'));automationDrawer.footer.querySelector('[data-form-primary]').classList.add('primary');}
function appendResultLink(parent, item, {name, details}, action) {
  const link = el('a', name || action, parent);
  link.className = 'workbench-text-link';
  link.href = item.href ?? (item.applicationId
    ? '/my-jobs?panel=records&application=' + encodeURIComponent(item.applicationId)
    : '/mailbox?mail=' + encodeURIComponent(item.id));
  if (name) link.setAttribute('aria-label', action + '：' + name);
  const metadata = details.filter(Boolean);
  if (metadata.length) {
    const meta = el('div', undefined, parent);
    meta.className = 'automation-result-metadata';
    for (const detail of metadata) el('span', detail, meta);
  }
}

function resultLinks(parent, title, items, describe, action) {
  if (!items?.length) return;
  el('h4', title, parent);
  function appendRows(target, rows) {
    const list = el('ul', undefined, target);
    list.className = 'automation-result-items';
    for (const item of rows) appendResultLink(el('li', undefined, list), item, describe(item), action);
  }
  appendRows(parent, items.slice(0, 5));
  if (items.length > 5) {
    const more = el('details', undefined, parent);
    el('summary', '查看更多', more);
    appendRows(more, items.slice(5));
  }
}

function summaryDisclosure(triggerParent, contentParent, label, visibleLabel) {
  const button = el('button', visibleLabel, triggerParent);
  button.type = 'button';
  button.className = 'automation-title automation-summary-toggle';
  button.setAttribute('aria-label', label);
  const panel = el('div', undefined, contentParent);
  panel.id = 'summary-' + crypto.randomUUID();
  panel.className = 'automation-row-reveal';
  const clip = el('div', undefined, panel);
  clip.className = 'automation-reveal-clip';
  button.setAttribute('aria-controls', panel.id);
  function setOpen(open) {
    button.setAttribute('aria-expanded', String(open));
    panel.dataset.open = String(open);
    panel.inert = !open;
  }
  setOpen(false);
  button.onclick = () => setOpen(panel.inert);
  return clip;
}

function appendObservations(parent, observations) {
  for (const item of observations) {
    const body = el('div', undefined, parent);
    body.className = 'automation-job-observation';
    if (item.text) el('p', item.text, body);
    if (item.quote) el('small', '依据：' + item.quote, body);
  }
}

function groupJobObservations(ai, jobs) {
  const known = new Set(jobs.map(job => job.id).filter(Boolean));
  const byJob = new Map(), unassigned = [];
  const items = Array.isArray(ai?.observations) ? ai.observations : [];
  for (const item of items) {
    const note = typeof item === 'string' ? {text:item} : item;
    if (!note || ![note.text, note.quote].some(value => typeof value === 'string' && value.trim())) continue;
    if (!known.has(note.jobId)) { unassigned.push(note); continue; }
    if (!byJob.has(note.jobId)) byJob.set(note.jobId, []);
    byJob.get(note.jobId).push(note);
  }
  const legacy = typeof ai === 'string' ? ai : ai?.summary ?? ai?.text ??
    (typeof ai?.observations === 'string' ? ai.observations : '');
  if (typeof legacy === 'string' && legacy.trim()) unassigned.push({text:legacy});
  return {byJob, unassigned};
}

function renderJobSummary(parent, jobs, total, ai, caption='新增岗位') {
  const {byJob, unassigned} = groupJobObservations(ai, jobs);
  const heading = el('h4', caption, parent);
  heading.className = 'automation-job-count';
  if(caption==='匹配岗位')heading.hidden=true;
  el('span', String(total), heading);
  if (jobs.length === total && byJob.size && byJob.size < total && !unassigned.length) {
    el('span', '已汇总 ' + byJob.size, heading).className = 'automation-count-secondary';
  }
  if (unassigned.length) appendObservations(summaryDisclosure(parent, parent, 'AI 汇总', 'AI 汇总'), unassigned);
  const port=el('div',undefined,parent);
  port.className='automation-job-scroll';port.tabIndex=0;port.role='region';port.setAttribute('aria-label',caption+'列表');
  const list = el('ul', undefined, port);
  list.className = 'automation-result-items automation-summary-jobs';
  list.setAttribute('aria-label',caption+'明细');
  const compact = total > 5;
  if (compact) list.addEventListener('keydown',event=>{
    const keys=['ArrowDown','ArrowUp','Home','End'];
    if (!keys.includes(event.key)||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||!event.target.matches('.automation-summary-toggle')) return;
    const toggles=[...list.querySelectorAll('.automation-summary-toggle')],index=toggles.indexOf(event.target);
    const next=event.key==='Home'?0:event.key==='End'?toggles.length-1:index+(event.key==='ArrowDown'?1:-1);
    event.preventDefault();toggles[Math.max(0,Math.min(toggles.length-1,next))]?.focus();
  });
  for (const job of jobs) {
    const row = el('li', undefined, list);
    const head = el('div', undefined, row);
    head.className = 'automation-job-row';
    appendResultLink(el('div', undefined, head), job, {name:job.title, details:[job.company, job.location]}, '查看岗位');
    const observations = byJob.get(job.id);
    if (observations) {
      const target = compact ? summaryDisclosure(head, row, [job.title, job.company, 'AI 汇总'].filter(Boolean).join(' · ')) : row;
      appendObservations(target, observations);
    }
  }
  if (ai?.skipped) el('p', ai.skipped, parent);
  return port;
}
function renderRunMetrics(summary,run,jobSummary){
  const v=run.result;
  const metric=(text,detail)=>{
    el('p',text,summary).className='automation-run-lead';
    if(detail)el('p',detail,summary).className='automation-run-note';
  };
  const has=n=>Number.isSafeInteger(n)&&n>=0;
  const stats=items=>items.filter(([,value])=>has(value)).map(([label,value,unit])=>label+' '+automationCount(value,unit)).join(' · ');
  if(run.type==='update_jobs'){
    if(v.status==='disabled')return metric(automationResultSummary(run));
    const changes=stats([['新增',v.added,'个岗位'],['更新',v.updated,'个岗位']]);
    const sources=stats([['处理',v.sourceCount,'个来源'],['未执行',v.unexecutedSources?.length||undefined,'个来源']]);
    if(changes||sources)metric(changes||sources,changes&&sources);
  }else if(run.type==='search_public_jobs'){
    if(Array.isArray(v.jobs)){
      const head=el('section',undefined,summary);head.className='automation-search-summary';
      const match=el('div','匹配岗位',head);
      el('strong',String(v.jobs.length),match);
      if(has(v.searchLimit))el('span','/ '+v.searchLimit,match);
      const statsLine=stats([['新增',v.added,'个'],['更新',v.updated,'个'],['重复',v.duplicates,'个'],['已核验',v.checked,'个链接']]);
      if(statsLine)el('p',statsLine,head);
      const terms=[v.query,v.city,v.recentDays===1?'近 24 小时发布':v.recentDays?'近 '+v.recentDays+' 天发布':''].filter(Boolean);
      if(terms.length)el('p','筛选条件　'+terms.join(' · '),head).className='automation-run-note';
      if(v.incomplete&&!v.rateLimitedBoard&&!v.failedSources?.length)el('p','部分来源未能读取。',head).className='automation-run-warning';
      if(!v.jobs.length&&!v.incomplete)el('p','未找到符合条件的岗位。',head);
    }else{
      const results=stats([['新增',v.added,'条岗位'],['确认在招',v.active,'条']]);
      const checks=stats([['已核验',v.checked,'个链接'],['重复',v.duplicates,'条']]);
      if(results||checks)metric(results||checks,results&&checks);
      if(has(v.searchLimit)||v.recentDays)el('p',[(v.recentDays?'最近 '+v.recentDays+' 天发布':'不限发布时间'),has(v.searchLimit)?'入库上限 '+automationCount(v.searchLimit,'条'):''].filter(Boolean).join(' · '),summary);
    }
    if(v.rateLimitedBoard)el('p','SmartRecruiters / '+v.rateLimitedBoard+' 限制了读取频率，仍可使用本轮已核验的结果。可稍后重试。',summary);
  }else if(run.type==='sync_mail'||v.processed!==undefined&&!v.counts){
    const mail=stats([['新增',v.added,'封邮件'],['招聘通知',v.recruitment,'封']]);
    const checked=stats([['已检查',v.processed,'封'],['跳过重复邮件',v.duplicates,'封']]);
    if(mail||checked)metric(mail||checked,mail&&checked);
  }else{
    const counts=v.counts??{};
    const labels={newJobs:'新增岗位',newMail:'新增招聘通知',mail:'待处理招聘邮件',dueSoon:'近期或逾期日程',overdue:'其中已逾期',staleApplications:'长期未跟进的申请'};
    const rows=Object.entries(counts).filter(([key,n])=>Object.hasOwn(labels,key)&&has(n)&&!(jobSummary&&key==='newJobs'));
    if(!rows.length)return;
    const empty=run.status==='completed'&&!run.error&&Object.values(counts).every(n=>n===0)&&![v.jobs,v.dueSoon,v.mail,v.staleApplications].some(items=>items?.length);
    if(empty){
      const zero={
        summarize_jobs:counts.newJobs===0&&'新增岗位 0 个',
        check_mail:counts.mail===0&&'没有待处理的招聘邮件',
        check_calendar:counts.dueSoon===0&&'没有临近或逾期的日程',
        check_applications:counts.staleApplications===0&&'没有长期未跟进的申请',
        check_followups:counts.mail===0&&counts.dueSoon===0&&counts.staleApplications===0&&'没有待处理的求职事项',
        daily_overview:counts.newJobs===0&&counts.newMail===0&&counts.mail===0&&counts.dueSoon===0&&counts.staleApplications===0&&'没有新增岗位、招聘通知或待处理事项'
      };
      if(Object.hasOwn(zero,run.type)&&zero[run.type]){metric(zero[run.type]);return;}
    }
    const list=el('ul',undefined,summary);list.className='automation-run-counts';
    for(const [key,value] of rows){const item=el('li',labels[key]+' ',list);el('strong',String(value),item);}
  }
}
function renderResult(parent,run){
  if(run.status==='missed'){
    const task=Object.hasOwn(taskNames,run.type)?taskNames[run.type]:'';
    const action=run.type==='daily_overview'?'生成每日求职概览':run.type==='check_followups'?'检查待处理的求职事项':task||'执行任务';
    const message='本次未'+action+'，没有运行结果。';
    el('p',message,parent).className='automation-run-absence';
    return;
  }
  const v=run.result??{},counts=v.counts??{};
  const summary=el('div',undefined,parent);summary.className='automation-result';
  const jobSummary = run.type === 'summarize_jobs' && v.jobs?.length;
  if(run.result)renderRunMetrics(summary,run,jobSummary);
  if (v.ai && !jobSummary) {
    if (v.ai.skipped) {
      const zeroJobs=run.type==='summarize_jobs'&&counts.newJobs===0&&v.ai.skipped==='没有新增岗位，未调用 AI';
      el('p',zeroJobs?'未调用 AI 汇总':v.ai.skipped,summary).className='automation-run-note';
    }
    const notes = groupJobObservations(v.ai, []).unassigned;
    if (notes.length) appendObservations(summaryDisclosure(summary, summary, 'AI 汇总', 'AI 汇总'), notes);
  }
  resultLinks(summary,'需要关注的邮件',v.mail,m=>({name:m.subject,details:[types[m.type]??'招聘通知']}),'查看邮件');
  resultLinks(summary,'日程安排',v.dueSoon,t=>({name:t.title,details:[/^[0-9-]{10}$/.test(t.dueAt)?t.dueAt:date(t.dueAt),t.overdue?'已逾期':'',t.jobTitle]}),'查看日程');
  resultLinks(summary,'待跟进申请',v.staleApplications,a=>({name:a.title,details:[a.company,'更新于'+date(a.updatedAt)]}),'查看申请');
  if(v.jobs?.length){
    const region=el('section',undefined,summary);
    region.className='automation-job-results';
    const remote=jobSummary&&v.conditions&&v.displayLimit===50;
    const size=50;
    function drawPage(items,page,total,focus){
      region.replaceChildren();
      const pageCount=Math.ceil(total/size);
      region.classList.toggle('is-paged',pageCount>1);
      const port=renderJobSummary(region,items,total,jobSummary?v.ai:null,run.type==='search_public_jobs'?'匹配岗位':'新增岗位');
      if(pageCount<2)return;
      const pager=el('nav',undefined,port);
      pager.className='automation-job-pager';
      pager.setAttribute('aria-label','新增岗位分页');
      const change=async target=>{
        if(pager.getAttribute('aria-busy')==='true')return;
        pager.setAttribute('aria-busy','true');
        previous.disabled=next.disabled=true;
        try{
          const part=remote?await api('/summary-page?'+new URLSearchParams({run:run.id,page:target})):
            {jobs:v.jobs.slice((target-1)*size,target*size),counts:{newJobs:total}};
          if(!region.isConnected)return;
          if(!part.jobs?.length||!Number.isSafeInteger(part.counts?.newJobs))throw Error('岗位列表已变化，请重新打开运行记录。');
          drawPage(part.jobs,target,part.counts.newJobs,target>page?'next':'previous');
        }catch(e){
          if(!region.isConnected)return;
          pager.removeAttribute('aria-busy');
          previous.disabled=page===1;next.disabled=page===pageCount;
          let error=region.querySelector('[role=alert]');
          if(!error){error=el('p',undefined,region);error.role='alert';}
          error.textContent=e.message;
        }
      };
      const previous=localButton(pager,'上一页',()=>change(page-1));
      const position=el('span','第 '+page+' / '+pageCount+' 页',pager);
      position.tabIndex=-1;position.setAttribute('aria-live','polite');
      const next=localButton(pager,'下一页',()=>change(page+1));
      previous.className=next.className='secondary small';
      previous.disabled=page===1;next.disabled=page===pageCount;
      pagerAtListEnd(port,pager,{refocus:!!focus,allowTrailingPadding:true});
    }
    drawPage(v.jobs.slice(0,size),1,remote?(counts.newJobs??v.jobs.length):v.jobs.length);
  }
  if(Array.isArray(v.failedSources)&&v.failedSources.length){
    const issue=el('section',undefined,summary);issue.className='automation-source-issues';
    el('strong','未完成来源（'+v.failedSources.length+'）',issue);
    const list=el('ul',undefined,issue);
    for(const source of v.failedSources)el('li',source,list);
    el('p','已有岗位保留。',issue);
  }
  if(!summary.childElementCount){
    summary.remove();
    if(!run.error){
      const fallback={failed:'任务未能完成，未记录具体原因。',partial:'只有部分步骤完成，未记录具体结果。',running:'正在执行，结果尚未生成。',cancelled:'任务已停止，没有保存结果。',interrupted:'运行中断，没有保存结果。',waiting_authorization:'运行时的 AI 配置不可用。',deduplicated:'本次触发已合并，没有单独的运行结果。',account_removed:'原邮箱已移除，没有可显示的同步结果。'};
      el('p',fallback[run.status]??'这条记录没有保存结果明细。',parent).className='automation-run-absence';
    }
  }
}
const automationWorkspace=!isMail?createAutomationWorkspace({root,automationLogs,controls:{el,localButton,btn,options,field,emptyState},actions:{
 history:params=>api('/history?'+params),error:text=>{feedback.textContent=text;},
 create:()=>openAutomation(),edit:task=>openAutomation(task),toggle:task=>perform('toggle_automation',{id:task.id,enabled:!task.enabled},task.targetVersion),remove:task=>perform('delete_automation',{id:task.id},task.targetVersion),
 run:task=>runAutomation(task),stop:runId=>api('/stop',{runId}),result:run=>openAutomationHistory(run),configureAI:()=>openAISettings(),
 clean:async (count,revision)=>{if(!await confirmAction('删除全部 '+count+' 条已错过记录？任务计划与其他状态记录保留。',{copyId:"P082",copyValues:{context:[['本次清理',count+' 条已错过记录']]},title:'清理已错过记录',confirmLabel:'确认删除 '+count+' 条'}))return false;return perform('delete_missed_runs',{count,revision});}
}}):null;
async function runAutomation(task){
 await api('/run',{id:task.id,confirmed:true,localOnly:!task.aiModelId,confirmedRevision:task.revision,...(task.aiModelId?{confirmedDestination:task.runDestination}:{})});return {message:'任务已启动。'};
}
function automationRunDetails(container,run){
 const content=el('div',undefined,container);content.className='automation-run-content';
 const title=automationLogs.header.querySelector('.drawer-title-copy');
 title.querySelector('.automation-run-meta')?.remove();
 const meta=el('div',undefined,title);meta.className='automation-run-meta';
 const state=el('span',run.status==='failed'?'运行失败':states[run.status]??run.status??'状态未记录',meta);
 state.className='automation-status';state.dataset.status=run.status;
 const triggers=run.triggerSources?.length?run.triggerSources.map(v=>({once:'仅一次',startup:'启动应用',schedule:'定时计划',daily:'每天',weekly:'每周'})[v]??'未记录').join('、'):run.scheduled===false?'手动运行':run.scheduled===true?'自动触发':'';
 const stamp=run.startedAt&&Number.isFinite(Date.parse(run.startedAt))?date(run.startedAt):'';
 if(stamp||triggers)el('time',[stamp,triggers].filter(Boolean).join(' · '),meta);
 const task=data.automations.find(t=>t.id===run.taskId);
 const blocked=task?.runBlocked??!!data.running;
 const canRetry=task&&task.frequency!=='once'&&run.status!=='running'&&!blocked&&(!task.aiModelId||task.aiReady);
 if(run.error){
   const error=el('div',undefined,content);error.className='automation-run-error';
   const message=run.status==='waiting_authorization'?'本次未执行，运行时的 AI 配置不可用。':canRetry?run.error:String(run.error).replace('，可手动重试。','。').replace('后手动重试。','。');
   el('p',message,error);
   const next=String(run.failure?.nextAction??'');
   const hint=canRetry?next:next.replace('后，手动重试；已有记录不会删除。','。');
   if(hint&&hint!==message)el('p',hint,error);
 }
 renderResult(content,run);
 const footer=automationLogs.footer;
 footer.querySelector('.automation-recovery-actions')?.remove();
 footer.querySelector('[data-delete-run]')?.remove();
 const close=footer.lastElementChild;
 if(task&&task.frequency!=='once'&&run.status!=='running'){
   const recovery=el('div',undefined,footer);recovery.className='automation-recovery-actions';footer.insertBefore(recovery,close);
   const retry=btn(recovery,'重新运行',()=>runAutomation(task));retry.className='primary small';retry.disabled=!canRetry;
   if(retry.disabled)retry.title=blocked?'已有任务正在运行':'请前往 AI 配置检查当前模型';
   localButton(recovery,'修改任务',()=>{automationLogs.close();openAutomation(task);}).className='small';
 }
 const del=btn(footer,'删除这条记录',async()=>{if(!await confirmAction('',{copyId:'P084',danger:true,parent:automationLogs.dialog}))return false;const result=await perform('delete_run',{id:run.id});automationLogs.close();return result;});del.className='danger';del.disabled=run.status==='running'||(data.runningIds??[data.running]).includes(run.id);
 del.dataset.deleteRun='';footer.insertBefore(del,close);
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
  accountDrawer.release();root.replaceChildren();renderMail(refreshContent==='receipt');mailWorkspace.restore(view);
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
function acceptWorkbenchView(value){
 if(isMail){
  if(data&&(data.mailRunning.some(id=>!value.mailRunning.includes(id))||data.revision!==value.revision&&data.messages.length!==value.messages.length))document.dispatchEvent(new Event('mail-events-updated'));
  mailSource=value.mailPage?.source??'';
  if(data&&(data.mailPage?.source!==mailSource||filter==='actions'&&selected&&!value.messages.some(m=>m.id===selected))){
   ++mailRead;
   selected=null;
   detail=null;
   mailReadError=false;
   const url=new URL(location.href);
   url.searchParams.delete('mail');
   history.replaceState(null,'',url);
  }
 }
 data=value;
}
function changeMailPage(source,scope,number,search=false){
 if(!search&&!changingPage&&source===mailSource&&scope===filter&&number===page)return;
 cancelReader();
 const prior=changingPage?.prior??{source:data.mailPage.source,page:data.mailPage.page,filter};
 const view=mailWorkspace.capture();
 changingPage?.finish();
 mailSource=source;filter=scope;page=number;
 const layout=root.querySelector('.mail-reading-layout');
 const trigger=root.querySelector('[data-mail-filter="'+CSS.escape(scope)+'"]');
 const release=search?null:holdPanel(layout,trigger,()=>{
   for(const tab of root.querySelectorAll('[data-mail-filter]'))tab.setAttribute('aria-pressed',String(tab===trigger));
   panelPlaceholder(layout,'正在读取邮件列表');
 });
 changingPage={prior,search,view,finish(){
   if(changingPage===this)changingPage=null;
   release?.();
 }};
 void loadMailPage(true,changingPage);
}
async function loadMailPage(refreshContent=true,change){
 const version=++loadRead;
 try{
  const value=await api();
  if(version!==loadRead)return;
  if(page>1&&!value.messages.length){
   page=Math.max(1,Math.ceil(value.mailPage.total/30));
   return loadMailPage(refreshContent,change);
  }
  if(change)change.finish();
  // A read receipt usually changes only badges. Rebuild when membership or another visible field changed.
  const previous=data;
  const rowSignature=view=>JSON.stringify(view.messages.map(({readAt,...row})=>row));
  const patch=refreshContent==='read'&&root.querySelector('.mail-reading-list')&&
   root.querySelector('[data-mail-filter][aria-pressed=true]')?.dataset.mailFilter===filter&&
   previous.mailPage.source===value.mailPage.source&&previous.mailPage.page===value.mailPage.page&&
   previous.mailPage.total===value.mailPage.total&&rowSignature(previous)===rowSignature(value);
  acceptWorkbenchView(value);
  if(patch){
   mailWorkspace.updateReadBadges();
   lastMailView=mailViewSignature();
  }
  else if(refreshContent===true||(refreshContent==='read'&&root.querySelector('.mail-reading-list')))render(refreshContent==='read'&&filter==='unread'&&root.querySelector('[data-mail-filter=unread][aria-pressed=true]')?'receipt':true,change?.view);
  if(change){
   feedback.textContent='';
   writeViewState('mailbox',{filter,page});
   if(!change.search)revealPanelContent(root.querySelector('.mail-reading-layout'));
  }
 }catch(error){
  if(version!==loadRead)return;
  if(change){
   change.finish();
   ({source:mailSource,filter,page}=change.prior);
   render(true,change.view);
  }else if(data?.mailPage&&mailSource!==data.mailPage.source){
   mailSource=data.mailPage.source;
   page=data.mailPage.page;
   render();
  }
  feedback.textContent=error.message;
 }
}
if(!isMail)document.addEventListener('ai-configuration-changed',()=>{
 if(root.isConnected&&!busy)void load().catch(error=>{feedback.textContent=error.message;});
});
async function load(){
 if(isMail){changingPage?.finish();cancelReader();}
 recentMail.clear();
 const previewOnly=tutorialPreview;
 updateTourInventory(isMail?'mail':'automations',undefined);
 const version=++loadRead,value=await api();if(version!==loadRead)return;acceptWorkbenchView(value);
 if(validateReturnedMail){
  validateReturnedMail=false;
  if(selected&&(!value.messages.some(m=>m.id===selected)||mailSource!==(resumedMail.source??''))){
   selected=null;const url=new URL(location.href);url.searchParams.delete('mail');history.replaceState(history.state,'',url);
  }
 }
 // An assistant handoff opens management, without selecting or marking a message read.
 const destination=new URL(location.href);
 const management=destination.search===(isMail?'?view=accounts':'?view=history');
 if(management){
  selected=null;detail=null;
  destination.searchParams.delete('view');
  history.replaceState(history.state,'',destination);
 }else if(isMail&&!selected&&document.documentElement.hasAttribute('data-roadmap-practice')){
  selected=mailWorkspace.filtered().find(m=>m.subject.includes('笔试通知'))?.id??null;
  mailWorkspace.showReader(false);
 }else if(isMail&&!selected&&!previewOnly&&!assistantVisit){
  selected=mailWorkspace.filtered()[0]?.id??null;
  mailWorkspace.showReader(false);
 }
 if(selected){const id=selected,ticket=++mailRead;try{const value=await api('/mail?id='+encodeURIComponent(id));if(ticket===mailRead&&selected===id){detail=value;rememberMail(value);mailReadError=false;}}catch(e){if(ticket===mailRead&&selected===id){detail=null;mailReadError=true;feedback.textContent=e.message;}}}
 mailWorkspace?.clearRefreshFailure();render();schedulePoll();
 if(management){
  if(isMail)manageMailbox();else automationWorkspace.showHistory();
  return;
 }
 if(!isMail){
  const url=new URL(location.href);
  if(url.searchParams.has('run')){
   const id=url.searchParams.get('run');
   url.searchParams.delete('run');history.replaceState(history.state,'',url);
   void automationWorkspace.openNotifiedRun(id);
  }
 }
 if(isMail&&!previewOnly&&!openingMail)markVisibleMailRead(detail);
}
function schedulePoll(){
 if(polling||!data.running&&!data.mailRunning.length&&!data.connections?.length&&!syncPanel?.pending())return;polling=true;
 setTimeout(async()=>{polling=false;try{const version=loadRead,value=await api();if(version!==loadRead||changingPage||waitingReader){schedulePoll();return;}const progressChanged=isMail&&accountDrawer?.dialog.open&&
    (data.mailRunning.join(',')!==value.mailRunning.join(',')||JSON.stringify(data.accounts)!==JSON.stringify(value.accounts));
  acceptWorkbenchView(value);updateMailboxProgress();
  if(progressChanged&&!wizard&&!mailOptionSaving&&accountDrawer?.dialog.id==='mail-account-dialog'&&accountDrawer.dialog.open){
   const id=document.activeElement?.closest('[data-account-id]')?.dataset.accountId;
   const prior=accountDrawer.body.scrollTop,action=document.activeElement?.textContent,checkbox=document.activeElement?.hasAttribute('data-mail-on-open');
   render();
   const row=[...mailAccountsPanel.querySelectorAll('[data-account-id]')].find(n=>n.dataset.accountId===id);
   const target=checkbox?row?.querySelector('[data-mail-on-open]'):[...(row?.querySelectorAll('button')??[])].find(n=>n.textContent===action);
   target?.focus({preventScroll:true});accountDrawer.body.scrollTop=prior;
  }
  if(!openingMail&&!document.activeElement?.closest('form')&&!wizard?.waiting&&!mailWorkspace?.isEditing()&&!accountDrawer?.dialog.open&&!automationDrawer?.dialog.open&&!automationLogs?.dialog.open){if(selected){const id=selected,ticket=mailRead;try{const full=await api('/mail?id='+encodeURIComponent(id));if(ticket===mailRead&&selected===id){detail=full;rememberMail(full);mailReadError=false;}}catch{if(ticket===mailRead&&selected===id){detail=null;mailReadError=true;}}if(ticket!==mailRead)return;}mailWorkspace?.clearRefreshFailure();if(!isMail||mailViewSignature()!==lastMailView||root.querySelector('.mail-refresh-error'))render();}}catch{if(isMail)syncPanel.unavailable();else feedback.textContent='暂时无法更新进度，任务状态尚未确认，正在重试。';}finally{schedulePoll();}},1000);
}
void load().catch(e=>{feedback.textContent=e.message;const box=emptyState(root,{title:isMail?'招聘邮箱暂时无法读取':'任务暂时无法读取',description:'当前数据尚未确认，可以重新读取。已有记录不会更改。',icon:isMail?'mail':'task',primary:{label:'重新读取',onClick:async()=>{const retry=box.querySelector('button');retry.disabled=true;try{await load();feedback.textContent='';}catch(error){feedback.textContent=error.message;retry.disabled=false;}}}});box.dataset.state='error';box.setAttribute('role','alert');}).finally(()=>settlePageRead(['/mailbox','/automations']));
