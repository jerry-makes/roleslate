import {showReadPlaceholder} from './read-state.mjs';
import {removeSurface,reducedSurfaceMotion} from './surface-motion.mjs';
import {journeyPlan,journeyLabels,journeyCurrent,journeyPrevious,journeyRemovalSteps,journeyFlow,journeyRecords,journeyBlocked,journeyStatus,journeyResultToUndo} from './job-journey.mjs';
import {minutePicker} from './minute-picker.mjs';
import {stageTime} from './stage-time.mjs';
import {makeElement as node,closeIcon,confirmAction} from './ui-surfaces.mjs';
const button=(parent,text,run)=>{const b=node(parent,'button',text,'secondary');b.type='button';b.onclick=run;return b;};
const canonical=value=>JSON.stringify(value);
export function createJourneyEditor(form,row,data,{onChange,onOpenTask,onSave,readResources,renderResumeAction,embedded=false},previous){
 previous?.dispose?.();form.dataset.journey='';form.classList.add('journey-form');
 let app=row.application;const cached=previous?.original,refreshWorkspace=cached?.application&&app&&cached.application.id===app.id&&cached.application.revision===app.revision&&cached.workspace?.id===row.workspace?.id&&cached.workspace?.jdHash&&cached.workspace.jdHash===row.workspace?.jdHash;
 const original=cached?{...cached,...(refreshWorkspace?{workspace:row.workspace}:{})}:{application:app,workspace:row.workspace},initial=previous?.initial??{stages:journeyPlan(app),decisions:[],channel:app?.application_channel??'',resumeChoice:'unrecorded',appliedAt:app?.applied_at??null,times:Object.fromEntries(journeyPlan(app).filter(n=>['assessment','interview'].includes(n.type)).map(n=>{const t=stageTime(data.career,row,n.id);return[n.id,{value:t.value,todoId:t.todoId,expectedVersion:t.version}];}))},state=structuredClone(previous?.state??initial);
 const pickers=[];const resourceCache=new Map();const restoredView=previous?.viewState?{...previous.viewState,...(embedded?{pane:'stage'}:{})}:null;
 let selected=previous?.selected??journeyCurrent(app)??state.stages[0].id,response='',committing=false;
 const flow=node(form,'nav',undefined,'job-stage-flow journey-flow');flow.setAttribute('aria-label','岗位阶段');
 const flowHint=embedded?node(form,'span','›','journey-flow-hint'):null;if(flowHint)flowHint.setAttribute('aria-hidden','true');
 const updateFlowHint=()=>{if(flowHint)flowHint.hidden=flow.scrollWidth-flow.clientWidth-flow.scrollLeft<4;};flow.addEventListener('scroll',updateFlowHint,{passive:true});
 const compactTabs=node(form,'div',undefined,'journey-compact-tabs'),body=node(form,'div',undefined,'journey-body'),question=node(body,'section',undefined,'journey-question'),history=node(body,'section',undefined,'journey-history');let configuration;
 compactTabs.setAttribute('role','group');compactTabs.setAttribute('aria-label','切换进度内容');body.dataset.pane='stage';for(const [key,title]of [['stage','阶段操作'],['history','进展记录']]){const tab=button(compactTabs,title,()=>{body.dataset.pane=key;for(const b of compactTabs.children)b.setAttribute('aria-pressed',String(b.dataset.pane===key));});tab.dataset.pane=key;tab.setAttribute('aria-pressed',String(key==='stage'));}
 const submit=node(form,'button','保存修改');submit.type='submit';submit.hidden=true;
 if(embedded){form.dataset.embedded='true';compactTabs.hidden=true;history.hidden=true;}
 let resumeEntry;
 const semantic=value=>({...value,times:Object.fromEntries(value.stages.filter(n=>['assessment','interview'].includes(n.type)).map(n=>[n.id,value.times[n.id]??{value:null,todoId:null,expectedVersion:stageTime(data.career,row,n.id).version}]))});
 const isDirty=()=>canonical(semantic(state))!==canonical(semantic(initial));
 function preview(candidate=state){
  let current=journeyCurrent(original.application),closed=original.application?.status==='closed',closedReason=original.application?.closed_reason??null;if(!current&&!original.application)current='following';const events=[...(original.application?.events??[])];
  for(const step of journeyRemovalSteps(original.application,candidate.stages)){events.push({type:'journey',metadata:{stage_id:step.from.id,outcome:'reverted',to_stage_id:step.to.id}});current=step.to.id;closed=false;}
  for(const [decisionIndex,d]of candidate.decisions.entries()){
   const index=candidate.stages.findIndex(n=>n.id===d.stageId),shown={...original.application,status:closed?'closed':candidate.stages.find(n=>n.id===current)?.type,stage_plan:candidate.stages,current_stage_id:current,events};
   const to=d.action==='advance'?candidate.stages[index+1]:d.action==='advance_to'?candidate.stages.find(n=>n.id===d.targetId):d.action==='retreat'?candidate.stages.find(n=>n.id===journeyPrevious(shown)):null;
   if(d.action==='identify')current=d.stageId;
   else{const target=d.action==='cancel_result'?events.find(e=>e.id===d.targetId):null;events.push({id:'local-decision-'+decisionIndex,type:'journey',metadata:{stage_id:d.stageId,outcome:({fail:'failed',accept:'accepted',decline:'declined',retreat:'reverted',not_entered:'not_entered',cancel_not_entered:'not_entered_cancelled',cancel_result:'result_cancelled'})[d.action]??'advanced',to_stage_id:['not_entered','cancel_not_entered'].includes(d.action)?d.targetId:to?.id,...(d.action==='cancel_result'?{cancelled_event_id:d.targetId}:{}),skipped_stage_ids:d.action==='advance_to'?candidate.stages.slice(index+1,candidate.stages.findIndex(n=>n.id===d.targetId)).map(n=>n.id):[]}});if(to)current=to.id;if(d.action==='retreat'||d.action==='cancel_result'&&['accepted','declined'].includes(target?.metadata?.outcome)){closed=false;closedReason=null;}else if(['accept','decline'].includes(d.action)){closed=true;closedReason=d.action==='accept'?'offer_accepted':'offer_declined';}}
  }
  return{...original.application,status:closed?'closed':candidate.stages.find(n=>n.id===current)?.type??original.application?.status??'following',closed_reason:closed?closedReason:null,closed_at:closed?original.application?.closed_at??null:null,stage_plan:candidate.stages,current_stage_id:current,events};
 }
 // Gate the visible change on the saved stage ID, including jumps across
 // rounds of the same type. Merely browsing another step is independent.
 let pendingStage=null;
 function waitForStage(from,to,{decision,rounds}){
   if(!embedded||!to||from===to)return false;
   const keyboard=question.contains(document.activeElement)&&document.activeElement.matches(':focus-visible');
   pendingStage={from,to,decision,keyboard,rounds};
   flow.inert=question.inert=true;
   if(rounds)rounds.tools.inert=rounds.rows.inert=true;
   return true;
 }
 function releaseStage(){
   const change=pendingStage;
   if(!change)return;
   pendingStage=null;
   flow.inert=question.inert=false;
   if(change.rounds)change.rounds.tools.inert=change.rounds.rows.inert=false;
   return change;
 }
 // Scope snapshots to the stage panel. The real flow and editor stay live;
 // rapid navigation can supersede a capture before its update callback runs.
 let swap,paintingSwap=false;
 function stopSwap(){
   if(!swap)return;
   const previous=swap;
   swap=null;
   delete question.dataset.stageDirection;
   previous.transition.skipTransition();
   previous.resize?.cancel();
   if(!pendingStage)question.inert=false;
 }
 function swapPanel(target,backward,render){
   stopSwap();
   if(!question.startViewTransition||!form.isConnected||reducedSurfaceMotion()){
     render(false);
     return;
   }
   const before=body.getBoundingClientRect().height;
   const step={target};
   question.dataset.stageDirection=backward?'back':'forward';
   swap=step;
   question.inert=true;
   step.transition=question.startViewTransition(()=>{
     if(swap!==step)return;
     question.inert=false;
     paintingSwap=true;
     try{render(true);}finally{paintingSwap=false;}
   });
   // During the snapshot callback Chromium still reports the outgoing size.
   // Read the new box when ready so the following sections move with it.
   step.transition.ready.then(()=>{
     if(swap!==step)return;
     const after=question.getBoundingClientRect().height;
     if(Math.abs(after-before)>.5)step.resize=body.animate(
       [{height:before+'px',overflow:'clip'},{height:after+'px',overflow:'clip'}],
       {duration:300,easing:'cubic-bezier(.34,0,.26,1)',id:'journey-panel-size'});
   },()=>{}); // Superseded captures reject ready but still call the guarded update.
   const done=()=>{
     if(swap!==step)return;
     swap=null;
     delete question.dataset.stageDirection;
   };
   step.transition.finished.then(done,done);
   return step.transition.updateCallbackDone;
 }
 function visitStage(id){
   if(pendingStage||swap?.target===id)return;
   const position=key=>state.stages.findIndex(s=>s.id===key);
   const distance=position(id)-position(selected);
   const visit=()=>{selected=id;response='';paint(true);};
   if(embedded&&selected!==id&&(Math.abs(distance)>1||id===journeyCurrent(preview())))swapPanel(id,distance<0,visit);
   else visit();
 }
 function paintStage({keyboard,from,to,rounds},scoped=false){
   const animate=form.isConnected&&!reducedSurfaceMotion();
   const oldHeight=animate?question.offsetHeight:0;
   const buttonFor=id=>flow.querySelector('[data-stage="'+CSS.escape(id)+'"]');
   const oldSteps=animate?[from,to].filter(Boolean).map(id=>{
     const step=buttonFor(id);
     return {id,background:step&&getComputedStyle(step).backgroundColor};
   }):[];
   paint(keyboard&&document.activeElement===document.body);
   if(!animate||!oldHeight||!question.offsetHeight)return;
   // A removal can commit while the round editor still covers the content.
   // Update the data immediately and show the movement once it is visible.
   const reveal=()=>{
     if(!form.isConnected||reducedSurfaceMotion()||pendingStage||selected!==to||journeyCurrent(app)!==to)return;
     animateStage(oldSteps,oldHeight,buttonFor,scoped);
   };
   if(rounds?.dialog.open)rounds.dialog.addEventListener('close',reveal,{once:true});
   else reveal();
 }
 function animateStage(oldSteps,oldHeight,buttonFor,scoped){
   const timing={duration:300,easing:'cubic-bezier(.22,.68,.26,1)',id:'journey-advance'};
   if(!scoped&&oldHeight!==question.offsetHeight)question.animate(
     [{height:oldHeight+'px',overflow:'clip'},{height:question.offsetHeight+'px',overflow:'clip'}],timing);
   for(const part of question.children)part.animate(
     [scoped?{opacity:.64,translate:'0 4px'}:{opacity:.26,translate:'14px 0'},{opacity:1,translate:'0 0'}],timing);
   // Theme rules protect the actual button colours. Fade just the prior
   // surface behind the real label, leaving focus and hit testing intact.
   for(const {id,background} of oldSteps){
     const step=buttonFor(id);
     if(!step||!background)continue;
     const surface=document.createElement('span');
     surface.setAttribute('aria-hidden','true');
     Object.assign(surface.style,{position:'absolute',inset:'0',borderRadius:'inherit',
       background,pointerEvents:'none',zIndex:'-1'});
     step.style.isolation='isolate';
     step.append(surface);
     const clear=()=>{surface.remove();step.style.removeProperty('isolation');};
     const fade=surface.animate([{opacity:1},{opacity:0}],timing);
     fade.finished.then(clear,clear);
     step.querySelector('.journey-stage-copy')?.animate(
       [{opacity:.58,translate:'-4px 0'},{opacity:1,translate:'0 0'}],timing);
   }
 }
 const changed=()=>{form.dispatchEvent(new CustomEvent('journey-change',{bubbles:true}));onChange(isDirty());};
 function decide(action,targetId){if(committing||pendingStage)return;stopSwap();if(['advance','advance_to'].includes(action)&&journeyBlocked(preview()))return;const current=journeyCurrent(preview());if(action==='not_entered'){const cancel=state.decisions.findLast(d=>d.stageId===current&&d.action==='cancel_not_entered'&&d.targetId===targetId);if(cancel){undoDecision(cancel);return;}}if(['advance','advance_to'].includes(action)){const target=targetId??state.stages[state.stages.findIndex(n=>n.id===current)+1]?.id;state.decisions=state.decisions.filter(d=>!(d.action==='not_entered'&&d.stageId===current&&d.targetId===target));}const id=action==='identify'?selected:current;if(!id)return;state.decisions.push({stageId:id,action,...(targetId?{targetId}:{})});const shown=preview();selected=journeyCurrent(shown)??selected;response='';
   if(!waitForStage(current,journeyCurrent(shown),{decision:state.decisions.at(-1)}))paint(true);
   changed();
 }
 function retreat(){if(committing||pendingStage)return;const previousId=journeyPrevious(preview()),last=state.decisions.at(-1);if(!previousId)return;if(last&&['advance','advance_to'].includes(last.action)&&last.stageId===previousId){state.decisions.pop();selected=journeyCurrent(preview());paint(true);changed();}else decide('retreat');}
 function undoDecision(decision){if(committing)return;const index=state.decisions.lastIndexOf(decision);if(index<0)return;state.decisions.splice(index,1);selected=journeyCurrent(preview())??selected;paint(true);changed();}
 function adjustRounds(opener){
  const candidate=structuredClone(state),draft=candidate.stages,dialog=node(form,'dialog',undefined,'journey-round-dialog');dialog.setAttribute('aria-label','调整笔试与面试轮次');
  const header=node(dialog,'header');node(header,'h3','调整笔试与面试轮次');
  // Embedded edits already belong to the parent form, including its retry state.
  const cancel=()=>{dialog.close();removeSurface(dialog);(opener.isConnected?opener:configuration.querySelector('button')??flow.querySelector('[aria-pressed=true]'))?.focus({preventScroll:true});};const close=button(header,'×',cancel);closeIcon(close,'关闭轮次调整');
  const content=node(dialog,'div',undefined,'journey-round-body');const problem=node(content,'p','','journey-round-error');problem.setAttribute('role','alert');const tools=node(content,'div',undefined,'actions'),rows=node(content,'div');
  const commitRounds=()=>{
   if(!embedded)return;
   const from=journeyCurrent(preview());
   state.stages=structuredClone(draft);
   state.decisions=structuredClone(candidate.decisions);
   const to=journeyCurrent(preview());
   if(waitForStage(from,to,{rounds:{dialog,tools,rows}}))selected=to;
   else{
     if(!draft.some(n=>n.id===selected))selected=to??selected;
     paint();
   }
   changed();
  };
  for(const [type,label]of [['assessment','添加笔试'],['interview','添加面试']])button(tools,label,()=>{draft.splice(draft.length-1,0,{id:crypto.randomUUID(),type});paintRows();commitRounds();});
  function paintRows(){rows.replaceChildren();const current=journeyCurrent(preview(candidate));for(const stage of journeyLabels(draft).slice(3,-1)){const line=node(rows,'div',undefined,'journey-config-row');line.dataset.stageId=stage.id;node(line,'span',stage.label);for(const [offset,word]of [[-1,'上移'],[1,'下移']]){const b=button(line,word,()=>{const i=draft.findIndex(n=>n.id===stage.id);[draft[i],draft[i+offset]]=[draft[i+offset],draft[i]];paintRows();commitRounds();rows.querySelector('[data-stage-id="'+stage.id+'"] button[aria-label^="'+word+'"]')?.focus();});b.setAttribute('aria-label',word+stage.label);const i=draft.findIndex(n=>n.id===stage.id);b.disabled=i+offset<3||i+offset>=draft.length-1;}
   const remove=button(line,'删除',async()=>{if((stage.id===current?embedded:app?.events?.some(e=>e.metadata?.stage_id===stage.id||e.metadata?.to_stage_id===stage.id||e.type==='status'&&e.metadata?.to===stage.type))&&!await confirmAction('删除'+stage.label+'的流程节点？已有历史记录仍会保留。',{copyId:"P032",copyValues:{context:[['轮次',stage.label]]},parent:dialog,confirmLabel:'删除轮次'}))return;
    const backup=structuredClone(candidate);if(stage.id===current){candidate.decisions=candidate.decisions.filter(d=>d.stageId!==current);const last=candidate.decisions.at(-1);if(last&&(last.action==='advance'&&draft[draft.findIndex(n=>n.id===last.stageId)+1]?.id===current||last.action==='advance_to'&&last.targetId===current))candidate.decisions.pop();}
    candidate.decisions=candidate.decisions.filter(d=>d.targetId!==stage.id);draft.splice(draft.findIndex(n=>n.id===stage.id),1);try{preview(candidate);}catch{draft.splice(0,draft.length,...backup.stages);candidate.decisions=backup.decisions;problem.textContent='尚无可确认的上一阶段，暂不能删除当前轮次。';return;}problem.textContent='';paintRows();commitRounds();(tools.inert?close:tools.querySelector('button')).focus();});
   remove.setAttribute('aria-label','删除'+stage.label);remove.classList.add('journey-round-delete');remove.disabled=stage.id!==current&&candidate.decisions.some(d=>d.stageId===stage.id);if(remove.disabled)remove.title='先保存或撤销修改';}}
  const footer=node(dialog,'footer');button(footer,embedded?'关闭':'取消',cancel);if(embedded){const retry=button(footer,'重试',()=>void form.automatic?.retrySave());retry.hidden=true;retry.dataset.roundRetry='';}else button(footer,'应用调整',()=>{state.stages=structuredClone(draft);state.decisions=structuredClone(candidate.decisions);selected=journeyCurrent(preview())??selected;dialog.close();removeSurface(dialog);paint();changed();(configuration.querySelector('button')??flow.querySelector('[aria-pressed=true]'))?.focus({preventScroll:true});});
  dialog.addEventListener('cancel',e=>{e.preventDefault();cancel();});paintRows();dialog.showModal();close.focus();
 }
 function feature(parent,title,description,task,stage,url){
  if(embedded&&['岗位信息','岗位判断','简历','招聘邮箱'].includes(task))return document.createElement('small');
  const control=node(parent,url?'a':'button',undefined,'secondary journey-feature');if(url){control.href=url;control.target='_blank';control.rel='noopener noreferrer';}else{control.type='button';control.onclick=()=>onOpenTask(task,stage?{id:stage.id,type:stage.type,label:stage.label}:undefined);control.dataset.journeyTask=task;}
  control.setAttribute('aria-label',title);const mark=node(control,'span',undefined,'journey-feature-icon');mark.setAttribute('aria-hidden','true');const paths=task==='招聘邮箱'?'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 6 9 7 9-7"/>':task==='轮次日程'?'<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M8 3v4m8-4v4M4 10h16"/>':'<rect x="4" y="7" width="16" height="13" rx="2"/><path d="M9 7V4h6v3M4 12h16"/>';mark.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">'+paths+'</svg>';
  const copy=node(control,'span',undefined,'journey-feature-copy');node(copy,'strong',title);const summary=node(copy,'small',description);if(embedded&&task==='轮次日程'){control.classList.add('journey-resource-inline');summary.classList.add('visually-hidden');summary.id='journey-resource-'+crypto.randomUUID();control.setAttribute('aria-describedby',summary.id);control.title=description;}if(embedded&&url){control.classList.add('journey-source-link','journey-stage-link');summary.classList.add('visually-hidden');summary.id='journey-source-'+crypto.randomUUID();control.setAttribute('aria-describedby',summary.id);control.title='在新标签页打开招聘原文';mark.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3h7v7M21 3l-9 9"/><path d="M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5"/></svg>';control.append(copy,mark);}return summary;
 }
 function resourceSummary(stage,summary,kind){
  if(!summary.isConnected)return;
  const update=entry=>{if(!summary.isConnected)return;if(embedded&&kind==='schedule')summary.classList.toggle('visually-hidden',!entry.error);if(entry.error){summary.textContent='暂时无法读取，点击查看';return;}const r=entry.data;if(kind==='mail'){const rows=r.mail.messages;summary.textContent=rows.length?'已关联 '+rows.length+' 封，最新：'+(rows[0].subject||'无主题邮件'):r.mail.connection==='not_connected'?'邮箱未连接':r.mail.connection==='needs_attention'?'邮箱连接需要检查':'尚无已关联邮件';}else summary.textContent=!r.stageKnown?'先保存进度':r.schedules.length?r.schedules.length+' 项安排':'添加日程';if(embedded&&kind==='schedule')summary.closest('button').title=summary.textContent;};
  let entry=resourceCache.get(stage.id);if(!entry){entry={};resourceCache.set(stage.id,entry);entry.promise=Promise.resolve().then(()=>readResources?.(stage)).then(value=>{if(!value)throw Error('unavailable');entry.data=value;},()=>{entry.error=true;}).catch(()=>{entry.error=true;});}
  if(entry.data||entry.error)update(entry);else{if(!summary.classList.contains('visually-hidden'))showReadPlaceholder(summary,summary.textContent);entry.promise.then(()=>update(entry));}
 }
 function selectField(parent,title,values,value,change){const label=node(parent,'label',title),control=node(label,'select');control.setAttribute('aria-label',title);for(const [id,name]of values)control.append(new Option(name,id));control.value=value;control.onchange=()=>{change(control.value);changed();};return control;}
 function revealSelected(){if(!flow.isConnected||!flow.clientWidth)return;const chosen=flow.querySelector('[aria-pressed=true]');if(!chosen)return;const r=chosen.getBoundingClientRect(),v=flow.getBoundingClientRect();if(r.left<v.left+2)flow.scrollLeft-=v.left-r.left+4;else if(r.right>v.right-2)flow.scrollLeft+=r.right-v.right+4;updateFlowHint();}
 const resizeFlow=new ResizeObserver(()=>{if(!flow.isConnected){resizeFlow.disconnect();return;}revealSelected();});resizeFlow.observe(flow);
 function embeddedProgression(root,{shown,stages,current,view}){
  const status=journeyStatus(shown),blocked=journeyBlocked(shown),here=view.id===current,next=stages[stages.findIndex(n=>n.id===current)+1];let actions,utilities;
  const actionRow=()=>actions??=node(root,'div',undefined,'actions journey-answer');
  const utilityRow=()=>utilities??=node(root,'div',undefined,'journey-retreat');
  const summary=(label,value,outcome='current',prompt=false)=>{root.dataset.outcome=outcome;const box=node(root,'div',undefined,'journey-action-summary');node(box,'small',label,'journey-action-label');const text=node(box,'p',value,prompt?'journey-prompt':'journey-result-value');if(outcome==='not_entered')text.classList.add('journey-blocked-summary');};
  root.toggleAttribute('data-stage-summary',!current||!here||!!blocked&&shown.status!=='closed'&&view.state!=='failed');
  if(!current){summary('阶段状态','当前轮次尚未确认','unknown');if(view.type===shown.status)button(actionRow(),'确认当前轮次',()=>decide('identify'));return;}
  if(!here){
   summary('阶段状态',({failed:view.label+'未通过',not_entered:'未进入'+view.label,skipped:'已跳过',declined:'未接受 Offer',passed:'已完成',visited:'已记录',unrecorded:'未记录'})[view.state]??'未记录',view.state);
   const from=stages.findIndex(n=>n.id===current),to=stages.findIndex(n=>n.id===view.id);if(shown.status!=='closed'&&status.state!=='failed'&&!blocked&&to>from+1&&stages.slice(from+1,to).every(n=>['assessment','interview'].includes(n.type))){node(root,'p','是否已进入'+view.label+'？','journey-prompt');node(root,'p','中间未经历的阶段将标为已跳过。','journey-response');button(actionRow(),'进入'+view.label,()=>decide('advance_to',view.id)).classList.add('primary');}return;
  }
  if(shown.status==='closed'){summary('跟进结果',status.label,status.state);}
  else if(view.state==='failed'){summary('本轮结果',view.label+'未通过','failed');if(blocked)node(root,'p','后续阶段：未进入'+blocked.label,'journey-following-status');}
  else if(blocked){summary('阶段状态','未进入'+blocked.label,'not_entered');}
  else{
   const text=view.type==='following'?'是否准备投递？':view.type==='preparing'?'是否已完成投递？':view.type==='offer'?'是否接受 Offer？':'是否进入'+next.label+'？';summary('阶段推进',text,'current',true);
   const advance=button(actionRow(),view.type==='offer'?'接受 Offer':view.type==='following'?'开始准备投递':view.type==='preparing'?'记录已投递':'进入'+next.label,()=>decide(view.type==='offer'?'accept':'advance'));advance.classList.add('primary');
   if(view.type==='offer')button(utilityRow(),'不接受 Offer',()=>decide('decline')).classList.add('journey-result-action');
   else if(['applied','assessment','interview'].includes(view.type)){const entering=view.type==='applied'&&['assessment','interview'].includes(next?.type);button(utilityRow(),entering?'未进入'+next.label:view.label+'未通过',()=>decide(entering?'not_entered':'fail',entering?next.id:undefined)).classList.add('journey-fail');}
  }
  if(shown.status!=='closed'&&view.state!=='failed'&&['assessment','interview'].includes(view.type)&&blocked)button(utilityRow(),view.label+'未通过',()=>decide('fail')).classList.add('journey-fail');
  const result=journeyResultToUndo(shown);
  if(result){const pending=state.decisions.findLast(d=>d.stageId===current&&['fail','accept','decline'].includes(d.action)),label=({accepted:'撤销接受 Offer',declined:'撤销不接受 Offer'})[result.metadata?.outcome]??'撤销未通过';button(utilityRow(),label,()=>pending?undoDecision(pending):decide('cancel_result',result.id)).classList.add('journey-undo-result');}
  if(blocked){const pending=state.decisions.findLast(d=>d.stageId===current&&d.action==='not_entered'&&d.targetId===blocked.id);button(utilityRow(),'撤销未进入',()=>pending?undoDecision(pending):decide('cancel_not_entered',blocked.id)).classList.add('journey-undo-blocked');}
  const previousId=journeyPrevious(shown),previous=stages.find(n=>n.id===previousId);if(previous)button(utilityRow(),'退回'+previous.label,retreat);
  const feedback=node(root,'p',response,'journey-response');feedback.dataset.answerResponse='';feedback.role='status';
 }
 function paint(focus=false){if(!paintingSwap)stopSwap();const resumeFocused=resumeEntry&&document.activeElement===resumeEntry;resumeEntry=null;for(const picker of pickers.splice(0))picker.close();const recordScroll=history.querySelector('.journey-record-scroll')?.scrollTop??0,flowScroll=flow.scrollLeft;const shown=preview(),stages=journeyFlow(shown),current=journeyCurrent(shown),view=stages.find(n=>n.id===selected)??stages[0],actualCurrent=stages.find(n=>n.id===current);flow.replaceChildren();question.replaceChildren();history.replaceChildren();
  for(const [index,stage]of stages.entries()){const b=button(flow,'',()=>visitStage(stage.id));b.className='secondary job-stage-node';b.dataset.stage=stage.id;b.dataset.state=stage.state;b.setAttribute('aria-pressed',String(stage.id===view.id));if(stage.current)b.setAttribute('aria-current','step');if(embedded){const mark=node(b,'span',!stage.current&&['visited','passed'].includes(stage.state)?'✓':stage.state==='skipped'?'–':stage.state==='failed'?'!':String(index+1),'journey-step-mark');mark.setAttribute('aria-hidden','true');}const copy=embedded?node(b,'span',undefined,'journey-stage-copy'):b;node(copy,'strong',stage.label);node(copy,'small',({current:'当前阶段',visited:embedded?'已记录':'已记录经过',failed:'未通过',passed:'已完成',declined:'未接受 Offer',unrecorded:'未记录',skipped:'已跳过',not_entered:'未进入'})[stage.state]);}
  question.dataset.stageType=view.type;const header=node(question,'header',undefined,'journey-stage-heading'),identity=embedded?node(header,'div',undefined,'journey-stage-identity'):header;if(embedded)node(identity,'span',view.id===current&&shown.status!=='closed'?'当前阶段':'查看阶段','journey-stage-eyebrow');const titleLine=embedded?node(identity,'div',undefined,'journey-stage-title'):identity;node(titleLine,'h3',view.label);const tools=embedded?node(header,'div',undefined,'journey-stage-tools'):header;configuration=node(embedded?titleLine:tools,'div',undefined,'journey-configuration');if(embedded){const status=journeyStatus(shown),context=node(tools,'div',undefined,'journey-current-status');context.dataset.outcome=status.state;node(context,'small','当前进度');if(actualCurrent&&view.id!==current){
   const back=button(context,status.label,()=>visitStage(current));
   back.className='journey-return-current workbench-text-link';back.setAttribute('aria-label','返回当前阶段：'+actualCurrent.label);
  }else node(context,'strong',status.label);}const stageFields=embedded?node(question,'div',undefined,'journey-stage-fields'):question,helpers=node(stageFields,'div',undefined,'journey-context-actions journey-feature-grid');
  if(view.type==='following'){feature(helpers,'岗位信息',[row.company,row.location].filter(Boolean).join(' · ')||'查看岗位资料','岗位信息');feature(helpers,'岗位分析',row.workspace?.job?'已有岗位分析':'尚未进行岗位分析','岗位判断');}
  if(view.type==='preparing'){
   feature(helpers,'管理简历','编辑、选择或关联岗位简历','简历');let url;try{const parsed=new URL(row.opportunity?.sourceUrl??row.sourceUrl);if(['https:','http:'].includes(parsed.protocol)&&!parsed.username&&!parsed.password)url=parsed.href;}catch{}
   if(url)feature(helpers,'原始招聘链接','查看招聘页面','source',null,url);else if(!embedded)node(helpers,'span','未提供原始招聘链接','journey-source-unavailable');
   resumeEntry=renderResumeAction?.(helpers);
  }
  if(view.type==='applied'){const summary=feature(helpers,'招聘邮箱','正在读取关联邮件…','招聘邮箱',view);resourceSummary(view,summary,'mail');}
  if(['assessment','interview'].includes(view.type)){const summary=feature(helpers,'日程安排','正在读取本轮日程…','轮次日程',view);resourceSummary(view,summary,'schedule');}
  helpers.hidden=!helpers.children.length;
  if(['assessment','interview'].includes(view.type)){
   const originalTime=stageTime(data.career,row,view.id),time=state.times[view.id]??={value:originalTime.value,todoId:originalTime.todoId,expectedVersion:originalTime.version};const area=node(stageFields,'div',undefined,'journey-time-field');
   if(originalTime.ambiguous){node(area,'p','本轮有多个安排，请选择对应日程。','journey-time-ambiguous');selectField(area,'本轮时间关联日程',[['','请选择安排'],...originalTime.candidates.map(t=>[t.id,t.title+' · '+(t.dueAt??'未设置时间')])],time.todoId??'',id=>{const chosen=originalTime.candidates.find(t=>t.id===id);time.todoId=id||null;time.value=chosen?.dueAt??null;paint();});}
   pickers.push(minutePicker(area,{label:view.type==='assessment'?'笔试时间':'面试时间',value:time.value,onChange:value=>{time.value=value;changed();}}));
   if(embedded)stageFields.append(helpers);
  }
  if(view.type==='applied'&&(app?.events.some(e=>e.type==='status'&&e.metadata?.to==='applied')||shown.status==='applied'||state.decisions.some(d=>d.stageId==='preparing'&&d.action==='advance'))){
   const applied=node(stageFields,'div',undefined,'journey-time-field');pickers.push(minutePicker(applied,{label:'投递时间',value:state.appliedAt,onChange:value=>{state.appliedAt=value;changed();}}));
   const fields=node(stageFields,'div',undefined,'career-fields journey-applied-fields');selectField(fields,'投递渠道',[['','未记录'],...['官网','招聘平台','内推','邮箱','线下','其他'].map(v=>[v,v])],state.channel,v=>state.channel=v);
   if(app?.submitted_resume_snapshot){node(fields,'p','投递简历版本：已保存投递时快照');}
   else{const w=row.workspace,link=data.career.resumeLinks.find(l=>l.workspaceId===w?.id),resume=data.career.resumes.find(r=>r.id===link?.resumeId),options=[['unrecorded','暂不记录版本']];if(resume&&link.jdHash===w?.jdHash)options.push(['saved:'+resume.id,resume.name]);if(w?.variant?.status==='reviewed')options.push(['current','当前已检查的岗位简历']);selectField(fields,'投递简历版本',options,state.resumeChoice,v=>state.resumeChoice=v);}
  }
  if(embedded)stageFields.hidden=![...stageFields.children].some(n=>!n.hidden);
  const progression=node(question,'section',undefined,'journey-progression');
  if(embedded)embeddedProgression(progression,{shown,stages,current,view});else{
  if(shown.status==='closed')node(progression,'p',app?.closed_reason==='withdrawn'?'已主动结束':state.decisions.at(-1)?.action==='accept'||app?.closed_reason==='offer_accepted'?'已记录接受 Offer':state.decisions.at(-1)?.action==='decline'||app?.closed_reason==='offer_declined'?'已记录不接受 Offer':'此岗位已结束');
  else if(!current){if(view.type===shown.status){node(progression,'p','是否将当前轮次确认为'+view.label+'？');button(progression,'确认当前轮次',()=>decide('identify'));}else node(progression,'p','当前轮次尚未记录，请选择对应的笔试或面试阶段核对。');}
  else if(journeyBlocked(shown)){node(progression,'p','未进入'+journeyBlocked(shown).label,'journey-blocked-summary');if(!embedded&&view.id!==current)button(progression,'查看当前阶段',()=>{selected=current;paint(true);});}
  else if(view.id!==current){node(progression,'p','当前进度：'+actualCurrent.label);const from=stages.findIndex(n=>n.id===current),to=stages.findIndex(n=>n.id===view.id),between=stages.slice(from+1,to);if(to>from+1&&between.every(n=>['assessment','interview'].includes(n.type))){node(progression,'p','是否已进入'+view.label+'？','journey-prompt');node(progression,'p','中间未经历的阶段将标为已跳过。','journey-response');const actions=node(progression,'div',undefined,'actions journey-answer');button(actions,'是',()=>decide('advance_to',view.id));}if(!embedded)button(progression,'查看当前阶段',()=>{selected=current;paint(true);});}
  else{
   const next=stages[stages.findIndex(n=>n.id===current)+1],text=view.type==='following'?'是否准备投递？':view.type==='preparing'?'是否已完成投递？':view.type==='offer'?'是否接受 Offer？':'是否进入'+next.label+'？';
   node(progression,'p',text,'journey-prompt');const actions=node(progression,'div',undefined,'actions journey-answer'),advance=button(actions,view.type==='offer'?'接受 Offer':embedded?(view.type==='following'?'开始准备投递':view.type==='preparing'?'记录已投递':'进入'+next.label):'是',()=>decide(view.type==='offer'?'accept':'advance'));if(embedded)advance.classList.add('primary');
   const feedback=node(progression,'p',response,'journey-response');feedback.dataset.answerResponse='';feedback.setAttribute('role','status');
   if(view.type==='offer')button(actions,'不接受 Offer',()=>decide('decline')).classList.add('secondary');
   else if(['applied','assessment','interview'].includes(view.type)){const entering=['assessment','interview'].includes(next?.type),blocked=entering?stages.find(n=>n.id===next.id)?.state==='not_entered':view.state==='failed';const fail=button(actions,blocked?(entering?'已记录未进入':'已记录未通过'):(entering?(embedded?'未进入'+next.label:'未进入'):'未通过'),()=>decide(entering?'not_entered':'fail',entering?next.id:undefined));fail.disabled=blocked;fail.classList.add('journey-fail');}
  }
  if(current===view.id){const back=node(progression,'div',undefined,'journey-retreat'),previousId=journeyPrevious(shown),name=stages.find(n=>n.id===previousId)?.label;if(previousId)button(back,(embedded?'退回':'撤销返回')+name,retreat);}
  if(current===view.id){const blocked=stages.find(n=>n.state==='not_entered'&&n.notEnteredFrom===current);if(blocked){const pending=state.decisions.findLast(d=>d.stageId===current&&d.action==='not_entered'&&d.targetId===blocked.id),undo=button(progression.querySelector('.journey-retreat')??progression,embedded?'撤销未进入':'撤销本次修改',()=>pending?undoDecision(pending):decide('cancel_not_entered',blocked.id));if(embedded){undo.classList.add('journey-undo-blocked');undo.parentElement.prepend(undo);}}const failed=state.decisions.findLast(d=>d.stageId===current&&d.action==='fail');if(failed&&view.state==='failed')button(progression.querySelector('.journey-retreat')??progression,'撤销未通过',()=>undoDecision(failed));}
  }
  if(['assessment','interview'].includes(view.type)||view.type==='applied'&&!state.stages.some(n=>['assessment','interview'].includes(n.type))){const adjust=button(configuration,embedded?'调整轮次':'调整笔试与面试轮次',()=>adjustRounds(adjust));adjust.setAttribute('aria-label','调整笔试与面试轮次');}configuration.hidden=!configuration.children.length;
  node(history,'h3','进展记录');const records=journeyRecords(app);const recordBody=node(history,'div',undefined,'journey-record-scroll');recordBody.tabIndex=0;recordBody.setAttribute('aria-label','进展记录滚动区域');
  if(!records.length){const empty=node(recordBody,'div','还未推进下一步','journey-record-empty');empty.setAttribute('role','status');}
  else{const list=node(recordBody,'ol',undefined,'journey-record-list');for(const record of [...records].reverse()){const li=node(list,'li');node(li,'strong',record.type==='start'?'进入准备投递':record.title);const time=node(li,'time',new Date(record.occurred_at).toLocaleString('zh-CN'));time.dateTime=record.occurred_at;if(record.note)node(li,'p',record.note);}}
  if(committing)for(const b of form.querySelectorAll('.journey-answer button,.journey-retreat button,.journey-configuration button'))b.disabled=true;requestAnimationFrame(revealSelected);recordBody.scrollTop=recordScroll;flow.scrollLeft=flowScroll;if(resumeFocused&&!focus)resumeEntry?.focus({preventScroll:true});if(focus){const chosen=flow.querySelector('[aria-pressed=true]');chosen?.focus({preventScroll:true});if(chosen){const box=chosen.getBoundingClientRect(),viewport=flow.getBoundingClientRect();if(box.right>viewport.right)flow.scrollLeft+=box.right-viewport.right;else if(box.left<viewport.left)flow.scrollLeft+=box.left-viewport.left;}}
 }
 const captureView=()=>({recordScroll:history.querySelector('.journey-record-scroll')?.scrollTop??0,flowScroll:flow.scrollLeft,questionScroll:question.scrollTop,pane:body.dataset.pane});const restoreView=()=>{if(!restoredView)return;flow.scrollLeft=restoredView.flowScroll??0;question.scrollTop=restoredView.questionScroll??0;const records=history.querySelector('.journey-record-scroll');if(records){const target=restoredView.recordScroll??0;records.scrollTop=target;let expected=records.scrollTop;const restoreAfterLayout=()=>{if(records.isConnected&&records.scrollTop===expected){records.scrollTop=target;expected=records.scrollTop;}};requestAnimationFrame(()=>{restoreAfterLayout();requestAnimationFrame(restoreAfterLayout);});}body.dataset.pane=restoredView.pane??'stage';for(const b of compactTabs.children)b.setAttribute('aria-pressed',String(b.dataset.pane===body.dataset.pane));};
 const onlyTimeChanges=()=>canonical(state.stages)===canonical(initial.stages)&&!state.decisions.length&&state.channel===initial.channel&&state.resumeChoice===initial.resumeChoice&&state.appliedAt===initial.appliedAt;
 const api={get awaitingStage(){return !!pendingStage;},dispose(){stopSwap();releaseStage();resizeFlow.disconnect();for(const picker of pickers.splice(0))picker.close();},captureView,restoreView,original,initial,state,onlyTimeChanges,preview,setSaving(value,blocked=value){
   // A rejected field must remain correctable without exposing the pending stage.
   if(pendingStage)question.inert=value||!blocked;
   committing=blocked;form.setAttribute('aria-busy',String(value));for(const b of form.querySelectorAll('.journey-answer button,.journey-retreat button,.journey-configuration button'))b.disabled=blocked;},get selected(){return selected;},isDirty,reset(){releaseStage();Object.assign(state,structuredClone(initial));paint();changed();},
  acknowledge(submitted,fresh){
   app=fresh.application;original.application=app;original.workspace=fresh.workspace;
   const clean=structuredClone(submitted);clean.decisions=[];clean.channel=app?.application_channel??clean.channel;clean.appliedAt=app?.applied_at??clean.appliedAt;
   for(const n of clean.stages.filter(n=>['assessment','interview'].includes(n.type))){const t=stageTime(data.career,fresh,n.id);clean.times[n.id]={value:t.value,todoId:t.todoId,expectedVersion:t.version};}
   for(const key of Object.keys(clean)){if(key==='decisions')state.decisions=state.decisions.slice(submitted.decisions.length);else if(canonical(state[key])===canonical(submitted[key]))state[key]=structuredClone(clean[key]);}
   // Timing versions are concurrency tokens, not user edits. Preserve a newer
   // value typed while this request was pending, but advance its saved token.
   for(const [id,t]of Object.entries(clean.times)){if(state.times[id])Object.assign(state.times[id],{todoId:t.todoId,expectedVersion:t.expectedVersion});}
   Object.assign(initial,structuredClone(clean));
   if(pendingStage){
     // A response for an earlier edit cannot release a newer decision or removal.
     const {decision,from,to}=pendingStage;
     const older=decision?state.decisions.includes(decision):submitted.stages.some(n=>n.id===from);
     if(older)return structuredClone(clean);
     if(decision?.action==='advance_to'&&journeyCurrent(app)===to&&selected===to){
       // Keep the original step through the write. Only an accepted jump
       // gets a snapshot; await the DOM update, never the 300 ms animation.
       const painted=swapPanel(to,false,scoped=>paintStage(releaseStage(),scoped));
       return painted?painted.then(()=>structuredClone(clean)):structuredClone(clean);
     }
     const change=releaseStage();
     if(journeyCurrent(app)===to&&selected===to){
       paintStage(change);
       return structuredClone(clean);
     }
   }
   paint();return structuredClone(clean);
  },payload(){const times=state.stages.flatMap(n=>{const t=state.times[n.id];return t&&canonical(t)!==canonical(initial.times[n.id])&&(t.value!==null||t.todoId)?[{stageId:n.id,...t}]:[];});return{...(times.length?{stage_times:times}:{}),...(state.appliedAt!==initial.appliedAt||state.decisions.some(d=>d.stageId==='preparing'&&d.action==='advance')?{applied_at:state.appliedAt}:{}),stages:structuredClone(state.stages),decisions:structuredClone(state.decisions),...(state.channel!==initial.channel?{channel:state.channel}:{}),...(state.resumeChoice!==initial.resumeChoice?{resume_choice:state.resumeChoice.startsWith('saved:')?'saved':state.resumeChoice,...(state.resumeChoice.startsWith('saved:')?{saved_resume_id:state.resumeChoice.slice(6)}:{})}:{})};},markSaved(){Object.assign(initial,structuredClone(state));},paint};
 form.onsubmit=e=>{e.preventDefault();if(isDirty())onSave(api);};paint();return api;
}
