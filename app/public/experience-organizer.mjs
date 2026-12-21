import {readOrganizerCheckpoint,removeOrganizerCheckpoint,importBatch,organizerDraftList,draftTime,draftDecision,draftEpoch,guardDraftLinks} from './organization-drafts.mjs';
import {openAISettings} from './ai-settings-surface.mjs';
import {analysisText} from './analysis-display-copy.mjs';
import {ACTIVE_SOURCE_FULL} from './profile-fields.mjs';
import {watchActionFeedback} from './action-feedback.mjs';
import {watchSurfaceSize,unwatchSurfaceSize} from './surface-size.mjs';
import {removeSurface} from './surface-motion.mjs';
import {extractDocxText,decodeTextFile} from '/docx-text.mjs';
import {openResumePhoto} from '/resume-photo.mjs';
import {requestJson} from './request-json.mjs';
import {groupQuestions,draftAnswer,setDraftAnswer,previouslyAnswered} from './organization-questions.mjs';
import {organizationRun,emptyMaterialMessage} from './organization-run.mjs';
import {appendElement as node,closeIcon,dropdownChevron,confirmAction,unsavedChanges,protectNavigation,showBookSource,changeWorkspacePage} from './ui-surfaces.mjs';
import {experienceKinds} from './profile-content.mjs';
import {importProjectFacts,importProjectKey,importProjectMatch} from './experience-structure.mjs';
import {experienceLayout,reportArchiveFieldQuestions} from './experience-fields.mjs';

const api=(path,input,options)=>requestJson(path,{method:input===undefined?'GET':'POST',headers:{...(input&&((path==='/api/profile/tasks'&&input.input?.organizerDraft?.mode==='import')||input.action==='saveImportCheckpoint')?{'x-workbench-import':'1'}:{}),'x-profile-key':localStorage.getItem('career-profile-local-key')??'',...(input===undefined?{}:{'content-type':'application/json'})},...(input===undefined?{}:{body:JSON.stringify(input)}),...(options?.signal?{signal:options.signal}:{})},options?.fetchRequest,options);
const button=(p,text,fn,cls='')=>{const b=node(p,'button',text,cls);b.type='button';b.onclick=fn;return b;};
const input=(p,label,value='',tag='input')=>{const l=node(p,'label',label),n=node(l,tag);n.value=value;n.setAttribute('aria-label',label);return n;};
const errors={task_in_progress:'另一份材料正在整理，请完成后再试。',task_interrupted:'上次整理已中断，请重新整理。',task_timeout:'整理超时，当前材料已保留。',organization_project_match_review:'同名项目的角色、日期或已有记录存在冲突。请在保存位置选择要补充的项目，或确认是不同项目后新建。',ai_organization_context_exceeded:'这段材料超出当前模型的上下文容量，请分开整理。',draft_read_failed:'草稿读取失败，请重试。',
 ai_capability_required:'当前模型还需验证能否按整理格式返回结果。',ai_key_required:'当前模型还没有可用的连接。请检查 AI 设置。',ai_encryption_unavailable:'系统暂时无法读取 AI 连接。请检查 AI 设置。',
 ai_model_required:'请先在 AI 配置中选择模型。',ai_strength_required:'请先在 AI 配置中选择推理强度。',ai_model_incompatible:'请选择支持文本整理的模型。',
 resume_ai_service_failed:'AI 服务暂时无法完成整理，请重试。',extraction_unavailable:'未能取得整理结果，请重试。',ai_rate_limited:'AI 服务请求过于频繁，请稍后重试。',ai_balance_insufficient:'当前 AI 服务余额不足。',organization_save_failed:'整理结果未能保存，请重试。',
 ai_configuration_changed:'AI 服务已更换，请重新开始整理。',source_archive_full:ACTIVE_SOURCE_FULL,no_extractable_text:'PDF 未读取到文字 请直接粘贴内容','原文不能超过 100000 字符':'原文不能超过 100000 字符',file_too_large:'文件不能超过 15 MB',unsupported_file:'请选择 PDF、TXT 或 DOCX 文件',legacy_doc:'暂不支持旧版 DOC 请在 Word 中另存为 DOCX 后导入',docx_invalid:'DOCX 文件已损坏或结构不完整 请重新另存为 DOCX',docx_encrypted:'DOCX 已加密 请移除密码后重新导入',docx_encrypted_or_legacy:'文件已加密或属于旧版 Word 请解除密码并另存为 DOCX',docx_zip_unsupported:'此 DOCX 的压缩格式暂不支持 请在 Word 中重新另存',docx_not_supported:'文件不是普通 DOCX 文档 请另存为 DOCX 后导入',docx_too_complex:'DOCX 解压后内容过大或结构过于复杂 请精简文档',docx_runtime_unsupported:'当前浏览器不支持 DOCX 解压 请更新应用或粘贴正文',docx_no_text:'DOCX 正文未读取到文字 图片或扫描内容请手动粘贴',text_encoding_invalid:'TXT 编码无法读取 请另存为 UTF-8 文本后导入',pdf_encrypted:'PDF 需要密码 请解除密码后导入',pdf_invalid:'PDF 已损坏或格式无效 请重新导出',file_read_failed:'文件读取失败 请重新选择文件或直接粘贴内容',empty_file:'未读取到文字 请直接粘贴内容',material_too_long:'内容超过 95000 字 请精简后粘贴',organization_origin_invalid:'来源信息不完整 请重新打开岗位分析后整理',organization_origin_changed:'原岗位回答已变化 请重新打开分析后整理',organization_unresolved_declaration:'这项技能或证书仍有疑问 请补充确认或暂不采用',configuration_required:'请先配置 AI 服务',configuration_required_for_action:'请先配置 AI 服务',governance_capability_disabled:'当前授权未开放此 AI 操作',resume_ai_configuration_required:'请先配置 AI 服务',resume_ai_auth_failed:'AI 服务验证失败 请检查配置',resume_ai_timeout:'AI 服务超时 原始材料已保留',resume_ai_network_failed:'AI 请求未完成 请重试',resume_output_empty:'AI 已结束生成，但正文为空。原文已保留，请重试。',resume_output_limit:'AI 输出达到长度上限，整理未完成。原文已保留，可分段重试。',resume_output_incomplete:'AI 未返回完整正文。原文已保留，可重试或分段整理。',resume_structure_invalid:'AI 返回的格式或原文引用未通过校验。原文已保留，请重试。',task_cancelled:'已停止整理',task_stopped:'已停止整理',profile_revision_conflict:'资料已在其他窗口更新 请重新核对后保存',organization_metadata_conflict:'追加的资料有冲突，请更换保存位置或暂不采用这段经历。',organization_duplicate_experience:'已有同名经历 请选择补充到该经历',organization_no_new_facts:'所选内容已存在 无需重复保存'};

const shortQuestionFields=new Set(['institution','role','start','end','major','degree','location']);

function conflictingDetail(stored,proposed){
 const normalize=value=>String(value??'').normalize('NFKC').replace(/\s+/g,' ').trim();
 return Boolean(stored&&normalize(proposed)&&normalize(stored)!==normalize(proposed));
}

function renderQuestionSheet(list,questions,experiences,drafts){
 const form=node(list,'form',undefined,'question-sheet');
 form.setAttribute('aria-label','补充关键信息');
 form.onsubmit=event=>event.preventDefault();
 form.addEventListener('focusin',event=>{
  const group=event.target.closest('.sheet-group'),title=group?.querySelector('.sheet-title');
  if(!title)return;
  const scroll=form.closest('.dialog-body');
  if(!scroll)return;
  group.style.setProperty('--sheet-heading-height',title.offsetHeight+'px');
  const top=event.target.getBoundingClientRect().top,limit=title.getBoundingClientRect().bottom+6;
  if(top<limit)scroll.scrollTop-=limit-top;
 });
 const groups=new Map();
 for(const [index,q] of questions.entries()){
  let group=groups.get(q.experienceId);
  if(!group){
   group=node(form,'section',undefined,'sheet-group');
   groups.set(q.experienceId,group);
   const owner=experiences.find(e=>e.id===q.experienceId);
   if(owner)node(group,'h3',owner.title,'sheet-title');
  }
  const row=node(group,'div',undefined,'sheet-row');
  const fields=node(row,'div',undefined,'sheet-fields');
  const label=node(fields,'label',q.displayQuestion??q.question);
  const saved=draftAnswer(q,drafts);
  const short=shortQuestionFields.has(q.field)&&!/[\r\n]/.test(saved);
  const answer=node(fields,short?'input':'textarea');
  answer.id='book-organizer-answer-'+index;
  label.htmlFor=answer.id;
  if(!short)answer.rows=2;
  if(short&&['start','end','expectedGraduation'].includes(q.field))answer.dataset.calendarKind='month';
  answer.dataset.question=q.question;answer.dataset.questionKey=q.key;
  answer.value=saved;
  answer.oninput=()=>setDraftAnswer(q,drafts,answer.value);
  if(!q.source_quote)continue;
  const details=node(row,'details',undefined,'sheet-source');
  details.id=answer.id+'-source';
  const summary=node(details,'summary','查看原文');
  summary.hidden=true;
  node(details,'blockquote',q.source_quote);
  const toggle=button(fields,'查看原文',()=>{
   details.open=!details.open;
   toggle.setAttribute('aria-expanded',String(details.open));
  },'small sheet-source-toggle');
  toggle.append(dropdownChevron());
  toggle.setAttribute('aria-expanded','false');
  toggle.setAttribute('aria-controls',details.id);
 }
}

