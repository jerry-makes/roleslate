import {revealJobPanel} from './job-panel-read.mjs';
import {showReadPlaceholder} from './read-state.mjs';
import {updateTourInventory} from './product-tour-examples.mjs';
import {watchActionFeedback} from './action-feedback.mjs';
import {removeSurface,reducedSurfaceMotion} from './surface-motion.mjs';
import {makeElement as el,showResultToast} from './ui-surfaces.mjs';
import {jobResumeDetailHref,readJobResumeEntry,bindExistingResume,preferredJobResume} from './resume-edit-transition.mjs';
import {applicationTimeline,journeyProgressRecords} from './job-journey.mjs';
import {renderManagedAnalysis} from './managed-analysis.mjs';
import {applicationRecordActions} from './application-record-actions.mjs';
import {renderJobMailPanel,releaseJobMailPanel} from './job-mail-panel.mjs';
import {linkedResumePreview} from './linked-resume-preview.mjs';
import {createJourneyEditor} from './journey-editor.mjs';
import {createAutosave} from './autosave.mjs';
import {jobSections,jobFactRows,jobSourceSummary} from './job-presentation.mjs';
import {confirmAction,chooseAction,emptyState,protectNavigation} from './ui-surfaces.mjs';
import {requestJson,checkedProfileKey} from '/request-json.mjs';
import {renderCalendar,renderAgenda,scheduleForm,dayKey} from '/calendar-client.mjs';
import {installFloatingNotes} from '/floating-notes.mjs';
import {createDrawer} from '/workbench-drawer.mjs';
import {mountTimeRoute,jobProgress,primaryJobAction,actionTime,careerViewIcon,careerPanelSymbol} from '/time-route-view.mjs';
const statuses={following:'关注',preparing:'准备投递',applied:'已投递',assessment:'笔试',interview:'面试',offer:'Offer',closed:'已结束'};
const btn=(parent,label,action)=>{const n=el(parent,'button',label,'secondary');n.type='button';n.onclick=action;return n;};
const link=(parent,label,href)=>{const n=el(parent,'a',label,'workbench-text-link');n.href=href;return n;};
const label=row=>[row.company,row.title].filter(Boolean).join(' · ');
const display=value=>value?new Date(value).toLocaleString('zh-CN'):'未设置时间';
const select=(form,title,options,value='')=>{const l=el(form,'label',title),s=el(l,'select');s.setAttribute('aria-label',title);for(const [key,name]of options)s.append(new Option(name,key));s.value=value;return s;};
const submit=(form,text)=>{const b=el(form,'button',text);b.type='submit';return b;};
const disclosure=(root,title)=>{const d=el(root,'details');el(d,'summary',title);return d;};
const errorText=error=>error.profileChanged?error.message:({career_revision_conflict:'记录已更新，请重新打开后再保存。',career_item_not_found:'记录已不存在，请刷新。',career_job_not_found:'岗位已变化，请重新打开。',no_active_evidence:'还没有可用于简历的真实经历，请先到“我的经历”整理并确认。',variant_required:'此岗位还没有简历。',invalid_career_input:'请检查内容、长度和日期。',current_reviewed_resume_required:'关联简历已变化，请重新选择，或暂不记录版本。',application_revision_conflict:'申请记录已更新，请重新打开后再保存。'})[error.message]??'未保存，输入仍保留，请重试。';

/** @param {HTMLElement} root
 * @param {{organizer?:boolean,initialRead?:Promise<{jobs:ReturnType<typeof import('../resume-job-index.mjs').jobsWithResumeStatus>}>}} [options]
 */
