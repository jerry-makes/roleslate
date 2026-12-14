import {pageState} from './session-navigation.mjs';
import {analysisText, analysisQuestion, analysisContext} from './analysis-display-copy.mjs';
import {requirementsInDisplayOrder} from './job-presentation.mjs';
import {installAnalysisRunProgress,readAnalysisResponse} from './analysis-run-progress.mjs';
import {installRadioIndicator} from './radio-indicator.mjs';
import {settlePageRead,showReadPlaceholder} from './read-state.mjs';
import {confirmationGuard,confirmAction,showResultToast} from './ui-surfaces.mjs';
import {createDrawer} from './workbench-drawer.mjs';
import {renderReport,historyDependency} from './analysis-history-client.mjs';
import {installAnalysisLayout,savedResumeText} from './analysis-d-layout.mjs';
import {archiveAnswerAction,analysisEvidenceText} from './managed-analysis-feedback.mjs';
import {isReusableDirectAnswer} from './analysis-organization-origin.mjs';
import { emptySession, canAnalyze, prepareAnalysis, clearSession, beginPdfReview,
  confirmPdfReview, invalidateStageAOnJdEdit, invalidateStageBOnResumeEdit,
  queueUserEvidence } from "../session.mjs";
import { extractPdfText } from "/pdf.mjs";
import { requireDesktopAI } from '/request-json.mjs';
import {protectNavigation} from './ui-surfaces.mjs';

