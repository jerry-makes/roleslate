// @ts-check
/**
 * @typedef {import('../../ui/src/optimization-contract').Proposal} Proposal
 * @typedef {import('../../ui/src/optimization-contract').MaterialsPlan} MaterialsPlan
 * @typedef {HTMLElement & {dataset:{resumeBulletId:string}}} BulletElement
 */
import {mountOptimizationView, bindPoints, writePoints, compareDescriptions} from './appearance-page.mjs';
import {pageState} from './session-navigation.mjs';
import {watchActionFeedback} from './action-feedback.mjs';
import {descriptionChanged,projectJobResumeMaterials} from './resume-optimization-choices.mjs';
import {resumeBlocks} from './resume-layout.mjs';
import {bindAIRequest,aiError} from './ai-models-client.mjs';
import {appendElement as node,chooseAction,confirmAction,protectNavigation,dropdownChevron} from './ui-surfaces.mjs';

/** @param {HTMLElement} parent */
const bulletFields=parent=>/** @type {NodeListOf<BulletElement>} */ (parent.querySelectorAll('[data-resume-bullet-id]'));
/** @param {HTMLElement} parent */
const restoreControls=parent=>/** @type {NodeListOf<HTMLButtonElement>} */ (parent.querySelectorAll('[data-restore-point]'));

/** @template {keyof HTMLElementTagNameMap} K @param {HTMLElement} p @param {K} t @param {string} [text] @param {string} [cls] */
/** @param {HTMLElement} p @param {string} text @param {()=>void} fn @param {string} [cls] */
const button=(p,text,fn,cls='secondary')=>{const b=node(p,'button',text,cls);b.type='button';b.onclick=fn;return b;};
const factConflictMessage='母版和经历里的同一项事实有冲突。请在「我的经历」中确认对应事实后再生成。';
/** @param {Error} e */
const errorText=e=>(/** @type {Record<string,string>} */ ({resume_fact_conflict:factConflictMessage,resume_fact_correction_required:'正文仍有已经更正的旧数字。请核对修改后的内容，再保存岗位版。',resume_optimization_partial:'部分要点已保留，请继续分析。',resume_optimization_stale:'简历、资料或岗位已变化，请重新分析。当前内容已保留。',resume_revision_conflict:'原简历已更新，请返回管理重新打开。当前内容已保留。',resume_job_text_required:'这个岗位还没有职位描述，请先在我的岗位补充。',resume_optimization_empty:'这份简历没有可优化的经历描述，请先编辑简历。',resume_optimization_too_large:'简历或岗位内容过长，本次未发送。请精简后再试。',resume_optimization_ambiguous:'这份旧简历的经历标识重复，请先另存后重试。',ai_invalid_response:'未获得有可靠来源的结果，请重试。原简历和当前编辑未变。'})[e.message]??(/^ai_/.test(e.message)?aiError(e):e.message)??'操作未完成，请重试。');

