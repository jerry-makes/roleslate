import {factChangePanel} from './fact-correction-view.mjs';
import {pageState} from './session-navigation.mjs';
import {watchSurfaceSize} from './surface-size.mjs';
import {analysisText, analysisContext} from './analysis-display-copy.mjs';
import {showJobPanelRead} from './job-panel-read.mjs';
import {historyButton} from './analysis-history-client.mjs';
import {appendElement as el,showResultToast,confirmAction} from './ui-surfaces.mjs';
import {requestJson} from '/request-json.mjs';
import {waitForTask} from '/task-client.mjs';
import {emptyState} from './ui-surfaces.mjs';
import {analysisFeedback} from './managed-analysis-feedback.mjs';
import {TASK_ACTIONS} from '/task-actions.mjs';
import {installAnalysisRunProgress,readAnalysisResponse} from './analysis-run-progress.mjs';
import {renderAnalysisRisk} from './analysis-risk-view.mjs';
import {careerPanelSymbol} from './time-route-view.mjs';
const continuedRounds=new Map();
const sections=pageState('analysis-sections',()=>({questions:[...questionTabs]}));
const questionTabs=new Set(sections.questions??[]);

function renderReportPanels(result,model,workspaceId,stale,historical=false){
 const tabs=el(result,'div',undefined,'managed-report-tabs');
 tabs.setAttribute('role','tablist');
 tabs.setAttribute('aria-label','分析结果分区');
 const prefix='managed-report-'+crypto.randomUUID();
 const entries=(historical?['当时的判断','当时的待核实事项']:['当前判断','待核实事项']).map((label,index)=>{
  const tab=el(tabs,'button',label,'secondary small');
  tab.type='button';tab.id=prefix+'-tab-'+index;tab.setAttribute('role','tab');
  const pane=el(result,'div',undefined,'managed-report-pane');
  pane.id=prefix+'-panel-'+index;pane.setAttribute('role','tabpanel');
  pane.setAttribute('aria-labelledby',tab.id);tab.setAttribute('aria-controls',pane.id);
  return {tab,pane};
 });
 function select(index,focus=false){
  if(entries.some(({tab})=>tab.hasAttribute('aria-selected')))watchSurfaceSize(result);
  entries.forEach(({tab,pane},i)=>{
   const active=i===index;
   tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1;pane.hidden=!active;
  });
  if(index===1)questionTabs.add(workspaceId);else questionTabs.delete(workspaceId);
  if(focus)entries[index].tab.focus();
 }
 entries.forEach(({tab},index)=>{
  tab.onclick=()=>select(index);
  tab.onkeydown=event=>{
   const target={ArrowRight:1-index,ArrowLeft:1-index,Home:0,End:1}[event.key];
   if(target!==undefined){event.preventDefault();select(target,true);}
  };
 });
 select(questionTabs.has(workspaceId)?1:0);
 const [decision,questions]=entries.map(entry=>entry.pane);
 const summary=el(decision,'section',undefined,'managed-report-card managed-report-verdict');
 el(summary,'span','投递建议','managed-report-label');
 const context = analysisContext(model,!stale);
  el(summary,'h3',analysisText(model.advice||model.presentationHeader,context));
 for(const text of new Set([model.presentationHeader,model.eligibilityText,model.coreFitText].filter(value=>value&&value!==(model.advice||model.presentationHeader))))el(summary,'p',analysisText(text,context));
 const requirements=el(decision,'section',undefined,'managed-report-card managed-report-requirements');
 el(requirements,'h3','岗位要求与当前事实');
 const action=model.actions?.[0]?.text;
 if(action){
  const next=el(decision,'section',undefined,'managed-report-card managed-report-next');
  const copy=el(next,'div');el(copy,'h4','下一步');el(copy,'p',analysisText(action));
  const open=el(next,'button','待核实事项','secondary small');open.type='button';open.onclick=()=>select(1,true);
 }
 return {requirements,questions,summary};
}