const $ = (selector) => document.querySelector(selector);
const form = $("#analysis-form"), resume = $("#resume"), jd = $("#jd");
const betaPanel = $("#beta-access-panel"), betaForm = $("#beta-access-form");
const pdfInput = $("#resume-pdf"), pdfReview = $("#pdf-review"), pdfPreview = $("#pdf-preview");
const materialOptions = () => ({allowArchive:archiveAvailability?.available===true});
const materialsReady = () => !!jd.value.trim() && canAnalyze(session, materialOptions());
const status = $("#status"), workspace = $("#workspace"), workspaceStatus = $("#workspace-status");
const params=new URLSearchParams(location.search);
const previousAnalysis=pageState('analysis',()=>currentResultId&&!opportunityId?{id:currentResultId,scope:'tool',tab:document.querySelector('.analysis-workspace-tab[aria-selected="true"]')?.id}:null);
let resumeView=!params.size&&previousAnalysis.id?previousAnalysis:null;
const opportunityId=params.get('opportunity');let entryScope=params.get('historyScope')??resumeView?.scope;
let historyId=params.get('historyId')??resumeView?.id,historyBlocked=!!historyId,currentResultId=null,currentResumeReference=null;
let resumedScope=null,historyLoading=false,historyInitialized=false,historyMaterials=null;
let originalJob={title:'',description:'',company:''},opportunityRead;
let archivedInputs=null,unsavedResult=null,approvedNavigation=false,standaloneGroup=crypto.randomUUID();
const historyScope=()=>resumedScope??(opportunityId?'o:'+opportunityId:'s:'+standaloneGroup);
const analyzedInputs=()=>({resume:session.resumeText,jd:session.jdText,materialKind:session.committedAnalysis?.materialKind});
const inputs=()=>({resume:resume.value,jd:jd.value,title:jobTitle()?.value??''});
function hasDraft(){
  if(busy||unsavedResult||session.pendingEvidence?.length||session.pdfAwaitingConfirmation)return true;
  const saved=archivedInputs??{resume:'',jd:originalJob.description,title:originalJob.title},current=inputs();
  return Object.keys(current).some(k=>current[k]!==saved[k]);
}
const jobTitle=()=>document.getElementById('analysis-job-title');
const editors=new Set();
protectNavigation(()=>{
  if(approvedNavigation){approvedNavigation=false;return false;}
  return hasDraft();
});
async function confirmLeaving(exit=false){
  const open=[...editors,analysisLayout?.reviewDrawer].filter(drawer=>drawer?.dialog.open);
  if(!hasDraft()&&!open.some(drawer=>drawer.isDirty()))return true;
  const ok=await confirmAction(busy?'离开会停止等待本次分析。':'本次尚未提交的更改会丢失。',{
    title:busy?'离开正在进行的分析？':'放弃未提交的分析修改？',cancelLabel:busy?'留在分析页':'继续编辑',
    confirmLabel:busy?(exit?'停止等待并退出':'停止等待并返回'):(exit?'放弃并退出':'放弃并返回'),danger:true
  });
  if(ok){approvedNavigation=true;for(const drawer of open)drawer.allowNextUnload();requestController?.abort();}
  return ok;
}
if(globalThis.desktopAPI)globalThis.confirmAnalysisExit=()=>confirmLeaving(true);
document.addEventListener('click',async event=>{
  const link=event.target.closest?.('a[href]');
  if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||!link||link.hasAttribute('data-continue-report')||link.target==='_blank'||link.origin!==location.origin||link.pathname===location.pathname&&link.search===location.search||!hasDraft())return;
  event.preventDefault();event.stopImmediatePropagation();
  if(await confirmLeaving())location.assign(link.href);
},true);
async function readContinuation(resumeText='',scope=entryScope,id=historyId){
 const r=await fetch('/api/profile/analysis-history/continue',{method:'POST',headers:{'content-type':'application/json','x-profile-key':localStorage.getItem('career-profile-local-key')??''},
  body:JSON.stringify({scope,id,resumeText})});
 if(!r.ok)throw Object.assign(Error(r.status===404?'这份报告已不在历史列表中。':'暂时无法读取历史材料。'),{status:r.status});
 return r.json();
}
function rememberContinuedRound(id){
 if(!id)return;
 currentResultId=id;currentResumeReference=JSON.parse(resume.dataset.reference??'null');
 if(!historyId)return;
 historyId=id;const url=new URL(location.href);url.searchParams.set('historyId',id);history.replaceState(null,'',url);
}
function setHistoricalJob(item){
 resumedScope=item.scope;
 const prefix='岗位名称：'+item.title+'\n\n';
 originalJob={title:item.title,company:item.company,description:item.jdText.startsWith(prefix)?item.jdText.slice(prefix.length):item.jdText};
 jobTitle().value=item.title;jd.value=originalJob.description;
}
function enterHistoricalResult(result,reference){
 setHistoricalJob(result.item);
 currentResultId=result.item.id;currentResumeReference=reference??null;
 session=result.session;model=result.workspace;resume.value=session.resumeText;
 delete resume.dataset.reference;
 if(reference)resume.dataset.reference=JSON.stringify(reference);
 olderAnalysisStale=false;editingFollowUpId=null;unsavedResult=null;
 pdfInput.value='';pdfPreview.value='';pdfReview.hidden=true;pdfSessionBefore=null;
 resultInputs=analyzedInputs();archivedInputs=inputs();
 historyBlocked=false;historyMaterials?.remove();renderWorkspace();analysisLayout.select('decision');renderInput();
 if(!resumeView)$('#advice').focus();
}
async function continueFromAnalysis(item,scope){
 // Only the committed inputs for this exact successful record can supply a live resume.
 if(currentResultId===item.id && resultInputs && item.jdText===resultInputs.jd){
  const exact=await readContinuation(resultInputs.resume,scope,item.id);
  if(exact.session){
   if(!await confirmLeaving())return;
   return ()=>{
    approvedNavigation=false;historyInitialized=true;entryScope=scope;
    historyId=item.id;const url=new URL(location.href);url.searchParams.set('historyId',item.id);
    url.searchParams.set('historyScope',scope);history.replaceState(null,'',url);
    enterHistoricalResult(exact,exact.reference??currentResumeReference);
   };
  }
 }
 if(await confirmLeaving())return 'navigate';
}
function recoveryPanel(){
 historyMaterials?.remove();historyMaterials=element('section',null,'panel analysis-report-content');
 document.querySelector('.analysis-d-head').after(historyMaterials);return historyMaterials;
}
function showSavedReport(result){
 const {item}=result,box=recoveryPanel();renderReport(box,item);
 const controls=element('div',null,'panel-body');box.querySelector('header').after(controls);
 const notice=element('p',historyDependency(result)||'请提供分析时使用的材料。');notice.role='status';controls.append(notice);
 for(const answer of result.answers??[])controls.append(element('p',answer));
 if(!result.needsOriginal)return;
 // Some saved answers are complete in their own right even when the resume
 // needed for another model judgment has to be selected again.
 const showSavedAnswers=async()=>{
  const tickets=await loadReportArchive(item.id,item.scope,'');
  if(!box.isConnected||!tickets.length)return;
  const group=element('section',null,'workspace-section');group.append(element('h3','已回答的事项'));box.append(group);
  for(const ticket of tickets){
   const o=ticket.origin,card=element('article',null,'question-card'),actions=element('div',null,'analysis-question-actions');
   if(ticket.question)card.append(element('h4',analysisQuestion(ticket.question)));
   card.append(element('p',o.originalAnswer,'question-answer'),actions);group.append(card);
   archiveAnswerAction(actions,o.originalAnswer,{workspaceId:null,evidenceId:o.evidenceId,historyId:item.id,report:ticket},()=>{
    archiveLookup=null;card.remove();if(!group.querySelector('article'))group.remove();showResultToast('已加入「我的经历」，后续分析可引用。');
   });
  }
 };
 void showSavedAnswers().catch(()=>{if(box.isConnected){const retry=element('button','重新读取','secondary small');retry.type='button';retry.onclick=()=>{retry.remove();void openHistoryMaterials();};box.append(retry);}});
 const use=element('button','引用已保存简历','secondary');use.type='button';
 const paste=element('details'),label=element('label','分析时的材料'),input=element('textarea');
 input.rows=4;label.append(input);paste.append(element('summary','粘贴原材料'),label);
 const restore=element('button','恢复当前判断','secondary');restore.type='button';paste.append(restore);controls.append(use,paste);
 let restoring=false;
 async function adopt(text,ref){
  if(restoring||!text.trim())return false;
  restoring=true;use.disabled=restore.disabled=true;
  try{
   const match=await readContinuation(text);
   if(!match.session){notice.textContent='材料不一致，请使用分析时的原文。';return false;}
   enterHistoricalResult(match,ref);return true;
  }catch(error){notice.textContent=error.message;return false;}
  finally{restoring=false;use.disabled=restore.disabled=false;}
 }
 use.onclick=()=>analysisLayout.chooseReference(async row=>adopt(savedResumeText(row),{id:row.id,revision:row.revision}),use);
 restore.onclick=()=>void adopt(input.value,null);
}
function showHistoryRead(){
 const viewport=document.getElementById('main-scroll')??document.documentElement;
 const notice=element('div',null,'analysis-history-read read-indicator');
 // The scroller includes the document and may have a reserved scrollbar gutter.
 // Keep the indicator outside that document and center it in the visible client area.
 const position=()=>{
  const rect=viewport.getBoundingClientRect(),x=rect.left+viewport.clientLeft,y=rect.top+viewport.clientTop;
  const view=window.visualViewport,left=view?.offsetLeft??0,top=view?.offsetTop??0;
  const right=left+(view?.width??innerWidth),bottom=top+(view?.height??innerHeight);
  notice.style.left=(Math.max(x,left)+Math.min(x+viewport.clientWidth,right))/2+'px';
  notice.style.top=(Math.max(y,top)+Math.min(y+viewport.clientHeight,bottom))/2+'px';
 };
 showReadPlaceholder(notice,'正在恢复分析结果');
 position();document.body.append(notice);
 const resize=new ResizeObserver(position);resize.observe(viewport);
 window.visualViewport?.addEventListener('resize',position);
 window.visualViewport?.addEventListener('scroll',position);
 return ()=>{resize.disconnect();window.visualViewport?.removeEventListener('resize',position);window.visualViewport?.removeEventListener('scroll',position);notice.remove();};
}
async function openHistoryMaterials(){
 if(historyLoading)return;
 historyInitialized=historyLoading=true;
 historyMaterials?.remove();const finishRead=showHistoryRead();
 try{
  let result=await readContinuation();
  const {item,reference}=result;
  if(opportunityId && item.scope!=='o:'+opportunityId)throw Error('历史记录与当前岗位不一致。');
  if(result.managedWorkspace){
   const p=new URLSearchParams({job:result.managedWorkspace,panel:'analysis',continuedRecord:item.id});
   location.replace('/my-jobs?'+p);return;
  }
  if(reference){
   const r=await fetch('/api/profile/resumes',{headers:{'x-profile-key':localStorage.getItem('career-profile-local-key')??''}});
   if(!r.ok)throw Error('暂时无法读取已保存的简历版本。');
   const entry=(await r.json()).library?.items?.find(row=>row.id===reference.id);
   const saved=entry?.revision===reference.revision&&entry.savedAt?entry:entry?.versions?.find(v=>v.revision===reference.revision);
   if(saved?.document)result=await readContinuation(savedResumeText(saved));
  }
  if(result.session){enterHistoricalResult(result,reference);if(resumeView){const tab=resumeView.tab?.replace('analysis-tab-','');if(['materials','questions'].includes(tab))analysisLayout.select(tab);resumeView=null;}return;}
  showSavedReport(result);
 }catch(error){
  if(resumeView&&error.status===404){resumeView=null;historyId=null;historyBlocked=false;entryScope=null;renderInput();return;}
  const box=recoveryPanel();box.role='alert';box.textContent=error.message+' ';
  const retry=element('button','重新读取','secondary');retry.type='button';retry.onclick=openHistoryMaterials;box.append(retry);
 }finally{finishRead();historyLoading=false;}
}
function readOpportunity(){
 if(!opportunityId||opportunityRead)return;
 const title=jobTitle();
 const retry=document.getElementById('analysis-read-opportunity');
 retry?.remove();
 let touched=false;
 const mark=()=>{touched=true};
 title.addEventListener('input',mark);jd.addEventListener('input',mark);
 opportunityRead=(async()=>{
  try{
   const r=await fetch('/api/profile/opportunities/'+encodeURIComponent(opportunityId),{headers:{'x-profile-key':localStorage.getItem('career-profile-local-key')??''}});
   if(!r.ok)throw Error();
   const {opportunity}=await r.json();
   if(opportunity.id!==opportunityId)throw Error();
   originalJob={title:opportunity.title??'',description:opportunity.normalizedContent??'',company:opportunity.company??''};
   if(!touched&&!title.value&&!jd.value){title.value=originalJob.title;jd.value=originalJob.description;jd.dispatchEvent(new Event('input',{bubbles:true}));}
   if(!jd.value.trim())status.textContent='请先填写岗位描述。';
  }catch{
   opportunityRead=null;status.textContent='暂时无法读取岗位。';
   const control=element('button','重新读取','secondary');control.id='analysis-read-opportunity';control.type='button';control.onclick=readOpportunity;status.after(control);
  }finally{title.removeEventListener('input',mark);jd.removeEventListener('input',mark);}
 })();
}
let session = emptySession(), model = null, pdfRequest = 0, analysisRequest = 0, busy = false;
let editingFollowUpId = null;

