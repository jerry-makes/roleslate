import {analysisText, analysisQuestion} from './analysis-display-copy.mjs';
import {requirementsInDisplayOrder} from './job-presentation.mjs';
import {watchActionFeedback} from './action-feedback.mjs';
import {isReusableAnalysisAnswer} from './analysis-organization-origin.mjs';
import {openExperienceOrganizer} from './experience-organizer.mjs';
import {educationConfirmation,studyModeText,experienceFields} from './profile-fields.mjs';
import {confirmAction,dialogTitleHelp} from './ui-surfaces.mjs';
const add=(parent,tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;parent.append(n);return n;};
const button=(parent,text,run,cls='secondary small')=>{const b=add(parent,'button',text,cls);b.type='button';b.onclick=run;return b;};
const field=(form,title,tag='input')=>{const label=add(form,'label',title),input=add(label,tag);input.setAttribute('aria-label',title);return input;};
const options=(select,rows)=>{select.append(new Option('请选择',''));for(const [value,label]of rows)select.append(new Option(label,value));};

export function analysisEvidenceText(link){
 const label=link.archiveTitle!==undefined?'我的经历'+(link.archiveTitle?'（'+link.archiveTitle+'）':''):link.source_id==='input-material'?'本次材料':link.source==='resume'?'简历原文':'补充原文';
 return label+'：'+link.source_quote;
}
export function archiveAnswerAction(parent,answer,origin,onSaved){
 const entry=button(parent,'添加到我的经历中',()=>openExperienceOrganizer({sourceText:answer,origin:{label:'岗位分析补充',...origin},onSaved}),'secondary small');
 dialogTitleHelp(entry,'将这段经历添加到我的经历中，可以供后续岗位分析时使用。',{label:'添加经历说明'});
 return entry;
}