export async function mountCareerManager(root,{organizer=false,initialRead}={}){
  if(root.dataset.mounted)return;root.dataset.mounted='true';root.replaceChildren();root.classList.add('career-manager');
  const profileKey=localStorage.getItem('career-profile-local-key');
  const api=async (path='',body,signal)=>requestJson('/api/profile/career'+path,{signal,method:body===undefined?'GET':'POST',headers:{'x-profile-key':checkedProfileKey(profileKey),...(body===undefined?{}:{'content-type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const appEdit=async (body,signal)=>requestJson('/api/profile/applications/edit',{signal,method:'POST',headers:{'x-profile-key':checkedProfileKey(profileKey),'content-type':'application/json'},body:JSON.stringify(body)});
  const status=el(root,'p','','status');status.role='status';status.setAttribute('aria-live','polite');watchActionFeedback(status);
  const head=el(root,'div','','actions');
  let data,activeKey=new URLSearchParams(location.search).get('opportunity');if(activeKey)activeKey='o:'+activeKey;
  let workspaceKey=new URLSearchParams(location.search).get('job'),applicationKey=new URLSearchParams(location.search).get('application'),openRecords=({records:'投递记录',analysis:'岗位判断',info:'岗位信息',resume:'简历',mail:'招聘邮箱',progress:'概览'})[new URLSearchParams(location.search).get('panel')],deepLinkNotice='';
  let busy=false,editsDirty=false,needsReload=false,reloadNotice=null;
  root.addEventListener('input',event=>{if(event.target.closest('form')&&!event.target.closest('[data-journey]'))editsDirty=true;});
  const list=el(root,'section');let detail=el(root,'section');detail.hidden=true;const windows=new Map(),journeyDrafts=new Map();protectNavigation(()=>[...journeyDrafts.values()].some(editor=>editor.isDirty()));
  let lastOpenedKey=activeKey,lastManagementEntryTab='概览';
  let manager=null,returnToProgress=null,resourceContext=null;
  const inlineRoute=!organizer&&location.pathname==='/my-jobs';let inlineState=null,inlineRequested=true;
  const automaticForms=new Set(),autoRequests=new Map();let writeTail=Promise.resolve();
  function registerAutosave(save){automaticForms.add(save);const dispose=save.dispose;save.dispose=()=>{automaticForms.delete(save);dispose();};return save;}
  const forgetRequest=id=>{
    autoRequests.delete(id);
    try{sessionStorage.removeItem('career-pending-write:'+profileKey+':'+id);}catch{}
  };
  function flashSavedStage(key){
    if(!key||organizer||reducedSurfaceMotion())return;
    const row=list.querySelector('.time-all-row[data-job-key="'+CSS.escape(key)+'"]');
    if(!row)return;
    row.getAnimations().filter(a=>a.id==='stage-saved').forEach(a=>a.cancel());
    row.animate([{boxShadow:'inset 0 0 0 2px var(--selection-border)',backgroundColor:'var(--selection-bg)'},{}],
      {duration:620,easing:'ease-out',id:'stage-saved'});
  }
  async function autoWork(id,makeRequest,signal){
    const work=writeTail.catch(()=>{}).then(async()=>{
      signal?.throwIfAborted();
      const key='career-pending-write:'+profileKey+':'+id;let request=autoRequests.get(id);if(!request){try{request=JSON.parse(sessionStorage.getItem(key));}catch{}request??=makeRequest();autoRequests.set(id,request);try{sessionStorage.setItem(key,JSON.stringify(request));}catch{}}
      let result;
      try{result=request.application?await appEdit(request.body,signal):await api('/edit',request.body,signal);}
      catch(error){
        if((request.application&&['invalid_application_input','invalid_application_url','invalid_application_date'].includes(error.body?.error))||(['calendar','todos'].includes(request.body.kind)&&error.body?.error==='invalid_career_input')){
          throw Object.assign(Error(errorText(error)),{inputRejected:true});
        }
        throw error;
      }
      const fresh=await api('',undefined,signal);signal?.throwIfAborted();fresh.save=body=>api('/edit',body);
      // A repeated mutation can acknowledge an older write while returning the
      // latest application. Do not send queued edits against a different revision.
      if(request.application){
        const eventWrite=['add_event','edit_event'].includes(request.body.operation);
        const saved=result.application;
        const current=fresh.jobs.find(j=>j.application?.id===request.body.application_id)?.application;
        if(!current||saved?.id!==current.id||saved.revision!==request.body.expected_revision+1||
           current.revision!==saved.revision||(eventWrite&&!saved.events.some(e=>e.id===saved.saved_event_id)))
          throw Error('application_revision_conflict');
      }
      const body=request.body;
      const previous=body.operation==='journey'?data.jobs.find(r=>r.application?.id===body.application_id):
        body.initialJourney?data.jobs.find(r=>r.key===body.jobKey):null;
      const from=previous?.application?.status??'following';
      fresh.jobs=fresh.jobs.map(next=>{const prior=data.jobs.find(j=>j.key===next.key);return prior?Object.assign(prior,next):next;});Object.assign(data,fresh);forgetRequest(id);
      for(const row of data.jobs)routeView?.previewJourney(row.key,row.application,false);
      if(previous&&from!==(previous.application?.status??'following')&&fresh.jobs.includes(previous))
        flashSavedStage(previous.key);
      const recent=inlineState?.panel.querySelector('.mj-recent');if(recent)renderRecentProgress(recent,inlineState.row.application);
      document.dispatchEvent(new CustomEvent('career-data-changed',{detail:{source:root}}));return result;
    });writeTail=work;try{return await work;}catch(error){if(error.inputRejected)throw error;throw Error(errorText(error));}
  }
  function autoApplication(row,operation,values,id,signal){return autoWork(id,()=>{const app=row.application,w=row.workspace,body={application_id:app.id,job_workspace_id:w.id,expected_revision:app.revision,expected_workspace_updated_at:w.updated_at,operation,data:values,mutationId:id};return{application:true,body};},signal).then(result=>result.application);}
  async function flushAutomatic(){for(const save of automaticForms)if(!save.disposed&&save.dirty()&&!await save.flush())return false;return true;}
  function automaticSchedule(form,slot){
    const identity=form.buildRequest(form.readValues());
    const automatic=registerAutosave(createAutosave({host:form,profileKey,forgetRequest,storageKey:'schedule:'+(slot??identity.id??identity.jobKey+':'+(identity.stageId??'next')),restore:form.restoreValues,read:form.readValues,valid:form.validate,write:(values,id,signal)=>autoWork(id,()=>{const body={...form.buildRequest(values),mutationId:id};return{body};},signal),accept:(result,values)=>{
      const item=data.calendar.find(n=>n.id===result.calendarId);
      // A replayed receipt proves the earlier write, not that it is still current.
      if(!item||!form.matchesSaved(item,values))throw Error('安排已在其他地方更改，请核对后再编辑。');
      form.acceptSaved(item);manager?.markFormSaved(form);
    }}));
    form.automatic=automatic;form.onsubmit=e=>{e.preventDefault();void automatic.flush();};return automatic;
  }
  const formSignature=form=>JSON.stringify([...form.querySelectorAll('input,select,textarea')].filter(n=>!n.closest('dialog')).map(n=>[n.name,n.type==='checkbox'||n.type==='radio'?n.checked:n.value]));
  root.addEventListener('focusin',e=>{const f=e.target.closest('.mj-panel form');if(inlineState&&f&&!inlineState.baselines.has(f))inlineState.baselines.set(f,formSignature(f));});
  root.addEventListener('input',e=>{const f=e.target.closest('.mj-panel form');if(inlineState&&f){inlineState.form=f;inlineState.touched=true;editsDirty=!!inlineState.editor?.isDirty()||[...inlineState.baselines].some(([form,base])=>form.isConnected&&formSignature(form)!==base);}});
  // Only an explicit, unsubmitted library choice can be kept across tab changes.
  const pendingLinks=new Map();
  function rememberLink(form){
    const select=form.querySelector('select');
    if(!select||form.automatic||!form.matches('.resume-link-form')||!select.value.startsWith('independent:'))return false;
    const revision=form.linkRevisions?.get(select.value);
    if(revision==null)return false;
    pendingLinks.set(inlineState.row.key,{value:select.value,revision,initial:form.initialLink});
    return true;
  }
  const dirtyInlineForms=()=>inlineState?.touched?[...inlineState.baselines].filter(([f,base])=>f.isConnected&&!f.automatic&&!(inlineRoute&&f.hasAttribute('data-journey'))&&formSignature(f)!==base).map(([f])=>f):[];const inlineDirty=()=>dirtyInlineForms().length>0;
  if(inlineRoute){protectNavigation(inlineDirty);document.addEventListener('click',e=>{const a=e.target.closest('a[href]');if(!a||a.closest('dialog')||a.target==='_blank'||a.hasAttribute('download')||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.defaultPrevented||!inlineDirty()&&![...journeyDrafts.values()].some(e=>e.isDirty()))return;e.preventDefault();e.stopImmediatePropagation();void settleInline().then(ok=>{if(ok)location.href=a.href;});},true);}
  function windowFor(tab){
    if(windows.has(tab))return windows.get(tab);
    const content=el(root,'section');content.hidden=true;
    const drawer=createDrawer(tab==='概览'?'管理岗位':({'岗位判断':'岗位分析','简历':'简历','投递记录':'投递记录','岗位信息':'岗位信息','招聘邮箱':'招聘邮箱','轮次日程':'日程安排'})[tab],()=>{content.hidden=true;editsDirty=false;if(status.textContent==='已保存')status.textContent='';const back=tab!=='概览'&&returnToProgress?.jobKey===content.dataset.jobKey?returnToProgress:null;returnToProgress=null;if(back){activeKey=back.jobKey;managerTab='概览';lastManagementEntryTab='概览';requestAnimationFrame(()=>{if(activeKey!==back.jobKey||managerTab!=='概览')return;renderDetail();detail.querySelector('[data-journey-task="'+CSS.escape(back.task)+'"]')?.focus({preventScroll:true});if(back.assistantOpen&&!document.querySelector('#job-agent[data-open=true]'))manager.header.querySelector('#agent-open')?.click();});return;}activeKey=inlineState?.row.key??null;if(inlineState)managerTab=inlineState.tab;if(tab==='概览')journeyDrafts.delete(content.dataset.jobKey);if(needsReload)offerCalendarReload();if(!routeView?.restoreContext())document.dispatchEvent(new CustomEvent('career-job-selected',{detail:{jobOpportunityId:null,workspaceId:null}}));},status,{unsavedCopyId:({'概览':'P103','岗位判断':'P144','简历':'P104','投递记录':'P105','岗位信息':'P106','轮次日程':'P107'})[tab]??'P103',centered:true,saveOnClose:false,preserveScroll:true,canClose:()=>!busy,beforeClose:inlineRoute?async()=>{const save=content.querySelector('.journey-schedule-form')?.automatic;if(save&&!await save.requestClose())return false;return flushAutomatic();}:undefined,isDirty:()=>inlineRoute&&tab!=='岗位判断'?false:tab==='概览'?content.journeyEditor?.isDirty():undefined,onDiscard:()=>{if(tab==='概览'){journeyDrafts.delete(content.dataset.jobKey);content.journeyEditor?.reset();}},restoreFocus:()=>list.querySelector('.density-detail [data-management-tab="'+CSS.escape(tab)+'"]')});
    drawer.dialog.classList.add('career-manager',...(tab==='简历'?[]:['career-coordinated-dialog']));drawer.dialog.dataset.managementWindow=tab;drawer.dialog.id='career-window-'+windows.size;
    if(['简历','岗位信息'].includes(tab))drawer.dialog.dataset.agentDisabled='true';const slot=drawer.footer.querySelector('[data-agent-slot]');if(['简历','岗位信息'].includes(tab))slot?.remove();else if(slot)drawer.header.insertBefore(slot,drawer.header.querySelector('.drawer-close'));
    const cancel=drawer.footer.querySelector(':scope>button');cancel.classList.add('time-footer-cancel');
    const save=btn(drawer.footer,'保存修改',()=>{if(manager===drawer)editingForm?.requestSubmit();});save.className='primary time-footer-save';save.hidden=true;
    content.addEventListener('submit',event=>{submittingForm=event.target;queueMicrotask(()=>submittingForm=null);},true);
    content.addEventListener('input',event=>{if(!event.target.closest('[data-journey]'))editsDirty=true;editingForm=event.target.closest('form');syncFooter();});
    content.addEventListener('focusin',event=>{if(event.target.closest('form'))editingForm=event.target.closest('form');syncFooter();});content.addEventListener('toggle',syncFooter,true);
    const value={drawer,content,save};if(tab==='简历')value.preview=linkedResumePreview(drawer,{mount:journeyViews.mountLinkedResume,canEdit:async(parent=drawer.dialog)=>{if(inlineRoute&&!await settleInline())return false;if(busy)return false;if(drawer.isDirty()||[...journeyDrafts.values()].some(e=>e.isDirty())){showResultToast('先保存岗位进度和简历关联，再进入简历制作。',{status:'warning'});return false;}return true;}});windows.set(tab,value);return value;
  }
  const extras=el(root,'section');extras.hidden=!organizer;
  let calendarState,routeView,managerTab='概览',editingForm;
  let footerSave,submittingForm;
  function syncFooter(){if(!footerSave||!manager)return;manager.footer.hidden=managerTab==='岗位信息';if(inlineRoute&&managerTab!=='岗位判断'){footerSave.hidden=true;manager.footer.querySelector('.time-footer-cancel').textContent='关闭';return;}const visible=editingForm?.isConnected&&editingForm.getClientRects().length&&!editingForm.closest('.analysis-answer-form'),journey=editingForm?.hasAttribute('data-journey'),dirty=journey?detail.journeyEditor?.isDirty():editingForm?.classList.contains('resume-link-form')?!editingForm.querySelector('button[type=submit]')?.disabled:true;footerSave.hidden=!visible;
    if(journey)footerSave.dataset.reserveLabel='保存修改';
    else if(editingForm?.classList.contains('resume-link-form'))footerSave.dataset.reserveLabel='关联此简历';
    else delete footerSave.dataset.reserveLabel;
    footerSave.disabled=busy||needsReload||journey&&!dirty||!!editingForm?.querySelector('button[type=submit]:disabled');footerSave.textContent=journey?(busy?'保存中':dirty?'保存修改':'已保存'):visible?(editingForm.querySelector('button[type=submit]')?.textContent??'保存'):'保存';footerSave.setAttribute('aria-label',footerSave.textContent);manager.footer.querySelector('.time-footer-cancel').textContent=visible&&dirty?'取消':'关闭';}
  let journeyViews;
  async function load(){
    updateTourInventory(organizer?'calendar':'follow',undefined);
    const first=initialRead;initialRead=undefined;
    const [snapshot,components]=await Promise.all([first??api(),import('./appearance-page.mjs')]);
    journeyViews=components;
    data=snapshot;data.profileKey=profileKey;needsReload=false;reloadNotice?.dismiss?.();reloadNotice=null;for(const area of document.querySelectorAll('.managed-reload-actions'))area.remove();data.save=body=>api('/edit',body);
    if(applicationKey){const row=data.jobs.find(r=>r.application?.id===applicationKey);if(row)activeKey=row.key;else{activeKey=null;workspaceKey=null;openRecords=false;deepLinkNotice='原申请对应的岗位不在当前列表中，未打开其他岗位的记录。';}applicationKey=null;}
    if(workspaceKey){if(!activeKey)activeKey=data.jobs.find(r=>r.workspace?.id===workspaceKey)?.key;workspaceKey=null;}
    if(openRecords){if(data.jobs.some(row=>row.key===activeKey)){managerTab=openRecords;lastManagementEntryTab=managerTab;}else{activeKey=null;if(!deepLinkNotice)deepLinkNotice='未找到原岗位，未打开其他岗位的记录。';}openRecords=false;}render();
  }
  function offerCalendarReload(){
    reloadNotice?.dismiss?.();
    reloadNotice=showResultToast(status.textContent||'暂时无法读取，请重试。',{error:true,persistent:true,dismissible:false,retry:async()=>{
      showReadPlaceholder(status,organizer?'正在读取日程…':'正在读取岗位…');if(!data)root.dataset.loadState='loading';root.setAttribute('aria-busy','true');
      try{await load();needsReload=false;status.textContent='';root.dataset.loadState='ready';}
      catch{status.textContent=needsReload?(organizer?'已保存，重新读取日程列表':'已保存，重新读取岗位列表'):(organizer?'日程暂时无法读取，请重试。':'岗位暂时无法读取，请重试。');if(!data)root.dataset.loadState='error';offerCalendarReload();}
      finally{root.removeAttribute('aria-busy');syncFooter();}
    }});
  }
  const actionCancelled=Symbol('cancelled');
  let preparationFailure;
  async function action(work,success="已保存",targetForm,preparationKey){if(busy||needsReload)return false;const savedForm=targetForm??submittingForm??document.activeElement?.closest('form');if(manager?.dialog.open&&manager.hasChangesOutside(savedForm)&&!await confirmAction('此次操作会刷新岗位详情，其他表单尚未保存的修改将放弃。继续？',{copyId:"P014"}))return false;busy=true;syncFooter();status.textContent=(organizer||inlineRoute||savedForm?.hasAttribute('data-journey')||savedForm?.classList.contains('resume-link-form'))?'':'正在保存…';const initiator=document.activeElement;
    const scope=manager?.dialog.open?manager.body:savedForm??initiator?.closest('dialog[open]')??(organizer?initiator?.closest('article'):inlineState?.panel);
    // A modal owns its fields. A list action owns its trigger, not the filters and navigation.
    const controls=scope?[...scope.querySelectorAll('button,input,select,textarea')]:[];
    if(initiator?.matches('button,input[type=checkbox]')&&root.contains(initiator))controls.push(initiator);
    const disabledControls=new Map(controls.map(button=>[button,button.disabled]));
    scope?.setAttribute('aria-busy','true');
    for(const button of disabledControls.keys())button.disabled=true;
    let waiting;
    const finishNavigation=inlineRoute&&!manager?.dialog.open?routeView?.holdNavigation(()=>{
      waiting=showResultToast('正在保存，完成后继续。',{status:'info',persistent:true,dismissible:false});
      waiting.style.pointerEvents='none';
    }):undefined;
    let saved=false;
    try{if(await work()===actionCancelled)return false;saved=true;
      if(preparationKey&&preparationFailure?.key===preparationKey){
        preparationFailure.notice.dismiss();preparationFailure=null;
      }
      manager?.markFormSaved(savedForm);editsDirty=false;await load();
      status.textContent='';if(success)showResultToast(success);document.dispatchEvent(new Event('career-data-changed'));}
    catch(error){if(saved){needsReload=true;status.textContent=(success||'操作已完成')+(organizer?'，重新读取日程列表':'，重新读取岗位列表');offerCalendarReload();}else{status.textContent='';if(!error.reviewed){
        const notice=showResultToast(errorText(error),{error:true,persistent:true});
        if(preparationKey)preparationFailure={key:preparationKey,notice};
      }}}
    finally{busy=false;scope?.removeAttribute('aria-busy');for(const [button,disabled]of disabledControls)if(button.isConnected)button.disabled=disabled||!!(needsReload&&manager?.body.contains(button)&&!button.hasAttribute('data-career-reload'));syncFooter();
      waiting?.dismiss();
      const paused=finishNavigation?.(saved&&!needsReload);
      if(paused==='search')showResultToast(needsReload?'已保留搜索词，重新读取后按回车筛选。':'搜索词已保留，按回车筛选。',{status:'info'});
      else if(paused)showResultToast('已停留在当前页面。',{status:'info'});
    }
    return saved&&!needsReload;
  }
  let removingJob=false;
  async function removeManagedJob(row){
    if(removingJob||busy||needsReload)return false;
    removingJob=true;
    try{
      const request={operation:'set_managed',jobKey:row.key,inMyJobs:false};
      const ok=await action(async()=>{
        if(row.canRemoveFromPool){
          const reply=await api('/edit',{...request,reversibleOnly:true});
          if(!reply.requiresConfirmation)return;
        }
        if(!await confirmAction('',{copyId:'P015',danger:true,parent:manager?.dialog?.open?manager.dialog:document.body}))return actionCancelled;
        await api('/edit',{...request,confirmed:true});
      },'已从我的岗位移除');
      if(ok){if(manager?.dialog.open)manager.close();status.textContent='';}
      return ok;
    }finally{removingJob=false;}
  }
  function render(){
    updateTourInventory(organizer?'calendar':'follow',organizer?data.calendar?.length:data.jobs.length);
    root.dataset.jobCount=String(data.jobs.length);root.dataset.loadState='ready';
    if(organizer){list.replaceChildren();detail.replaceChildren();}extras.replaceChildren();
    if(organizer){list.hidden=true;detail.hidden=true;renderOrganizer(extras);return;}
    routeView??=mountTimeRoute(list,{statuses,autoSelectFirst:!deepLinkNotice,beforeChange:inlineRoute?()=>settleInline(true):undefined,renderPanel:inlineRoute?renderInlinePanel:undefined,onSchedule:openNextSchedule,onRemove:removeManagedJob,onSelect:row=>document.dispatchEvent(new CustomEvent('career-job-selected',{detail:{jobOpportunityId:row?.opportunity?.id??null,workspaceId:row?.workspace?.id??null}})),onManage:(row,tab='概览')=>{returnToProgress=null;resourceContext=null;lastManagementEntryTab=tab;managerTab=tab;activeKey=row.key;lastOpenedKey=row.key;renderDetail();}});
    const initial=inlineRoute&&inlineRequested?{key:activeKey,tab:managerTab}:null;inlineRequested=false;routeView.update(data,initial&&{key:initial.key,tab:initial.tab==='岗位信息'?'概览':initial.tab});if(initial?.key&&data.jobs.some(j=>j.key===initial.key)){if(initial.tab==='岗位信息'){activeKey=initial.key;managerTab=initial.tab;renderDetail();}}else if(!inlineRoute||manager?.dialog.open)renderDetail();
  }
  async function settleInline(departing=false){
    if(busy||needsReload)return false;
    if(inlineRoute){
      // Only negotiate a pending write on an explicit departure. A dependent edit must still await it.
      for(const writer of [...automaticForms]){
        if(writer.disposed||!writer.dirty())continue;
        if(!departing||writer!==inlineState?.form?.automatic||dirtyInlineForms().length){
          if(!await writer.flush())return false;
        }else if(!await writer.requestClose())return false;
        else if(writer.disposed){inlineState.saved=true;journeyDrafts.delete(inlineState.row.key);}
      }
      const remaining=dirtyInlineForms();
    if(!remaining.length){inlineState&&(inlineState.touched=false);return true;}
    if(departing&&remaining.length===1&&rememberLink(remaining[0])){
      inlineState.touched=false;editsDirty=false;return true;
    }
  }
    if(busy||needsReload||inlineState?.panel.querySelector('form[data-busy=true]'))return false;
    const state=inlineState;if(!state)return true;const forms=dirtyInlineForms(),dirty=state.editor?.isDirty()||forms.length;if(!dirty)return true;if(!state.editor&&forms.length>1){status.textContent='有多项未保存的补充，请在当前页面逐项提交后再切换。';forms[0].querySelector('input,select,textarea')?.focus();return false;}
    const choice=await chooseAction({copyId:"P016",title:'还有未保存的修改',message:'保存当前修改后切换，或放弃本次修改。',actions:[{label:'取消',value:'cancel'},{label:'保存修改',value:'save',primary:true},{label:'放弃修改',value:'discard',danger:true}]});
    if(choice==='save'){const ok=state.editor?await saveJourney(state.editor,state.row):await forms[0]?.saveChanges?.();if(ok){state.touched=false;editsDirty=false;}return!!ok;}
    if(choice!=='discard')return false;state.editor?.reset();journeyDrafts.delete(state.row.key);state.touched=false;editsDirty=false;return true;
  }
  async function saveJourney(editor,row){
    if(busy||needsReload)return false;const payload=editor.payload(),existing=editor.original.application,w=editor.original.workspace;
    const from=existing?.status??'following';
    const saved=await action(async()=>{
      const request=journeyViews.journeyWrite.request(row.key,{application:existing,workspace:w},payload,!existing&&editor.onlyTimeChanges());
      const result=request.application?await appEdit(request.body):await api('/edit',request.body);
      editor.markSaved();if(inlineState?.editor===editor)inlineState.saved=true;journeyDrafts.set(row.key,{selected:editor.selected,isDirty:()=>false});return result;},'已保存',detail.journeyEditor===editor?detail.querySelector('form[data-journey]'):undefined);
    const after=saved&&data.jobs.find(job=>job.key===row.key);
    if(after&&from!==(after.application?.status??'following'))flashSavedStage(row.key);
    return saved;
  }
  function mountJourney(form,row,inline=false){
    let saveButton,automatic;const editor=createJourneyEditor(form,row,data,{mountStageFlow:journeyViews.mountStageFlow,journeyWrite:journeyViews.journeyWrite,journeyFields:journeyViews.journeyFields,embedded:inline,renderResumeAction:inline?host=>jobResumeAction(host,row):undefined,onChange:dirty=>{editsDirty=dirty;editingForm=form;if(inline&&!editor.awaitingStage)routeView?.previewJourney(row.key,editor.preview(),dirty);automatic?.change(true);if(saveButton){saveButton.hidden=!dirty;saveButton.disabled=!dirty||busy;saveButton.textContent='保存修改';}syncFooter();},readResources:stage=>api('/resources?jobKey='+encodeURIComponent(row.key)+'&stageId='+encodeURIComponent(stage.id)),onOpenTask:async(tab,stage)=>{
      if(inline){if(!await settleInline())return;resourceContext=stage?{...stage,jobKey:row.key}:null;managerTab=tab;activeKey=row.key;returnToProgress=null;renderDetail();return;}
      if(tab==='轮次日程'&&editor.isDirty()){
        const proceed=await confirmAction('保存当前岗位进度后，打开本轮日程。',{title:'保存进度并安排日程？',confirmLabel:'保存并安排',cancelLabel:'继续编辑',danger:false,parent:manager.dialog});
        if(!proceed||!form.isConnected||managerTab!=='概览'||activeKey!==row.key||!await saveJourney(editor,row))return;
        if(!manager.dialog.open||managerTab!=='概览'||activeKey!==row.key)return;
      }else journeyDrafts.set(row.key,{...editor,viewState:editor.captureView()});
      returnToProgress={jobKey:row.key,task:tab,assistantOpen:!!document.querySelector('#job-agent[data-open=true]')};resourceContext=stage?{...stage,jobKey:row.key}:null;manager.close();managerTab=tab;lastManagementEntryTab=tab;renderDetail();
    },onSave:editor=>saveJourney(editor,row)},journeyDrafts.get(row.key));journeyDrafts.set(row.key,editor);
    if(inline){automatic=registerAutosave(createAutosave({host:form,profileKey,forgetRequest,storageKey:row.key+':journey',restore:value=>{Object.assign(editor.state,value);editor.paint();},read:()=>structuredClone(editor.state),write:(value,id)=>{const payload=editor.payload(),onlyTime=editor.onlyTimeChanges();return autoWork(id,()=>journeyViews.journeyWrite.request(row.key,row,payload,onlyTime,id));},accept:(_,value)=>{const clean=editor.acknowledge(value,row);if(!editor.awaitingStage)routeView?.previewJourney(row.key,editor.preview(),editor.isDirty());editsDirty=editor.isDirty();return clean;},onState:(state,text)=>{editor.setSaving(state==='saving',state==='saving'||state==='error');const dialog=form.querySelector('.journey-round-dialog');if(dialog){dialog.querySelector('.journey-round-error').textContent=state==='error'?text:'';const retry=dialog.querySelector('[data-round-retry]');if(retry)retry.hidden=state!=='error';}}}));form.automatic=automatic;const dispose=editor.dispose;editor.dispose=()=>{automatic.dispose();dispose();};form.onsubmit=e=>{e.preventDefault();void automatic.flush();};}
    editor.restoreView();if(inline)requestAnimationFrame(()=>{const flow=form.querySelector('.journey-flow'),current=flow?.querySelector('[aria-current=step]');if(!flow?.isConnected||!current)return;const f=flow.getBoundingClientRect(),r=current.getBoundingClientRect();if(r.right>f.right)flow.scrollLeft+=r.right-f.right+8;else if(r.left<f.left)flow.scrollLeft-=f.left-r.left+8;});return editor;
  }
  function renderRecentProgress(section,app){
    const events=journeyProgressRecords(app).reverse().slice(0,3),list=section.querySelector(':scope>ol')??el(section,'ol');
    journeyViews.renderRecentRows(list,events,display);
    const empty=section.querySelector(':scope>.hint');
    if(events.length)empty?.remove();else if(!empty)el(section,'p','暂无当前进展','hint');
  }
  function renderInlinePanel(panel,row,tab,tools){
    if(inlineState?.tab==='招聘邮箱')releaseJobMailPanel(inlineState.panel);
    inlineState?.observer?.disconnect();for(const f of inlineState?.panel.querySelectorAll('form')??[])f.automatic?.dispose();if(inlineState?.editor){const prior=inlineState.editor;if(inlineState.saved)journeyDrafts.delete(inlineState.row.key);else journeyDrafts.set(inlineState.row.key,{...prior,viewState:prior.captureView()});prior.dispose?.();}
    const state={panel,row,tab,form:null,editor:null,touched:false,baselines:new Map()};inlineState=state;if(!manager?.dialog.open){activeKey=row.key;managerTab=tab;}
    const current=()=>inlineState===state&&panel.isConnected,prepare=operation=>action(()=>api('/edit',{operation,jobKey:row.key,confirmed:true}),undefined,undefined,operation==='prepare'?row.key:undefined);
    if(tab==='概览'){
      const form=el(panel,'form',undefined,'managed-overview-form');state.form=form;state.editor=mountJourney(form,row,true);
      const support=el(form,'div',undefined,'mj-support');const next=el(support,'section',undefined,'mj-next'),title=el(next,'header'),nextHeading=el(title,'h3','下一步');nextHeading.prepend(careerViewIcon('/organizer'));const progress=jobProgress(data,row),action=primaryJobAction(data,row)?.item,arrange=btn(title,action&&!action.unplanned?'修改安排':'添加安排',tools.schedule);arrange.className='secondary mj-text-button';arrange.setAttribute('aria-label','下一步安排');if(progress?.ended||progress?.dueAt&&progress!==action)nextHeading.lastChild.textContent=progress.ended?'最后进展':'最近安排';const summary=el(next,'div',undefined,'mj-next-card');if(progress?.dueAt&&Number.isFinite(Date.parse(progress.dueAt))){const key=dayKey(progress.dueAt),mark=el(summary,'div',undefined,'mj-next-date');mark.setAttribute('aria-hidden','true');el(mark,'small',Number(key.slice(5,7))+'月');el(mark,'strong',key.slice(8,10));}const nextCopy=el(summary,'div',undefined,'mj-next-copy');el(nextCopy,'strong',progress&&!progress.unplanned?progress.title:row.application?.next_action||'尚未设置下一步');if(progress?.dueAt){const time=el(nextCopy,'time',actionTime(progress.dueAt));time.dateTime=progress.dueAt;}else if(progress&&!progress.ended&&!progress.unplanned)el(nextCopy,'p','时间待定');
      const recent=el(support,'section',undefined,'mj-recent'),rh=el(recent,'header');el(rh,'h3','最近进展');btn(rh,'全部记录',()=>tools.selectTab('投递记录')).className='secondary mj-text-button';renderRecentProgress(recent,row.application);
    }else if(tab==='岗位判断')void renderManagedAnalysis(panel,row,{prepare,isCurrent:current});
    else if(tab==='简历')void renderResumes(panel,row,prepare);
    else if(tab==='投递记录')renderApplicationRecords(panel,row,prepare);
    else if(tab==='招聘邮箱')void renderJobMail(panel,row,current);
    const baseline=()=>{if(state.form&&!state.form.isConnected){state.touched=false;editsDirty=false;}if(!state.touched)for(const f of panel.querySelectorAll('form'))state.baselines.set(f,formSignature(f));};baseline();state.observer=new MutationObserver(baseline);state.observer.observe(panel,{childList:true,subtree:true});
  }
  function renderDetail(){
    if(manager?.dialog.dataset.closing==='true')return;
    const row=data.jobs.find(row=>row.key===activeKey);if(!row)return;
    const target=windowFor(managerTab);if(manager&&manager!==target.drawer&&manager.dialog.open){if(manager.isDirty())return;manager.close();}
    for(const [key,value]of windows){value.drawer.dialog.id=key===managerTab?'career-management-dialog':'career-window-'+[...windows.keys()].indexOf(key);value.content.id=key===managerTab?'career-detail':'';}
    manager=target.drawer;detail=target.content;footerSave=target.save;if(managerTab==='概览'&&manager.dialog.open&&detail.journeyEditor&&journeyDrafts.get(row.key)===detail.journeyEditor&&detail.dataset.jobKey===row.key){const current=detail.journeyEditor;journeyDrafts.set(row.key,{...current,viewState:current.captureView()});}
    if(managerTab==='招聘邮箱')releaseJobMailPanel(detail.querySelector('.managed-mail-panel'));
    detail.replaceChildren();detail.hidden=true;
    manager.dialog.dataset.returnToProgress=String(managerTab!=='概览'&&returnToProgress?.jobKey===row.key);
    document.dispatchEvent(new CustomEvent('career-job-selected',{detail:{jobOpportunityId:row.opportunity?.id??null,workspaceId:row.workspace?.id??null}}));
    detail.className='career-detail time-management';detail.dataset.jobKey=row.key;detail.dataset.noteObject=row.key;lastOpenedKey=row.key;routeView?.selectKey(row.key,undefined,{render:false});
    const layout=el(detail,'div',undefined,'time-management-layout managed-settings-layout'),panels=el(layout,'div',undefined,'time-management-panels'),panel=el(panels,'section');panel.dataset.managementTab=managerTab;
    const panelTitles={'概览':'岗位进度','岗位判断':'岗位分析','简历':'简历','投递记录':'投递记录','岗位信息':'岗位信息','招聘邮箱':'招聘邮箱','轮次日程':'日程安排'},w=row.workspace,app=row.application;
    const prepare=operation=>action(async()=>{if(!w&&!await confirmAction('采用当前岗位描述保存准备记录？',{copyId:"P017",title:'保存准备记录',confirmLabel:'保存记录',danger:false}))return actionCancelled;await api('/edit',{operation,jobKey:row.key,confirmed:true});});
    if(managerTab==='概览'){
      if(status.textContent==='已保存')status.textContent='';const form=el(panel,'form',undefined,'managed-overview-form');detail.journeyEditor=mountJourney(form,row);
    }else if(managerTab==='岗位判断'){
      void renderManagedAnalysis(panel,row,{prepare,isCurrent:()=>panel.isConnected&&activeKey===row.key&&managerTab==='岗位判断'});
    }else if(managerTab==='简历')void renderResumes(panel,row,prepare);
    else if(managerTab==='投递记录')renderApplicationRecords(panel,row,prepare);
    else if(managerTab==='招聘邮箱')renderJobMail(panel,row);
    else if(managerTab==='轮次日程')renderRoundSchedules(panel,row,resourceContext);
    else if(managerTab==='岗位信息'){
      const item=row.opportunity??{location:row.location,description:w?.confirmed_job_text??''};panel.classList.add('managed-job-readonly');const identity=el(panel,'header',undefined,'pool-detail-identity');el(identity,'h2',row.title);el(identity,'p',row.company);
      const facts=el(panel,'dl',undefined,'pool-detail-facts');journeyViews.renderJobFacts(facts,jobFactRows(item));
      const source=el(panel,'p',undefined,'managed-job-source');
      const content=el(panel,'div',undefined,'pool-detail-section');
      const hasJobInformation=journeyViews.renderJobInformation(content,jobSections(item))>0;
      journeyViews.renderJobSource(source,jobSourceSummary(item,hasJobInformation));
      if(item.source==='jobradar-local'&&profileKey===localStorage.getItem('career-profile-local-key'))void requestJson('/api/profile/opportunities/'+encodeURIComponent(item.id),{
        headers:{'x-profile-key':profileKey}
      }).then(review=>{if(facts.isConnected&&activeKey===row.key&&managerTab==='岗位信息')journeyViews.renderJobFacts(facts,jobFactRows(item,{index:review.jobRadar}));},()=>{});
    }
    panel.classList.toggle('managed-tab-empty',panel.dataset.analysisState==='empty'||!!panel.querySelector(':scope>.ui-empty'));
    for(const a of detail.querySelectorAll('a'))if(!a.closest('pre')&&!a.classList.contains('ui-primary'))a.classList.add('ui-action-link','secondary');
    if(managerTab==='简历')document.getElementById('job-agent')?.close?.();manager.open(detail,panelTitles[managerTab],label(row));editingForm=[...panel.querySelectorAll('form')].find(f=>f.getClientRects().length)??null;syncFooter();if(managerTab==='概览')detail.journeyEditor?.restoreView();if(needsReload)offerCalendarReload();
  }
  function renderJobMail(panel,row,isCurrent=()=>panel.isConnected&&activeKey===row.key&&managerTab==='招聘邮箱'){
    const load=mailId=>api('/resources?'+new URLSearchParams({jobKey:row.key,...(mailId?{mailId}:{})}));
    return renderJobMailPanel(panel,{load,isCurrent});
  }
  async function renderRoundSchedules(panel,row,stage){
    panel.classList.add('journey-resource-panel');panel.replaceChildren();if(!stage||stage.jobKey!==row.key){el(panel,'p','请选择具体笔试或面试轮次。','status');return;}const loading=el(panel,'p','','status');loading.role='status';showReadPlaceholder(loading,'正在读取本轮日程…');
    try{const resource=await api('/resources?jobKey='+encodeURIComponent(row.key)+'&stageId='+encodeURIComponent(stage.id));if(!panel.isConnected||activeKey!==row.key||managerTab!=='轮次日程'||resourceContext?.id!==stage.id)return;panel.replaceChildren();
      const view=el(panel,'div',undefined,'journey-schedule-stage'),home=el(view,'div',undefined,'journey-schedule-home'),editor=el(view,'section',undefined,'journey-schedule-editor');editor.hidden=true;editor.inert=true;view.dataset.view='home';
      let version=0,animations=[],add;
      const switchView=async(mode,focus)=>{const own=++version,old=[home,editor].find(n=>!n.hidden),target=mode==='home'?home:editor,from=old?getComputedStyle(old):null,start=from?{opacity:from.opacity,transform:from.transform}:null;for(const animation of animations)animation.cancel();animations=[];view.dataset.view=mode;home.inert=true;editor.inert=true;
        const live=()=>own===version&&panel.isConnected&&activeKey===row.key&&managerTab==='轮次日程';
        if(!reducedSurfaceMotion()&&old&&old!==target){const out=old.animate([start,{opacity:0,transform:'translateY(-8px)'}],{duration:90,easing:'ease-in',fill:'forwards'});animations.push(out);await out.finished.catch(()=>{});if(!live())return;}
        if(!live())return;home.hidden=target!==home;editor.hidden=target!==editor;target.inert=false;syncFooter();
        if(!reducedSurfaceMotion()){const incoming=target.animate([old===target?start:{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'none'}],{duration:180,easing:'cubic-bezier(.2,.7,.2,1)'});animations.push(incoming);await incoming.finished.catch(()=>{});if(!live())return;}
        focus?.focus({preventScroll:true});};
      const edit=item=>{editor.replaceChildren();el(editor,'h3',item?'编辑'+stage.label+'安排':'新增'+stage.label+'安排');const form=scheduleForm(editor,data,work=>action(work),{item,jobKey:row.key,type:stage.type,stageId:stage.id,mountSchedule:journeyViews.mountSchedule});form.classList.add('journey-schedule-form');if(!item)form.querySelector('input').value=stage.label+'安排';form.querySelector('button[type=submit]').hidden=true;if(inlineRoute)automaticSchedule(form);
        const cancel=btn(editor,inlineRoute?'返回安排':item?'取消编辑':'取消新增',async()=>{if(inlineRoute&&!await form.automatic.requestClose())return;form.automatic?.dispose();manager.markFormSaved(form);editingForm=null;editsDirty=false;syncFooter();void switchView('home',add).then(()=>{if(view.dataset.view==='home'&&form.isConnected)editor.replaceChildren();});});cancel.className='secondary journey-schedule-cancel';if(inlineRoute)form.before(cancel);manager.markFormSaved(form);editingForm=form;void switchView('editor',form.querySelector('input'));};
      let actions;
      if(!resource.schedules.length){const empty=emptyState(home,{title:'本轮尚无日程安排。',icon:'calendar',heading:'h3'});empty.classList.add('journey-resource-empty');actions=empty.querySelector('.ui-empty-actions');}
      else{el(home,'h3',stage.label+'日程');const list=el(home,'div',undefined,'journey-schedule-list');for(const item of resource.schedules){const card=el(list,'article',undefined,'journey-schedule-item');if(inlineRoute)card.append(careerPanelSymbol('/organizer'));el(card,'h4',item.title);el(card,'p',display(item.dueAt)+(item.completed?'（已完成）':''));btn(card,'编辑安排',()=>edit(item));}actions=el(home,'div',undefined,'actions journey-resource-actions');}
      add=btn(actions,resource.stageKnown?'新增本轮安排':'返回岗位进度',async()=>{if(resource.stageKnown){edit(null);return;}showResultToast('先保存轮次调整，再新增日程。',{status:'warning'});await manager.requestClose();});if(inlineRoute&&resource.stageKnown)add.className='primary';link(actions,'查看全部日程','/organizer').className='ui-action-link secondary';
      if(resource.unassignedSchedules.length){const old=el(home,'section',undefined,'journey-unassigned-schedules');el(old,'h4','该岗位未标记轮次的安排');for(const item of resource.unassignedSchedules)link(old,item.title,'/organizer?calendar='+encodeURIComponent(item.id)).className='ui-action-link secondary';}
    }catch{if(!panel.isConnected||activeKey!==row.key||managerTab!=='轮次日程')return;loading.textContent='本轮日程暂时无法读取。';loading.role='alert';btn(panel,'重新读取',()=>renderRoundSchedules(panel,row,stage));}
  }
  function renderApplicationRecords(recordsRoot,row,prepare){
    const app=row.application;if(!app){emptyState(recordsRoot,{title:'还没有投递记录',icon:'job',primary:{label:'岗位进度',onClick:()=>{if(inlineRoute){manager?.dialog.open&&manager.close();routeView.selectKey(row.key,'概览');}else{manager.close();managerTab='概览';renderDetail();}}}});return;}
    const integrated=recordsRoot.classList.contains('mj-panel'),toolbar=integrated?el(recordsRoot,'section',undefined,'managed-record-toolbar'):recordsRoot;
    if(integrated){const heading=el(toolbar,'header');el(heading,'h3','投递与进度记录','career-panel-identity').prepend(careerPanelSymbol('/applications'));if(app.applied_at){const facts=el(heading,'p',undefined,'record-application-facts');el(facts,'span','投递于');el(facts,'time',display(app.applied_at)).dateTime=app.applied_at;if(app.application_channel)el(facts,'span',app.application_channel,'record-channel');}}
    const controls=applicationRecordActions(toolbar,app,{renderFields:journeyViews.mountRecordForm,autosave:inlineRoute,profileKey,forgetRequest,register:registerAutosave,onClose:()=>{if(inlineRoute)render();},guard:async()=>{if(inlineRoute)return flushAutomatic();if(journeyDrafts.get(row.key)?.isDirty()){showResultToast('先保存岗位进度，再编辑投递记录。',{status:'warning'});return false;}return true;},edit:async(operation,values,id,signal)=>{if(inlineRoute)return autoApplication(row,operation,values,id??crypto.randomUUID(),signal);let committed=false,result;await action(async()=>{result=await appEdit({application_id:app.id,job_workspace_id:row.workspace.id,expected_revision:app.revision,expected_workspace_updated_at:row.workspace.updated_at,operation,data:values});committed=true;});if(!committed)throw Error(status.textContent||'未保存，输入仍保留。');return result;}});
    if(!app.applied_at&&app.events.every(event=>event.type==='start'&&!event.note)){emptyState(recordsRoot,{title:'还没有投递记录',icon:'job',primary:{label:'岗位进度',onClick:()=>{if(inlineRoute){manager?.dialog.open&&manager.close();routeView.selectKey(row.key,'概览');}else{manager.close();managerTab='概览';renderDetail();}}}});return;}
    if(!integrated&&app.applied_at)el(recordsRoot,'p','投递：'+display(app.applied_at)+(app.application_channel?'（'+app.application_channel+'）':''));
    const records=el(recordsRoot,'section',undefined,'managed-records');
    journeyViews.mountApplicationRecords(records,applicationTimeline(app),app.notes,{
      integrated,display,actions:(event,item)=>controls.event(event,item)
    });
  }
  async function renderResumes(root,row,prepare){
    const w=row.workspace;
    const integrated=root.classList.contains('mj-panel'),layout=el(root,'div',undefined,'managed-resumes'),summary=el(layout,'section',undefined,'managed-resume-summary'),summaryHead=integrated?el(summary,'header',undefined,'resume-summary-heading'):summary;if(integrated)summaryHead.append(careerPanelSymbol('/resume'));const identity=el(summaryHead,'div',undefined,'resume-current-identity');el(identity,'h3',integrated?'岗位简历':'当前关联');
    const saved=data.career.resumeLinks.find(r=>r.workspaceId===w?.id),resume=data.career.resumes.find(r=>r.id===saved?.resumeId);
    const currentName=el(identity,'p','正在读取关联简历…','resume-current-name');currentName.role='status';
    const switching=integrated&&root.hasAttribute('data-job-tab-enter');
    if(switching)root.setAttribute('aria-busy','true');
    let entry,savedItems,active;
    try{
      entry=await readJobResumeEntry(row.key,{includeAvailable:true});
      if(entry.key!==row.key||!Array.isArray(entry.items)||!Array.isArray(entry.available))throw Error('resume_link_state_unresolved');
      savedItems=entry.items.filter(item=>item.savedAt);
      active=preferredJobResume(savedItems);
      // The independent library and older saved versions both count as a link.
      if(entry.hasLinkedResume!==Boolean(active||resume))throw Error('resume_link_state_unresolved');
    }catch{
      if(!layout.isConnected)return;
      currentName.textContent='关联简历暂时无法读取。';
      btn(summaryHead,'重新读取',()=>{layout.remove();void renderResumes(root,row,prepare);});
      return;
    }finally{
      if(switching){root.removeAttribute('aria-busy');revealJobPanel(root);}
    }
    // Switching jobs (including A → B → A) replaces this particular panel.
    if(!layout.isConnected)return;
    const linkedResume=active??resume;
    if(integrated&&!linkedResume&&!w?.variant)summary.classList.add('is-unlinked');
    currentName.textContent=linkedResume?'已关联：'+linkedResume.name:w?.variant?'已有岗位简历草稿，尚未关联版本':'尚未关联简历';
    if(resume){
      if(saved.jdHash!==w.jdHash)el(identity,'p','岗位描述已更改，请核对并重新关联简历。','notice');
      else if(resume.workspaceId!==w.id)el(identity,'p',resume.scope==='general'?'通用简历版本':'其他岗位的历史版本','hint');
      viewResume(summaryHead,resume).dataset.currentView='';
    }
    const actions=el(integrated?summary:layout,'div',undefined,'actions resume-main-actions');const create=createJobResume(actions,row);if(w?.variant)btn(actions,inlineRoute?'创建简历版本':'保存当前简历为版本',()=>prepare('archive'));
    const versions=el(layout,'section',undefined,'resume-version-picker');
    if(entry.pendingResumeId){
      create.textContent='继续编辑草稿';
      create.href='/resume?resume='+encodeURIComponent(entry.pendingResumeId);
    }
    if(savedItems.length){
      const linked=savedItems.length>1?el(summary,'div',undefined,'managed-linked-resumes'):null;
      for(const item of savedItems){
        const card=linked?el(linked,'article',undefined,'managed-linked-resume'):null;
        if(card)el(el(card,'div'),'strong',item.name);
        const tools=card?el(card,'div',undefined,'managed-resume-card-actions'):actions;
        const details=link(tools,'查看简历','/resumes?'+new URLSearchParams({selected:item.id,jobKey:row.key}));
        const editor=link(tools,'打开编辑','/resume?resume='+encodeURIComponent(item.id));
        details.className=editor.className='ui-action-link secondary';
        if(card){details.setAttribute('aria-label','查看简历：'+item.name);editor.setAttribute('aria-label','打开编辑：'+item.name);}
      }
    }
    journeyViews.mountJobResumePicker(versions,{
      integrated,job:row,workspaces:data.workspaces,career:()=>data.career,
      active,available:entry.available,current:resume,saved,display,syncFooter,action,
      bind:item=>bindExistingResume(item,entry.key),
      associate:body=>api('/edit',body),
      autoWork,
      automatic:inlineRoute?options=>registerAutosave(createAutosave({...options,profileKey})):undefined,
      accepted(item,form){
        if(item){
          let name=identity.querySelector('.resume-current-name');
          if(!name)name=el(identity,'p','','resume-current-name');
          name.textContent='已关联：'+item.name;
          for(const n of identity.querySelectorAll('.hint,.notice'))n.remove();
          summaryHead.querySelector('[data-current-view]')?.remove();
          viewResume(summaryHead,item).dataset.currentView='';
        }
        manager?.markFormSaved(form);
      }
    });
    if(integrated&&entry.available.length&&inlineState?.panel===root){
    const form=versions.querySelector('form.resume-link-form'),select=form?.querySelector('select');
    if(select&&!form.automatic){
      form.initialLink=select.value;
      form.linkRevisions=new Map(entry.available.map(item=>['independent:'+item.id,item.revision]));
      const pending=pendingLinks.get(row.key);
      if(pending){
        pendingLinks.delete(row.key);
        if(pending.initial===select.value&&form.linkRevisions.get(pending.value)===pending.revision){
          inlineState.baselines.set(form,formSignature(form));
          select.value=pending.value;
          select.dispatchEvent(new Event('change',{bubbles:true}));
          inlineState.form=form;inlineState.touched=true;editsDirty=true;
        }else if(pending.value!==select.value){
          showResultToast('所选简历或原关联已变化，请重新选择。',{status:'warning'});
        }
      }
    }
  }
  const ownVersions=data.career.resumes.filter(r=>r.workspaceId===w?.id);
    if(ownVersions.length){const history=el(layout,'section',undefined,'resume-history');el(history,'h3','本岗位历史版本');for(const version of ownVersions){const item=disclosure(history,version.name+' · '+display(version.createdAt));item.className='resume-history-item';el(item,'p','岗位版本：'+(version.opportunityVersion??'手动 JD')+'，简历修订：'+version.sourceVariantRevision);viewResume(item,version);if(version.jobText){const jd=disclosure(item,'当时的岗位描述');el(jd,'pre',version.jobText,'profile-source-text');}}}
  }
  function createJobResume(root,row){return jobResumeAction(root,row,{additional:true});}
  function jobResumeAction(root,row,{additional=false}={}){
    const linked=!additional&&row.hasLinkedResume;
    const label=linked?'查看已关联简历':additional?'创建新简历':'为这个岗位准备简历';
    const href=linked?jobResumeDetailHref(row.key):'/resume?'+(additional?'newForJob':'fromJob')+'='+encodeURIComponent(row.key)+'#new-resume';
    const entry=link(root,additional?label:undefined,href);entry.className='ui-action-link secondary';
    if(!additional){
      entry.className='secondary journey-feature journey-stage-link journey-resume-link';entry.dataset.jobResumeAction='';
      if(!linked)entry.dataset.prepareJobResume='';
      el(el(entry,'span',undefined,'journey-feature-copy'),'strong',label);
      const icon=el(entry,'span',undefined,'journey-feature-icon');icon.setAttribute('aria-hidden','true');
      const path=linked
        ?'<path d="M11 21H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h8l4 4v3M13 3v4h4M7 10h4"/><path d="M12 17c1.6-2.5 3.4-3.7 5-3.7s3.4 1.2 5 3.7c-1.6 2.5-3.4 3.7-5 3.7s-3.4-1.2-5-3.7Z"/><circle cx="17" cy="17" r="1"/>'
        :'<path d="M12 21H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h8l4 4v5M13 3v4h4M7 10h4M7 14h3m7 0v7m-3.5-3.5h7"/>';
      icon.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'+path+'</svg>';
    }
    let opening=false;
    entry.onclick=async event=>{
      if(event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
      event.preventDefault();if(opening||busy||needsReload)return;opening=true;
      try{
        if(inlineRoute&&!await settleInline())return;
        if(manager?.dialog.open&&manager.isDirty()){
          const form=manager.body.querySelector('form.resume-link-form');
          if(!form?.saveChanges||manager.hasChangesOutside(form)){
            showResultToast('请先核对当前修改，输入仍保留。',{status:'warning'});return;
          }
          const proceed=await confirmAction('将所选简历关联到当前岗位，再'+(linked?'查看关联简历。':'准备新简历。'),{parent:manager.dialog,title:'保存关联后继续？',confirmLabel:'保存并继续',cancelLabel:'继续编辑',danger:false});
          if(!proceed||!form.isConnected||activeKey!==row.key)return;
          submittingForm=form;
          try{if(!await form.saveChanges())return;}finally{submittingForm=null;}
          if(activeKey!==row.key)return;
        }
        location.href=entry.href;
      }finally{opening=false;}
    };
    return entry;
  }
  function viewResume(root,resume){return btn(root,'查看 / 导出此版本',event=>{const target=windowFor('简历');target.preview.open(resume,document.activeElement);});}
  function openNextSchedule(row){
    const panel=document.createElement('section'),feedback=el(panel,'p','','status');feedback.role='status';let saving=false,automatic;
    const drawer=createDrawer('下一步安排',()=>{automatic?.dispose();if(inlineRoute)render();},feedback,{unsavedCopyId:"P108",centered:true,saveOnClose:false,preserveScroll:true,canClose:()=>!saving,
      footerClose:!inlineRoute,
      // The autosave controller owns both the pending request and the exit choice.
      beforeClose:inlineRoute?async()=>{
        saving=true;try{return await automatic.requestClose();}finally{saving=false;}
      }:undefined,
      isDirty:inlineRoute?()=>automatic?.dirty()??false:undefined,
      onDiscard:()=>automatic?.discard()});
    const existing=primaryJobAction(data,row)?.item,form=scheduleForm(panel,data,work=>action(async()=>{saving=true;save.disabled=true;try{await work();drawer.close();}finally{saving=false;save.disabled=false;}}),{item:existing&&!existing.unplanned?existing:null,jobKey:row.key,mountSchedule:journeyViews.mountSchedule});form.querySelector('button[type=submit]').hidden=true;
    const save=btn(drawer.footer,'保存安排',()=>form.requestSubmit());save.className='primary';if(inlineRoute){save.remove();automatic=automaticSchedule(form,'next:'+row.key);}drawer.open(panel);drawer.dialog.addEventListener('close',()=>{automatic?.dispose();removeSurface(drawer.dialog);},{once:true});
  }
  function renderOrganizer(root){
    calendarState=renderCalendar(root,data,action,calendarState,{workspace:true,createDrawer,mountCalendarWorkspace:journeyViews.mountCalendarWorkspace,mountSchedule:journeyViews.mountSchedule});
  }
  const refreshCareer=()=>{
    if(busy||editsDirty||needsReload||[...automaticForms].some(save=>save.dirty())||document.querySelector('.managed-record-editor[open]'))return;
    load().catch(error=>{if(organizer){status.textContent='日程暂时无法刷新，已有内容保留。';offerCalendarReload();}else status.textContent=errorText(error);});
  };
  document.addEventListener('career-data-changed',event=>{if(event.detail?.source!==root)refreshCareer();});
  if(inlineRoute)window.addEventListener('pageshow',event=>{if(event.persisted)refreshCareer();});
  showReadPlaceholder(status,organizer?'正在读取日程…':'正在读取岗位…');root.dataset.loadState='loading';root.setAttribute('aria-busy','true');
  try{await load();status.textContent=deepLinkNotice;}catch(error){root.dataset.loadState='error';status.textContent=organizer?'日程暂时无法读取，请重试。':'岗位暂时无法读取，请重试。';offerCalendarReload();}finally{root.removeAttribute('aria-busy');}
}

export function installQuickNote(){
  return installFloatingNotes();
}