let dispatchedAnalysis = null, analysisPhase = null;
let olderAnalysisStale = false;
let analysisLayout,requestController,pdfSessionBefore,resultInputs;
let archiveAvailability=null;
function resetArchiveAvailability(){
  if(!archiveAvailability)return;
  clearTimeout(archiveAvailability.timer);
  archiveAvailability.controller.abort();
  archiveAvailability=null;
}
function checkArchiveAvailability(){
  const description=jd.value.trim(),round=session.committedAnalysis;
  const requirements=round?.jdText===session.jdText ? round.requirements : undefined;
  if(!globalThis.desktopAPI || !betaPanel.hidden || historyBlocked || !description || document.documentElement.hasAttribute('data-roadmap-practice')){
    resetArchiveAvailability();return;
  }
  if(archiveAvailability?.jdText===session.jdText && archiveAvailability.requirements===requirements)return;
  resetArchiveAvailability();
  const check={jdText:session.jdText,requirements,controller:new AbortController(),available:false};
  archiveAvailability=check;
  check.timer=setTimeout(async()=>{
    try{
      const response=await fetch('/api/profile/analysis-material-availability',{
        method:'POST',headers:{'content-type':'application/json','x-profile-key':localStorage.getItem('career-profile-local-key')??''},
        body:JSON.stringify({description,requirements:requirements?.map(({classification,requirement,jd_source_quote})=>
          ({classification,requirement,jd_source_quote}))}),signal:check.controller.signal
      });
      if(!response.ok)return;
      const data=await response.json();
      if(archiveAvailability!==check)return;
      check.available=data.available===true;
      analysisLayout?.sync();
    }catch{/* Leave the ordinary material input available when the local read fails. */}
  },180);
}
window.addEventListener('pagehide',resetArchiveAvailability);
window.addEventListener('pageshow',event=>{if(event.persisted)renderInput();});
const isAnalysisStale=()=>!!model&&(!session.committedAnalysis?.decision||olderAnalysisStale);
function stopAnalysis(){
  if(!busy)return;
  const stoppedMain=session.phase==='submitting';
  analysisRequest++;
  busy=false;
  requestController?.abort();
  requestController=null;
  for(const drawer of editors)drawer.dispatched=false;
  document.dispatchEvent(new Event('analysis-request-state'));
  if(!model||stoppedMain)session={...session,phase:'input'};
  if(!stoppedMain&&model&&session.pendingEvidence.length){
    model.pendingEvidence=session.pendingEvidence.map(item=>({id:item.id,rawText:item.raw_text,relatedRequirementIds:item.related_requirement_ids}));
    renderWorkspace();
  }
  if(stoppedMain)analysisLayout?.select('materials');
  renderInput();
  showResultToast('已停止等待。发出的请求仍可能处理并计费。',{status:'info'});
}
function trackEditor(drawer){
 editors.add(drawer);drawer.dialog.addEventListener('close',()=>editors.delete(drawer),{once:true});
 const states=new Map(),stop=document.createElement('button');stop.type='button';stop.textContent='停止等待';stop.className='secondary';stop.onclick=stopAnalysis;drawer.footer.append(stop);
 const submit=drawer.footer.querySelector('button[type="submit"]'), idleLabel=submit?.textContent;
 const progress=submit?installAnalysisRunProgress(submit):null;
 const sync=()=>{progress?.set(busy&&drawer.dispatched&&analysisRequest===dispatchedAnalysis?analysisPhase:null);if(submit)submit.textContent=busy?(drawer.dispatched?'正在更新…':'提交中…'):idleLabel;stop.hidden=!busy;for(const control of [...drawer.body.querySelectorAll('input,select,textarea,button'),...drawer.footer.querySelectorAll('button')].filter(n=>n!==stop)){if(busy){if(!states.has(control))states.set(control,control.disabled);control.disabled=true;}else if(states.has(control)){control.disabled=states.get(control);states.delete(control);}if(!busy&&isAnalysisStale()&&control.tagName==='BUTTON')control.disabled=true;}};
 document.addEventListener('analysis-request-state',sync);drawer.dialog.addEventListener('close',()=>document.removeEventListener('analysis-request-state',sync),{once:true});sync();
}
function discardPdf(){pdfRequest++;if(pdfSessionBefore){const currentJD=session.jdText;session=invalidateStageAOnJdEdit(pdfSessionBefore,currentJD);}pdfSessionBefore=null;pdfPreview.value='';pdfInput.value='';pdfReview.hidden=true;renderInput();}
window.addEventListener("storage", (event) => {
  if (event.key !== "career-profile-evidence-change") return;
  resetArchiveAvailability();renderInput();
  if (!session.committedAnalysis?.decision) return;
  olderAnalysisStale = true; analysisRequest++;requestController?.abort(); busy = false;
  showResultToast("经历已更新。请核对材料后重新分析。",{status:"warning"});
  analysisLayout?.sync();document.dispatchEvent(new Event('analysis-request-state'));
});

function showBetaGate(message = "") {
  betaPanel.hidden = false; form.hidden = true; workspace.hidden = true;
  $("#input-header").hidden = false;
  $("#beta-access-status").textContent = message;
  analysisLayout?.sync();
}
function showCurrentPage() {
  if(historyId){if(!historyInitialized)void openHistoryMaterials();}else readOpportunity();
  betaPanel.hidden = true;
  if (model) renderWorkspace();
  else { form.hidden = false; workspace.hidden = true; $("#input-header").hidden = false; }
  renderInput();
}