// The library and the job entry use the same picker, requirements, comparison
// and footer. Only saving an exclusively linked job resume is in-place.
/** @param {HTMLElement} root @param {import("../../ui/src/optimization-contract").OptimizationPage} options */
export function mountResumeOptimization(root,{api,data,item,jobKey,jobScope,onSource,onTarget,onBack,onSaved}){
 let alive=true,busy=false,saving=false,
     contextTicket=0,selectedId=item.id,selectedJob=jobKey??item.jobKeys[0]??data.jobs[0]?.key??'',values=/** @type {Map<string,string>} */ (new Map()),baseline='',pending=false;
 /** @type {Proposal|null} */
 let proposal=null;
 /** @type {import('../../ui/src/optimization-contract').TargetContext|null} */
 let context=null;
 /** @type {import('./ai-models-client.mjs').Description|null} */
 let modelDescription=null;
 /** @type {Error|null} */
 let modelProblem=null;
 /** @type {AbortController|null} */
 let contextRequest=null;
 /** @type {AbortController|null} */
 let request=null;
 const saved=data.library.items.filter(r=>r.savedAt);
 /** @param {Proposal} p */
 const draftKey=p=>'resume-optimization-draft:'+p.id;
 const source=()=>saved.find(r=>r.id===selectedId),resultSource=()=>saved.find(r=>r.id===proposal?.sourceId);
 /** @param {string} key */
 const findJob=key=>data.jobs.find(j=>j.key===key||j.aliases?.includes(key));
 selectedJob=findJob(selectedJob)?.key??data.jobs[0]?.key??'';
 const scoped=()=>{
  if(!jobScope)return false;
  const selected=source();
  return selected?.kind==='custom'&&selected.jobKeys.length===1&&findJob(selected.jobKeys[0])?.key===selectedJob;
 };
 const mode=()=>scoped()?'job_materials':'whole';
 const replacements=/** @type {Set<string>} */ (new Set()),rewrites=/** @type {Set<string>} */ (new Set()),materialCount=()=>replacements.size+rewrites.size;
 const currentSnapshot=()=>JSON.stringify([name.value,[...values]]);
 const dirty=()=>proposal?.mode==='whole'&&currentSnapshot()!==baseline;
 /** @param {Proposal} p */
 const stored=p=>{try{return JSON.parse(sessionStorage.getItem(draftKey(p))??'null');}catch{return null;}};
 const remember=()=>{if(!proposal)return true;try{sessionStorage.setItem(draftKey(proposal),JSON.stringify(proposal.mode==='whole'?{name:name.value,values:[...values]}:{replacements:[...replacements],rewrites:[...rewrites]}));return true;}catch{return false;}};
 /** @param {Proposal} p */
 const forget=p=>{try{sessionStorage.removeItem(draftKey(p));}catch{}};
 const rememberJob=()=>onTarget(selectedJob);
 /** @type {Set<string|undefined>} */
 const setupErrors=new Set(['ai_model_required','ai_key_required','ai_strength_required','ai_model_incompatible','ai_capability_required','ai_encryption_unavailable']);
 /** @param {Error} e */
 const explain=e=>/** @type {Record<string,string>} */ ({resume_job_scope_required:'这份简历不是当前岗位的独立版本。',resume_job_unsaved_draft:'请先打开编辑并保存修改，再优化这份简历。',resume_optimization_selection_required:'请先选择要采纳的建议。'})[e.message]??errorText(e);
 root.replaceChildren();root.classList.add('ro-page');
 const {back,resume,job,run,jobEmpty,jd,jdSummary,jdSummaryLabel,jdBody,jdTitle,jdText,jdError,
   status,configure,edit,completeJob,assessment,summary,assessmentBody,factNotice,
   grid,switchPane,originalTab,originalTitle,sourceName,original,resultTitle,restore,empty,result,
   choices,rejectButton,options,footer,nameLabel,name,selectedCount,actions,supplement,saveButton,unmount
 }=mountOptimizationView(root,{
   saved,jobs:data.jobs,selectedId,selectedJob,factConflictMessage,
   back:()=>void backToLibrary(),analyze:()=>void analyze(),restore:()=>void restoreOriginal(),
   reject:()=>void reject(),save:()=>void save(true)
 });
 const hasJobs=data.jobs.length>0;
 watchActionFeedback(status);
 jdSummary.append(dropdownChevron());
 const prior=pageState('resume-optimization',()=>alive?{itemId:selectedId,jobKey:selectedJob,pane:grid.dataset.mobilePane,requirements:jd.open}:null);
 const returning=prior.itemId===selectedId&&prior.jobKey===selectedJob;switchPane(returning&&prior.pane==='original'?'original':'result');jd.open=returning&&prior.requirements===true;
 result.addEventListener('focusin',event=>{
  const control=/** @type {HTMLElement} */ (event.target);
  if(!control.matches('[data-restore-point]')||getComputedStyle(footer).position!=='sticky')return;
  requestAnimationFrame(()=>{if(control===document.activeElement&&control.isConnected&&control.getBoundingClientRect().bottom+5>footer.getBoundingClientRect().top)control.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});});
 });
 let clearDifferences=()=>{};
 /** @param {string[]} [ids] @param {Set<string>} [removed] */
 function paintOriginal(ids=[],removed=new Set()){
  const s=proposal?resultSource():source();sourceName.textContent=s?.name??'';
  const title=scoped()?'岗位简历原稿':'母版原文';originalTitle.textContent=originalTab.textContent=title;original.setAttribute('aria-label',title);
  original.innerHTML=s?resumeBlocks(s.document,{editableIds:ids}).join(''):'';
  for(const field of bulletFields(original)){
   const id=field.dataset.resumeBulletId;field.dataset.sourceBullet=id;delete (/** @type {HTMLElement} */ (field)).dataset.resumeBulletId;field.classList.toggle('ro-material-removed',removed.has(id));
  }
  clearDifferences();clearDifferences=compareDescriptions(original,result);
 }
 const canAnalyzeMaterials=()=>!scoped()||context?.exclusive&&!context.editingDraft&&context.editableCount>0&&!modelProblem;
 const saveLabel=()=>scoped()?'保存这份岗位简历':'保存岗位版';
 function update(){
  const inPlace=scoped();factNotice.hidden=!context?.factConflict;
  const destination=factNotice.hidden?actions:factNotice;
  if(supplement.parentElement!==destination){
   if(factNotice.hidden)actions.prepend(supplement);
   else factNotice.append(supplement);
  }
  completeJob.hidden=!context||!!context.jobText||!!context.factConflict||!selectedJob;
  if(!completeJob.hidden){
   const field=selectedJob.startsWith('o:')?'opportunity':'job';
   completeJob.href='/my-jobs?'+new URLSearchParams({[field]:selectedJob.replace(/^[ow]:/,''),panel:'info'});
  }
  pending=!!proposal&&(proposal.mode!==mode()||proposal.sourceId!==selectedId||proposal.jobKey!==selectedJob||!!context&&context.fingerprint!==proposal.fingerprint);
  saveButton.disabled=busy||!proposal||pending||!context||context.factConflict||inPlace&&(!materialCount()||!context.exclusive||context.editingDraft);
  run.dataset.reserveLabel=proposal?'✧ 重新分析':'✧ AI 分析并优化';
  saveButton.dataset.reserveLabel=saveLabel();
  run.disabled=busy||!selectedId||!selectedJob||!context?.jobText||context.factConflict||!canAnalyzeMaterials();
  resume.disabled=busy;job.disabled=busy||!hasJobs;run.textContent=busy&&!saving?'正在分析…':proposal?'✧ 重新分析':'✧ AI 分析并优化';
  configure.hidden=!inPlace||!setupErrors.has(modelProblem?.message);edit.hidden=!inPlace||!(context?.editingDraft||context?.editableCount===0);edit.href='/resume?resume='+encodeURIComponent(selectedId);
  selectedCount.hidden=!inPlace||choices.hidden;selectedCount.textContent=materialCount()?'已选 '+materialCount()+' 项':'未选择更改';
  if(!saving)saveButton.textContent=saveLabel();
  root.setAttribute('aria-busy',String(busy));name.disabled=busy;restore.disabled=busy;rejectButton.disabled=busy;
  for(const c of options.querySelectorAll('input'))c.disabled=busy;
  for(const control of restoreControls(result))control.disabled=busy;
  if(!inPlace)for(const f of bulletFields(result))f.contentEditable=busy?'false':'true';
  if(context?.factConflict)status.textContent='';
  else if(pending)status.textContent='选择已变化，重新分析后可保存。当前结果已保留。';
 }
 /** @param {Proposal} proposal @param {(row:Proposal["suggestions"][number])=>string} current */
 function textChangeCount(proposal,current){return proposal.suggestions.reduce((count,s)=>count+Number(descriptionChanged(s.text,current(s))),0);}
 /** @param {Proposal} proposal */
 function resultFeedback(proposal){const count=textChangeCount(proposal,s=>s.after);return count?'已调整 '+count+' 处经历描述。':'';}
 /** @param {Proposal} proposal */
 function updateResultTitle(proposal){
  const edited=proposal.suggestions.some(s=>descriptionChanged(s.after,values.get(s.bulletId)??s.after));
  resultTitle.textContent=textChangeCount(proposal,s=>values.get(s.bulletId)??s.after)===0?'正文无改动':edited?'岗位版草稿':'优化后的简历';
  result.setAttribute('aria-label',resultTitle.textContent);
 }
 function clearResult(){
  proposal=null;values.clear();replacements.clear();rewrites.clear();options.replaceChildren();
  assessment.hidden=choices.hidden=restore.hidden=nameLabel.hidden=result.hidden=true;empty.hidden=false;
  resultTitle.textContent='优化后的简历';result.setAttribute('aria-label',resultTitle.textContent);result.replaceChildren();paintOriginal();
 }
 /** @param {Proposal} proposal */
 function paintWhole(proposal,recover=false){
  const s=resultSource();if(!s)return;
  const content=structuredClone(s.document);values=new Map(proposal.suggestions.map(x=>[x.bulletId,x.after]));name.value=(s.name+' · '+(findJob(proposal.jobKey)?.title??'岗位版')).slice(0,200);
  baseline=currentSnapshot();
  const draft=recover?stored(proposal):null;
  if(draft&&typeof draft.name==='string'&&Array.isArray(draft.values)){
   for(const [id,text] of draft.values)if(values.has(id)&&typeof text==='string'&&text.length<=10000)values.set(id,text);
   name.value=draft.name.slice(0,200);
  }
  for(const row of proposal.suggestions){
   const text=values.get(row.bulletId),entry=row.entryType==='manual'?content.manualEntries.find(e=>e.id===row.experienceId):content.experiences.find(e=>e.experienceId===row.experienceId)?.bullets.find(b=>b.id===row.bulletId);
   if(entry)/** @type {{body?:string;text?:string}} */ (entry)[row.entryType==='manual'?'body':'text']=text;
  }
  result.innerHTML=resumeBlocks(content,{editableIds:[...values.keys()]}).join('');
  for(const field of bulletFields(result)){
   const id=field.dataset.resumeBulletId;field.contentEditable='true';field.role='textbox';field.tabIndex=0;field.setAttribute('aria-multiline','true');
   const change=proposal.suggestions.find(s=>s.bulletId===id);if(!change)continue;
   field.setAttribute('aria-label','编辑经历表达：'+change.title);const restoreText=change.correctedText??change.text;
   const undo=button(/** @type {HTMLElement} */ (field.parentElement),'恢复本条',()=>{
    if(busy)return;writePoints(field,restoreText);values.set(id,restoreText);undo.hidden=true;updateResultTitle(proposal);remember();
    clearDifferences();clearDifferences=compareDescriptions(original,result);field.focus({preventScroll:true});
   },'rm-text-button');
   field.after(undo);undo.dataset.restorePoint=id;undo.hidden=values.get(id)===restoreText;
   bindPoints(field,text=>{values.set(id,text);undo.hidden=text===restoreText;updateResultTitle(proposal);remember();});
  }
  updateResultTitle(proposal);name.oninput=remember;empty.hidden=true;nameLabel.hidden=result.hidden=restore.hidden=false;
  const a=proposal.assessment??{strengths:[],gaps:[]};assessment.hidden=false;
  summary.textContent=(proposal.analysisReused?'已复用岗位分析':'已分析岗位要求')+'：'+a.strengths.length+' 条匹配依据，'+a.gaps.length+' 项待补';
  assessmentBody.replaceChildren();for(const [title,rows]of /** @type {const} */ ([['匹配依据',a.strengths],['需要补充',a.gaps]])){const col=node(assessmentBody,'section');node(col,'h3',title);if(!rows.length)node(col,'p','暂无内容');else for(const row of rows){node(col,'p',row.text);if(row.requirement_quote)node(col,'blockquote',row.requirement_quote);}}
  if(!recover)switchPane('result');paintOriginal([...values.keys()]);remember();update();
 }
 /** @param {MaterialsPlan} proposal */
 function paintMaterialPreview(proposal){
  const s=resultSource();if(!s)return;
  const taking=proposal.replacements.filter(r=>replacements.has(r.id)),writing=proposal.suggestions.filter(r=>rewrites.has(r.bulletId));
  const corrections=materialCount()?(proposal.corrections??[]):[],added=taking.map(r=>'job-preview-'+r.id);
  const changed=[...writing,...corrections].map(r=>r.bulletId),removed=new Set(taking.map(r=>r.before.bulletId));
  const projected=projectJobResumeMaterials(s.document,{replacements:taking,rewrites:writing,corrections,additionIds:added});
  const visible=proposal.replacements.length>0||proposal.suggestions.length>0;
  empty.hidden=visible;result.hidden=!visible;resultTitle.textContent=materialCount()?'优化后的简历':'优化预览';
  result.setAttribute('aria-label',resultTitle.textContent);
  result.innerHTML=visible?resumeBlocks(projected,{editableIds:[...changed,...added]}).join(''):'';
  for(const f of bulletFields(result))if(added.includes(f.dataset.resumeBulletId))f.classList.add('ro-material-added');
  paintOriginal([...changed,...removed],removed);
 }
 /** @param {MaterialsPlan} proposal */
 function paintMaterials(proposal,recover=false){
  assessment.hidden=nameLabel.hidden=restore.hidden=true;
  options.replaceChildren();replacements.clear();rewrites.clear();
  const draft=recover?stored(proposal):null;
  for(const r of proposal.replacements)if(draft?.replacements?.includes?.(r.id))replacements.add(r.id);
  for(const r of proposal.suggestions)if(draft?.rewrites?.includes?.(r.bulletId))rewrites.add(r.bulletId);
  /** @param {string} title @param {string} label @param {string} id @param {Set<string>} set @param {(el:HTMLDivElement)=>void} body */
  const option=(title,label,id,set,body)=>{
   const row=node(options,'label',undefined,'ro-job-suggestion'),c=node(row,'input'),detail=node(row,'div');c.type='checkbox';c.checked=set.has(id);c.setAttribute('aria-label',label);
   node(detail,'strong',title);body(detail);c.onchange=()=>{if(c.checked)set.add(id);else set.delete(id);paintMaterialPreview(proposal);remember();update();};
  };
  for(const row of proposal.replacements)option('采纳「'+row.addition.title+'」','采纳替换：'+row.addition.title,row.id,replacements,detail=>{
   node(detail,'p','移出：'+row.before.title+' · '+(row.before.correctedText??row.before.text));node(detail,'p','加入：'+row.addition.text);
   node(detail,'small','来源：我的经历 · '+row.addition.title);node(detail,'small','对应岗位要求：'+row.requirement);
  });
  for(const row of proposal.suggestions)option('调整「'+row.title+'」的表达','采用表达：'+row.title,row.bulletId,rewrites,detail=>node(detail,'p',row.after));
  choices.hidden=!options.children.length;
  if(!recover&&!choices.hidden)switchPane('result');paintMaterialPreview(proposal);remember();update();
 }
 /** @param {Proposal} proposal @param {boolean} recover */
 function paintProposal(proposal,recover){
  if(proposal.mode==='job_materials'){
   paintMaterials(proposal,recover);status.textContent=choices.hidden?'没有找到可采纳的建议，原简历未改动。':recover?'已恢复上次优化结果。':'勾选建议后，右侧同步预览完整简历。';
  }else{
   paintWhole(proposal,recover);status.textContent=recover?(dirty()?'已恢复上次编辑。':textChangeCount(proposal,s=>s.after)?'已恢复上次分析结果。':resultFeedback(proposal)):resultFeedback(proposal);
  }
 }
 async function loadContext(){
  const ticket=++contextTicket,id=selectedId,key=selectedJob,kind=mode();
  contextRequest?.abort();contextRequest=new AbortController();const {signal}=contextRequest;
  context=null;modelDescription=modelProblem=null;status.textContent='';update();
  jdSummaryLabel.textContent='查看岗位要求';jdTitle.textContent=[findJob(key)?.company,findJob(key)?.title].filter(Boolean).join(' · ');jdText.textContent='';jdError.replaceChildren();jd.dataset.state='loading';jdBody.setAttribute('aria-busy','true');jobEmpty.hidden=hasJobs;
  if(!key||!id){jd.hidden=true;status.textContent=hasJobs?(id?'请选择目标岗位。':'请选择简历。'):'';return;}jd.hidden=false;
  const [response,model]=await Promise.allSettled([api('/api/profile/resumes/context?'+new URLSearchParams({id,job:key,...(kind==='job_materials'?{mode:kind}:{})}),undefined,{signal}),
   kind==='job_materials'?api('/api/profile/ai-models',{action:'describe',feature:'resume'},{signal}):null]);
  if(!alive||signal.aborted||ticket!==contextTicket)return;
  jdBody.removeAttribute('aria-busy');
  if(response.status==='rejected'){jd.dataset.state='error';jdText.textContent='岗位要求读取失败。';button(jdError,'重试',()=>void loadContext());status.textContent=explain(response.reason);update();return;}
  context=response.value;
  if(model.status==='fulfilled')modelDescription=model.value;else modelProblem=model.reason;
  jd.dataset.state='ready';jdSummaryLabel.textContent='查看岗位要求'+(context.ready?'（已复用岗位分析）':'');jdText.textContent=context.jobText||'此岗位没有职位描述。';
  if(!proposal){
   proposal=(data.library.optimizations??[]).findLast(p=>p.mode===kind&&!p.pending&&!p.savedAt&&!p.appliedTo&&!p.declinedAt&&p.sourceId===id&&p.jobKey===key&&p.fingerprint===response.value.fingerprint)??null;
   if(proposal)paintProposal(proposal,true);
   else if(!context.jobText)status.textContent='该岗位暂无职位描述。';
  }
  if(kind==='job_materials'){
   const issue=!context.exclusive?'resume_job_scope_required':context.editingDraft?'resume_job_unsaved_draft':context.editableCount===0?'resume_optimization_empty':null;
   if(issue)status.textContent=explain(Error(issue));
   else if(modelProblem)status.textContent=setupErrors.has(modelProblem.message)?'尚未配置可用的 AI 模型。':explain(modelProblem);
  }
  update();
 }
 async function analyze(){
  if(run.disabled)return;
  const inPlace=scoped(),kind=mode(),id=selectedId,key=selectedJob;
  if((dirty()||inPlace&&materialCount())&&!await confirmAction(inPlace?'重新分析会替换未保存的选择。':'重新分析将替换右侧尚未保存的修改。',{copyId:'P069',title:'重新分析',confirmLabel:'重新分析',danger:false}))return;
  if(!alive||busy||id!==selectedId||key!==selectedJob)return;
  busy=true;request=new AbortController();const {signal}=request;update();
  try{
   const signature=await bindAIRequest(api,'resume',undefined,signal,{description:inPlace?/** @type {import('./ai-models-client.mjs').Description} */ (modelDescription):undefined});
   if(!alive||signal.aborted)return;
   status.textContent=inPlace?'正在分析，原简历保持不变。':'正在分析，母版保持不变。';
   const p=await api('/api/profile/resumes/optimize',{id,expectedRevision:/** @type {import('../independent-resume-contract').Entry} */ (source()).revision,jobKey:key,mode:kind},{signal,optimizationSignature:signature});
   if(!alive||signal.aborted)return;
   if(proposal)forget(proposal);clearResult();proposal=p;data.library.optimizations??=[];data.library.optimizations.push(p);context={.../** @type {NonNullable<typeof context>} */ (context),fingerprint:p.fingerprint};paintProposal(proposal,false);
  }catch(e){if(alive&&/** @type {Error} */ (e).name!=='AbortError')status.textContent=explain(/** @type {Error} */ (e));}
  finally{
   if(alive&&request?.signal===signal){
    busy=false;update();
   }
  }
 }
 async function reject(){
  if(busy||!proposal||pending||!scoped())return;
  busy=saving=true;update();
  try{
   await api('/api/profile/resumes',{operation:'reject_job_materials',id:selectedId,jobKey:selectedJob,expectedRevision:/** @type {import('../independent-resume-contract').Entry} */ (source()).revision,proposalId:proposal.id});
   if(!alive)return;
   proposal.declinedAt=new Date().toISOString();forget(proposal);clearResult();status.textContent='未采纳，原简历未改动。';
  }catch(e){if(alive)status.textContent=explain(/** @type {Error} */ (e));}finally{if(alive){busy=saving=false;update();}}
 }
 /** @param {boolean} finish @param {boolean} [allowPrevious] */
 async function save(finish,allowPrevious=false){
  if(busy||!proposal||pending&&!allowPrevious)return null;
  const current=proposal,inPlace=current.mode==='job_materials';
  if(inPlace&&saveButton.disabled)return null;
  if(!inPlace){
   if(!name.value.trim()){status.textContent='请输入岗位版名称。';name.focus();return null;}
   if([...values.values()].some(text=>text.length>10000)){status.textContent='每条经历描述请控制在 10000 字以内。';return null;}
  }
  busy=saving=true;update();saveButton.textContent='正在保存…';
  try{
   const s=/** @type {import('../independent-resume-contract').Entry} */ (resultSource()),r=await api('/api/profile/resumes',{id:s.id,expectedRevision:s.revision,proposalId:proposal.id,...(inPlace?
    {operation:'apply_job_materials',jobKey:proposal.jobKey,replacementIds:[...replacements],rewriteIds:[...rewrites]}:
    {operation:'customize',name:name.value,acceptedIds:[...values.keys()],edits:[...values].filter(([id,text])=>text!==/** @type {Proposal['suggestions'][number]} */ (current.suggestions.find(s=>s.bulletId===id)).after).map(([bulletId,text])=>({bulletId,text}))})});
   if(!alive)return null;
   baseline=currentSnapshot();forget(proposal);
   if(finish){proposal=null;await onSaved(r.item,{inPlace});}return r.item;
  }catch(e){if(alive)status.textContent=explain(/** @type {Error} */ (e));return null;}
  finally{if(alive){busy=saving=false;update();}}
 }
 async function restoreOriginal(){
  if(!proposal||busy||scoped())return;
  if(dirty()&&!await confirmAction('恢复原文会替换未保存的修改。',{copyId:'P070',title:'恢复原文',confirmLabel:'恢复原文',danger:false}))return;
  for(const s of proposal.suggestions){const restored=s.correctedText??s.text;values.set(s.bulletId,restored);const field=[...bulletFields(result)].find(n=>n.dataset.resumeBulletId===s.bulletId);if(field)writePoints(field,restored);}
  for(const control of restoreControls(result))control.hidden=true;
  clearDifferences();clearDifferences=compareDescriptions(original,result);updateResultTitle(proposal);remember();status.textContent=proposal.suggestions.some(row=>row.correctedText)?'已恢复原有表达，保留已确认的事实更正。':'右侧已恢复母版原文。';
 }
 async function backToLibrary(){
  if(saving||back.disabled)return;
  if(!remember()){status.textContent='暂时无法保留优化草稿，请保存后再返回。';return;}
  if(busy){request?.abort();busy=false;update();}
  const earlier=proposal?{resumeId:proposal.sourceId,jobKey:proposal.jobKey,scoped:proposal.mode==='job_materials'}:{resumeId:selectedId,jobKey:selectedJob,scoped:scoped()};
  back.disabled=true;
  try{if(await onBack(earlier)===false)status.textContent='暂时无法保留继续优化的入口，请保存后再返回。';}
  finally{if(alive)back.disabled=false;}
 }
 /** @param {()=>void} next */
 async function leave(next){
  if(saving)return;if(busy){request?.abort();busy=false;}
  if(dirty()){
   const choice=await chooseAction({copyId:'P071',title:'尚有未保存修改',message:'保存为岗位版，或离开并放弃本次修改。',actions:[{label:'取消',value:'cancel'},{label:'保存修改',value:'save',primary:true},{label:'放弃修改',value:'discard',danger:true}]});
   if(choice==='save'){if(!await save(false,true))return;}else if(choice!=='discard')return;else{forget(/** @type {Proposal} */ (proposal));proposal=null;}
  }
  next();
 }
 function selectionChanged(){
  remember();
  if(!dirty()||proposal?.mode!==mode())clearResult();else paintOriginal([...values.keys()]);
  void loadContext();
 }
 resume.onchange=()=>{if(resume.value===selectedId)return;selectedId=resume.value;onSource(selectedId);selectionChanged();};
 job.oninput=job.onchange=()=>{if(selectedJob===job.value)return;selectedJob=job.value;rememberJob();selectionChanged();};
 const stopUnload=protectNavigation(dirty);
 /** @param {MouseEvent} e */
 const linkGuard=e=>{const a=/** @type {HTMLAnchorElement|null} */ (/** @type {Element} */ (e.target).closest('a[href]'));if(!a||e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||a.target==='_blank'||!dirty())return;e.preventDefault();e.stopImmediatePropagation();void leave(()=>{location.href=a.href;});};document.addEventListener('click',linkGuard,true);
 const onAIChange=()=>{if(scoped()&&!busy)void loadContext();};document.addEventListener('ai-configuration-changed',onAIChange);
 rememberJob();paintOriginal();void loadContext();
 return {destroy(){remember();alive=false;clearDifferences();request?.abort();contextRequest?.abort();contextTicket++;stopUnload();document.removeEventListener('click',linkGuard,true);document.removeEventListener('ai-configuration-changed',onAIChange);root.classList.remove('ro-page');unmount();}};
}