// Adapt the original workspace analysis operations to the V3 result surface.
// No model request occurs while opening or browsing this view.
export function analysisFeedback(parent,{model,profile,stale,submit,isCurrent,fromHistory=()=>false,fixedSources=false,analysisContext=null,questionsHost=null,feedbackHost=null}){
 const pending=!!model.pendingEvidence?.length,forms=new Map();
 const status=add(feedbackHost??parent,'p','','status');status.role='status';watchActionFeedback(status);
 async function commit(form,path,input,{ai=false,education=null}={}){
  if(form.dataset.busy==='true'||!isCurrent())return;
  if(form.dataset.confirming)return;
  form.dataset.confirming='true';
  try{if(ai&&path!=='/api/profile/answer'&&!await confirmAction('将把补充内容发送给当前 AI 服务，可能产生费用。',{copyId:"P033",title:'更新岗位分析？',confirmLabel:'确认更新',parent:parent.closest('dialog')}))return;}finally{delete form.dataset.confirming;}
  if(!isCurrent())return;form.dataset.busy='true';const controls=[...form.querySelectorAll('button,input,select,textarea')],disabled=controls.map(n=>n.disabled);controls.forEach(n=>n.disabled=true);status.textContent='正在保存…';
  const action=form.querySelector('button[type="submit"]')??controls.find(n=>n.tagName==='BUTTON'),label=action?.textContent;
  if(action)action.textContent=path==='/api/profile/skip'?'提交中…':'正在更新…';
  try{
   if(form.pendingSubmission && form.pendingSubmission!==JSON.stringify(input))throw Error('pending_answer_changed');
   await submit(path, form.pendingSubmission?{...input,retry_pending:true}:input,education);return true;
  }
  catch(error){if(isCurrent()){
   if(error.message==='本次 AI 操作已取消，输入仍保留。'){status.textContent='';return false;}
   if(error.message==='update_unavailable'&&error.body?.workspace?.pendingEvidence?.length)form.pendingSubmission=JSON.stringify(input);
   status.textContent=error.message==='pending_answer_changed'?'上次回答尚未应用，请用原回答重试。':error.message==='update_unavailable'?'判断尚未更新，请重试。':error.message==='resume_save_failed'?'回答已保留但未完成应用，请重新打开分析后重试应用。':error.message==='profile_revision_conflict'?'经历已更新，请重新打开分析后核对再保存。':error.message==='analysis_education_not_saved'?'岗位判断已更新，学习形式尚未保存到经历。请到我的经历补充。':'操作未完成，输入仍保留。'+error.message;status.role='alert';}return false;}
  finally{if(form.isConnected){delete form.dataset.busy;if(action)action.textContent=label;controls.forEach((n,i)=>n.disabled=disabled[i]);}}
 }
 function answerForm(host,item,{proactive=false,requirement=null,questionHeading=null}={}){
  const form=add(host,'form',undefined,'analysis-answer-form');form.dataset[proactive?'requirementId':'followUpId']=item.id;
  const education=fixedSources||item.kind==='minimum_duration'?[]:educationConfirmation(profile,requirement??item),educationSelect=field(form,'对应教育经历','select');
  educationSelect.closest('label').hidden=!education.length;for(const row of education)educationSelect.append(new Option(row.known,row.id));
  const question=education.length?'这段本科教育是否为全日制？':proactive?item.supplementQuestion:item.question;
  if(questionHeading)form.setAttribute('aria-labelledby',questionHeading.id);
  else if(question||proactive)add(form,'h4',analysisQuestion(question)||'补充与这条要求有关的真实经历');
  const select=field(form,'回答方式','select');select.required=true;
  options(select,education.length?[['yes','是，全日制'],['no','否'],['unknown','暂不确定']]:item.kind==='minimum_duration'?[['yes','是'],['no','否'],['unknown','不确定']]:[['facts','补充相关事实'],['none',proactive?'没有这部分经历':'没有相关经历'],['unknown','暂不确定']]);
  const text=field(form,'补充事实','textarea');text.rows=3;text.placeholder='写下你做过的事';text.closest('label').hidden=true;
  select.onchange=()=>{text.closest('label').hidden=select.value!=='facts';text.required=select.value==='facts';};
  const restoreAnswer=()=>{
   if(!fromHistory()||form.dataset.historyEdited!==undefined||!item.previousChoice||
       ![...select.options].some(option=>option.value===item.previousChoice))return;
   select.value=item.previousChoice;text.value=item.previousRawText??'';select.onchange();
  };
  restoreAnswer();
  if(item.previousChoice)form.closest('details')?.addEventListener('toggle',restoreAnswer);
  const actions=add(form,'div',undefined,'actions');const save=button(actions,'提交回答',null,'primary small');save.type='submit';
  if(!proactive)button(actions,'稍后再说',()=>commit(form,'/api/profile/skip',{follow_up_id:item.id}));
  form.saveChanges=async()=>{if(!form.reportValidity())return false;const informative=education.length&&['yes','no'].includes(select.value),negative=proactive&&!education.length&&select.value==='none';
   return commit(form,proactive?'/api/profile/proactive':'/api/profile/answer',{
    [proactive?'requirement_id':'follow_up_id']:item.id,choice:informative||negative?'facts':select.value,evidence_purpose:negative||informative&&select.value==='no'?'negative':'factual',
    raw_text:informative?studyModeText(profile,educationSelect.value,select.value):negative?`对于补充问题「${item.supplementQuestion}」，我明确没有相关经历。`:select.value==='facts'?text.value:''
   },{ai:true,education:informative?{experienceId:educationSelect.value,choice:select.value}:null});};form.onsubmit=event=>{event.preventDefault();void form.saveChanges();};
  return form;
 }
 const list=add(parent,'div',undefined,'analysis-requirements');
 const requirements=model.details??model.reasons??[];
 for(const item of (questionsHost?requirementsInDisplayOrder(requirements):requirements)){
  const section=add(list,'section',undefined,'job-information-block');section.dataset.requirementId=item.id;
  const heading=questionsHost?add(section,'div',undefined,'managed-report-requirement-head'):section;
  add(heading,'h4',item.title);
  if(item.statusText){const badge=add(heading,questionsHost?'span':'p',analysisText(item.statusText));if(questionsHost){badge.className='managed-report-status';badge.dataset.status=item.status??'';}}
  if(questionsHost){const fact=item.evidence?.find(e=>e.source_quote)?.source_quote||analysisText(item.reason)||analysisText(item.presentationExplanation);if(fact)add(section,'p',fact,'managed-report-fact');}
  const tools=questionsHost?add(section,'div',undefined,'managed-report-tools'):section;
  const proof=add(tools,'details');add(proof,'summary','查看依据');if(item.jdQuote)add(proof,'p','岗位原文：'+item.jdQuote);for(const e of item.evidence??[])add(proof,'blockquote',analysisEvidenceText(e));if(item.presentationExplanation)add(proof,'p',analysisText(item.presentationExplanation));
  forms.set(item.id,section);
  if(!stale&&!pending&&['core','gate'].includes(item.classification)&&item.gateType!=='minimum_duration'){
   const disclosure=add(tools,'details',undefined,'analysis-supplement');add(disclosure,'summary','补充相关经历');answerForm(disclosure,item,{proactive:true});
  }
 }
 const questionGroup=questionsHost?add(questionsHost,'section',undefined,'managed-report-card managed-report-questions'):parent;
 if(questionsHost)add(questionGroup,'h3','待核实事项');
 if(!stale&&pending){const notice=add(questionGroup,'section',undefined,'analysis-pending');add(notice,'h4','补充内容尚未用于判断');add(notice,'p','这里仍是上次的判断。');const form=add(notice,'form');button(form,'重试更新',()=>{const item=model.pendingEvidence[0];return commit(form,item.proactive?'/api/profile/proactive':'/api/profile/answer',item.proactive?{retry_pending:true,requirement_id:item.relatedRequirementIds[0],raw_text:item.rawText}:{retry_pending:true});});}
 if(!stale&&!pending)for(const item of [...model.followUps??[],...model.handledFollowUps??[]]){
  const target=questionsHost?questionGroup:(forms.get(item.requirement_ids?.[0])??parent),requirement=model.details?.find(r=>r.id===item.requirement_ids?.[0]);
  if(['applied','skipped'].includes(item.answerState)){
   const article=add(questionGroup,'article',undefined,'managed-handled-question');
   const heading=item.question?add(article,'h4',analysisQuestion(item.question)):null;
   if(heading)heading.id='handled-'+crypto.randomUUID();
   if(item.previousRawText||item.previousAnswer)add(article,'p',item.previousRawText||item.previousAnswer);
   const disclosure=add(article,'details',undefined,'analysis-supplement');
   add(disclosure,'summary','修改之前的回答');answerForm(disclosure,item,{requirement,questionHeading:heading});
  }else answerForm(target,item,{requirement});
 }
 if(questionsHost&&(stale||!pending&&!model.followUps?.length&&!model.handledFollowUps?.length))add(questionGroup,'p',stale?'重新分析后可继续补充。':analysisText(model.lifecycleMessage)||'暂无待核实事项。');
 const reusable=(model.appliedEvidence??[]).filter(a=>isReusableAnalysisAnswer(a,profile));
 if(reusable.length){const section=add(questionsHost??parent,'section',undefined,questionsHost?'managed-report-card analysis-archive':'analysis-archive');add(section,'h3','整理这段经历');
  for(const answer of reusable){const row=add(section,'section',undefined,'analysis-organize-source');add(row,'blockquote',answer.rawText);archiveAnswerAction(row,answer.rawText,{workspaceId:analysisContext?.workspaceId??null,evidenceId:answer.id,...(analysisContext?.historyId?{historyId:analysisContext.historyId}:{})},()=>{
    row.remove();if(!section.querySelector('.analysis-organize-source'))section.remove();
    if(isCurrent())status.textContent='已加入「我的经历」，后续分析可引用。';
   });
  }
 }
}