function element(tag, value, className) {
  const node = document.createElement(tag);
  if (value != null) node.textContent = value;
  if (className) node.className = className;
  return node;
}
function line(parent, label, value) {
  const p = element("p");
  p.append(element("strong", `${label}：`), document.createTextNode(value || "当前未提供"));
  parent.append(p);
}
function evidenceSection(parent, heading, values) {
  const section = element("section", null, "evidence-detail-section");
  section.append(element("h5", heading));
  for (const value of values) section.append(element("blockquote", value));
  parent.append(section);
}
function showEditor(card, item) {
  let drawer;
  card.querySelector(".evidence-editor")?.remove();
  const editor = element("form", null, "evidence-editor");
  const duration = item.gateType === "minimum_duration";
  const label = element("label", duration ? "累计时长达到岗位要求了吗？" :
    "你实际做了什么？");
  const input = element(duration ? "select" : "textarea");
  if (duration) {
    for (const [value, text] of [["", "请选择"], ["yes", "是"], ["no", "否"], ["unknown", "不确定"]]) {
      const option = element("option", text); option.value = value; input.append(option);
    }
    input.required = true;
  } else { input.rows = 3; input.required = true; }
  let answerChoice;
  if (!duration) {
    const support = item.evidence.filter((link) => link.relation_to_requirement === "supports");
    if (support.length) editor.append(element("h5", "已有信息"),
      element("blockquote", support.map((link) => link.source_quote).join("；")));
    editor.append(element("h5", item.status === "partial_support" ? "还需要确认" :
      item.status === "uncertain" ? "需要确认" : "补充内容"),
      element("p", analysisQuestion(item.supplementQuestion)));
    answerChoice = element("select"); answerChoice.setAttribute("aria-label", "选择补充方式");
    for (const [value, text] of [["facts", "有，我可以补充"], ["none", "明确没有"], ["unknown", "暂不确定"]]) {
      const option = element("option", text); option.value = value; answerChoice.append(option);
    }
    answerChoice.onchange = () => { label.hidden = answerChoice.value !== "facts"; input.required = !label.hidden; };
    editor.append(answerChoice);
  }
  label.append(input); editor.append(label);
  const previous = model.appliedEvidence.find((entry) => entry.relatedRequirementIds.includes(item.id));
  if (previous && !duration) input.value = previous.rawText;
  const submit = element("button", "应用这条信息"); submit.type = "submit"; editor.append(submit);
  editor.addEventListener("submit", async (event) => {
    event.preventDefault();
    const choice = answerChoice?.value;
    if (choice === "unknown" && !previous) {
      void drawer.destroy();return;
    }
    if (input.value.trim() || choice === "none" || choice === "unknown") {await update({ target_requirement_ids: previous?.relatedRequirementIds ?? [item.id],
      ...(duration ? { choice: input.value } : choice === "unknown" ? { choice: "unknown", raw_text: "" } :
        { raw_text: choice === "none" ? `对于补充问题「${item.supplementQuestion}」，我明确没有相关经历。` : input.value }),
      replaces_id: previous?.id ?? null }, '/api/update', drawer);}
  });
  drawer=createDrawer(duration?'确认累计时长':'补充真实经历',()=>void drawer.destroy(),null,{centered:true,saveOnClose:false,unsavedCopyId:'P144',canClose:()=>!busy});
  submit.dataset.analysisMutation='';editor.id='analysis-evidence-editor-'+crypto.randomUUID();submit.setAttribute('form',editor.id);submit.classList.add('primary');drawer.dialog.classList.add('analysis-editor-dialog','analysis-answer-dialog');drawer.open(editor);drawer.footer.querySelector('button.secondary').textContent='取消';drawer.footer.append(submit);trackEditor(drawer);input.focus();

}
function showEvidence(item){
 const body=element('section');
 evidenceSection(body,'岗位要求原文',[item.jdQuote]);
 evidenceSection(body,'当前事实',item.evidence.length?item.evidence.map(analysisEvidenceText):['材料里没写，暂时无法判断。']);
 const reason=element('section',null,'evidence-detail-section');reason.append(element('h5','当前判断'),element('p',analysisText(item.statusText)),element('p',analysisText(item.presentationExplanation)));body.append(reason);
 const source=element('button','对照完整原文','secondary');source.type='button';body.append(source);
 const drawer=createDrawer(item.title,()=>void drawer.destroy(),null,{centered:true,saveOnClose:false});drawer.dialog.classList.add('analysis-evidence-dialog');body.className='analysis-evidence-content';drawer.open(body);
 source.onclick=()=>{const original=element('section');evidenceSection(original,'职位描述',[resultInputs?.jd??session.jdText]);const material=resultInputs?.resume??session.resumeText;if(material?.trim())evidenceSection(original,resultInputs?.materialKind==='material'?'本次材料':'本次简历',[material]);if(model.appliedEvidence.length)evidenceSection(original,'已应用的补充信息',model.appliedEvidence.map(e=>e.rawText).filter(Boolean));const nested=createDrawer('对照材料原文',()=>void nested.destroy(),null,{centered:true,saveOnClose:false});nested.dialog.classList.add('analysis-evidence-dialog');original.className='analysis-evidence-content';nested.open(original);};
}
function detailCard(item,compact=false,pendingSelected=false){
 const card=element('article',null,'evidence-card');card.dataset.requirementId=item.id;card.tabIndex=-1;
 card.append(element('p',item.classification==='gate'?'申请资格':item.classification==='bonus'?'加分项':item.classification==='hard'?'申请资格':item.gateType&&item.gateType!=='not_applicable'?'申请资格':'核心要求','analysis-requirement-kind'));
 const heading=element('div',null,'analysis-requirement-heading'),badge=element('span',analysisText(item.statusText),'analysis-requirement-status');badge.dataset.state=item.status;heading.append(element('h4',item.title),badge);card.append(heading);
 if(item.evidence.length||item.classification!=='bonus')card.append(element('p',item.evidence.length?item.evidence.map(link=>link.source_quote).join('；'):'现有材料还没有直接依据。','analysis-requirement-evidence'));
 const actions=element('div',null,'analysis-d-card-actions'),view=element('button','查看依据','secondary small');view.type='button';view.onclick=()=>showEvidence(item);actions.append(view);
 if(!compact&&!pendingSelected&&item.classification!=='bonus'&&item.status!=='not_met'){const edit=element('button',item.gateType==='minimum_duration'?'确认或更正累计时长':'补充或更正经历','secondary small');edit.type='button';edit.dataset.analysisMutation='';edit.onclick=()=>showEditor(card,item);actions.append(edit);}card.append(actions);return card;
}
function navigateTo(targetId) {
  analysisLayout?.select(['duration-correction','follow-ups'].includes(targetId)?'questions':'decision');
  if (targetId === "duration-correction") { openFollowUpEditor(model.navigation.durationCorrectionId); return; }
  if (targetId === "supplement") {
    const card = [...$("#evidence-list").querySelectorAll(".evidence-card")]
      .find((item) => item.dataset.requirementId === model.navigation.supplementIds[0]);
    if (!card) return;
    $("#evidence > details").open = true;
    showEditor(card, model.details.find((item) => item.id === card.dataset.requirementId));
    card.scrollIntoView({ block: "center" }); return;
  }
  const target = document.getElementById(targetId);
  if (!target || target.hidden) return;
  let focus = target;
  if (targetId === "follow-ups") focus = [...target.querySelectorAll(".question-card")]
    .find((item) => item.dataset.followUpId === model.navigation.pendingFollowUpId) ?? target;
  if (targetId === "blocking-gates" || targetId === "core-gaps") {
    const cards = [...target.querySelectorAll(".evidence-card")];
    if (cards.length === 1) focus = cards[0];
  } else if (targetId === "key-reasons") target.querySelector("details")?.setAttribute("open", "");
  else target.querySelector("details")?.setAttribute("open", "");
  focus.scrollIntoView({ behavior: "smooth", block: "start" }); focus.focus();
  if (targetId === "follow-ups") focus.querySelector("input, select, textarea")?.focus({ preventScroll: true });
}
function openFollowUpEditor(id) {
  if (busy || model.pendingEvidence.length || !model.handledFollowUps.some((item) => item.id === id)) return;
  editingFollowUpId = id; renderWorkspace();
  const card = [...$("#follow-up-list").querySelectorAll(".handled-question")]
    .find((item) => item.dataset.followUpId === id);
  card?.scrollIntoView({ behavior: "smooth", block: "start" });
  card?.querySelector("h4")?.focus();
}
let archiveLookup;
function loadReportArchive(report,scope,resumeText){
 if(archiveLookup?.report===report&&archiveLookup.scope===scope&&archiveLookup.withResume===!!resumeText)return archiveLookup.pending;
 const key=localStorage.getItem('career-profile-local-key')??'';
 const pending=fetch('/api/profile/analysis-history/organization-answers',{method:'POST',headers:{'content-type':'application/json','x-profile-key':key},body:JSON.stringify({id:report,scope,resumeText})})
   .then(async response=>{if(!response.ok)throw Error('暂时无法读取历史材料。');return (await response.json()).answers;});
 archiveLookup={report,scope,withResume:!!resumeText,pending};
 pending.catch(()=>{if(archiveLookup?.pending===pending)archiveLookup=null;});
 return pending;
}
function renderAnswerArchive(list){
 const report=currentResultId,scope=historyScope();
 if(!globalThis.desktopAPI||!report||!session.userEvidence.some(isReusableDirectAnswer))return;
 const marker=document.createComment('report answer actions');list.append(marker);
 const display=async()=>{
  const tickets=await loadReportArchive(report,scope,session.resumeText);
  if(!marker.isConnected||report!==currentResultId)return;
  let extra;
  for(const ticket of tickets){
   const o=ticket.origin,answer=session.userEvidence.find(e=>e.id===o.evidenceId);
   if(!answer||answer.raw_text!==o.originalAnswer)continue;
   let actions=answer.follow_up_id?list.querySelector('[data-follow-up-id="'+CSS.escape(answer.follow_up_id)+'"] .analysis-question-actions'):null;
   if(!actions){
    if(!extra){extra=element('section',null,'question-card analysis-archive');extra.append(element('h3','整理这段经历'));list.append(extra);}
    const row=element('section',null,'analysis-organize-source');row.append(element('blockquote',o.originalAnswer));extra.append(row);actions=row;
   }
   const entry=archiveAnswerAction(actions,o.originalAnswer,{workspaceId:null,evidenceId:o.evidenceId,historyId:report,report:ticket},()=>{
    archiveLookup=null;if(report===currentResultId){renderWorkspace();showResultToast('已加入「我的经历」，后续分析可引用。');}
   });
   entry.dataset.analysisMutation='';
  }
 };
 void display().catch(()=>{if(marker.isConnected){const retry=element('button','重新读取','secondary small');retry.type='button';retry.onclick=()=>renderWorkspace();list.append(retry);}});
}
function renderWorkspace() {
  if (!model) return;
  const copyContext = analysisContext(model,!isAnalysisStale());
  form.hidden = true; $("#input-header").hidden = true; workspace.hidden = false;
  $("#evidence > details").open = false;
  $("#suggestions > details").open = false;
  document.title = "当前判断";
  $("#advice").textContent = analysisText(model.presentationHeader, copyContext);
  const adviceDetail = $("#advice-detail"); adviceDetail.hidden = true; adviceDetail.textContent = "";
  $("#eligibility").textContent = analysisText(model.eligibilityText, copyContext);
  $("#core-fit").textContent = analysisText(model.coreFitText, copyContext);
  $("#sufficiency").closest(".sufficiency").hidden = true;
  const lifecycle = $("#follow-up-lifecycle");
  lifecycle.hidden = model.presentationState !== "NEED_INFO_EXHAUSTED";
  lifecycle.textContent = analysisText(model.lifecycleMessage) ?? "";
  $("#verify-later").hidden = !model.verifyLater.length;
  $("#verify-later-list").replaceChildren(...model.verifyLater.map((item) => {
    const row = element("li");
    row.append(element("span", item.requirement || analysisQuestion(item.question)),
      element("span", `已回答：${item.previousAnswer}`));
    const button = element("button", "核实后补充", "secondary"); button.type = "button";
    button.addEventListener("click", () => openFollowUpEditor(item.id));
    row.append(button); return row;
  }));
  $("#key-reasons-heading").textContent = model.presentationState === "NEED_INFO_EXHAUSTED" ?
    "本轮判断依据" : "判断依据";
  const nextQuestion=model.followUps.find(question=>question.id===model.navigation.pendingFollowUpId);
  $("#next-action").textContent = model.actions[0].target==="follow-ups"&&nextQuestion?analysisQuestion(nextQuestion.question):analysisText(model.actions[0].text);
  const primary = $("#primary-cta");primary.classList.add("primary"); primary.textContent = analysisText(model.actions[0].cta);
  primary.onclick = () => navigateTo(model.actions[0].target);
  $("#key-reasons").replaceChildren(...model.reasons.map((item) => detailCard(item, true)));
  for (const [target, list, ids] of [["blocking-gates", "blocking-gate-list", model.navigation.blockingGateIds],
    ["core-gaps", "core-gap-list", model.navigation.weakCoreGapIds]]) {
    const group = document.getElementById(target), selected = new Set(ids);
    group.hidden = !ids.length;
    document.getElementById(list).replaceChildren(...model.details.filter((item) => selected.has(item.id))
      .map((item) => detailCard(item)));
  }
  const followUps = $("#follow-up-list"); followUps.replaceChildren();
  $("#follow-up-heading").textContent = model.followUps.length ?
    "需要你确认的问题" : model.handledFollowUps.length?"已回答的事项":"当前无需补充";
  for (const question of [...model.followUps, ...model.handledFollowUps]) {
    let questionDrawer;
  const correction = model.handledFollowUps.includes(question);
    const card = element("article", null, "question-card"), questionForm = element("form");
    card.dataset.requirementIds = question.requirement_ids.join(" ");
    card.dataset.followUpId = question.id;
    if (correction) card.classList.add("handled-question");
    const context = question.requirement_ids.map((id) => model.details.find((item) => item.id === id)?.title)
      .filter(Boolean).join("；");
    const questionText=analysisQuestion(question.question);
    if(questionText)card.append(element('h4',questionText));
    if(context)card.append(element('p','岗位要求：'+context));
    card.append(element('p',correction?(question.answerState==='applied'?'已用于判断':'已跳过'):
      question.answerState==='pending'?'已提交，等待更新':'待回答','hint'));
    if(correction&&(question.previousRawText||question.previousAnswer))card.append(element('p','上次回答：'+(question.previousRawText||question.previousAnswer),'question-answer'));
    if(questionText)questionForm.append(element('h4',questionText));
    let answer;
    if (question.kind === "minimum_duration") {
      for (const [value, text] of [["yes", "是"], ["no", "否"], ["unknown", "不确定"]]) {
        const label = element("label", text, "radio-option"), radio = element("input");
        Object.assign(radio, { type: "radio", name: question.id, value, required: true,
          checked: correction && question.previousChoice === value });
        label.prepend(radio); questionForm.append(label);
      }
      installRadioIndicator(questionForm);
    } else {
      for (const [value, text] of [["facts", "我有相关经历"],
        ["none", "我没有相关经历"], ["unknown", "暂时没有更多信息"]]) {
        const label = element("label", text, "radio-option"), radio = element("input");
        Object.assign(radio, { type: "radio", name: question.id, value, required: true,
          checked: correction && question.previousChoice === value });
        label.prepend(radio); questionForm.append(label);
      }
      const detail = element("div", null, "follow-up-detail");
      const label = element("label", "补充内容");
      answer = element("textarea"); answer.rows = 3; answer.required = false;
      if (correction) answer.value = question.previousRawText;
      answer.id = `follow-up-answer-${question.id}`;
      label.htmlFor = answer.id;
      answer.placeholder = "写下当时的情况、你做了什么和结果";
      detail.hidden = !correction || question.previousChoice !== "facts";
      answer.required = !detail.hidden;
      detail.append(label, answer); questionForm.append(detail);
      questionForm.addEventListener("change", () => {
        detail.hidden = questionForm.querySelector("input:checked")?.value !== "facts";
        answer.required = !detail.hidden;
        if (!detail.hidden) answer.focus();
      });
    }
    const submit = element("button", correction ? "提交修改" : "提交回答"); submit.type = "submit";
    const skip = element("button", correction ? "取消修改" : "暂时跳过", "secondary"); skip.type = "button";
    questionForm.append(submit, skip);
    questionForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const choice = questionForm.querySelector("input:checked")?.value;
      if (!choice) return;
      if (question.kind === "ordinary" && choice === "unknown") {
        await update(correction ? { target_requirement_ids: question.requirement_ids,
          follow_up_id: question.id, replaces_id: question.previousEvidenceId, choice: "unknown" } :
          { follow_up_id: question.id }, correction ? "/api/update" : "/api/skip-follow-up", questionDrawer);
        return;
      }
      if (question.kind === "ordinary" && choice === "facts" && !answer.value.trim()) {
        answer.focus(); return;
      }
      await update({ target_requirement_ids: question.requirement_ids, follow_up_id: question.id,
        ...(correction ? { replaces_id: question.previousEvidenceId } : {}),
        ...(question.kind === "minimum_duration" ? { choice } :
          { raw_text: choice === "none" ? "我明确完全没有相关经历" : answer.value }) }, "/api/update", questionDrawer);
    });
    skip.addEventListener("click", () => {
      if (correction) {void questionDrawer?.destroy(); editingFollowUpId = null; renderWorkspace(); }
      else {void update({ follow_up_id: question.id }, "/api/skip-follow-up", questionDrawer);}
    });
    const open=element('button',correction?'修改回答':'回答这个问题','secondary');open.type='button';open.dataset.analysisMutation='';
    const openQuestion=()=>{questionDrawer=createDrawer(question.kind==='minimum_duration'?'确认累计时长':'补充真实经历',()=>{if(editingFollowUpId===question.id)editingFollowUpId=null;void questionDrawer.destroy();},null,{centered:true,saveOnClose:false,unsavedCopyId:'P144',canClose:()=>!busy,restoreFocus:()=>document.querySelector('[data-follow-up-id="'+CSS.escape(question.id)+'"] button')??document.getElementById('analysis-tab-questions')});questionForm.id='analysis-question-'+crypto.randomUUID();submit.setAttribute('form',questionForm.id);submit.classList.add('primary');questionDrawer.dialog.classList.add('analysis-editor-dialog','analysis-answer-dialog');questionDrawer.open(questionForm);if(correction){skip.remove();const cancel=questionDrawer.footer.querySelector('button.secondary');cancel.textContent='取消';questionDrawer.footer.replaceChildren(cancel,submit);}else questionDrawer.footer.replaceChildren(skip,submit);trackEditor(questionDrawer);};
    const actions=element('div',null,'analysis-question-actions');open.onclick=openQuestion;actions.append(open);card.append(actions);followUps.append(card);
    if(correction&&editingFollowUpId===question.id&&![...editors].some(d=>d.dialog.open))queueMicrotask(openQuestion);
  }
  renderAnswerArchive(followUps);
  if (!model.followUps.length&&!model.handledFollowUps.length) followUps.append(element("p", model.followUpLifecycle === "FOLLOW_UP_EXHAUSTED" ?
    "目前没有待回答的问题。有新经历时可以补充。" : "目前没有待回答的问题。"));
  const actions = $("#next-action-list"); actions.replaceChildren();
  for (const action of model.actions.slice(1)) actions.append(element("li", analysisText(action.text)));
  const suggestions = $("#suggestion-list"); suggestions.replaceChildren();
  for (const item of model.suggestions) {
    const card = element("article", null, "evidence-card"); card.append(element("h4", item.requirement));
    line(card, "JD 原文", item.jdQuote); line(card, item.archiveTitle!==undefined?"我的经历"+(item.archiveTitle?"（"+item.archiveTitle+"）":""):item.source_id==="input-material"?"本次材料":item.source==="resume"?"已有简历事实":"补充原文", item.candidateQuote);
    line(card, "呈现建议", item.suggestion); line(card, "原因", item.reason); suggestions.append(card);
  }
  if (!model.suggestions.length) suggestions.append(element("p", "暂时没有简历建议。"));
  const pendingSelected = new Set(model.followUps.flatMap((item) => item.requirement_ids));
  $("#evidence-list").replaceChildren(...requirementsInDisplayOrder(model.details).map((item) => detailCard(item, false,
    pendingSelected.has(item.id))));
  workspaceStatus.replaceChildren();
  if (model.pendingEvidence.length) {
    workspaceStatus.append(document.createTextNode("补充内容已保留，当前仍显示上次判断。 "));
    const retry = element("button", "重试应用", "primary"); retry.type = "button";
    retry.addEventListener("click", () => update({ retry_pending: true })); workspaceStatus.append(retry);
  } else if (model.updateError) workspaceStatus.textContent = model.updateError;
  analysisLayout?.sync();
}
function renderInput() {
  checkArchiveAvailability();
  $("#analyze").disabled = !materialsReady() || busy;
  $("#confirm-pdf").disabled = !pdfPreview.value.trim();
  if (!busy) status.textContent = analysisText(session.error) ?? "";
  else status.textContent = "";
  analysisLayout?.sync();
}
function offerHistoryRetry(result,turn){
  unsavedResult=result;
  const savedInputs=inputs();
  const values=drawer=>JSON.stringify([...drawer.body.querySelectorAll('input,select,textarea')].map(e=>[e.value,e.checked]));
  const activeEditors=[...editors].filter(d=>d.dialog.open).map(d=>[d,values(d)]);
  const toast=showResultToast('分析已完成，但历史记录保存失败。',{error:true,persistent:true,retryLabel:'重试保存',retry:async()=>{
    if(unsavedResult!==result){toast?.dismiss();return;}
    const response=await fetch('/api/profile/analysis-history/retry',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(result.retry)});
    if(!response.ok)throw Error('analysis_history_save_failed');
    toast?.dismiss();
    if(unsavedResult!==result)return;
    unsavedResult=null;archivedInputs=savedInputs;rememberContinuedRound(result.retry.row.id);
    if(analysisRequest===turn){
      session=result.session;model=result.workspace;resultInputs=analyzedInputs();
      renderWorkspace();analysisLayout?.select('decision');renderInput();
      for(const [drawer,previous] of activeEditors)if(drawer.dialog.open&&values(drawer)===previous)void drawer.destroy();
    }
    showResultToast('分析历史已保存。');
  }});
}
async function post(path, data, onDispatch) {
  const turn=analysisRequest, reports=path==='/api/analyze'||path==='/api/update';
  const signal = requestController?.signal;
  const jobStart=!!opportunityId&&path==='/api/analyze';
  const authorizedModel=await requireDesktopAI(path, { method: 'POST', signal },{jobAnalysis:!!opportunityId&&['/api/analyze','/api/update'].includes(path)});
  signal?.throwIfAborted();
  if(globalThis.desktopAPI&&['/api/analyze','/api/update'].includes(path)){
    data={...data,...(authorizedModel?{analysisModel:authorizedModel}:{}),history:{id:crypto.randomUUID(),scope:historyScope(),...((historyId||path==='/api/update'&&currentResultId)?{parentId:historyId||currentResultId}:{}),title:jobTitle()?.value.trim()??'',company:originalJob.company,reference:JSON.parse(resume.dataset.reference??'null')}};
  }
  const pending = fetch(path, { method: "POST", headers: { "content-type": "application/json", ...(reports?{accept:"application/x-ndjson"}:{}) },
    body: JSON.stringify(data), signal });
  onDispatch?.();
  if(jobStart)showResultToast('已开始分析',{status:'info',renew:true});
  const raw=await pending;
  signal?.throwIfAborted();
  const response=reports?await readAnalysisResponse(raw,stage=>{
    if(turn!==analysisRequest||signal?.aborted)return;
    dispatchedAnalysis=turn;analysisPhase=stage;analysisLayout?.sync();document.dispatchEvent(new Event('analysis-request-state'));
  }):raw;
  signal?.throwIfAborted();
  if (response.status === 401) {
    showBetaGate("测试访问已失效，请重新输入访问码。当前页面材料仍保留。");
    throw new Error("beta_access_required");
  }
  if (response.status === 429) throw new Error("beta_rate_limit");
  return { ok: response.ok, body: await response.json() };
}
async function update(payload, path = "/api/update", drawer = null) {
  if (isAnalysisStale()) {
    showResultToast("材料已变化，请重新分析。",{status:"warning"});return false;
  }
  if (busy) return false;
  const targets = path === "/api/update" ? payload.target_requirement_ids ?? session.pendingEvidence[0]?.related_requirement_ids ?? [] : [];
  const usesModel=path==='/api/update'&&targets.some(id=>model.details.find(item=>item.id===id)?.gateType!=='minimum_duration');
  const beforeConsent=analysisRequest;
  if(usesModel&&!payload.follow_up_id&&!session.pendingEvidence?.some(item=>item.follow_up_id)){
    if(drawer?.awaitingDecision)return false;
    if(drawer)drawer.awaitingDecision=true;
    try{if(!await confirmAction('补充信息将发送给当前 AI，可能产生费用。',{copyId:'P033',danger:false}))return false;}
    finally{if(drawer)drawer.awaitingDecision=false;}
  }
  if(busy||isAnalysisStale()||analysisRequest!==beforeConsent){showResultToast("材料已改，这次补充尚未发送。",{status:"warning"});return false;}
  const correctingFollowUp = path === "/api/update" && payload.follow_up_id === editingFollowUpId;
  const previousDetails = new Map((model?.details ?? []).map((item) => [item.id, item]));
  let submitted=session;
  if (path === "/api/update" && !payload.retry_pending) {
    try {
      const ownPending = drawer?.pendingId && session.pendingEvidence[0]?.id === drawer.pendingId;
      submitted = queueUserEvidence(ownPending ? {...session, pendingEvidence: []} : session, { targetRequirementIds: payload.target_requirement_ids,
        rawText: payload.raw_text ?? "", choice: payload.choice ?? null,
        replacesId: payload.replaces_id ?? null, followUpId: payload.follow_up_id ?? null });
      payload = { retry_pending: true };
    } catch { showResultToast("请检查补充内容后重试。",{error:true,persistent:true}); return false; }
  }
  const request = ++analysisRequest;
  requestController=new AbortController();
  const previousAdvice = model?.advice;
  busy = true;
  document.dispatchEvent(new Event('analysis-request-state'));
  analysisLayout?.sync();
  const signal=requestController.signal;
  const locked=[...workspace.querySelectorAll('button:not(:disabled)')];
  for(const button of locked)button.disabled=true;
  const unlock=()=>{for(const button of locked.splice(0))button.disabled=false;};
  signal.addEventListener('abort',unlock,{once:true});
  try {
    const result = await post(path, { session:submitted, ...payload },()=>{
      session=submitted;
      if(drawer){drawer.dispatched=true;drawer.pendingId=submitted.pendingEvidence[0]?.id;document.dispatchEvent(new Event('analysis-request-state'));}
    });
    if (request !== analysisRequest) return false;
    if(result.body.error==='analysis_history_save_failed'){
      offerHistoryRetry(result.body,request);return false;
    }
    if (result.body.session) session = result.body.session;
    if (result.body.workspace) model = result.body.workspace;
    if(!result.ok&&session.pendingEvidence.length)model={...model,pendingEvidence:session.pendingEvidence.map(item=>({id:item.id,rawText:item.raw_text,relatedRequirementIds:item.related_requirement_ids}))};
    if (result.ok && correctingFollowUp) editingFollowUpId = null;
    if(result.ok && drawer)void drawer.destroy();
    if(result.ok&&result.body.historySaved){archivedInputs=inputs();unsavedResult=null;rememberContinuedRound(result.body.historyId);}
    renderWorkspace();
    if (result.ok) {
      if(dispatchedAnalysis===request)analysisLayout?.progress.complete();
      const changes = targets.flatMap((id) => {
        const before = previousDetails.get(id), after = model.details.find((item) => item.id === id);
        return before && after && before.status !== after.status ?
          [`${targets.length === 1 ? "这项要求" : after.title.slice(0, 24)}已从「${before.statusText}」更新为「${after.statusText}」`] : [];
      });
      const localChange = changes.length ? `${changes.join("；")}。` : "";
      showResultToast(path==='/api/skip-follow-up'?'已跳过，仍待确认。':(correctingFollowUp?'回答已更新。':'补充信息已应用。')+localChange+(previousAdvice!==model.advice?'当前建议：'+analysisText(model.presentationHeader, analysisContext(model))+'。':''));
    }
    if (!result.ok && (drawer || !model?.pendingEvidence.length)) showResultToast("判断尚未更新，请重试。",{error:true,persistent:!drawer});
    return result.ok;
  } catch (error) {
    if(request!==analysisRequest||error.message==='本次 AI 操作已取消，输入仍保留。')return false;
    if (session.pendingEvidence.length) model.pendingEvidence = session.pendingEvidence.map((item) => ({
      id: item.id, rawText: item.raw_text, relatedRequirementIds: item.related_requirement_ids }));
    if (error.message !== "beta_access_required") {
      renderWorkspace();
      if (error.message === "beta_rate_limit") workspaceStatus.prepend(document.createTextNode(
        "本时段调用已达上限，新信息尚未用于判断。 "));
      else if (drawer || !session.pendingEvidence.length) showResultToast("判断尚未更新，请重试。",{error:true,persistent:!drawer});
    }
    return false;
  } finally {
    signal.removeEventListener('abort',unlock);
    unlock();
    if (request === analysisRequest) {
      busy = false;
      if(drawer)drawer.dispatched=false;
      analysisLayout?.sync();document.dispatchEvent(new Event('analysis-request-state'));document.dispatchEvent(new Event('analysis-update-settled'));
    }
  }
}
resume.addEventListener("input", () => {
  delete resume.dataset.reference;
  pdfSessionBefore=null;
  olderAnalysisStale = false;
  pdfRequest++; analysisRequest++; busy = false; pdfReview.hidden = true; editingFollowUpId = null;
  session = { ...invalidateStageBOnResumeEdit(session, resume.value), pdfDraftText: "", pdfAwaitingConfirmation: false,
    phase: "input", error: null }; renderInput();
});
jd.addEventListener("input", () => { analysisRequest++; busy = false; editingFollowUpId = null;
  session = invalidateStageAOnJdEdit(session, [document.getElementById('analysis-job-title')?.value.trim()?'岗位名称：'+document.getElementById('analysis-job-title').value.trim():'',jd.value].filter(Boolean).join('\n\n')); renderInput(); });