// The parent also refreshes this panel after a committed change.
const completedPaints=new Map();
function rememberCompletion(workspaceId,value){
 const mark={value,at:performance.now()};
 completedPaints.set(workspaceId,mark);
 setTimeout(()=>{if(completedPaints.get(workspaceId)===mark)completedPaints.delete(workspaceId);},650);
 return mark;
}
// This is a new view of the existing, workspace-scoped analysis service and task queue.
export async function renderManagedAnalysis(panel,row,{prepare,isCurrent=()=>panel.isConnected}={}){
 const w=row.workspace,integrated=panel.classList.contains('mj-panel');
 const showHistory=(host,canContinue,onContinue)=>historyButton(host,row.key,canContinue,onContinue,{reportList:integrated,requireRecords:true});
 if(!w){
   const empty=emptyState(panel,{title:'还没有岗位分析',icon:'job',primary:{label:'开始岗位分析',onClick:()=>prepare('prepare')}});
   if(globalThis.desktopAPI&&row.key)showHistory(empty.querySelector('.ui-empty-actions'));
   return;
 }
 function focusResult(form){
  const field=form&&[...form.elements].find(e=>!e.disabled&&e.getClientRects().length);
  const heading=panel.querySelector('.managed-report-pane:not([hidden]) h3')??panel.querySelector('.managed-analysis-result h3')??panel.querySelector('.managed-analysis-heading h3');
  if(heading)heading.tabIndex=-1;
  (field??heading)?.focus({preventScroll:true});
 }
 const headers={'x-profile-key':localStorage.getItem('career-profile-local-key'),'x-job-workspace-id':w.id};
 const api=(url,input,onStage)=>{
    const needsAuthorization=url==='/api/update'||['/api/profile/analyze','/api/profile/answer'].includes(input?.action);
    const guardedFetch=needsAuthorization?(path,options)=>{
      if(!isCurrent())throw Error('analysis_view_closed');
      if(onStage&&path==='/api/update')return fetch(path,{...options,headers:{...options.headers,accept:'application/x-ndjson'}}).then(response=>readAnalysisResponse(response,onStage));
      return fetch(path,options);
    }:undefined;
    return requestJson(url,{headers:{...headers,...(input===undefined?{}:{'content-type':'application/json'})},...(input===undefined?{}:{method:'POST',body:JSON.stringify(input)})},guardedFetch,{jobAnalysis:needsAuthorization});
  };
 const feedback=el(panel,'p','','status');feedback.role='status';const ready=showJobPanelRead(feedback,'正在读取岗位分析…');let running=false;
 let profile,frozen=null,lastSave=null;
 async function submitFrozen(path,input,progress){
  const {item,session}=frozen,a=session.committedAnalysis;
  const question=input.follow_up_id?a.systemFollowUps.find(q=>q.id===input.follow_up_id):null;
  const targets=question?.requirement_ids??[input.requirement_id];
  const previous=session.userEvidence.findLast(e=>question?e.follow_up_id===question.id:!e.follow_up_id&&e.related_requirement_ids.includes(input.requirement_id));
  if(path==='/api/profile/skip'||input.choice==='unknown'&&!previous&&question?.kind!=='minimum_duration'){
   if(question){
    const next=await api('/api/skip-follow-up',{session,follow_up_id:question.id});
    Object.assign(frozen,next);paint(frozen.workspace,false,a.aiRiskReview);
   }
   return;
  }
  const key=JSON.stringify([item.id,path,input.follow_up_id,input.requirement_id,input.choice,input.raw_text]);
  let result;
  if(lastSave?.key===key){
   await api('/api/profile/analysis-history/retry',lastSave.body.retry);
   result={historyId:lastSave.body.retry.row.id};lastSave=null;
  }else{
   const data={session:{jdText:item.jdText},target_requirement_ids:targets,
    evidence_purpose:input.choice==='none'?'negative':input.evidence_purpose,
    raw_text:input.choice==='none'?'我明确完全没有相关经历':input.raw_text??'',
    choice:question?.kind==='minimum_duration'||input.choice==='unknown'?input.choice:null,
    follow_up_id:question?.id??null,replaces_id:previous?.id??null,
    history:{id:crypto.randomUUID(),parentId:item.id,scope:item.scope,title:item.title,company:item.company}};
   try{result=await api('/api/update',data,progress.set);}
   catch(error){if(error.body?.retry)lastSave={key,body:error.body};throw error;}
  }
  continuedRounds.set(w.id,{id:result.historyId,scope:item.scope,frozen:true});
  await load(progress.value);if(isCurrent())showResultToast('判断已更新。');
 }
 async function load(completedProgress=null){
  const [result,taskState]=await Promise.all([api('/api/profile'),api('/api/profile/tasks').catch(()=>null)]);
  if(!isCurrent())return;
  const url=new URL(location.href),marker=continuedRounds.get(w.id);
  const continued=url.searchParams.get('continuedRecord')??(marker?.frozen?marker.id:null);
  if(continued){
   const value=await api('/api/profile/analysis-history/continue',{scope:row.key,id:continued}).catch(()=>null);
   if(!isCurrent())return;
   url.searchParams.delete('continuedRecord');history.replaceState(null,'',url);
   if(value?.managedWorkspace!==w.id){
    continuedRounds.delete(w.id);frozen=null;
    ready();panel.replaceChildren(feedback);feedback.textContent='历史材料已变化，请重新选择分析报告。';
    showHistory(panel);return;
   }
   frozen=value.session?value:null;
   continuedRounds.set(w.id,{id:value.item.id,scope:value.item.scope,frozen:!!frozen});
  }
  profile=result.profile;analysisId=result.job?.context?.analysisId??null;
  if(frozen)paint(frozen.workspace,false,frozen.session.committedAnalysis.aiRiskReview,null,completedProgress);
  else paint(result.job?.workspace,result.job?.stale||!!result.factChanges?.outdated,result.riskReview,taskState?.task,completedProgress,result.factChanges);
  if(continued)focusResult();
  return {analysisId:result.job?.context?.analysisId??null,hasResult:!!result.job?.workspace,needsReview:!!result.factChanges?.needsReview.length};
 }
 async function paintFailure(error,previousId){
  if(error.message==='本次 AI 操作已取消，输入仍保留。'||!isCurrent())return;
  const saved=await load().catch(()=>null);
  if(!isCurrent())return;
  const keepsResult=!!saved?.hasResult&&(!previousId||!saved.analysisId||saved.analysisId===previousId);
  const noResult=saved&&!saved.hasResult;
  const stopped=error.message==='task_cancelled';
  const next=error.message==='task_in_progress'?'分析仍在进行，请稍后重新打开。':
    error.message==='workspace_jd_conflict'?'岗位描述已变化，请重新打开后分析。':
    error.message==='profile_has_no_active_evidence'?(saved?.needsReview?'请先在「我的经历」核实冲突记录，再进行分析。':'岗位分析需要已核实的事实。请在「我的经历」补充一条，或到「单次分析」粘贴已有材料。'):
    (stopped?'分析已停止':'分析未完成')+(keepsResult?'，已有结果仍保留。':noResult?'，未生成分析结果。':'，请重试。');
  const missing=error.message==='profile_has_no_active_evidence';
  showResultToast(next,{error:true,persistent:true,...(missing?{retryLabel:'我的经历',retry:()=>location.assign('/profile')}:{})});
 }
 let analysisId=null;
 function paint(model,stale=false,riskReview,activeTask,completedProgress=null,factChanges=null){
  ready();panel.dataset.analysisState=model?'ready':'empty';panel.classList.toggle('managed-tab-empty',!model);
  const previousId=analysisId;
  const restoreRunFocus=panel.contains(document.activeElement)&&document.activeElement.matches('[data-analysis-stop]');
   if(integrated)panel.classList.add('managed-analysis-panel');panel.replaceChildren();const content=integrated?el(panel,'div',undefined,'managed-analysis-content'):panel,head=el(content,'header',undefined,'managed-analysis-heading'),identity=integrated?el(head,'div',undefined,'managed-analysis-identity career-panel-identity'):head;if(integrated)identity.append(careerPanelSymbol('/analysis'));el(identity,'h3',model?(stale?'岗位分析待更新':'岗位分析'):'还没有岗位分析');
  const actions=integrated?el(head,'div',undefined,'managed-analysis-actions'):head,execution=el(actions,'div',undefined,'analysis-execute-actions'),run=el(execution,'button',model?'重新分析':'开始岗位分析','primary');run.type='button';run.dataset.reserveLabel=model?'正在提交…':'开始岗位分析';const progress=installAnalysisRunProgress(run);if(model){
    const mark=completedProgress!==null?rememberCompletion(w.id,completedProgress):completedPaints.get(w.id);
    if(mark&&!['pending','running'].includes(activeTask?.status))progress.complete(completedProgress!==null?mark.value:1,Math.max(1,650-(performance.now()-mark.at)));
  }run.disabled=!w.confirmed_job_text?.trim();
  if(run.disabled){const why=el(integrated?head:content,'p','先补充并确认职位描述，再开始分析。','muted');why.id='analysis-jd-required';run.setAttribute('aria-describedby',why.id);}
  const resumeEntry=el(actions,'a','选择简历并优化','ui-action-link secondary');resumeEntry.href='/resumes?jobKey='+encodeURIComponent(row.key);
  if(globalThis.desktopAPI)showHistory(actions,()=>!running,async(item,scope,check)=>{
   try{
    if(!isCurrent()||running)return;
    if(check.pendingWorkspace){showResultToast('请先处理这个岗位尚未完成的分析或补充。',{status:'info'});return;}
    const form=panel.querySelector('form[data-history-edited]');
    if(check.managedWorkspace===w.id){
     const replacing=!!check.session&&frozen?.item.id!==item.id;
     if(replacing&&form&&!await confirmAction('尚未提交的补充回答会丢失。',{title:'打开所选分析记录？',cancelLabel:'继续编辑',confirmLabel:'放弃修改并打开',danger:true}))return;
     return ()=>{
      frozen=check.session?check:null;
      continuedRounds.set(w.id,{id:item.id,scope:item.scope,frozen:!!frozen});
      if(replacing){questionTabs.delete(w.id);paint(frozen.workspace,false,frozen.session.committedAnalysis.aiRiskReview);}
      focusResult(replacing?null:form);
     };
    }
    if(form&&!await confirmAction('尚未提交的补充回答会丢失。',{title:'打开所选分析记录？',cancelLabel:'继续编辑',confirmLabel:'放弃修改并打开',danger:true}))return;
    return 'navigate';
   }catch{showResultToast('暂时无法读取历史材料。',{error:true});}
  });
  panel.oninput=event=>{const form=event.target.closest('.analysis-answer-form');if(form)form.dataset.historyEdited='';};
  const state=el(content,'p','','status');state.role='status';
  const stop=el(execution,'button','停止分析','secondary');stop.type='button';stop.dataset.analysisStop='';stop.hidden=true;if(restoreRunFocus&&!['running','pending'].includes(activeTask?.status))run.focus({preventScroll:true});let stopping=false;
  let pendingRead;
  function awaitAnalysis(task){
   const current=pendingRead={id:task.task_id,...Promise.withResolvers()};
   const read=waitForTask(task,route=>current===pendingRead?api(route):Promise.reject(Error('task_cancelled')),(_,stage)=>{
    if(current===pendingRead&&stage&&isCurrent()&&run.isConnected)progress.set(stage);
   },{waitForAnalysis:true});
   // Only a server-confirmed cancellation may win over an outstanding poll.
   return Promise.race([read,current.promise]).finally(()=>{if(pendingRead===current)pendingRead=null;});
  }
  stop.onclick=async()=>{
   const current=pendingRead;
   if(!current||stopping)return;
   stopping=true;stop.disabled=true;stop.textContent='停止中';
   try{
    const {task}=await api('/api/profile/tasks/cancel',{taskId:current.id});
    if(pendingRead===current&&task?.task_id===current.id&&task.error==='task_cancelled')
      current.reject(Error('task_cancelled'));
   }catch{
    if(pendingRead!==current||!isCurrent())return;
    stopping=false;state.textContent='停止未完成，请重试。';stop.disabled=false;stop.textContent='停止分析';
   }
  };
  if(activeTask?.task_type==='/api/profile/analyze'&&activeTask.job_workspace_id===w.id&&['pending','running'].includes(activeTask.status)){
   running=true;run.disabled=true;progress.set(activeTask.analysisStage??'preparing');stop.hidden=false;
   void awaitAnalysis(activeTask).then(()=>{if(isCurrent()&&run.isConnected)return load(progress.value);}).catch(error=>{if(isCurrent()&&run.isConnected)return paintFailure(error,previousId);}).finally(()=>{running=false;});
  }
  let panels;
  factChangePanel(content,factChanges)?.classList.add('managed-report-card');
  let report=content;
  if(model&&factChanges?.outdated){
   report=el(content,'details',undefined,'managed-report-card');
   el(report,'summary','查看上次的岗位分析');
  }
  if(model){const result=integrated?el(report,'section',undefined,'managed-analysis-result'):report;
   if(integrated)panels=renderReportPanels(result,model,w.id,stale,!!factChanges?.outdated);
   else{el(result,'h3',analysisText(model.presentationHeader??model.advice,analysisContext(model)));if(model.actions?.[0]?.text)el(result,'p',analysisText(model.actions[0].text));}
   analysisFeedback(panels?.requirements??result,{questionsHost:panels?.questions,feedbackHost:panels?result:null,model,profile,stale,isCurrent,fromHistory:()=>continuedRounds.has(w.id),fixedSources:!!frozen,analysisContext:{workspaceId:w.id,historyId:frozen?.item.id},submit:async(path,input,education)=>{
   if(running)throw Error('task_in_progress');completedPaints.delete(w.id);running=true;
   try{
    if(frozen && ['/api/profile/skip','/api/profile/answer','/api/profile/proactive'].includes(path))return await submitFrozen(path,input,progress);
    const prior=continuedRounds.get(w.id),updating=['/api/profile/answer','/api/profile/proactive'].includes(path);
    const payload=updating&&prior?{...input,continuedRecord:prior}:input;
    let result;
    if(TASK_ACTIONS.has(path)){
     const {task}=await api('/api/profile/tasks',{action:path,input:payload});
     result=await waitForTask(task,route=>api(route),(text,stage)=>{if(!isCurrent()||!run.isConnected)return;if(updating){if(stage)progress.set(stage);}else state.textContent=text;},{waitForAnalysis:updating});
    }else result=await api(path,payload);
    if(result?.continuedRecord)continuedRounds.set(w.id,result.continuedRecord);
    if(isCurrent() && ['/api/profile/answer','/api/profile/proactive'].includes(path))showResultToast(input.choice==='unknown'?'已提交回答。':'判断已更新。');
    if(education){try{await api('/api/profile/edit',{expected_revision:profile.revision,operation:'set_education_mode',data:education});}catch{await load();if(isCurrent()){showResultToast('岗位判断已更新。学习形式未保存，请到「我的经历」补充。',{error:true,persistent:true});}return;}}
    await load(progress.value);document.dispatchEvent(new Event('career-data-changed'));
   }finally{running=false;if(run.isConnected)progress.reset();}
  }});panel.dispatchEvent(new Event('workbench-controls-ready',{bubbles:true}));}
  const context=integrated?el(content,'section',undefined,'managed-analysis-context'):content,risk=model?renderAnalysisRisk(context,riskReview,frozen?.item.jdText??w.confirmed_job_text):null;
  if(risk&&panels)panels.summary.after(risk);
  else if(risk&&model)content.insertBefore(risk,content.querySelector('.managed-analysis-result')??content.firstChild);
  if(!model||integrated){const source=el(context,'details',undefined,'managed-analysis-source');source.open=!model;el(source,'summary',model?'岗位描述':'用于分析的岗位描述');el(source,'pre',(frozen?.item.jdText??w.confirmed_job_text)||'未提供岗位描述');}
  run.onclick=async()=>{
   if(running||!isCurrent())return;completedPaints.delete(w.id);running=true;run.disabled=true;
   stopping=false;stop.disabled=false;stop.textContent='停止分析';
   run.setAttribute('aria-busy','true');run.textContent='正在提交…';
   try{
    const {task}=await api('/api/profile/tasks',{action:'/api/profile/analyze',input:{jd_text:w.confirmed_job_text}});
    if(isCurrent()){progress.set('preparing');stop.hidden=false;if(document.activeElement===document.body)stop.focus({preventScroll:true});showResultToast('已开始分析',{status:'info',renew:true});}
    await awaitAnalysis(task);continuedRounds.delete(w.id);questionTabs.delete(w.id);frozen=null;if(isCurrent()&&run.isConnected)await load(progress.value);document.dispatchEvent(new Event('career-data-changed'));
   }catch(error){if(isCurrent()&&run.isConnected)await paintFailure(error,previousId);}
   finally{running=false;if(run.isConnected){progress.reset();run.removeAttribute('aria-busy');run.disabled=false;run.textContent=model?'重新分析':'开始岗位分析';stop.hidden=true;}}
  };
 }
 try{await load();}
 catch{if(isCurrent()){ready();feedback.textContent='暂时无法打开岗位分析。';const retry=el(panel,'button','重新读取','secondary');retry.type='button';retry.onclick=()=>{panel.replaceChildren();void renderManagedAnalysis(panel,row,{prepare,isCurrent});};}}
}
