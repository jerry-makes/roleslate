import {revealPanelContent} from './panel-motion.mjs';
import {setNotificationView} from './notification-center.mjs';
import {highlightSearch} from './search-highlight.mjs';
import {pageState} from './session-navigation.mjs';
import {updateTourInventory} from './product-tour-examples.mjs';
import {rowAction} from './workspace-surfaces.mjs';
import {createDrawer,drawerFormAction} from './workbench-drawer.mjs';
import {emptyState,showResultToast,pagerAtListEnd} from './ui-surfaces.mjs';
import {readViewState,writeViewState} from './view-state.mjs';
import {createRadioIndicator} from './radio-indicator.mjs';
import {localMinute,scheduleDueAt} from './stage-time.mjs';

const paths={mail:'M3 5h18v14H3ZM3 6l9 7 9-7',search:'m20 20-5-5M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0',calendar:'M4 5h16v16H4ZM8 3v4m8-4v4M4 10h16',sync:'M3 8a9 9 0 0 1 15-3l2 2M20 3v4h-4M21 16a9 9 0 0 1-15 3l-2-2M4 21v-4h4M8 9h8v6H8ZM8 9l4 3 4-3',settings:'M4 7h16M4 12h16M4 17h16M8 5v4m8 1v4M10 15v4',plus:'M12 5v14M5 12h14',job:'M3 7h18v14H3ZM8 7V3h8v4M3 12h18',back:'M19 12H5m5-5-5 5 5 5',check:'m5 12 4 4L19 6',eye:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',bot:'M5 7h14v13H5ZM12 3v4M8 12h1m6 0h1M9 16h6'};
function icon(name){const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('class','mail-icon');const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',paths[name]??paths.mail);svg.append(path);return svg;}
const matches=(m,filter)=>filter==='actions'?m.needsReview:filter==='all'||(filter==='ignored'?m.ignored:!m.ignored&&(filter==='unread'?!m.readAt:filter==='read'?!!m.readAt:filter==='linked'?!!m.applicationId:m.relevant&&(filter!=='pending'||m.status==='pending')));
const status=m=>m.ignored?'已忽略':m.status==='handled'?'已处理':m.readAt?'已读':'未读';
const tone=m=>m.ignored?'quiet':m.status==='handled'?'done':m.readAt?'read':'unread';

export function createMailWorkspace({root,get,controls,types,date,render,onSelect,onFilter,onSource,onPage,onManage,onAdd,onPaste,onSync,onReadBody,hasSyncPending=()=>false,run,perform,readAssociation,onReload,initialReader=false}){
 const {el,field,options,localButton}=controls;
 const node=(tag,text,parent,cls)=>{const n=el(tag,text,parent);if(cls)n.className=cls;return n;};
 const savedView=readViewState('mailbox');
 const pane=pageState('mail-pane',()=>({mobileReader,query}));
 let query=pane.query??(!initialReader&&typeof savedView.query==='string'?savedView.query.slice(0,500):''),mobileReader=pane.mobileReader??initialReader,shownId=null,associationId=null,associationInitial=null,associationChoice=null,stale=false;
 const linkDrawer=createDrawer('关联岗位',()=>{},null,{unsavedCopyId:"P112",centered:true,contextTools:true,saveOnClose:false,canClose:()=>!get().busy,isDirty:()=>associationId===null?undefined:associationChoice!==associationInitial,restoreFocus:()=>root.querySelector('[data-mail-action=association]')});
 const scheduleDrawer=createDrawer('安排日程或待办',()=>{},null,{unsavedCopyId:"P113",centered:true,contextTools:true,saveOnClose:false,canClose:()=>!get().busy,restoreFocus:()=>root.querySelector('[data-mail-action=schedule]')});
 for(const drawer of [linkDrawer,scheduleDrawer])drawer.dialog.classList.add('suite-dialog','mail-action-dialog');
 linkDrawer.dialog.id='mail-association-dialog';scheduleDrawer.dialog.id='mail-schedule-dialog';
 function markWrite(button){button.dataset.mailWrite='';if((get().busy||stale)&&!button.disabled){button.disabled=true;button.dataset.mailBusyLock='';}return button;}
 function button(parent,label,fn,{glyph,primary=false,quiet=false,write=false}={}){const b=localButton(parent,label,fn);b.className=primary?'primary':quiet?'secondary mail-quiet':'secondary';b.setAttribute('aria-label',label);if(glyph)b.prepend(icon(glyph));if(write)markWrite(b);return b;}
 function link(parent,label,href,glyph,primary=false){const a=node('a',label,parent,'ui-action-link '+(primary?'primary':'secondary'));a.href=href;if(glyph)a.prepend(icon(glyph));return a;}
 function badge(parent,text,kind){return node('span',text,parent,'mail-status '+kind);}
 function lookup(id){return get().data.applicationChoices.find(a=>a.id===id);}
 function filtered(){const {data,filter}=get();if(data.mailPage)return data.messages;const q=query.trim().toLocaleLowerCase();return data.messages.filter(m=>{const a=lookup(m.applicationId);return matches(m,filter)&&(!q||[m.subject,m.sender,m.bodyPreview,a?.company,a?.title].join(' ').toLocaleLowerCase().includes(q));}).slice().reverse();}
 function commit(drawer,form,submit,notice,work,message){
  return run(async()=>{const result=await work();if(result===false)return false;drawer.markFormSaved(form);drawer.close();return {...result,message};},true,submit,notice);
 }
 function formFooter(drawer,form,label){
  const notice=node('p','',form,'mail-form-feedback');notice.role='status';notice.dataset.mailFeedback='';
  const submit=node('button',label,form,'primary');submit.type='submit';drawer.open(form);drawerFormAction(drawer,form,submit);
  const primary=drawer.footer.querySelector('[data-form-primary]');primary.classList.add('primary');markWrite(primary);return {submit,notice,primary};
 }
 async function chooseAssociation(m,trigger){
  trigger.disabled=true;
  try{
   const fresh=await readAssociation(m.id);
   if(trigger.isConnected&&get().selected===m.id)associate(m,fresh);
  }catch(error){if(trigger.isConnected)showResultToast(error.message,{error:true});}
  finally{if(trigger.isConnected)trigger.disabled=get().busy||stale;}
 }
 function associate(m,{applicationChoices:rows,applicationId,linkedApplication}){
  associationId=m.id;associationInitial=applicationId??'';associationChoice=associationInitial;
  const form=document.createElement('form');form.className='mail-association-form';form.dataset.noteObject=m.id;
  const historical=associationInitial&&!rows.some(a=>a.id===associationInitial);
  if(historical){
   const name=[linkedApplication?.company,linkedApplication?.title].filter(Boolean).join(' · ');
   node('p',linkedApplication?.removedFromMyJobs?['当前关联（已移出我的岗位）',name].filter(Boolean).join('：'):'原关联申请暂不可用',form,'mail-relation-current');
  }
  const searchBox=node('div',undefined,form,'mail-association-search');searchBox.dataset.transientControl='';
  const search=node('input',undefined,searchBox);search.type='search';search.placeholder='搜索已申请的岗位或公司';search.setAttribute('aria-label',search.placeholder);const choices=node('div',undefined,form,'mail-application-choices');
  const placeIndicator=createRadioIndicator('mail-association-indicator');
  function draw(){
   choices.replaceChildren();
   const q=search.value.trim().toLocaleLowerCase();
   const visible=rows.filter(a=>[a.company,a.title].join(' ').toLocaleLowerCase().includes(q));
   const chosen=rows.find(a=>a.id===associationChoice);
   const pinned=chosen&&!visible.some(a=>a.id===chosen.id)?chosen:null;
   const items=[...(pinned?[pinned]:[]),{id:'',title:associationInitial?'解除关联':'暂不关联申请',company:'保留邮件与已有日程'},...visible];
   let selected=null;
   for(const a of items){
    const label=node('label',undefined,choices,'mail-application-choice');
    const radio=node('input',undefined,label);
    radio.type='radio';radio.name='mail-application';radio.value=a.id;radio.checked=associationChoice===a.id;
    if(radio.checked)selected=radio;
    radio.onchange=()=>{
     associationChoice=a.id;submit.disabled=associationChoice===associationInitial;
     if(pinned){draw();Array.from(choices.querySelectorAll('input')).find(n=>n.checked)?.focus({preventScroll:true});}
     else placeIndicator(radio,true);
    };
    const copy=node('span',undefined,label);highlightSearch(node('strong',undefined,copy),a.title,a.id?q:'');highlightSearch(node('small',undefined,copy),a.company,a.id?q:'');
   }
   if(!rows.length)node('p',historical?'暂无其他可关联申请。':'暂无已有申请，可先保留为未关联邮件。',choices,'mail-helper');
   placeIndicator(selected);
  }draw();search.oninput=draw;
  const {submit,notice,primary}=formFooter(linkDrawer,form,'保存关联');
  submit.disabled=primary.disabled=true;
  form.onsubmit=e=>{e.preventDefault();if(associationChoice===associationInitial||!form.reportValidity())return;void commit(linkDrawer,form,primary,notice,()=>{
   const id=associationChoice;
   return perform(id?'link_mail':'unlink_mail',{mailId:m.id,...(id?{applicationId:id}:{})},m.targetVersion);
  },associationChoice?'岗位关联已保存':'已解除关联');};submit.dataset.mailWrite='';
 }
 function createFromMail(m){
  associationId=null;
  const form=document.createElement('form');form.className='mail-association-form';const text=m.subject+'\n'+m.body;
  const title=field(form,'岗位名称','text',(m.jobIdentification?.title??text.match(/(?:岗位|职位)(?:名称)?[：:]\s*([^\n，。；]{2,60})/)?.[1]??'').trim()),company=field(form,'公司名称','text',(m.jobIdentification?.company??text.match(/(?:公司|企业)(?:名称)?[：:]\s*([^\n，。；]{2,100})/)?.[1]??'').trim()),body=field(form,'已有资料','textarea',m.body||m.subject);title.required=true;title.maxLength=200;company.maxLength=200;body.required=true;body.maxLength=30000;body.rows=6;
  const {primary,notice}=formFooter(linkDrawer,form,'创建并关联');form.onsubmit=e=>{e.preventDefault();if(!form.reportValidity())return;void commit(linkDrawer,form,primary,notice,()=>perform('bind_mail_job',{mailId:m.id,title:title.value,company:company.value,body:body.value},m.targetVersion),'岗位已创建并关联');};
 }
 function schedule(m){
  if(m.todoId){location.href='/organizer?calendar='+encodeURIComponent(m.todoId);return;}
  const form=document.createElement('form');form.className='workbench-form mail-schedule-form';form.dataset.noteObject=m.id;
  const title=field(form,'事项标题','text',m.subject.slice(0,150));title.required=true;
  const kind=options(field(form,'事项类型','select'),[['interview','面试'],['assessment','笔试 / 测评'],['followup','投递跟进'],['todo','普通待办']],m.type==='interview'?'interview':['assessment','written_test'].includes(m.type)?'assessment':'todo');
  const pair=node('div',undefined,form,'mail-field-pair'),day=field(pair,'日期','date',m.timeEvidence?.date??''),time=field(pair,'时间','time',m.timeEvidence?.time??'');
  day.calendarCanClear=()=>!time.value;
  const knownReceived=Number.isFinite(Date.parse(m.receivedAt));
  const stage=options(field(form,'对应轮次','select'),[['','只安排日程'],...(m.stages??[]).map(n=>[n.id,n.label])],'');stage.closest('label').hidden=!(m.stages??[]).length;
  const purpose=options(field(form,'时间用途','select'),[['','请选择'],['start','开始时间'],['deadline','截止时间']],m.timeEvidence?.purpose==='unknown'?'':m.timeEvidence?.purpose??'');
  stage.onchange=()=>{const choice=(m.stages??[]).find(n=>n.id===stage.value);if(choice)kind.value=choice.type;updateScope();};kind.onchange=()=>{if(stage.value&&(m.stages??[]).find(n=>n.id===stage.value)?.type!==kind.value)stage.value='';updateScope();};purpose.onchange=()=>updateScope();
  const note=field(form,'地点 / 链接 / 准备事项','textarea',m.links?.join('\n')??'');note.maxLength=1500;
  let suggestedInstant;
  const evidence=m.timeEvidence;
  const elapsed=m.timeElapsed||evidence?.time&&Number.isFinite(evidence.offsetMinutes)&&
   Date.parse(evidence.date+'T'+evidence.time+':00Z')-evidence.offsetMinutes*60000<=Date.now();
  if(elapsed){
   day.value='';time.value='';purpose.value='';note.value='';
   node('p','邮件中的时间已过，请核对后重新填写。',form,'mail-helper');
  }else if(m.timeEvidence?.zoneNeedsConfirmation){day.value='';time.value='';node('p','邮件时区未确认，请核对后选择本地时间。',form,'mail-helper');}
  else if(m.timeEvidence?.purpose==='unknown'){day.value='';time.value='';node('p','时间用途未确认，请核对后填写。',form,'mail-helper');}
  else if(m.timeEvidence?.time&&m.timeEvidence.offsetMinutes!==null&&m.timeEvidence.offsetMinutes!==undefined){
   suggestedInstant=new Date(Date.parse(evidence.date+'T'+evidence.time+':00Z')-evidence.offsetMinutes*60000).toISOString();
   const local=localMinute(suggestedInstant);day.value=local.slice(0,10);time.value=local.slice(11);
  }
  const scope=node('p','本次仅更新本轮开始时间。',form,'mail-helper');function updateScope(){const roundStart=!!stage.value&&purpose.value==='start';title.closest('label').hidden=note.closest('label').hidden=roundStart;title.required=!roundStart;for(const [input,name] of [[day,'日期'],[time,'时间']]){const label=roundStart?name+'（必填）':name;input.required=roundStart;input.closest('label').firstChild.textContent=label;input.setAttribute('aria-label',label);}scope.hidden=!roundStart;submit.textContent=roundStart?'更新本轮开始时间':'保存安排';}
  node('p','时区：'+Intl.DateTimeFormat().resolvedOptions().timeZone,form,'mail-helper');
  const {submit,notice,primary}=formFooter(scheduleDrawer,form,'保存安排');updateScope();
  form.onsubmit=e=>{e.preventDefault();if(!form.reportValidity())return;void commit(scheduleDrawer,form,primary,notice,()=>{
   if(time.value&&!day.value)throw Error('有具体时间时请填写日期。');if(stage.value&&!purpose.value)throw Error('请选择开始时间或截止时间。');if(stage.value&&purpose.value==='start'&&!knownReceived)throw Error('邮件收件时间未记录，暂不能更新轮次开始时间。可选择“只安排日程”。');if(stage.value&&purpose.value==='start'&&(!day.value||!time.value))throw Error('本轮开始时间需选择完整日期和分钟。');
   const choice=(m.stages??[]).find(n=>n.id===stage.value);
   return perform('mail_todo',{mailId:m.id,title:title.value,type:kind.value,...(stage.value?{stageId:stage.value,timePurpose:purpose.value,timeVersion:choice.time.version,...(m.linkedTodoRevision?{todoRevision:m.linkedTodoRevision}:{})}:purpose.value?{timePurpose:purpose.value}:{}),...(day.value?{dueAt:scheduleDueAt(day.value,time.value,suggestedInstant)}:{}),...(note.value.trim()?{note:note.value.trim()}:{})},m.targetVersion);
  },stage.value&&purpose.value==='start'?'轮次开始时间已更新':day.value?'日程已安排':'待办已保存');};submit.dataset.mailWrite='';
 }
 let ignoreGeneration=0,undoIgnored=null,undoFeedback=null;
 const mailScope=()=>get().data.mailPage?.source??'';
 function discardIgnoreUndo(){
  ignoreGeneration++;undoIgnored=null;undoFeedback?.dismiss();undoFeedback=null;
 }
 async function toggleIgnored(mail,trigger,notice){
  if(get().busy||stale)return;
  const generation=ignoreGeneration,scope=mailScope(),id=mail.id,account=mail.accountId??null;
  let committed=false,undoVersion;
  await run(async()=>{
   const result=await perform('ignore_mail',{mailId:id,ignored:!mail.ignored},mail.targetVersion);
   undoVersion=result.targetVersion;
   committed=true;return {...result,message:mail.ignored?'邮件已恢复':''};
  },true,trigger,notice);
  if(!committed||generation!==ignoreGeneration||scope!==mailScope()||!root.isConnected)return;
  discardIgnoreUndo();
  if(mail.ignored||!undoVersion)return;
  const entry={id,account,scope,undoVersion};undoIgnored=entry;
  undoFeedback=showResultToast('邮件已忽略',{persistent:true,retryLabel:'撤销',retry:async()=>{
   if(undoIgnored!==entry||scope!==mailScope()||!root.isConnected||get().busy)return;
   const current=get().data.messages.find(row=>row.id===id);
   if(current&&(current.accountId??null)!==account){discardIgnoreUndo();return;}
   let restored=false;
   await run(async()=>{
    const result=await perform('ignore_mail',{mailId:id,ignored:false},entry.undoVersion);
    restored=true;return {...result,message:'邮件已恢复'};
   },true);
   if(restored&&undoIgnored===entry)discardIgnoreUndo();
  }});
 }
 function paintReader(reader,hasRows=true,pendingId){
  if(!reader)return;
  delete reader.dataset.noteObject;setNotificationView(reader,null);
  reader.removeAttribute('aria-busy');
  const back=reader.querySelector('.mail-reader-back');
  reader.replaceChildren(...(back?[back]:[]));
  const {selected,detail,readError}=pendingId?{selected:pendingId}:get();
  if(!hasRows){
   const placeholder=emptyState(reader,{title:'没有可阅读的邮件',icon:'mail'});
   placeholder.classList.add('mail-reader-unselected','mail-reader-no-messages');
  }else if(detail&&detail.id===selected){
   reading(reader,detail);
  }else if(readError){
   const box=emptyState(reader,{title:'这封邮件暂时无法读取',icon:'mail',primary:{label:'重新读取邮件',onClick:()=>void onSelect(selected)}});
   box.setAttribute('role','alert');
  }else if(selected){
   reader.setAttribute('aria-busy','true');
   const skeleton=node('div',undefined,reader,'mail-reader-skeleton');
   skeleton.role='status';
   node('span','正在读取所选邮件',skeleton,'visually-hidden');
   for(const part of ['tag','title','metadata','body','body','short']){
    node('i',undefined,skeleton,'mail-skeleton-'+part).setAttribute('aria-hidden','true');
   }
  }else{
   emptyState(reader,{title:'选择一封邮件',icon:'mail'}).classList.add('mail-reader-unselected');
  }
 }
 function describeRow(row,m){
  row.setAttribute('aria-description',[status(m),m.timeElapsed?'时间已过':'',row.querySelector('[data-mail-category]')?.textContent,m.sender,date(m.receivedAt),row.querySelector('.mail-source-name')?.textContent].filter(Boolean).join('，'));
 }
 function updateReadBadges(){
  const {data,detail}=get();
  const paint=(el,m)=>{if(el&&m){el.textContent=status(m);el.className='mail-status '+tone(m);}};
  for(const row of root.querySelectorAll('[data-mail-id]')){
   const message=data.messages.find(m=>m.id===row.dataset.mailId);
   if(!message)continue;
   row.dataset.unread=String(!message.readAt&&!message.ignored);
   paint(row.querySelector('[data-mail-state]'),message);
   describeRow(row,message);
  }
  if(detail)paint(root.querySelector('.mail-reading-pane[data-note-object="'+CSS.escape(detail.id)+'"] .mail-reader-tags .mail-status:nth-child(2)'),detail);
  for(const tab of root.querySelectorAll('[data-mail-filter]')){
   const count=data.mailPage?.tabs?.[tab.dataset.mailFilter]??data.messages.filter(message=>matches(message,tab.dataset.mailFilter)).length;
   const label=tab.dataset.label+' '+count;tab.textContent=label;tab.setAttribute('aria-label',label);
  }
 }
 // The editor stays open when focus leaves its controls (including a click
 // on blank reader space). The select consumes its own Escape first.
 document.addEventListener('keydown',event=>{
  if(event.key!=='Escape'||event.defaultPrevented||event.isComposing||document.querySelector('dialog[open]'))return;
  const editor=root.querySelector('.mail-classification:popover-open');
  if(!editor||editor.closest('[inert]'))return;
  event.preventDefault();
  closeClassification(editor);
 });
 function closeClassification(box){
  box.hidePopover();
  box.parentElement.querySelector('.mail-edit-category').focus({preventScroll:true});
 }
 function classification(tags,m){
  const opener=button(tags,'更正分类',null,{quiet:true});
  opener.className='workbench-text-link mail-edit-category';
  opener.dataset.controlKey='correct-mail';
  opener.setAttribute('aria-expanded','false');
  const box=node('div',undefined,tags,'mail-classification');
  box.popover='manual';box.role='dialog';box.setAttribute('aria-label','更正分类');
  opener.popoverTargetElement=box;
  const select=options(node('select',undefined,box),[
   ['auto','自动识别'],['interview','面试邀请'],['written_test','笔试邀请'],['assessment','测评邀请'],
   ['change','改期 / 变更'],['cancel','取消安排'],['offer','录用通知'],['rejection','拒信'],
   ['review','待确认'],['recruitment','其他招聘邮件'],['ordinary','普通邮件'],
  ],m.correctedKind||'auto');
  select.setAttribute('aria-label','邮件类别');
  const actions=node('div',undefined,box,'mail-classification-actions');
  const confirm=button(actions,'确认分类',async()=>{
   const focused=document.activeElement===confirm;
   await run(async()=>{
    const result=await perform('correct_mail',{mailId:m.id,kind:select.value},m.targetVersion);
    return {...result,message:'邮件分类已更新'};
   },true,confirm);
   // A successful refresh replaces the editor. Never steal focus from
   // a different message or a control chosen during that refresh.
   if(focused&&!confirm.isConnected&&document.activeElement===document.body&&get().detail?.id===m.id){
    root.querySelector('.mail-edit-category')?.focus({preventScroll:true});
   }
  },{write:true,primary:true});
  button(actions,'取消',()=>closeClassification(box),{quiet:true});
  box.onbeforetoggle=e=>{
   const opening=e.newState==='open';
   opener.setAttribute('aria-expanded',String(opening));
   if(opening){
    select.value=m.correctedKind||'auto';
    select.dispatchEvent(new Event('input'));
   }
  };
  box.ontoggle=()=>{if(box.matches(':popover-open'))select.focus({preventScroll:true});};
 }
 function eventFacts(head,m){
  if(m.event?.reason)node('p',m.event.reason,head,'mail-helper');
  if(m.event?.kind==='cancel'||m.event?.kind==='change')node('p','请核对原文，已有日程不会自动变更。',head,'mail-helper');
  if(!['interview','written_test','assessment'].includes(m.event?.kind)||m.timeElapsed)return;
  // Show only explicit details from this invitation. Never infer a venue
  // from a link or put display-only text into the calendar form.
  const facts=[],time=m.timeEvidence;
  if(time?.time&&!time.zoneNeedsConfirmation&&['start','deadline'].includes(time.purpose)&&Number.isFinite(time.offsetMinutes)){
   const instant=Date.parse(time.date+'T'+time.time+':00Z')-time.offsetMinutes*60000;
   if(Number.isFinite(instant))facts.push((time.purpose==='deadline'?'截止':'开始')+' · '+localMinute(new Date(instant).toISOString()).replace('T',' '));
  }
  if(m.body&&!m.truncated){
   const lines=m.body.split(/\r?\n/);
   const boundary=lines.findIndex(s=>/^\s*(?:>|-{2,}|On .*wrote:|在.*写道[：:]|发件人[：:]|From:)/i.test(s));
   const fields=lines.slice(0,boundary<0?lines.length:boundary).map(s=>s.trim())
    .filter(s=>/^(?:面试|笔试|测评)?(?:方式|地点|平台|渠道)[：:]\s*[^\s].{0,39}$/.test(s)&&!/(?:https?:|待定|另行通知|未确定)/i.test(s));
   for(const keys of [/地点[：:]/,/(?:方式|平台|渠道)[：:]/]){
    const matching=fields.filter(line=>keys.test(line));
    if(matching.length===1)facts.push(matching[0]);
   }
  }
  if(!facts.length)return;
  const strip=node('div',undefined,head,'mail-reader-facts');
  for(const fact of facts)node('span',fact,strip);
 }
 function reading(reader,m){
  setNotificationView(reader,'mail:message:'+m.id);
  reader.dataset.noteObject=m.id;const head=node('header',undefined,reader,'mail-reader-heading'),tags=node('div',undefined,head,'mail-reader-tags');badge(tags,(m.timeElapsed?m.eventLabel+' · 时间已过':m.eventLabel)||(m.recruitmentRelated?(types[m.type]??'招聘通知'):'普通邮件'),m.event?.kind==='review'?'pending':'type');badge(tags,status(m),tone(m));if(m.origin==='paste')badge(tags,'手动粘贴','quiet');
  classification(tags,m);
  const titleRow=node('div',undefined,head,'return-title-row');
  const back=reader.querySelector('.mail-reader-back');
  if(back)titleRow.append(back);
  node('h2',m.subject,titleRow);
  const metadata=node('dl',undefined,head,'mail-reader-metadata');
  for(const [label,value]of [['发件人',m.sender||'未提供发件人'],['收件时间',date(m.receivedAt)]]){
   const pair=node('div',undefined,metadata);node('dt',label,pair);node('dd',value,pair);
  }
  eventFacts(head,m);
  const canReread=m.body?.trim()&&(m.bodyTextVersion??0)<2&&m.mailbox==='INBOX'&&m.uid&&m.uidValidity&&get().data.accounts.some(a=>a.id===m.accountId&&a.authorized);
  const hasBody=!!m.body?.trim();
  if(m.truncated&&hasBody)node('p','正文未完整显示，请到原邮箱核对完整内容。',reader,'mail-helper mail-truncated');
  const body=hasBody?node('pre',m.body,reader,'mail-reader-body'):null;
  if(m.redirectLinks?.length){
   const links=node('details',undefined,reader,'mail-reader-evidence mail-extra-links');
   node('summary','邮件中的跳转链接（'+m.redirectLinks.length+'）',links);
   for(const url of m.redirectLinks)node('p',url,links).style.overflowWrap='anywhere';
  }
  if(!body&&!m.redirectLinks?.length){
    const reasons={empty:'这封邮件没有文字正文。',images:'正文以图片呈现，未加载图片。请到原邮箱查看。',attachments:'这封邮件只有附件，未下载附件。请到原邮箱查看。',encrypted:'正文已加密，当前无法解密。请到原邮箱查看。',too_large:'正文超过安全读取上限，请到原邮箱查看。',unsupported:'当前无法识别这封邮件的正文格式，请到原邮箱核对。',parse_failed:'正文解析失败，请重新读取或到原邮箱核对。'};
    const box=node('div',undefined,reader,'mail-body-status');node('p',reasons[m.bodyState]??(m.truncated?'旧缓存因邮件大小限制未读取正文。':'旧缓存未保留可显示的正文，尚不能确定原邮件是否为空。'),box);
    const account=get().data.accounts.find(a=>a.id===m.accountId);
    if(account?.authorized&&m.mailbox==='INBOX'&&m.uid&&m.uidValidity&&!['empty','images','attachments','encrypted','too_large','unsupported'].includes(m.bodyState))button(box,'重新读取正文',()=>onReadBody(m.id),{write:true});
    else if(!m.bodyState&&m.origin!=='paste')node('small','需保留原邮箱连接，才能重新读取这一封邮件。',box);
  }
  function addEvidence(parent,text){
   const quote=typeof text==='string'?text.trim():'';
   const index=body&&quote?m.body.indexOf(quote):-1;
   if(index<0||m.body.indexOf(quote,index+1)!==-1){parent.append(text??'');return;}
   const jump=node('button',text,parent,'workbench-text-link mail-evidence-quote');jump.type='button';jump.dataset.linkKind='internal';
   jump.onclick=()=>{
    if(!body.isConnected||reader.dataset.noteObject!==m.id||get().selected!==m.id)return;
    const mark=document.createElement('mark');mark.textContent=quote;mark.tabIndex=-1;
    body.replaceChildren(m.body.slice(0,index),mark,m.body.slice(index+quote.length));
    mark.focus({preventScroll:true});mark.scrollIntoView({block:'nearest'});
   };
  }
  const evidence=node('details',undefined,reader,'mail-reader-evidence');node('summary','识别依据',evidence);
  const reason=node('p',undefined,evidence);
  if(m.recruitmentRelated&&m.evidence)addEvidence(reason,m.evidence);
  else reason.textContent=m.recruitmentRelated?'通知类型仍需核实。':'未识别到招聘相关内容。';
  for(const c of m.candidates??[]){
   const line=node('p',c.company+' · '+c.title+'：',evidence);
   c.evidence.forEach((quote,i)=>{if(i)line.append('；');addEvidence(line,quote);});
   line.append('（'+(c.confidence==='suggested'?'建议核对关联':'尚不足以确定')+'）');
  }
  if(m.recruitmentRelated){
   const association=node('section',undefined,reader,'mail-reader-relation');
   const heading=node('div',undefined,association,'mail-relation-heading');heading.append(icon('job'));node('strong','关联岗位',heading);
   const current=m.linkedApplication??lookup(m.applicationId),candidates=m.jobCandidates??[];
   if(m.applicationId)node('p',current?[current.company,current.title].filter(Boolean).join(' · '):'原关联申请暂不可用',association,'mail-relation-current');
   else if(candidates.length){const list=node('div',undefined,association,'mail-relation-candidates');for(const candidate of candidates){const row=node('div',undefined,list,'mail-relation-candidate'),copy=node('div',undefined,row,'mail-relation-copy');node('strong',candidate.title,copy);if(candidate.company)node('small',candidate.company,copy);const why=node('details',undefined,copy,'mail-match-evidence');node('summary','匹配依据',why);for(const quote of candidate.evidence??[])node('p',quote,why);const bind=button(row,'绑定',()=>void run(async()=>({...await perform('bind_mail_job',{mailId:m.id,...(candidate.workspaceId?{workspaceId:candidate.workspaceId}:{opportunityId:candidate.opportunityId})},m.targetVersion),message:'岗位已绑定'}),true),{write:true});bind.setAttribute('aria-label','绑定 '+candidate.company+' · '+candidate.title);}}
   else{const identified=m.jobIdentification;if(identified?.company)node('p',identified.company,association,'mail-relation-current');node('p',identified?.company&&!identified.title?'尚未识别到岗位名称':identified?.title?'未找到与该岗位名称一致的记录':'未找到匹配岗位',association,'mail-relation-empty');}
   const tools=node('div',undefined,association,'mail-relation-tools');
   if(m.applicationId||m.hasApplicationChoices){const choose=button(tools,m.applicationId?'更换岗位':'选择已有申请',()=>void chooseAssociation(m,choose),{write:true});choose.dataset.mailAction='association';}
   if(m.applicationId){if(!current?.removedFromMyJobs)link(tools,'查看岗位','/my-jobs?panel=records&application='+encodeURIComponent(m.applicationId));}else button(tools,'创建并关联岗位',()=>createFromMail(m),{write:true});
  }
  reader.append(evidence);
  if(m.recruitmentRelated||m.todoId||canReread){
  const notice=node('p','',reader,'mail-form-feedback');notice.role='status';notice.dataset.mailFeedback='';
  const actions=node('div',undefined,reader,'mail-reader-actions');
  if(m.todoId){const a=link(actions,'查看关联日程','/organizer?calendar='+encodeURIComponent(m.todoId),'calendar',true);a.dataset.mailAction='schedule';}
  else if(m.recruitmentRelated){
   const upcoming=['interview','written_test','assessment'].includes(m.event?.kind)&&!m.timeElapsed&&!m.ignored&&m.status==='pending';
   const b=button(actions,'安排日程',()=>schedule(m),{glyph:'calendar',write:true,primary:upcoming});
   b.dataset.mailAction='schedule';
  }
  if(m.recruitmentRelated){
  const handled=button(actions,m.status==='handled'?'标记待处理':'标记已处理',()=>void run(async()=>{const result=await perform('handle_mail',{mailId:m.id,handled:m.status!=='handled'},m.targetVersion);return {...result,message:m.status==='handled'?'已恢复为待处理':'已标记为已处理'};},true,handled,notice),{glyph:'check',write:true});
  handled.dataset.controlKey='mail-handle';handled.setAttribute('aria-pressed',String(m.status==='handled'));
  const ignored=button(actions,m.ignored?'恢复邮件':'忽略邮件',()=>void toggleIgnored(m,ignored,notice),{quiet:true,glyph:'eye',write:true});
  ignored.dataset.controlKey='mail-ignore';ignored.setAttribute('aria-pressed',String(!!m.ignored));
  }
  if(canReread){
   const retry=button(actions,'重新读取正文',()=>onReadBody(m.id),{quiet:true,write:true});
   retry.title='从原邮箱读取这封邮件';retry.classList.add('mail-reader-repeat');
  }
  const bar=node('div',undefined,reader,'mail-reader-command-bar');bar.append(actions,notice);head.after(bar);
  }
 }
 return {
  filtered,updateReadBadges,
  showsMessage(id){const reader=root.querySelector('.mail-reading-pane');return (mobileReader||!matchMedia('(max-width: 760px)').matches)&&reader?.dataset.noteObject===id&&reader.checkVisibility({visibilityProperty:true});},
  paintReader(){paintReader(root.querySelector('.mail-reading-pane'));},
  revealReader(){revealPanelContent(root.querySelector('.mail-reading-pane'));},
  showReader(value=true,pendingId){
   mobileReader=value;root.dataset.mailView=value?'reader':'list';
   const selected=pendingId??get().selected;shownId=selected;
   for(const row of root.querySelectorAll('[data-mail-id]'))row.setAttribute('aria-pressed',String(row.dataset.mailId===selected));
   const reader=root.querySelector('.mail-reading-pane');
   if(reader){paintReader(reader,true,pendingId);reader.scrollTop=0;}
  },
  isEditing(){return linkDrawer.dialog.open||scheduleDrawer.dialog.open;},
  setBusy(value){for(const b of document.querySelectorAll('.mail-workspace-a [data-mail-write],.mail-action-dialog [data-mail-write]')){if((value||stale)&&!b.disabled){b.disabled=true;b.dataset.mailBusyLock='';}else if(!value&&!stale&&b.hasAttribute('data-mail-busy-lock')){b.disabled=false;delete b.dataset.mailBusyLock;}}},
  refreshFailure(){stale=true;this.setBusy(true);if(!root.querySelector('.mail-refresh-error')){const alert=node('div',undefined,root,'mail-refresh-error');alert.role='alert';node('span','已保存，邮件列表尚未刷新。',alert);button(alert,'重新读取邮箱',onReload);root.querySelector('.mail-workspace-heading')?.after(alert);}},
  clearRefreshFailure(){stale=false;},
  query:()=>query,
  capture(){const search=root.querySelector('.mail-search input'),focus=document.activeElement;return {selected:shownId,list:root.querySelector('.mail-reading-list')?.scrollTop??0,reader:root.querySelector('.mail-reading-pane')?.scrollTop??0,search:focus===search,start:search?.selectionStart,end:search?.selectionEnd,sourceFocus:!!focus?.closest('.mail-source-filter'),filterFocus:!!focus?.closest('[data-mail-filter]'),row:focus?.closest('.mail-list-row')?.dataset.mailId,pageDirection:focus?.closest('.mail-pagination button')?.dataset.pageDirection};},
  restore(view){const list=root.querySelector('.mail-reading-list'),reader=root.querySelector('.mail-reading-pane');if(list)list.scrollTop=view?.pageDirection?0:view?.list??0;if(reader)reader.scrollTop=view?.selected===get().selected?view?.reader??0:0;if(view?.search){const search=root.querySelector('.mail-search input');search?.focus({preventScroll:true});try{search?.setSelectionRange(view.start,view.end);}catch{}}else if(view?.sourceFocus){
   requestAnimationFrame(()=>{
    if(document.activeElement!==document.body)return;
    const source=root.querySelector('.mail-source-filter');
    (source?.querySelector('[role=combobox]')??source?.querySelector('select'))?.focus({preventScroll:true});
   });
  }else if(view?.filterFocus){root.querySelector('[data-mail-filter][aria-pressed=true]')?.focus({preventScroll:true});}else if(view?.pageDirection){list?.focus({preventScroll:true});}else if(view?.row){const row=root.querySelector('[data-mail-id="'+CSS.escape(view.row)+'"]');if(row?.getClientRects().length)row.focus({preventScroll:true});else reader?.querySelector('.mail-reader-back')?.focus({preventScroll:true});}},
  render(keepReading=false){
   if(undoIgnored&&undoIgnored.scope!==mailScope())discardIgnoreUndo();
   root.classList.add('mail-workspace-a');root.dataset.mailView=mobileReader?'reader':'list';const {data,detail,selected,filter,page,readError}=get();shownId=selected;updateTourInventory('mail',data.mailPage?.tabs?.all??data.messages?.length,filter==='all'&&!readError);
   const head=node('div',undefined,root,'mail-workspace-heading'),identity=node('div',undefined,head,'mail-workspace-identity'),mark=node('span',undefined,identity,'mail-workspace-mark');mark.append(icon('mail'));node('h2','收件箱',identity);const tools=node('div',undefined,head,'mail-workspace-tools');
   const running=!!data.mailRunning.length||hasSyncPending(),sync=button(tools,running?'同步详情':'同步邮件',onSync,{glyph:'sync'});sync.dataset.mailSync='';sync.disabled=!running&&!data.accounts.some(a=>a.authorized&&a.active!==false);sync.title=running?'查看同步进度或停止同步':!data.accounts.length?'到“管理邮箱”添加邮箱':'选择邮箱并同步';
   button(tools,'管理邮箱',onManage,{glyph:'settings'}).dataset.tourAnchor='mail-accounts';button(tools,'粘贴邮件',onPaste,{glyph:'plus'});
   const filters=node('div',undefined,root,'mail-workspace-filters');
   const addresses=new Map(data.accounts.map(a=>['account:'+a.id,a.email]));
   const sourceField=node('div',undefined,filters,'mail-source-filter');
   const sourceSelect=node('select',undefined,sourceField);
   sourceSelect.setAttribute('aria-label','邮箱');sourceSelect.dataset.menuMinWidth='350';
   sourceSelect.add(new Option('全部邮箱',''));
   for(const source of data.mailPage?.sources??[])sourceSelect.add(new Option(addresses.get(source.key)??source.label,source.key));
   sourceSelect.value=data.mailPage?.source??'';
   sourceSelect.onchange=()=>{discardIgnoreUndo();mobileReader=false;onSource(sourceSelect.value);};
   const tabs=node('nav',undefined,filters,'mail-filter-tabs');tabs.setAttribute('aria-label','邮件范围');
   for(const [value,label]of [['all','全部邮件'],['relevant','求职相关'],['unread','未读'],['read','已读'],['ignored','已忽略']]){
    const b=button(tabs,label+' '+(data.mailPage?.tabs[value]??data.messages.filter(m=>matches(m,value)).length),()=>{
     mobileReader=false;onFilter(value);
    });b.dataset.mailFilter=value;b.dataset.label=label;b.setAttribute('aria-pressed',String(filter===value));
   }
   const searchLabel=node('label',undefined,filters,'mail-search');const search=node('input',undefined,searchLabel);search.type='search';search.maxLength=500;search.placeholder='搜索主题、发件人或岗位';search.setAttribute('aria-label','搜索招聘邮件');search.value=query;search.oninput=()=>{query=search.value.slice(0,500);search.value=query;writeViewState('mailbox',{query});mobileReader=false;onPage(1,true);};
   const rows=filtered(),total=data.mailPage?.total??rows.length,pages=Math.max(1,Math.ceil(total/30)),currentPage=Math.max(1,Math.min(page,pages));
   const layout=node('div',undefined,root,'mail-reading-layout'),column=node('section',undefined,layout,'mail-correspondence');column.setAttribute('aria-label','招聘往来');const caption=node('header',undefined,column,'mail-list-caption');node('span','招聘往来',caption);node('span',total+' 封',caption);
   const actions=data.mailPage?.tabs.actions??0;
   if(actions||filter==='actions'){
    const toggle=button(caption,'待核对事项 '+actions,()=>{
     mobileReader=false;onFilter(filter==='actions'?'all':'actions');
    },{quiet:true});
    toggle.dataset.mailFilter='actions';toggle.dataset.label='待核对事项';
    toggle.setAttribute('aria-pressed',String(filter==='actions'));
    toggle.setAttribute('aria-controls','recruitment-messages');
   }
   const list=node('div',undefined,column,'mail-reading-list');list.id='recruitment-messages';
   list.addEventListener('keydown',event=>{
    if(event.altKey||event.metaKey||event.ctrlKey||event.shiftKey||event.isComposing||!event.target.matches('.mail-list-row'))return;
    const step=event.key==='ArrowDown'?1:event.key==='ArrowUp'?-1:0;
    if(!step)return;
    event.preventDefault();
    const next=step>0?event.target.nextElementSibling:event.target.previousElementSibling;
    if(next?.matches('.mail-list-row')){next.focus({preventScroll:true});next.scrollIntoView({block:'nearest'});}
   });
   list.setAttribute('role','region');list.setAttribute('aria-label','邮件列表');
   if(!rows.length){if(!keepReading){mobileReader=false;root.dataset.mailView='list';}const hasMail=(data.mailPage?.tabs.all??data.messages.length)>0,scope=data.mailPage?.source,failed=data.accounts.filter(a=>!scope||scope==='account:'+a.id).some(a=>!a.authorized||['reauthorize','sync_failed','connection_failed','failed'].includes(a.lastStatus));emptyState(list,{title:query?'没有符合条件的邮件':hasMail?'当前分类没有邮件':failed?'邮箱同步未完成':'暂无已保存邮件',icon:'mail',description:!query&&!hasMail&&failed?'查看连接状态与原因，已保存的邮件仍保留。':undefined,primary:query?{label:'清空搜索',onClick:()=>{query='';writeViewState('mailbox',{query});onPage(1);root.querySelector('.mail-search input')?.focus({preventScroll:true});}}:hasMail?{label:'清空筛选',onClick:()=>{onFilter('all');root.querySelector('.mail-search input')?.focus({preventScroll:true});}}:{label:data.accounts.length?'查看同步状态':'添加邮箱',onClick:data.accounts.length?onManage:onAdd}}).classList.add('mail-list-empty-state');}
   const populated=new Set(data.accounts.filter(a=>a.mailCounts?.all!==0).map(a=>'account:'+a.id));
   const showAccounts=!data.mailPage?.source&&(data.mailPage?.sources??[])
    .filter(s=>s.key.startsWith('account:')&&(!addresses.has(s.key)||populated.has(s.key))).length>1;
   for(const m of (data.mailPage?rows:rows.slice((currentPage-1)*30,currentPage*30))){
    const row=node('article',undefined,list,'mail-list-row');
    row.dataset.mailId=m.id;row.dataset.unread=String(!m.readAt&&!m.ignored);
    rowAction(row,()=>{
     if(m.id!==get().selected)root.querySelector('.mail-classification:popover-open')?.hidePopover();
     void onSelect(m.id);
    },m.subject);row.role='button';row.setAttribute('aria-pressed',String(m.id===selected));
    const content=node('div',undefined,row,'mail-list-copy'),title=node('div',undefined,content,'mail-list-title');
    highlightSearch(node('h3',undefined,title),m.subject,query);
    const category=m.eventLabel||(m.relevant?(types[m.type]??'招聘通知'):'普通邮件');
    const badges=node('span',undefined,title,'mail-list-badges');
    badge(badges,status(m),tone(m)).dataset.mailState='';
    badge(badges,m.event?.kind==='review'?'待确认':category,m.event?.kind==='review'?'pending':'type').dataset.mailCategory='';
    const metadata=node('div',undefined,content,'mail-list-meta');
    const sender=node('span',undefined,metadata,'mail-list-sender');
    highlightSearch(sender,m.sender||'未提供发件人',m.sender?query:'');sender.title=sender.textContent;
    if(m.timeElapsed)badge(metadata,'时间已过','quiet');
    const stamp=date(m.receivedAt);
    const received=node('time',stamp.split(' ')[0],metadata);received.title=stamp;
    if(m.bodyPreview)highlightSearch(node('p',undefined,content,'mail-list-excerpt'),m.bodyPreview,query);
    if(showAccounts&&m.origin!=='paste'&&m.sourceLabel){
     const address=addresses.get('account:'+m.accountId)??m.sourceLabel;
     node('span',address,content,'mail-source-name').title=address;
    }
    describeRow(row,m);
   }
   const reader=node('section',undefined,layout,'mail-reading-pane');reader.setAttribute('aria-label','邮件原文与处理');const back=button(reader,'返回邮件列表',()=>{mobileReader=false;root.dataset.mailView='list';revealPanelContent(column);root.querySelector('[data-mail-id="'+CSS.escape(shownId??'')+'"]')?.focus({preventScroll:true});},{quiet:true,glyph:'back'});back.classList.add('mail-reader-back');
   paintReader(reader,Boolean(rows.length||keepReading&&selected));
   if(rows.length&&pages>1){
    const pager=node('nav',undefined,list,'mail-pagination');pager.setAttribute('aria-label','邮件分页');
    const previous=button(pager,'上一页',()=>onPage(currentPage-1));previous.disabled=currentPage===1;previous.dataset.pageDirection='previous';
    const position=node('span','第 '+currentPage+' / '+pages+' 页',pager);position.tabIndex=-1;
    const next=button(pager,'下一页',()=>onPage(currentPage+1));next.disabled=currentPage===pages;next.dataset.pageDirection='next';
    pagerAtListEnd(list,pager);
   }if(stale)this.refreshFailure();
  }
 };
}