pdfPreview.addEventListener("input", () => { session = { ...session, pdfDraftText: pdfPreview.value }; renderInput(); });
pdfInput.addEventListener("change", async () => {
  const file = pdfInput.files?.[0]; if (!file) return;
  pdfSessionBefore??=session;
  const current = ++pdfRequest;
  session = { ...invalidateStageBOnResumeEdit(session, ""), pdfDraftText: "", pdfAwaitingConfirmation: true,
    phase: "input", error: null };
  pdfReview.hidden = true; renderInput(); status.textContent = "正在提取 PDF 文字…";
  try {
    const pdfjs = await import("/pdfjs/pdf.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.mjs";
    const text = await extractPdfText(await file.arrayBuffer(), pdfjs);
    if (current !== pdfRequest) return;
    session = beginPdfReview(session, text);
    pdfPreview.value = text; pdfReview.hidden = false; renderInput(); pdfPreview.focus();
  } catch {
    if (current !== pdfRequest) return;
    discardPdf();
    session = { ...session, pdfDraftText: "", pdfAwaitingConfirmation: false,
      error: "未能读取 PDF 文字，请粘贴材料。" };
    pdfInput.value = ""; renderInput(); resume.focus();
  }
});
$("#confirm-pdf").addEventListener("click", async () => {
  if(resume.value.trim()&&!await confirmAction('替换当前材料？',{copyId:'P010',copyValues:{context:[['来源','已核对的 PDF 文本']]},danger:false,parent:pdfReview.closest('dialog')??document.body}))return;
  try {
    session = confirmPdfReview(session, pdfPreview.value);
    delete resume.dataset.reference;
    resume.value = session.resumeText; pdfReview.hidden = true; pdfInput.value = "";
    pdfSessionBefore=null;pdfPreview.value="";
    renderInput(); status.textContent = "已采用材料文本。";
  } catch (error) { session = { ...session, error: error.message }; renderInput(); }
});
form.addEventListener("submit", async (event) => {
  event.preventDefault(); if (busy||historyId&&!resumedScope||!materialsReady()) return;
  const refreshArchiveOnly = olderAnalysisStale && materialOptions().allowArchive && !session.resumeText.trim()
    && session.committedAnalysis?.materialKind === 'archive';
  if (olderAnalysisStale && !refreshArchiveOnly) {
    session = { ...session, error: "档案事实已变化，请核对材料后重新分析。" };
    renderInput(); return;
  }
  try { session = prepareAnalysis(session, materialOptions()); }
  catch (error) { session = { ...session, error: error.message }; renderInput(); return; }
  const request = ++analysisRequest; busy = true; renderInput();
  requestController=new AbortController();
  try {
    let result;
    try {
      result = await post("/api/analyze", { session, resume_text: session.resumeText, material_kind:resume.dataset.reference ? 'resume' : 'material', jd_text: session.jdText }, () => {
        dispatchedAnalysis = request;analysisPhase='preparing';
        renderInput();
        if (opportunityId && document.activeElement === document.body) document.querySelector('#analysis-actions button:not([hidden]):not(:disabled)')?.focus({preventScroll:true});
      });
      if (request !== analysisRequest) return;
      if(result.body.error==='analysis_history_save_failed'){offerHistoryRetry(result.body,request);return;}
      if (!result.ok) {
        if(result.body.error==='analysis_materials_required' && archiveAvailability)archiveAvailability.available=false;
        throw new Error(result.body.error??"analysis_unavailable");
      }
    } catch (error) {
      if (request !== analysisRequest) return;
      if (error.message !== "beta_access_required") {
        session = { ...session, phase: "input", error: ({
          analysis_materials_required:'请粘贴经历、引用简历，或在「我的经历」中添加与岗位相关的事实。',
          ai_model_required:'请先在 AI 配置中选择分析模型。',
          ai_strength_required:'请先在 AI 配置中设置模型推理强度。',
          '请先配置 AI；当前输入仍保留。':'请先配置 AI；当前输入仍保留。',
          '本次 AI 操作已取消，输入仍保留。':'本次 AI 操作已取消，输入仍保留。'
        })[error.message] ?? (error.message === "beta_rate_limit" ?
          "本时段调用已达上限，输入已保留。请稍后重试。" :
          "分析未完成，输入已保留。可以重试。") };
        analysisLayout?.select('materials');
      }
      return;
    }
    if(result.body.historySaved){archivedInputs=inputs();unsavedResult=null;historyMaterials?.remove();rememberContinuedRound(result.body.historyId);}
    if(refreshArchiveOnly)olderAnalysisStale=false;
    session = result.body.session; model = result.body.workspace;resultInputs=analyzedInputs();
    try { renderWorkspace();analysisLayout?.select('decision'); $("#advice").focus();analysisLayout?.progress.complete(); }
    catch {
      session = { ...session, phase: "input", error: "分析已完成，但结果页无法显示。请联系测试负责人并重启本地服务。" };
      model = null; analysisLayout?.select('materials');
    }
  } finally { if(request===analysisRequest){busy = false; renderInput();} }
});
$("#back-to-input").addEventListener("click", () => {
  analysisLayout?.select('materials');
  workspace.hidden = true; form.hidden = false; $("#input-header").hidden = false;
  document.title = "分析材料"; resume.focus();
});
$("#clear").addEventListener("click", () => {
  if(busy)return;
  requestController?.abort();pdfSessionBefore=null;analysisLayout?.select('materials');
  olderAnalysisStale = false;unsavedResult=null;archivedInputs={resume:'',jd:'',title:''};standaloneGroup=crypto.randomUUID();
  historyMaterials?.remove();delete resume.dataset.reference;currentResultId=null;currentResumeReference=null;if(resumedScope?.startsWith('s:'))resumedScope=null;
  pdfRequest++; analysisRequest++; session = clearSession(); model = null; busy = false;
  editingFollowUpId = null;
  resume.value = ""; jd.value = "";if(document.getElementById('analysis-job-title'))document.getElementById('analysis-job-title').value=''; pdfInput.value = ""; pdfPreview.value = "";
  pdfReview.hidden = true; workspace.hidden = true; form.hidden = false; $("#input-header").hidden = false;
  document.title = "分析材料"; renderInput(); resume.focus();
});
betaForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const codeInput = $("#beta-access-code"), accessCode = codeInput.value;
  codeInput.value = "";
  if (!accessCode) { $("#beta-access-status").textContent = "请输入测试访问码。"; return; }
  $("#beta-access-submit").disabled = true;
  $("#beta-access-status").textContent = "正在验证访问码…";
  try {
    const response = await fetch("/api/beta-access", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ access_code: accessCode }) });
    if (!response.ok) throw new Error("invalid_access_code");
    showCurrentPage();
  } catch { $("#beta-access-status").textContent = "访问码无效或暂时无法验证，请重试。"; }
  finally { $("#beta-access-submit").disabled = false; }
});
fetch("/api/beta-status").then((response) => {
  if (!response.ok){showBetaGate();return;}
  showCurrentPage();
  if(document.documentElement.hasAttribute('data-roadmap-practice')){
    return fetch('/api/profile/roadmap-example').then(r=>r.json()).then(example=>{
      if(!example.session)return;
      enterHistoricalResult(example);
      analysisLayout.select('materials');
    }).catch(()=>showResultToast('分析示例暂时无法读取。',{error:true}));
  }
}).catch(() => showBetaGate("暂时无法验证访问状态，请稍后重试。")).finally(()=>settlePageRead(['/analysis']));
renderInput();