// The same real task + proposal API serves profile additions and analysis supplements.
// Nothing is added to profile evidence before an explicit whole-experience confirmation.
let openingImport;
export async function openExperienceOrganizer({sourceText='',importMode=false,backIcon='',onManual,onSaved,targetExperienceId=null,origin=null,questionLayout='cards',descriptionEntry=false}={}){
 const existing=document.querySelector('.book-organizer[open]');if(existing){existing.querySelector('input,textarea,button')?.focus();return existing;}
 const opener=document.activeElement,mount=importMode&&location.pathname==='/profile'?document.querySelector('.experience-book'):null;
 if(mount&&openingImport)return openingImport;
 const trackedAnswer=Boolean(origin?.evidenceId && (origin.workspaceId||origin.report));
 const suspended=mount?[...mount.children]:[],previousExperience=mount?.dataset.experienceId,addEntry=mount?document.querySelector('[data-book-add]'):null,previousAddHidden=addEntry?.hidden;
 const d=node(mount?document.createDocumentFragment():document.body,mount?'section':'dialog',undefined,'profile-a-dialog book-organizer'+(mount?' book-organizer-page':''));d.setAttribute('aria-label','整理经历');
 if(questionLayout==='sheet')d.dataset.questionLayout='sheet';
 if(trackedAnswer)d.dataset.analysisArchive='';
 if(mount){d.tabIndex=-1;d.showModal=()=>{if(addEntry)addEntry.hidden=true;for(const n of suspended){n.dataset.bookSuspended='';n.inert=true;}mount.append(d);d.open=true;d.setAttribute('open','');d.focus({preventScroll:true});delete mount.dataset.experienceId;document.dispatchEvent(new Event('workbench-note-context'));};d.close=()=>{if(!d.open)return;d.open=false;return changeWorkspacePage(()=>d.dispatchEvent(new Event('close')));};}
 const surface=node(d,'div',undefined,'book-organizer-surface'),head=node(surface,'header',undefined,'dialog-head'),heading=node(head,'h2','新增经历');
 const general=!origin&&!targetExperienceId,importEntry=importMode;
 d.toggleAttribute('data-import-entry',importEntry);
 const askEmploymentFields=trackedAnswer||general&&!importMode;
 const actions=general?node(head,'div',undefined,'book-row-actions'):head;
 let organizerModelId;
 const config=general?button(actions,'AI 配置',()=>void openAISettings(config,{
  currentModelId:organizerModelId,onModelChoice:id=>{organizerModelId=id;clearAIRecovery();status.textContent='';}
 }),'secondary small'):null;
 const discard=general?button(actions,'舍弃草稿',()=>void discardDraft(currentDraft()),'secondary small'):null;
 const importResume=general&&importEntry?button(actions,'继续草稿',()=>chooseDraft(),'secondary small'):null;
 if(mount){
  const row=node(head,'div',undefined,'return-title-row');
  const back=button(row,'',()=>void close(),'book-back');
  back.innerHTML=backIcon;
  node(back,'span','返回经历列表');back.title='返回经历列表';back.setAttribute('aria-label',back.title);
  row.append(heading);head.prepend(row);
 }else closeIcon(button(actions,'',()=>void close()),'关闭整理经历');
 const body=node(surface,'div',undefined,'dialog-body'),foot=node(surface,'footer',undefined,'dialog-footer');
 let material=sourceText,filename=origin?.label??(importMode?'':'自然语言描述'),step=sourceText||importMode||descriptionEntry?'source':'mode',busy=false,run=null,data,proposal,edits=[],answers=[],skipped=new Set(),selectedIndex=0;
 let stoppedImport=null,remoteVersion=null,initialRead=null;
 const readInitial=()=>initialRead??=api('/api/profile/organization').catch(error=>{initialRead=null;throw error;});
 async function openManual(){
  try{
   const current=data??await readInitial();
   if(!d.open||step!=='mode'||draftEpoch()!==openingEpoch)return;
   done();onManual?.({generation:current.generation});
  }catch(error){if(d.open)report(error);}
 }
 let callVersion=0,stopRequested=false,fileReadVersion=0,cancelFileRead=null,fileRows=[],materialSpans=[],manualMaterial=sourceText,manualFilename=filename,savedPhoto='',resumedDraft=false;
 let boundMaterial=null,boundFilename=null,recoveredFrom=[],checkpointVersions=new Map();
 let draftId=crypto.randomUUID(),activeKeys=[],resumeButton=null;
 const draftKey='career-organizer-draft:'+localStorage.getItem('career-profile-local-key')+':'+(origin?.evidenceId??targetExperienceId??'general');
 const openingEpoch=draftEpoch();
 const releaseLinks=general?guardDraftLinks(()=>d.open&&(busy||hasEdits()),close):()=>{};
 const release=protectNavigation(()=>d.open&&(busy||hasEdits()));
 const status=node(body,'p','', 'book-organizer-status');status.role='status';watchActionFeedback(status);const content=node(body,'div',undefined,'book-organizer-content');
 const recovery=node(surface,'div',undefined,'book-organizer-ai-recovery');
 recovery.hidden=true;recovery.setAttribute('aria-live','polite');surface.insertBefore(recovery,foot);
 let checkingAI=false;
 const clearAIRecovery=()=>{delete recovery.dataset.empty;delete recovery.dataset.retry;recovery.hidden=true;recovery.replaceChildren();};
 const showAIRecovery=text=>{
  clearAIRecovery();status.textContent='';recovery.hidden=false;
  const copy=node(recovery,'div',undefined,'book-organizer-ai-copy');
  const message=node(copy,'p',text);
  return {copy,message};
 };
 const clearEmptyResult=()=>{if(recovery.dataset.empty)clearAIRecovery();};
 content.addEventListener('input',clearEmptyResult);
 const readiness=()=>api('/api/profile/ai-models',{action:'organizationReadiness',...(organizerModelId?{id:organizerModelId}:{})});
 async function checkOrganizationModel(){
  if(checkingAI)return false;
  checkingAI=true;clearAIRecovery();
  const chosen=organizerModelId,stepAtStart=step;
  const current=()=>d.open&&step===stepAtStart&&organizerModelId===chosen;
  try{
   const info=await readiness();
   if(!current())return false;
   if(!info.modelExecution||info.structuredVerified)return true;
   const {copy,message}=showAIRecovery(errors.ai_capability_required);
   node(copy,'small','验证只发送示例，可能产生少量费用。');
   const verify=button(recovery,'验证当前模型',async()=>{
    if(checkingAI||!current())return;
    checkingAI=true;verify.disabled=true;
    try{
     const latest=await readiness();
     if(!current())return;
     if(latest.modelId!==info.modelId||latest.configurationSignature!==info.configurationSignature)throw Error('ai_configuration_changed');
     if(!latest.structuredVerified)await api('/api/profile/ai-models',{action:'test',id:info.modelId,capability:'structured',confirmed:true,configurationSignature:info.configurationSignature});
     const verified=await readiness();
     if(!current())return;
     if(verified.modelId!==info.modelId||verified.configurationSignature!==info.configurationSignature)throw Error('ai_configuration_changed');
     if(!verified.structuredVerified){message.textContent='验证未通过。当前模型没有按要求返回整理格式，请检查 AI 设置或换一个模型。';return;}
     showAIRecovery('验证通过。可以重新点击开始整理。');
     foot.querySelector('[data-source-action=organize]')?.focus({preventScroll:true});
    }catch(error){if(current())message.textContent=errors[error.message]??'验证未完成，请稍后再试。';}
    finally{checkingAI=false;verify.disabled=false;}
   },'secondary small');
   return false;
  }catch(error){
   if(!current())return false;
   if(['ai_model_required','ai_key_required','ai_strength_required','ai_model_incompatible','ai_encryption_unavailable','resume_ai_configuration_required'].includes(error.message)){
    showAIRecovery(errors[error.message]);
    const settings=button(recovery,'打开 AI 设置',()=>void openAISettings(settings,{currentModelId:organizerModelId,onModelChoice:id=>{organizerModelId=id;clearAIRecovery();status.textContent='';}}),'secondary small');
   }else report(error);
   return false;
  }finally{checkingAI=false;}
 }
 const organizerText=text=>origin?.evidenceId?analysisText(text):text;
 const report=e=>{status.role='alert';status.textContent=organizerText(errors[e.message]??'操作未完成 当前材料与修改已保留');};
 const state=()=>{const n=d.querySelector('[name=material]');if(n)material=n.value;capture();};
 async function close(){cancelFileRead?.();state();if(busy){status.textContent='请先停止本次整理';return;}
  if(general){
   if(!['mode','drafts'].includes(step)&&hasEdits()){
    try{if(!await draftDecision(d,checkpoint,importMode?{title:'离开前保存导入资料？',message:'存为草稿后可以接着整理。放弃会丢失这次未保存的修改。'}:undefined))return false;}catch(e){if(e.message==='profile_revision_conflict')report(e);else{status.role='alert';status.textContent='草稿保存失败，资料仍保留在当前窗口';}return false;}
   }
   baseline=signature();await d.close();return true;
  }
  const changed=hasEdits();if(changed&&!await unsavedChanges({copyId:"P091",parent:d,message:'保存修改会保留待整理草稿，不发送 AI，也不直接加入经历。',save:async()=>{try{const questionInputs=[...questionDrafts];localStorage.setItem(draftKey,JSON.stringify({material,filename,step,proposalId:proposal?.id,edits,answers,skipped:[...skipped],selectedIndex,questionInputs}));baseline=signature();d.close();}catch{status.textContent='草稿保存失败，资料仍保留在当前窗口';}}}))return;d.close();}
 function done(){if(trackedAnswer&&proposal)try{localStorage.removeItem(skipStorageKey());}catch{}if(general){if(activeKeys.length)for(const id of [draftId,...recoveredFrom])localStorage.setItem(draftKey+':closed:'+id,'1');for(const key of activeKeys)removeOrganizerCheckpoint(key);}else if(resumedDraft)try{localStorage.removeItem(draftKey);}catch{}baseline=signature();d.close();}
 function draftRows(){return organizerDraftList(localStorage,draftKey,data?.proposals?.filter(sameOrigin),data?.retiredDraftIds,importEntry?'import':'description',data?.importDrafts??[]);}
 function observedLatest(p){return p&&data?.proposals.filter(x=>x.draftId===p.draftId&&x.draftId).at(-1)?.id;}
 function currentDraft(){return {id:draftId,keys:activeKeys,proposal,recoveredFrom,remoteVersion};}
 function checkCheckpoint(){
  if(draftEpoch()!==openingEpoch||localStorage.getItem(draftKey+':closed:'+draftId)||[...checkpointVersions].some(([key,version])=>localStorage.getItem(key)!==version))throw Error('profile_revision_conflict');
 }
 function forkChangedMaterial(){
  if(!proposal||proposal.importParent||material===boundMaterial&&(boundFilename==null||filename===boundFilename))return;
  // The old proposal and its checkpoint remain available under their own identity.
  proposal=null;remoteVersion=null;answers=[];skipped.clear();questionDrafts.clear();edits=[];selectedIndex=0;
  boundMaterial=null;boundFilename=null;draftId=crypto.randomUUID();
 }
 async function checkpoint(){
  forkChangedMaterial();
  checkCheckpoint();
  const latestStep=step==='source'&&proposal&&!proposal.importParent&&material===boundMaterial?(questions().length?'questions':'review'):step;
  const saved={draftId,...(recoveredFrom.length?{recoveredFrom}:{}),updatedAt:new Date().toISOString(),mode:importMode?'import':'description',material,filename,boundFilename,step:latestStep,proposalId:proposal?.id,edits,answers,skipped:[...skipped],selectedIndex,questionInputs:[...questionDrafts]};
  const result=await api('/api/profile/organization',{action:importMode?'saveImportCheckpoint':'saveDescriptionCheckpoint',id:draftId,version:remoteVersion,generation:data.generation,confirmed:true,saved});
  remoteVersion=result.version;
  for(const old of activeKeys)removeOrganizerCheckpoint(old);
  activeKeys=[];checkpointVersions=new Map();
 }
 function syncDraftActions(){
  if(!general)return;
  config.hidden=step!=='source'||busy;
  discard.hidden=busy||!['source','questions','review'].includes(step)||!resumedDraft;
  const canResume=step==='mode'||(importEntry||descriptionEntry)&&step==='source'&&!resumedDraft&&!material.trim()&&!proposal&&!busy&&!d.querySelector('[name=material]')?.disabled;
  const visible=canResume&&draftRows().length>0;
  if(resumeButton)resumeButton.hidden=!(step==='mode'||descriptionEntry&&step==='source')||!visible;
  if(importResume)importResume.hidden=step!=='source'||!visible;
 }
 async function readSavedDraft(row){
   let saved=row.saved;
   const remoteVersion=row.remoteVersion??null;
   if(remoteVersion&&saved?.version===remoteVersion){
    saved=await api('/api/profile/organization',{action:'readImportCheckpoint',id:row.id,version:remoteVersion});
    if(!row.proposal&&saved.proposalId)saved={material:saved.material,filename:saved.filename,mode:saved.mode,step:'source'};
   }
   if(saved?.payloadKey){
    const restored=await readOrganizerCheckpoint(saved);
    if(row.keys.some(key=>JSON.parse(localStorage.getItem(key)??'null')?.payloadKey!==saved.payloadKey))throw Error('profile_revision_conflict');
    saved=!row.proposal&&restored.proposalId?{...saved,material:restored.material}:restored;
   }
   return saved;
 }
 async function restoreDraft(row){
   if(busy||step==='source'&&material.trim())return;
   const p=row.proposal;
   let saved;
   try{saved=await readSavedDraft(row);}catch(e){if(d.open)report(errors[e.message]?e:Error('draft_read_failed'));return;}
   if(!d.open||busy||step==='source'&&(material.trim()||cancelFileRead))return;
   remoteVersion=row.remoteVersion??null;
  if(saved?.manual){d.close();onManual?.({...row,saved,generation:data.generation});return;}
  resumedDraft=true;recoveredFrom=row.recoveredFrom??[];activeKeys=row.keys;checkpointVersions=new Map(activeKeys.map(key=>[key,localStorage.getItem(key)]));
  draftId=/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(row.id)?row.id:crypto.randomUUID();
  const mode=saved?.mode??p?.draftMode;
  if(mode){importMode=mode==='import';questionLayout=importMode?'cards':'sheet';}
  if(questionLayout==='sheet')d.dataset.questionLayout='sheet';else delete d.dataset.questionLayout;
  boundMaterial=p?originalMaterial(p,saved):null;boundFilename=p?saved?.boundFilename??saved?.filename:null;
  fileRows=[];materialSpans=[];manualMaterial=material=saved?.material??boundMaterial??'';manualFilename=filename=saved?.filename??(importMode?'':'自然语言描述');
  answers=p?(saved?.answers??storedAnswers(p)):[];skipped=new Set(p?saved?.skipped??[]:[]);questionDrafts.clear();
  for(const [q,value]of saved?.questionInputs??[])questionDrafts.set(q,value);
  proposal=p;edits=[];selectedIndex=0;
  if(p){prepare();if(saved?.edits?.length===edits.length&&edits.every((entry,i)=>saved.edits[i]?.id===entry.id)){edits=saved.edits.map(e=>importMode&&e.kind==='project'&&!targetExperienceId&&!e.targetPicked&&e.target!=='__separate__'?{...e,target:''}:e);selectedIndex=Math.min(Math.max(0,saved.selectedIndex??0),Math.max(0,edits.length-1));}}
  step=p&&['questions','review','source'].includes(saved?.step)?saved.step:p?(questions().length?'questions':'review'):'source';
  if(step==='questions'&&!questions().length)step='review';
  paint();baseline=signature();heading.scrollIntoView({block:'nearest'});
 }
 async function chooseDraft(){
  if(busy||step==='source'&&material.trim())return;
  const initialStep=step,version=callVersion;
  try{const fresh=await api('/api/profile/organization');
   if(!d.open||busy||callVersion!==version||step!==initialStep||step==='source'&&(material.trim()||cancelFileRead))return;
   data=fresh;
  }catch(e){report(e);return;}
  const rows=draftRows();if(!rows.length){syncDraftActions();return;}

  step='drafts';paint();
 }
 function paintDrafts(){
   heading.textContent=importEntry?'导入草稿':'继续草稿';
   const list=importEntry?node(content,'div',undefined,'book-import-draft-list'):content;
   for(const row of draftRows()){
    const item=node(list,'section',undefined,'book-source book-draft-row');
    const title=row.displayLabel??row.qualifiedLabel??row.label;
    const info=node(item,'div',undefined,'book-draft-info');
    node(info,'strong',title);
    if(importEntry&&row.saved?.filename&&row.saved.filename!==title)node(info,'span',row.saved.filename,'book-caption');
    const at=row.saved?.updatedAt??row.proposal?.createdAt,valid=at&&Number.isFinite(Date.parse(at));
    const time=node(info,'time',(importEntry&&valid?'保存于 ':'')+draftTime(at));if(valid)time.dateTime=at;
    const buttons=node(item,'div',undefined,'book-row-actions');
    const observed=new Map(row.keys.map(key=>[key,localStorage.getItem(key)]));
    const fresh=()=>{if([...observed].every(([key,v])=>localStorage.getItem(key)===v))return true;paint();report(Error('profile_revision_conflict'));return false;};
    if(importEntry){
     const preview=button(buttons,'预览',async()=>{
      if(!fresh())return;
      preview.disabled=true;
      try{
       const saved=await readSavedDraft(row);
       if(!d.open||step!=='drafts'||!preview.isConnected||!fresh())return;
       const text=saved?.material??(row.proposal?originalMaterial(row.proposal,saved):'');
       const edits=(saved?.edits??[]).filter(entry=>entry?.adopt!==false).flatMap(entry=>[entry.title,...Object.values(entry.text??{})].filter(Boolean).join('\n'));
       const previewText=[text||'这份草稿没有可预览的正文。',...(edits.length?['已保存的整理结果\n'+edits.join('\n\n')]:[])].join('\n\n');
       showBookSource('草稿预览：'+(saved?.filename||title),previewText,preview);
      }catch(e){if(d.open&&preview.isConnected)report(errors[e.message]?e:Error('draft_read_failed'));}
      finally{preview.disabled=false;}
     },'secondary small');
    }
    button(buttons,importEntry?'继续编辑':'继续',()=>{if(fresh())void restoreDraft(row);},importEntry?'primary small':'secondary small');
    button(buttons,'舍弃草稿',()=>{if(fresh())void discardDraft(row);},'secondary small');
   }
   button(foot,'返回',()=>{step=importEntry||descriptionEntry?'source':'mode';paint();});
 }
 async function discardDraft(row){
  if(!row||busy)return;
  busy=true;
  try{
   const display=draftRows().find(r=>r.id===row.id||r.keys.some(key=>row.keys.includes(key)));
   const title=display?.qualifiedLabel?'舍弃草稿「'+display.qualifiedLabel+'」？':'舍弃这份草稿？';
   const versions=new Map(row.keys.map(key=>[key,localStorage.getItem(key)]));
   if(!await confirmAction('已保存的经历会保留。',{title,confirmLabel:'舍弃草稿',danger:true,parent:d}))return;
   if([...versions].some(([key,version])=>localStorage.getItem(key)!==version))throw Error('profile_revision_conflict');
   if(step!=='drafts')checkCheckpoint();
   if(row.proposal)data=await api('/api/profile/organization',{action:'discardDraft',id:row.proposal.id,observedLatest:observedLatest(row.proposal),expectedRevision:data.profile.revision,confirmed:true});
   else if(row.remoteVersion){await api('/api/profile/organization',{action:'discardImportCheckpoint',id:row.id,version:row.remoteVersion,generation:data.generation,confirmed:true});data.importDrafts=data.importDrafts.filter(d=>d.id!==row.id);}
   for(const id of [row.id,...row.recoveredFrom??[]])if(id!=='legacy-local')localStorage.setItem(draftKey+':closed:'+id,'1');
   for(const key of row.keys)removeOrganizerCheckpoint(key);
   if(step!=='drafts'){d.close();return;}
   if(!draftRows().length)step=importEntry||descriptionEntry?'source':'mode';
   busy=false;paint();
  }catch(e){report(e);}finally{busy=false;}
 }
 function clearResolvedConflict(){
  if(status.textContent!==organizerText(errors.organization_metadata_conflict))return;
  const conflict=edits.some(edit=>{
   if(!edit.adopt||!edit.target)return false;
   const target=data.profile.experiences.find(row=>row.id===edit.target);
   return Object.entries(edit.details).some(([key,value])=>conflictingDetail(target?.resumeDetails?.[key],value));
  });
  if(!conflict)status.textContent='';
 }
 function capture(){if(step!=='review')return;const host=d.querySelector('[data-review-index]');if(!host)return;const e=edits[Number(host.dataset.reviewIndex)];if(!e)return;e.title=host.querySelector('[name=title]').value;for(const n of host.querySelectorAll('[data-meta]:not([readonly])'))e.details[n.name]=n.name==='end'&&n.disabled?'至今':n.value;for(const n of host.querySelectorAll('[data-certificate]'))e.certificate[n.name]=n.value;for(const n of host.querySelectorAll('[data-fact-id]'))e.text[n.dataset.factId]=n.value;const target=host.querySelector('[name=target]:checked');if(target)e.target=target.value;}
 const sameOrigin=p=>origin?.evidenceId?p.analysisOrigin?.evidenceId===origin.evidenceId&&(p.analysisOrigin.workspaceId??null)===(origin.workspaceId??null)&&(p.analysisOrigin.historyId??null)===(origin.historyId??null):!p.analysisOrigin;
 const questionDrafts=new Map();
 const projectRecord=e=>({id:e.id,title:e.title,kind:e.kind,resumeDetails:e.details,facts:proposal.candidate.evidence.filter(f=>f.experienceId===e.id&&!f.organizationNeedsConfirmation).map(f=>e.text[f.id]).filter(Boolean)});
 const clean=value=>{
  if(typeof value==='string')return value.trim();
  if(Array.isArray(value))return value.map(clean);
  if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,clean(v)]).filter(([,v])=>v!=='').sort(([a],[b])=>a.localeCompare(b)));
  return value;
 };
 const signature=()=>JSON.stringify(clean({proposal:proposal?.id,material,filename:material.trim()?filename:'',edits,answers,skipped:[...skipped].sort(),questions:Object.fromEntries(questionDrafts)}));
 let baseline=signature();
 function hasEdits(){state();return signature()!==baseline;}
 const combined=(list=answers)=>[...(origin?.evidenceId?['岗位分析原始回答：\n'+sourceText,...(material!==sourceText?['用户补充说明：\n'+material]:[])]:[material]),...list.map(a=>`补充问题：${a.question}\n用户回答：${a.answer||'暂时无法说明，请保持未知'}`)].join('\n\n');
 function originalMaterial(p,saved){
  if(p.candidate.organizationBaseEnd==null&&typeof saved?.material==='string'&&Array.isArray(saved.answers)){
   const parts=origin?.evidenceId?['岗位分析原始回答：\n'+sourceText,...(saved.material===sourceText?[]:['用户补充说明：\n'+saved.material])]:[saved.material];
   const full=[...parts,...saved.answers.map(a=>'补充问题：'+a.question+'\n用户回答：'+(a.answer||'暂时无法说明，请保持未知'))].join('\n\n');
   if(full===p.sourceText)return saved.material;
  }
  const base=p.sourceText.slice(0,p.candidate.organizationBaseEnd??p.sourceText.length);
  if(!origin?.evidenceId)return base+(p.importRemainder??'');
  const original='岗位分析原始回答：\n'+sourceText;
  const prefix=original+'\n\n用户补充说明：\n';
  return base===original?sourceText:base.startsWith(prefix)?base.slice(prefix.length):base;
 }
 function storedAnswers(p){
  return (p.candidate.organizationAnswers??[]).map(a=>({owner:a.owner,field:a.field,original:a.question,question:a.question,answer:p.sourceText.slice(a.start,a.end)}));
 }
 async function extract(submitted=[]){
  if(busy||checkingAI)return;state();if(!material.trim())return;
  if(!await checkOrganizationModel())return;
  state();if(!material.trim())return;
  forkChangedMaterial();
  if(general)try{checkCheckpoint();}catch(e){report(e);return;}
  const supplied=submitted.filter(a=>a.answer),updated=[...answers,...supplied];
  const submittedQuestions=questionGroups().filter(q=>submitted.some(a=>a.key===q.key)).map(q=>[q,supplied.some(a=>a.key===q.key)]);
  const rawCarry=Boolean(proposal?.importParent);
  const full=combined(supplied);
  const {part,remainder}=importMode&&(!proposal||rawCarry)?importBatch(full):{part:full,remainder:''};
  const requestText=proposal&&!rawCarry?[proposal.sourceText,...supplied.map(a=>'补充问题：'+a.question+'\n用户回答：'+a.answer)].join('\n\n'):part;
  const retryParent=!proposal&&stoppedImport?.draftId===draftId&&stoppedImport.sourceText===requestText&&(stoppedImport.importRemainder??'')===remainder?stoppedImport:null;
  if(!proposal&&!retryParent&&data?.proposals.some(p=>p.draftId===draftId))draftId=crypto.randomUUID();
  const parentProposal=proposal??retryParent;
  if(!importMode&&requestText.length>95000){report(Error('material_too_long'));return;}
  busy=true;stopRequested=false;++callVersion;paint();
  const current=run=organizationRun(foot,api);
  const stop=button(foot,'停止整理',async()=>{
   stop.disabled=true;stopRequested=true;status.textContent='正在停止';
   try{await current.stop();}catch(e){report(e);stop.disabled=false;}
  });
  let ready=false;
  try{
   const outcome=await current.extract({resume_text:requestText,source_reviewed:true,...(organizerModelId?{organizationModel:{id:organizerModelId}}:{}),...(general?{organizerDraft:{id:draftId,generation:data?.generation??0,previous:parentProposal?.id??null,observedLatest:observedLatest(parentProposal),mode:importMode?'import':'description',...(remainder?{remainder}:{})}}:{}),...(proposal&&(supplied.length||proposal.candidate?.organizationAnswers?.length)?{continuation:{proposalId:proposal.id,answers:supplied}}:{}),...(origin?.evidenceId?{analysis_origin:{workspaceId:origin.workspaceId??null,evidenceId:origin.evidenceId,...(origin.historyId?{historyId:origin.historyId}:{}),...(origin.report?{report:origin.report}:{})}}:{})});
   if(outcome?.empty===true){
    if(!d.open||current!==run||general&&openingEpoch!==draftEpoch())return;
    showAIRecovery(step==='questions'?'没有提取到新内容，已保留你的补充。':remainder?'这部分没有可记录的经历，请调整原始材料后再整理。':emptyMaterialMessage);
    recovery.dataset.empty='true';
    return;
   }
   const nextData=await api('/api/profile/organization');
   current.check();
   if(!d.open||current!==run||general&&openingEpoch!==draftEpoch())return;
   const nextProposal=nextData.proposals.find(p=>p.id===outcome?.proposal?.id&&p.sourceText===requestText&&p.status==='pending'&&sameOrigin(p));
   if(!nextProposal)throw Error('resume_structure_invalid');
   const manualFields=new Map();
   for(const edit of edits){
    const original=proposal?.candidate.experiences.find(row=>row.id===edit.id);
    if(original)manualFields.set(edit.id,Object.fromEntries(Object.keys(edit.details).filter(key=>
     Object.hasOwn(edit.details,key)&&edit.details[key] !== (original.resumeDetails?.[key]??'')).map(key=>[key,edit.details[key]])));
   }
   data=nextData;proposal=nextProposal;boundMaterial=material;boundFilename=filename;answers=updated;
   for(const [q,answered] of submittedQuestions){if(!answered)skipGroup(q);setDraftAnswer(q,questionDrafts,undefined);}
   prepare();for(const edit of edits)Object.assign(edit.details,manualFields.get(edit.id));
   rememberSkipped();step=questions().length?'questions':'review';ready=true;
  }catch(e){
   if(['resume_output_empty','resume_output_limit','resume_output_incomplete','resume_structure_invalid','resume_ai_service_failed'].includes(e.message)){
     showAIRecovery(errors[e.message]);
     recovery.dataset.retry='true';
   }
   else if(e.message!=='本次 AI 操作已取消，输入仍保留。')report(e);
   // A pending proposal can commit just before the server receives Stop. Refresh
   // the local draft revision before the next explicit retry, keeping the editor.
   if(importMode&&stopRequested&&current===run&&d.open){
    try{
     const fresh=await api('/api/profile/organization');
     if(current===run&&d.open){
      data=fresh;
      stoppedImport=fresh.proposals.findLast(p=>p.draftId===draftId&&p.draftMode==='import'&&p.status==='pending'&&p.sourceText===requestText);
     }
    }catch{/* The saved checkpoint and current input remain available. */}
   }
  }
  finally{if(current===run){busy=false;run=null;if(d.open){paint(true);if(ready){if(!general)baseline=signature();current.complete(foot);}else current.reset();}}}
 }
 function defaultTarget(e){
  if(targetExperienceId)return targetExperienceId;
  if(importMode&&e.kind==='project')return '';
  const candidates=data.profile.experiences.filter(o=>o.title===e.title&&o.kind===e.kind);
  if(candidates.length!==1)return '';
  const meta=proposal.candidate.organizationItems?.find(m=>m.experienceId===e.id);
  if(!meta?.sourceId)return candidates[0].id;
  const target=candidates[0],link=target.organizationOrigin;
  if(!link)return '';
  const earlier=data.proposals.find(p=>p.id===link.proposalId);
  const original=p=>p.sourceText.slice(0,p.candidate.organizationBaseEnd??p.sourceText.length);
  return earlier&&original(earlier)===original(proposal)&&link.start===meta.sourceStart&&link.end===meta.sourceEnd?target.id:'';
 }
 function prepare(){edits=proposal.candidate.experiences.map(e=>({id:e.id,title:e.title,kind:e.kind,details:{...e.resumeDetails},text:Object.fromEntries(proposal.candidate.evidence.filter(f=>f.experienceId===e.id).map(f=>[f.id,f.text])),certificate:{...(proposal.candidate.organizationItems?.find(m=>m.experienceId===e.id)?.certificate??{})},target:defaultTarget(e),adopt:true}));selectedIndex=0;}
 function questionEntries(){
  if(!proposal)return [];
  const {experiences,evidence}=proposal.candidate;
  const entries=(proposal.candidate.organizationQuestions??[]).map((q,i)=>({...q,key:'q:'+i,experienceId:experiences[q.item_index]?.id}));
  for(const fact of evidence){
   if(!fact.organizationNeedsConfirmation||!fact.question)continue;
   const exact=entries.find(q=>q.question===fact.question&&q.experienceId===fact.experienceId);
   if(exact){
    const quote=fact.organizationQuote?.trim();
    if(quote&&!(exact.source_quote??'').includes(quote))
     exact.source_quote=quote.includes(exact.source_quote??'')?quote:[exact.source_quote,quote].filter(Boolean).join('\n\n');
   }else entries.push({key:'f:'+fact.id,question:fact.question,reason:'原文存在需要确认的表述',source_quote:fact.organizationQuote??'',experienceId:fact.experienceId,factId:fact.id});
  }
  if(askEmploymentFields)entries.push(...reportArchiveFieldQuestions(proposal.candidate));
  const counts=new Map(),scopedCounts=new Map();
  for(const q of entries){
   const idx=experiences.findIndex(e=>e.id===q.experienceId),title=experiences[idx]?.title;
   const owner=title&&experiences.filter(e=>e.title===title).length===1?title:'第'+(idx+1)+'段经历';
   q.displayQuestion=q.question;
   q.scoped=owner+'：'+q.question;
   q.draftKey=JSON.stringify([proposal.id,q.experienceId,q.key]);
   q.skipKey=JSON.stringify([q.experienceId,q.field??'content',q.question]);
   if(askEmploymentFields&&['role','start','end'].includes(q.field))q.fieldSkipKey=JSON.stringify([q.experienceId,q.field]);
   counts.set(q.question,(counts.get(q.question)??0)+1);
   scopedCounts.set(q.scoped,(scopedCounts.get(q.scoped)??0)+1);
  }
  for(const q of entries){
   q.previousDraftKey=counts.get(q.question)===1?q.question:scopedCounts.get(q.scoped)===1?q.scoped:null;
   if(counts.get(q.question)>1)q.question=q.scoped;
  }
  return entries;
 }
 function wasSkipped(q){return skipped.has(q.skipKey)||q.fieldSkipKey&&skipped.has(q.fieldSkipKey)||q.previousDraftKey!=null&&skipped.has(q.previousDraftKey);}
 function questionGroups(){return proposal?groupQuestions(questionEntries(),proposal.candidate.experiences):[];}
 function skipGroup(q){for(const row of q.members)skipped.add(row.fieldSkipKey??row.skipKey);}
 function questions(){
  if(!proposal)return [];
  const known=[...answers,...storedAnswers(proposal)];
  const owners=new Map(proposal.candidate.experiences.map(e=>[e.id,e]));
  return questionGroups().filter(q=>{
   if(draftAnswer(q,questionDrafts).trim())return true;
   if(q.members.some(wasSkipped))return false;
   if(askEmploymentFields&&['role','start','end'].includes(q.field)){
    if(edits.find(e=>e.id===q.experienceId)?.details?.[q.field]?.trim())return false;
    if(proposal.candidate.organizationAnswers?.some(a=>a.owner===q.experienceId&&a.field===q.field))return false;
   }
   return !previouslyAnswered(q,owners.get(q.experienceId),known);
  });
 }
 const skipStorageKey=()=>draftKey+':skipped:'+proposal.id;
 function rememberSkipped(){
  if(!trackedAnswer||!skipped.size)return;
  const keys=questionEntries().filter(wasSkipped).map(q=>q.key);
  if(!keys.length)return false;
  try{localStorage.setItem(skipStorageKey(),JSON.stringify(keys));return true;}catch{return false;}
 }
 function resumeReport(p,saved,keepSource=false){
  proposal=p;resumedDraft=Boolean(saved);boundMaterial=originalMaterial(p,saved);
  material=saved?.material??boundMaterial;filename=saved?.filename??filename;boundFilename=filename;
  answers=storedAnswers(p);skipped=new Set(saved?.skipped??[]);questionDrafts.clear();
  for(const [key,value] of saved?.questionInputs??[])questionDrafts.set(key,value);
  prepare();
  if(Array.isArray(saved?.edits)){
   edits=edits.map(edit=>saved.edits.find(row=>row.id===edit.id)??edit);
   selectedIndex=Math.max(0,Math.min(saved.selectedIndex??0,edits.length-1));
  }
  try{
   const keys=new Set(JSON.parse(localStorage.getItem(skipStorageKey())??'[]'));
   for(const q of questionEntries())if(keys.has(q.key))skipped.add(q.fieldSkipKey??q.skipKey);
  }catch{}
  step=saved?.step==='source'&&(keepSource||material!==boundMaterial)?'source':questions().length?'questions':'review';
  paint();baseline=signature();
 }
 function paint(keepStatus=false){cancelFileRead?.();body.insertBefore(status,content);if(!keepStatus){status.textContent='';clearAIRecovery();}content.replaceChildren();foot.replaceChildren();heading.textContent=step==='mode'?'新增经历':step==='source'?(importMode?'导入资料':'描述这段经历'):step==='questions'?'补充关键信息':'确认整理结果';d.dataset.step=step;resumeButton=null;syncDraftActions();
  if(step==='drafts'){paintDrafts();return;}
  const steps=node(content,'nav',undefined,'book-flow-steps');steps.setAttribute('aria-label','整理步骤');const phases=trackedAnswer?[['source','原始材料'],['review','核对并保存']]:[['source','原始材料'],['questions','补充与整理'],['review','整段确认']];
  const currentPhase=trackedAnswer&&step==='questions'?'source':step;
  for(const [id,title]of phases)node(steps,id===currentPhase?'strong':'span',organizerText(title)).setAttribute('aria-current',id===currentPhase?'step':'false');
  if(step==='mode'){const modes=node(content,'div',undefined,'book-add-modes');button(modes,'直接填写',openManual,'book-add-mode');button(modes,'AI 整理描述',()=>{step='source';paint();},'book-add-mode');if(general){resumeButton=button(foot,'继续草稿',chooseDraft,'secondary');syncDraftActions();}}
  if(step==='source'){
   if(general&&descriptionEntry){resumeButton=button(foot,'继续草稿',chooseDraft,'secondary');syncDraftActions();}
   const layout=importMode?node(content,'div',undefined,'book-import-layout'):content;let upload,fileInput,fileLabel,fileButton,fileList,clearImport,paintFiles=()=>{},refreshMaterial=()=>{};
   if(importMode){
    upload=node(layout,'section',undefined,'book-import-upload');upload.setAttribute('aria-label','上传简历或文本');
    const group=node(upload,'div',undefined,'book-upload-heading');const graphic=node(group,'div',undefined,'book-import-icon');graphic.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H5v18h14V8zM14 3v5h5M8 12h8M8 16h6"/></svg>';
    const info=node(group,'div');node(info,'h3','上传简历或文本');node(info,'p','PDF / TXT / DOCX，单个 15 MB，可分次添加','book-caption');
    fileInput=node(upload,'input');fileInput.type='file';fileInput.multiple=true;fileInput.accept='.txt,.pdf,.docx,text/plain,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document';fileInput.hidden=true;
    const actions=node(upload,'div',undefined,'book-upload-actions');fileButton=button(actions,'选择文件',()=>fileInput.click());fileLabel=node(actions,'span',fileRows.length?'':filename,'book-import-filename');fileLabel.role='status';upload.append(status);
     clearImport=button(foot,'清空本次导入',async()=>{
      if(busy)return;
      if((material.trim()||fileRows.length||proposal)&&!await confirmAction('只清空当前未保存的内容。已保存的草稿和经历会保留。',{title:'清空本次导入？',confirmLabel:'清空本次导入',danger:true,parent:d}))return;
      if(!d.open||step!=='source'||!clearImport.isConnected)return;
      cancelFileRead?.();fileReadVersion++;cancelFileRead=null;
      manualMaterial=material='';manualFilename=filename='';fileRows=[];materialSpans=[];proposal=null;stoppedImport=null;
      edits=[];answers=[];skipped.clear();questionDrafts.clear();selectedIndex=0;
      draftId=crypto.randomUUID();remoteVersion=null;resumedDraft=false;
      boundMaterial=null;boundFilename=null;activeKeys=[];recoveredFrom=[];checkpointVersions=new Map();
      paint();baseline=signature();
      d.querySelector('.book-upload-actions button')?.focus({preventScroll:true});
     },'secondary small');

    const avatar=node(upload,'img',undefined,'book-import-avatar');avatar.alt='已保存的个人头像';avatar.hidden=!savedPhoto;if(savedPhoto)avatar.src=savedPhoto;
    fileList=node(upload,'ul',undefined,'book-import-file-list');
    fileList.setAttribute('aria-label','本次导入的原件');
     paintFiles=()=>{
      fileList.replaceChildren();
      fileList.hidden=!fileRows.length;
      const avatarCount=fileRows.filter(row=>row.kind).length;
      for(const row of fileRows){
       const {file,kind,code,unreadablePages=[],ocrPages=[]}=row;
       const item=node(fileList,'li',undefined,'book-import-file');
       const meta=node(item,'div',undefined,'book-import-file-meta');if(code)meta.role='alert';
       const title=node(meta,'span',file.name,'book-import-file-name');title.title=file.name;
       node(meta,'span',code?errors[code]:unreadablePages.length?'第 '+unreadablePages.join('、')+' 页有文字没读到':ocrPages.length?'已读取 · 含本机文字识别':'已读取','book-import-file-state'+(code||unreadablePages.length?' has-warning':''));
       if(kind){
        const actions=node(item,'div',undefined,'book-import-file-actions');
        const choose=button(actions,'选取头像',async()=>{
         choose.disabled=true;
         try{const bytes=await file.arrayBuffer();if(!d.open||!fileRows.includes(row))return;await openResumePhoto({bytes,kind,api,onSaved:photo=>{savedPhoto=photo;avatar.src=photo;avatar.hidden=false;status.role='status';status.textContent='个人头像已保存';}});}
         catch{if(d.open&&fileRows.includes(row))report(Error('file_read_failed'));}finally{if(choose.isConnected)choose.disabled=false;}
        },'secondary small');
        choose.setAttribute('aria-label',avatarCount===1?'从简历选取头像':'从 '+file.name+' 选取头像');
       }
       const clear=button(item,'清空',()=>{
        if(busy||!fileRows.includes(row))return;
        const index=fileRows.indexOf(row);
        fileRows.splice(index,1);refreshMaterial();paintFiles();
        const next=fileList.children[Math.min(index,fileRows.length-1)]?.querySelector('.book-import-file-clear');
        (next??fileButton).focus({preventScroll:true});
        status.role='status';status.textContent='已移除 '+file.name;
       },'secondary small book-import-file-clear');
       clear.setAttribute('aria-label','清空 '+file.name);
      }
     };
    paintFiles();
   }
   const editor=importMode?node(layout,'section',undefined,'book-import-paste'):layout;if(importMode)node(editor,'h3','直接输入或粘贴');
   const text=input(editor,'原始描述',material,'textarea');text.name='material';text.rows=importMode?6:10;if(!importMode)text.maxLength=95000;text.placeholder=importMode?'粘贴简历文字 或描述一段真实经历':organizerText('描述你参与的事情 实际做过的工作及结果');
   const enable=()=>{if(clearImport)clearImport.hidden=!(material.trim()||filename||fileRows.length||proposal||text.disabled);if(importResume||resumeButton)syncDraftActions();for(const b of foot.querySelectorAll('[data-source-action]'))b.disabled=!material.trim()||text.disabled;};
   // Track editable ranges so adding or removing an original does not replace
   // what the user typed or edited in another original.
   const normalized=value=>value.replace(/\r\n?/g,'\n');
   function batchText(){
    const seen=new Set();
    const included=fileRows.filter(row=>{
     if(row.body===undefined||!row.body.trim()||seen.has(row.body))return false;
     seen.add(row.body);return true;
    });
    const spans=[];let value='';
    const add=(row,body,header='')=>{
     if(!body)return;
     if(value)value+='\n\n';
     value+=header;
     spans.push({row,start:value.length,end:value.length+body.length});
     value+=body;
    };
    for(const [i,row]of included.entries()){
     const header=included.length>1?'【原件 '+(i+1)+'：'+row.file.name.replace(/[\r\n\u0000-\u001f]/g,' ').slice(0,80)+'】\n':'';
     add(row,normalized(row.body),header);
    }
    add(null,normalized(manualMaterial));
    return {value,spans};
   }
   function captureSourceEdit(next,selection){
    const before=material;
    if(next===before)return;
    if(!materialSpans.length){manualMaterial=next;materialSpans=next?[{row:null,start:0,end:next.length}]:[];material=next;return;}
    let start=0,end=before.length,after=next.length;
    while(start<end&&start<after&&before[start]===next[start])start++;
    while(end>start&&after>start&&before[end-1]===next[after-1]){end--;after--;}
    const selectedEnd=selection?selection.end-before.length+next.length:-1;
    if(selection&&selection.end-selection.start<=end-start&&selectedEnd>=selection.start&&before.slice(0,selection.start)===next.slice(0,selection.start)&&before.slice(selection.end)===next.slice(selectedEnd)){
     start=selection.start;end=selection.end;after=selectedEnd;
    }
    const inserted=next.slice(start,after),delta=after-end;
    const owner=materialSpans.find(s=>start>=s.start&&end<=s.end);
    const remaining=[];
    for(const span of materialSpans){
     if(span===owner)remaining.push({...span,end:span.end+delta});
     else if(span.end<=start)remaining.push(span);
     else if(span.start>=end)remaining.push({...span,start:span.start+delta,end:span.end+delta});
     else {
      if(span.start<start)remaining.push({...span,end:start});
      if(span.end>end)remaining.push({...span,start:after,end:span.end+delta});
     }
    }
    if(!owner&&inserted)remaining.push({row:null,start,end:after});
    for(const row of new Set(materialSpans.map(span=>span.row).filter(Boolean)))row.body='';
    materialSpans=remaining.sort((x,y)=>x.start-y.start);
    manualMaterial='';
    for(const span of materialSpans){
     const part=next.slice(span.start,span.end);
     if(span.row)span.row.body+=part;
     else manualMaterial+=part;
    }
    material=next;
   }
   if(importMode){
    const display=batchText();
    if(display.value===text.value)materialSpans=display.spans;
    else if(!fileRows.length)materialSpans=text.value?[{row:null,start:0,end:text.value.length}]:[];
    material=text.value;
    refreshMaterial=()=>{
     clearEmptyResult();
     const display=batchText();materialSpans=display.spans;
     material=text.value=display.value;
     const included=fileRows.filter(row=>row.body?.trim());
     filename=included.length===1?included[0].file.name.slice(0,200):included.length?included.length+' 份原件':manualFilename;
     enable();
    };
   }
   let selection;
   if(importMode)text.onbeforeinput=()=>{selection={start:text.selectionStart,end:text.selectionEnd};};
   text.oninput=()=>{if(importMode)captureSourceEdit(text.value,selection);else material=text.value;selection=null;enable();};
   if(fileInput){
    let dragDepth=0;
    const dragging=event=>Array.from(event.dataTransfer?.types??[]).includes('Files');
    upload.ondragenter=event=>{if(dragging(event)){event.preventDefault();dragDepth++;upload.classList.add('drag-over');}};
    upload.ondragover=event=>{if(dragging(event)){event.preventDefault();event.dataTransfer.dropEffect='copy';}};
    upload.ondragleave=event=>{if(dragging(event)&&--dragDepth<=0){dragDepth=0;upload.classList.remove('drag-over');}};
    upload.ondrop=event=>{
     if(!dragging(event))return;event.preventDefault();dragDepth=0;upload.classList.remove('drag-over');
     if(event.dataTransfer.files.length)void readFiles(Array.from(event.dataTransfer.files));
    };
    fileInput.onchange=()=>{const files=Array.from(fileInput.files);fileInput.value='';if(files.length)void readFiles(files);};
    async function readOne(file,signal){
     if(!/\.(txt|pdf|docx)$/i.test(file.name))throw Error(/\.doc$/i.test(file.name)?'legacy_doc':'unsupported_file');
     if(file.size>15000000)throw Error('file_too_large');
     const bytes=await file.arrayBuffer();signal.throwIfAborted();
     const kind=/\.docx$/i.test(file.name)?'docx':/\.pdf$/i.test(file.name)?'pdf':null;
     let content,unreadablePages=[],ocrPages=[];
     if(kind==='docx'){
      const [raw,{cleanResumeImportText}]=await Promise.all([extractDocxText(bytes),import('/pdf.mjs')]);
      content=cleanResumeImportText(raw)||raw;
     }else if(kind==='pdf'){
      const {readResumePdf}=await import('/resume-pdf-reader.mjs');
      ({text:content,unreadablePages=[],ocrPages=[]}=await readResumePdf(bytes,{recognize:async(image,{signal:ocrSignal}={})=>(await api('/api/profile/opportunities/poster-text',{image},{signal:ocrSignal})).text,signal}));
     }else content=decodeTextFile(bytes);
     if(!content?.trim())throw Error('empty_file');
     return {file,kind,text:content.trim(),unreadablePages,ocrPages};
    }
    const pendingFiles=[];
    async function readFiles(files){
     pendingFiles.push(...files);
     if(cancelFileRead)return;
     const version=++fileReadVersion,controller=new AbortController();
     const current=()=>version===fileReadVersion&&d.open&&upload.isConnected;
     cancelFileRead=()=>{controller.abort();pendingFiles.length=0;if(current()){fileReadVersion++;fileLabel.textContent='';text.disabled=false;enable();}cancelFileRead=null;};
     try{
      text.disabled=true;status.role='status';status.textContent='';enable();
      while(current()&&pendingFiles.length){
       const file=pendingFiles.shift();
       fileLabel.textContent='正在读取 '+file.name;
       try{
        const result=await readOne(file,controller.signal);
        if(!current())return;
        fileRows.push({...result,body:result.text.replace(/\r\n?/g,'\n')});
       }catch(error){
        if(!current())return;
        const code=errors[error.message]?error.message:error.name==='PasswordException'?'pdf_encrypted':error.name==='InvalidPDFException'?'pdf_invalid':'file_read_failed';
        const kind=/\.pdf$/i.test(file.name)&&['no_extractable_text','empty_file'].includes(code)?'pdf':null;
        fileRows.push({file,kind,code});
       }
       refreshMaterial();paintFiles();
      }
     }finally{if(current()){cancelFileRead=null;fileLabel.textContent='';text.disabled=false;enable();}}
    }
   }
   if(origin?.label)node(content,'p','来源 '+origin.label,'book-caption');
   if(!busy){const start=button(foot,recovery.dataset.retry?'重试整理':'开始整理',()=>void extract(),'primary');start.dataset.sourceAction='organize';start.disabled=!material.trim();}
   enable();
  }
  if(step==='questions'){
   const list=node(content,'div',undefined,'book-questions'),pending=questions();
   if(questionLayout==='sheet')renderQuestionSheet(list,pending,proposal.candidate.experiences,questionDrafts);
   else for(const q of pending){const card=node(list,'section',undefined,'book-question');const owner=proposal.candidate.experiences.find(e=>e.id===q.experienceId);if(owner)node(card,'p',owner.title,'book-caption');node(card,'h3',q.displayQuestion);if(q.source_quote)node(card,'blockquote',q.source_quote);const answer=input(card,'你的补充',draftAnswer(q,questionDrafts),'textarea');answer.disabled=busy;answer.oninput=()=>setDraftAnswer(q,questionDrafts,answer.value);answer.rows=2;answer.dataset.question=q.question;answer.dataset.questionKey=q.key;}
   const review=()=>{
    const onlySkipping=trackedAnswer&&!hasEdits();
    pending.forEach(skipGroup);
    const remembered=rememberSkipped();step='review';paint();
    if(onlySkipping&&remembered)baseline=signature();
   };
   if(!busy){button(foot,'暂不补充',review);button(foot,recovery.dataset.retry?'重试整理':'继续整理',()=>{const submitted=[...content.querySelectorAll('[data-question]')].map(n=>{const q=pending.find(q=>q.key===n.dataset.questionKey);setDraftAnswer(q,questionDrafts,n.value);return {key:q.key,question:n.dataset.question,original:q.displayQuestion??q.question,owner:q.experienceId,answer:n.value.trim()};});if(submitted.some(a=>a.answer))void extract(submitted);else review();},'primary');}
  }
  if(step==='review'){
   const standaloneReview=questionLayout==='sheet';
   const bottomPlacement=trackedAnswer||standaloneReview;
   if(!edits.length)node(content,'div',organizerText('未发现可整理的经历 可返回补充原文'),'book-empty');
   else{
    const layout=node(content,'div',undefined,'book-review-layout'),index=node(layout,'nav',undefined,'book-review-index');index.setAttribute('aria-label','整理的经历');
    for(const [i,e] of edits.entries()){
     const nav=button(index,e.title+(e.adopt?'':'\uff08\u6682\u4e0d\u91c7\u7528\uff09'),()=>{capture();selectedIndex=i;paint();content.querySelector('[data-review-nav="'+i+'"]')?.focus({preventScroll:true});},i===selectedIndex?'selected':'');
     nav.dataset.reviewNav=i;
    }
    const e=edits[selectedIndex],source=proposal.candidate.experiences[selectedIndex],meta=proposal.candidate.organizationItems?.find(m=>m.experienceId===e.id),main=node(layout,'section',undefined,'book-review-main');main.dataset.reviewIndex=selectedIndex;
    const adopt=input(main,'采用这段整理结果',true);adopt.type='checkbox';adopt.checked=e.adopt;adopt.onchange=()=>{e.adopt=adopt.checked;clearResolvedConflict();};
    let targets;
    const projectImport=importMode&&e.kind==='project';
    const peers=projectImport&&importProjectKey(e.title)?edits.slice(0,selectedIndex).filter(row=>row.adopt&&row.kind==='project'&&importProjectKey(row.title)===importProjectKey(e.title)):[];
    if(projectImport&&!e.target){
     const existing=importProjectMatch(data.profile.experiences,projectRecord(e),x=>importProjectFacts(data.profile,x.id));
     const sameBatch=importProjectMatch(peers.map(projectRecord),projectRecord(e));
     if(existing.status==='unique')node(main,'p','\u5c06\u8865\u5145\u5230\u5df2\u6709\u9879\u76ee\u3002','book-caption');
     else if(existing.status==='none'&&sameBatch.status==='unique')node(main,'p','\u4fdd\u5b58\u65f6\u4f1a\u4e0e\u672c\u6279\u540c\u540d\u9879\u76ee\u5408\u5e76\u3002','book-caption');
     else if([existing.status,sameBatch.status].some(state=>state==='conflict'||state==='ambiguous'))node(main,'p','\u540c\u540d\u9879\u76ee\u6709\u51b2\u7a81\uff0c\u8bf7\u9009\u62e9\u4fdd\u5b58\u4f4d\u7f6e\u3002','book-caption');
     else if([existing.status,sameBatch.status].includes('uncertain'))node(main,'p','\u53ea\u6709\u9879\u76ee\u540d\u76f8\u540c\uff0c\u9ed8\u8ba4\u5206\u5f00\u4fdd\u5b58\u3002','book-caption');
    }
    const title=input(main,meta?.category==='skill'?'技能名称':meta?.category==='certificate'?'证书名称':'经历名称',e.title);title.name='title';title.maxLength=200;
    if(!['skill','certificate'].includes(meta?.category)){const types=node(main,'div',undefined,'book-choices');types.setAttribute('role','group');types.setAttribute('aria-label','经历类型');for(const [key,label]of Object.entries(experienceKinds)){const b=button(types,label,()=>{if(standaloneReview&&e.kind===key)return;capture();e.kind=key;e.target='';paint();},key===e.kind?'selected':'');b.setAttribute('aria-pressed',String(key===e.kind));}
     const locations=[['',importMode&&e.kind==='project'?'自动归并或新增项目':'新增经历'],...data.profile.experiences.filter(o=>o.kind===e.kind).map(o=>[o.id,o.title])];
     locations.push(...peers.map(row=>['batch:'+row.id,'补充到本批第 '+(edits.indexOf(row)+1)+' 条：'+row.title]));
     if(bottomPlacement&&!locations.some(([id])=>id===e.target))e.target=locations[0][0];
     const fields=node(main,'div',undefined,'book-fields');
     function updateHint(n){
      const existing=data.profile.experiences.find(o=>o.id===e.target)?.resumeDetails?.[n.name];
      const incoming=e.details[n.name];
      let text='';
      if(e.adopt){
       if(conflictingDetail(existing,incoming))text='原件为「'+incoming+'」，已有为「'+existing+'」。';
      }
      let hint=n.parentElement.querySelector('[data-field-hint]');
      if(!text){hint?.remove();n.removeAttribute('aria-describedby');return;}
      if(!hint){
       hint=node(n.parentElement,'span',undefined,'book-caption');hint.dataset.fieldHint=n.name;
       hint.id='book-organizer-review-'+selectedIndex+'-'+n.name;n.setAttribute('aria-describedby',hint.id);
      }
      hint.replaceChildren(document.createTextNode(text));
      if(importMode&&e.kind==='project'&&existing)button(hint,'沿用已有值',()=>{e.details[n.name]=existing;updateHint(n);clearResolvedConflict();},'secondary small');
     }
     for(const f of experienceLayout(e.kind).fields){
      const wrap=f.key==='end'?node(fields,'div',undefined,'book-end-field'):fields;
      const n=input(wrap,f.label);n.name=f.key;n.dataset.meta='';n.maxLength=500;if(['start','end','expectedGraduation'].includes(f.key))n.dataset.calendarKind='month';
      n.oninput=()=>updateHint(n);
      if(f.key==='end'){
       const heading=node(wrap,'div',undefined,'book-date-heading');wrap.prepend(heading);
       const caption=n.parentElement;caption.htmlFor=n.id='organizer-end-month';wrap.append(n);heading.append(caption);
       const label=node(heading,'label',undefined,'book-ongoing'),check=node(label,'input');check.type='checkbox';check.dataset.organizerOngoing='';label.append('至今');
       check.onchange=()=>{
        capture();
        if(check.checked){e.previousEnd=n.value;e.details.end='至今';}
        else e.details.end=e.previousEnd??'';
        showTargetFields();
        n.dispatchEvent(new Event('input',{bubbles:true}));
       };
      }
     }
     function showTargetFields(){
      const old=data.profile.experiences.find(o=>o.id===e.target);
      for(const n of fields.querySelectorAll('[data-meta]')){
       const existing=old?.resumeDetails?.[n.name],cleared=old?.resumeDetailSources?.[n.name]?.cleared;
       n.readOnly=Boolean(existing||cleared);
       n.value=n.readOnly?(existing??''):(e.details[n.name]??'');
       if(n.name==='end'){const check=fields.querySelector('[data-organizer-ongoing]');check.checked=n.value==='至今';check.disabled=n.readOnly;n.disabled=check.checked;if(check.checked)n.value='';}
       updateHint(n);
      }
     }
     showTargetFields();
     adopt.addEventListener('change',()=>{for(const n of fields.querySelectorAll('[data-meta]'))updateHint(n);});
     if(importMode&&e.kind==='project')locations.push(['__separate__','作为不同项目单独新增']);
     if(!bottomPlacement||locations.length>1){
      targets=node(main,'fieldset',undefined,'book-targets');node(targets,'legend','保存位置');
      for(const [id,name]of locations){
       const row=node(targets,'label');
       const radio=node(row,'input');node(row,'span',name);
       radio.name='target';radio.type='radio';radio.value=id;radio.checked=e.target===id;
       radio.onchange=()=>{
        capture();e.target=id;e.targetPicked=true;clearResolvedConflict();
        if(standaloneReview)showTargetFields();else paint();
       };
      }
      if(!bottomPlacement)main.insertBefore(targets,fields);
     }
    }
    if(meta?.category==='certificate'){const fields=node(main,'div',undefined,'book-fields');for(const [key,label]of [['issuer','颁发机构'],['date','取得日期'],['description','说明']]){const n=input(fields,label,e.certificate?.[key]??'');n.name=key;n.dataset.certificate='';n.maxLength=500;if(key==='date')n.dataset.calendarKind='date';}}
    node(main,'h3','整理后的要点');for(const f of proposal.candidate.evidence.filter(f=>f.experienceId===e.id)){const n=input(main,'要点',e.text[f.id],'textarea');n.dataset.factId=f.id;n.rows=3;if(meta?.category!=='skill')n.maxLength=10000;}
    if(bottomPlacement){main.append(adopt.closest('label'));if(targets)main.append(targets);}
    else {const sourceButton=button(main,'查看原始材料',()=>{capture();showBookSource('原始材料',proposal.sourceText,sourceButton);},'small');}
   }
   button(foot,'返回材料',()=>{capture();step='source';paint();});if(edits.length)button(foot,proposal.importRemainder?'保存并继续下一段':'确认保存经历',()=>void confirm(),'primary');
  }
  if(busy){
   for(const n of content.querySelectorAll('input,textarea,button'))n.disabled=true;
  }
  else button(foot,step==='mode'?'取消':'关闭',()=>void close());
 }
 async function confirm(){
  capture();
  if(busy)return;
  if(general)try{checkCheckpoint();}catch(e){report(e);return;}
  const skippedQuestions=questionEntries().filter(wasSkipped);
  const needsReview=f=>{
   if(f.organizationNeedsConfirmation&&skippedQuestions.some(q=>q.experienceId===f.experienceId&&q.displayQuestion===f.question))return true;
   return skippedQuestions.some(q=>q.experienceId===f.experienceId&&
    (q.field==='content'||f.organizationNeedsConfirmation&&f.question===(q.displayQuestion??q.question)));
  };
  const items=edits.filter(e=>e.adopt).map(e=>{const meta=proposal.candidate.organizationItems?.find(m=>m.experienceId===e.id);return {experienceId:e.id,title:e.title,targetExperienceId:e.target==='__separate__'||e.target?.startsWith('batch:')?null:e.target||null,...(e.target?.startsWith('batch:')?{mergeWithCandidateId:e.target.slice(6)}:{}),...(e.target==='__separate__'?{createSeparate:true}:{}),kind:e.kind,category:['skill','certificate'].includes(meta?.category)?meta.category:(e.kind==='education'?'education':'experience'),details:e.details,certificate:e.certificate??meta?.certificate??{},factIds:Object.keys(e.text),edits:e.text,unconfirmedFactIds:proposal.candidate.evidence.filter(f=>f.experienceId===e.id&&needsReview(f)).map(f=>f.id)};});if(!items.length){status.textContent='请选择至少一段经历';return;}busy=true;content.inert=true;for(const b of foot.querySelectorAll('button'))b.disabled=true;try{const updated=await api('/api/profile/organization',{action:'confirm',id:proposal.id,observedLatest:observedLatest(proposal),expectedRevision:data.profile.revision,confirmed:true,items});
    const carry=updated?.proposals?.find(p=>p.importParent===proposal.id&&p.status==='pending');
    if(carry){
      for(const key of activeKeys)removeOrganizerCheckpoint(key);
      data=updated;activeKeys=[];material='';step='drafts';busy=false;
      await restoreDraft(draftRows().find(row=>row.id===carry.draftId));
      document.dispatchEvent(new Event('career-data-changed'));
      return;
    }
    done();document.dispatchEvent(new Event('profile-organization-applied'));document.dispatchEvent(new Event('career-data-changed'));await onSaved?.();}catch(e){report(e);}finally{busy=false;content.inert=false;if(d.isConnected)paint(true);}}
 d.addEventListener('cancel',e=>{if(e.target===d){e.preventDefault();void close();}});if(mount)d.addEventListener('keydown',e=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]')){e.preventDefault();void close();}});d.addEventListener('close',()=>{releaseLinks();release();removeSurface(d);if(addEntry)addEntry.hidden=previousAddHidden;for(const n of suspended){delete n.dataset.bookSuspended;n.inert=false;}if(mount&&previousExperience)mount.dataset.experienceId=previousExperience;document.dispatchEvent(new Event('workbench-note-context'));opener?.isConnected&&opener.focus({preventScroll:true});},{once:true});if(mount){openingImport=d;try{await changeWorkspacePage(()=>{d.showModal();paint();});}finally{openingImport=null;}}else{d.showModal();paint();}if(mount){watchSurfaceSize(content);d.addEventListener('close',()=>unwatchSurfaceSize(content),{once:true});}
 // A generated proposal is durable. Resume explicitly, never start AI on opening.
 try{
  const initialData=await readInitial();
  if(!d.open||callVersion>0)return d;
  data=initialData;
  if(general){syncDraftActions();return d;}
  const pending=data.proposals.filter(p=>p.status==='pending'&&sameOrigin(p)&&
   (origin?.evidenceId||!sourceText||p.sourceText.startsWith(sourceText))).at(-1);
  if(pending)button(foot,'继续待确认整理',()=>{
   if(trackedAnswer){
    let saved;try{saved=JSON.parse(localStorage.getItem(draftKey));}catch{}
    resumeReport(pending,saved?.proposalId===pending.id?saved:null);return;
   }
   proposal=pending;boundMaterial=originalMaterial(pending);material=boundMaterial;
   answers=storedAnswers(pending);prepare();step=questions().length?'questions':'review';paint();baseline=signature();
  });
 }catch(e){report(e);}
 if(general){syncDraftActions();return d;}
 try{
  const raw=localStorage.getItem(draftKey);
  if(raw)button(foot,'继续未完成资料',()=>{
   try{
    const saved=JSON.parse(raw);
    const p=saved.proposalId?data?.proposals.find(p=>p.id===saved.proposalId&&p.status==='pending'&&sameOrigin(p)):null;
    if(trackedAnswer&&p){resumeReport(p,saved,true);return;}
    if(saved.proposalId&&!p){
     status.textContent='整理记录已变化，请从原始材料继续';
     if(trackedAnswer)return;
    }
    resumedDraft=true;manualMaterial=material=saved.material??'';manualFilename=filename=saved.filename??'';
    proposal=p;boundMaterial=p?originalMaterial(p,saved):null;step=p?saved.step:'source';edits=p?saved.edits:[];
    answers=p?saved.answers??storedAnswers(p):[];skipped=new Set(p?saved.skipped??[]:[]);
    selectedIndex=saved.selectedIndex??0;questionDrafts.clear();
    if(p)for(const [q,v]of saved.questionInputs??[])questionDrafts.set(q,v);
    if(step==='questions'&&!questions().length)step='review';
    paint();state();baseline=signature();
   }catch{status.textContent='草稿无法读取，原有资料未改变';}
  });
 }catch{}
 return d;
}