if(!opportunityId)confirmationGuard(document.getElementById('analysis-form'),'submit','本次材料、岗位描述、补充回答及已授权的相关经历会发给当前 AI，可能计费。材料不会写入「我的经历」。',{when:materialsReady,copyId:globalThis.desktopAPI?undefined:'P019',title:'开始分析？',cancelLabel:'返回',confirmLabel:'开始分析',danger:false});

confirmationGuard(document.getElementById('clear'),'click','清除本次输入和判断？',{copyId:'P076',when:()=>!!(resume.value||jd.value||document.getElementById('analysis-job-title')?.value||model||pdfPreview.value)});
analysisLayout=installAnalysisLayout({onContinueReport:continueFromAnalysis,jobScoped:!!opportunityId,historyScope:globalThis.desktopAPI?(opportunityId?'o:'+opportunityId:historyId?entryScope:'tool'):null,getState:()=>({session,model,busy,historyBlocked,analysisPhase:busy&&analysisRequest===dispatchedAnalysis?analysisPhase:null,error:session.error,archiveOnly:materialOptions().allowArchive&&!resume.value.trim()&&!session.pdfAwaitingConfirmation,canAnalyze:materialsReady(),stale:isAnalysisStale()}),stop:stopAnalysis,discardPdf});
analysisLayout.sync();
if(opportunityId){
 const back=element('a','返回岗位详情','ui-action-link secondary');back.dataset.pageAction='';back.href='/opportunities#opportunity='+encodeURIComponent(opportunityId);
 document.querySelector('.analysis-d-head').append(back);
}
