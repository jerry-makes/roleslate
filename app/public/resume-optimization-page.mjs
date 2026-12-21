import {pageState} from './session-navigation.mjs';
import {watchActionFeedback} from './action-feedback.mjs';
import {descriptionChanged,projectJobResumeMaterials} from './resume-optimization-choices.mjs';
import {resumeBlocks} from './resume-layout.mjs';
import {bindAIRequest,aiError} from './ai-models-client.mjs';
import {appendElement as node,chooseAction,confirmAction,protectNavigation,dropdownChevron} from './ui-surfaces.mjs';

const button=(p,text,fn,cls='secondary')=>{const b=node(p,'button',text,cls);b.type='button';b.onclick=fn;return b;};
const factConflictMessage='母版和经历里的同一项事实有冲突。请在「我的经历」中确认对应事实后再生成。';
const errorText=e=>({resume_fact_conflict:factConflictMessage,resume_fact_correction_required:'正文仍有已经更正的旧数字。请核对修改后的内容，再保存岗位版。',resume_optimization_partial:'部分要点已保留，请继续分析。',resume_optimization_stale:'简历、资料或岗位已变化，请重新分析。当前内容已保留。',resume_revision_conflict:'原简历已更新，请返回管理重新打开。当前内容已保留。',resume_job_text_required:'这个岗位还没有职位描述，请先在我的岗位补充。',resume_optimization_empty:'这份简历没有可优化的经历描述，请先编辑简历。',resume_optimization_too_large:'简历或岗位内容过长，本次未发送。请精简后再试。',resume_optimization_ambiguous:'这份旧简历的经历标识重复，请先另存后重试。',ai_invalid_response:'未获得有可靠来源的结果，请重试。原简历和当前编辑未变。'}[e.message]??(/^ai_/.test(e.message)?aiError(e):e.message)??'操作未完成，请重试。');

// Keep an edit on its original description ID; native block breaks are individual points.
function writePoints(field,text){
 const lines=text.replaceAll('\r','').split('\n');
 field.replaceChildren(...lines.map(line=>{
  const row=field.ownerDocument.createElement('div');
  row.className='resume-block resume-bullet';
  if(line)row.textContent=line;else row.append(field.ownerDocument.createElement('br'));
  return row;
 }));
 field.classList.remove('ro-bare-point');
}

function bindPoints(field,onEdit){
 const doc=field.ownerDocument;
 const sync=()=>{
  for(const row of field.children)if(row.tagName==='DIV')row.classList.add('resume-block','resume-bullet');
  field.classList.toggle('ro-bare-point',!field.firstElementChild||field.firstChild?.nodeType===3||field.firstChild?.nodeName==='BR');
  const text=field.innerText.replaceAll('\r','');
  onEdit(text.trim()?text:'');
 };
 field.oninput=sync;
 field.onbeforeinput=e=>{
  if(e.inputType==='insertLineBreak'){e.preventDefault();doc.execCommand('insertParagraph');}
  else if(e.inputType.startsWith('format')||e.inputType==='insertOrderedList'||e.inputType==='insertUnorderedList')e.preventDefault();
 };
 field.onpaste=e=>{e.preventDefault();doc.execCommand('insertText',false,e.clipboardData.getData('text/plain'));};
 field.ondrop=e=>{
  const text=e.dataTransfer.getData('text/plain');
  e.preventDefault();if(!text)return;
  const range=doc.caretRangeFromPoint(e.clientX,e.clientY);
  if(!range||!field.contains(range.startContainer))return;
  const selection=doc.getSelection();selection.removeAllRanges();selection.addRange(range);
  doc.execCommand('insertText',false,text);
 };
 field.onblur=()=>{
  if([...field.childNodes].some(n=>n.nodeName!=='DIV'))writePoints(field,field.innerText);
 };
}

// Compare the rendered descriptions without adding markup to the editable text.
const wordSegments=new Intl.Segmenter('zh',{granularity:'word'});
function descriptionTokens(field){
 const tokens=[];
 for(const [i,row] of [...field.children].entries()){
  if(i)tokens.push({text:'\n'});
  const walker=document.createTreeWalker(row,NodeFilter.SHOW_TEXT);
  for(let node=walker.nextNode();node;node=walker.nextNode()){
   for(const {segment,index} of wordSegments.segment(node.data))tokens.push({text:segment,node,index});
  }
 }
 return tokens;
}
function changedTokens(left,right){
 let start=0,a=left.length,b=right.length;
 while(start<a&&start<b&&left[start].text===right[start].text)start++;
 while(a>start&&b>start&&left[a-1].text===right[b-1].text){a--;b--;}
 const l=left.slice(start,a),r=right.slice(start,b);
 // For very large unrelated edits, mark only provably unique changes without quadratic allocation.
 if(l.length*r.length>250000){
  const old=new Set(l.map(x=>x.text)),next=new Set(r.map(x=>x.text));
  return [l.filter(x=>!next.has(x.text)),r.filter(x=>!old.has(x.text))];
 }
 const stride=r.length+1,lengths=new Uint32Array((l.length+1)*stride);
 for(let i=l.length-1;i>=0;i--)for(let j=r.length-1;j>=0;j--){
  const k=i*stride+j;
  lengths[k]=l[i].text===r[j].text?1+lengths[k+stride+1]:Math.max(lengths[k+1],lengths[k+stride]);
 }
 const removed=[],added=[];
 let i=0,j=0;
 while(i<l.length||j<r.length){
  if(i<l.length&&j<r.length&&l[i].text===r[j].text){i++;j++;continue;}
  if(j===r.length||i<l.length&&lengths[(i+1)*stride+j]>=lengths[i*stride+j+1])removed.push(l[i++]);
  else added.push(r[j++]);
 }
 return [removed,added];
}
function compareDescriptions(original,result){
 const layers=globalThis.CSS?.highlights;
 if(!layers)return ()=>{};
 const sets=[new Highlight(),new Highlight()];
 const names=['ro-removed','ro-added'];
 const originals=new Map([...original.querySelectorAll('[data-source-bullet]')].map(el=>[el.dataset.sourceBullet,el]));
 const cleanups=[];
 for(const field of result.querySelectorAll('[data-resume-bullet-id]')){
  const source=originals.get(field.dataset.resumeBulletId);
  if(!source)continue;
  let ranges=[[],[]];
  const clear=()=>{ranges.forEach((part,i)=>part.forEach(range=>sets[i].delete(range)));ranges=[[],[]];};
  const paint=()=>{
   clear();
   const diff=changedTokens(descriptionTokens(source),descriptionTokens(field));
   diff.forEach((part,i)=>{for(const token of part){
    if(!token.node||!token.text.trim())continue;
    const range=new Range();range.setStart(token.node,token.index);range.setEnd(token.node,token.index+token.text.length);
    sets[i].add(range);ranges[i].push(range);
   }});
  };
  paint();field.addEventListener('input',clear);field.addEventListener('blur',paint);
  cleanups.push(()=>{field.removeEventListener('input',clear);field.removeEventListener('blur',paint);});
 }
 sets.forEach((set,i)=>layers.set(names[i],set));
 return ()=>{cleanups.forEach(fn=>fn());sets.forEach((set,i)=>{if(layers.get(names[i])===set)layers.delete(names[i]);});};
}


// The library and the job entry use the same picker, requirements, comparison
// and footer. Only saving an exclusively linked job resume is in-place.
export function mountResumeOptimization(root,{api,data,item,jobKey,jobScope,onSource,onTarget,onBack,onSaved}){
 let alive=true,busy=false,saving=false,proposal=null,context=null,modelDescription=null,modelProblem=null,contextTicket=0,contextRequest=null,request=null,selectedId=item.id,selectedJob=jobKey??item.jobKeys[0]??data.jobs[0]?.key??'',values=new Map(),baseline='',pending=false;
 const saved=data.library.items.filter(r=>r.savedAt),draftKey=p=>'resume-optimization-draft:'+p.id;
 const source=()=>saved.find(r=>r.id===selectedId),resultSource=()=>saved.find(r=>r.id===proposal?.sourceId);
 const findJob=key=>data.jobs.find(j=>j.key===key||j.aliases?.includes(key));
 selectedJob=findJob(selectedJob)?.key??data.jobs[0]?.key??'';
 const scoped=()=>!!(jobScope&&source()?.kind==='custom'&&source().jobKeys.length===1&&findJob(source().jobKeys[0])?.key===selectedJob);
 const mode=()=>scoped()?'job_materials':'whole';
 const replacements=new Set(),rewrites=new Set(),materialCount=()=>replacements.size+rewrites.size;
 const currentSnapshot=()=>JSON.stringify([name.value,[...values]]);
 const dirty=()=>proposal?.mode==='whole'&&currentSnapshot()!==baseline;
 const stored=p=>{try{return JSON.parse(sessionStorage.getItem(draftKey(p))??'null');}catch{return null;}};
 const remember=()=>{if(!proposal)return true;try{sessionStorage.setItem(draftKey(proposal),JSON.stringify(proposal.mode==='whole'?{name:name.value,values:[...values]}:{replacements:[...replacements],rewrites:[...rewrites]}));return true;}catch{return false;}};
 const forget=p=>{try{sessionStorage.removeItem(draftKey(p));}catch{}};
 const rememberJob=()=>onTarget(selectedJob);
 const setupErrors=new Set(['ai_model_required','ai_key_required','ai_strength_required','ai_model_incompatible','ai_capability_required','ai_encryption_unavailable']);
 const explain=e=>({resume_job_scope_required:'这份简历不是当前岗位的独立版本。',resume_job_unsaved_draft:'请先打开编辑并保存修改，再优化这份简历。',resume_optimization_selection_required:'请先选择要采纳的建议。'})[e.message]??errorText(e);
 root.replaceChildren();root.classList.add('ro-page');
 const heading=node(root,'header',undefined,'ro-heading');const back=button(heading,'全部简历',()=>void backToLibrary(),'rm-back');back.title='全部简历';back.setAttribute('aria-label',back.title);back.replaceChildren();const arrow=node(back,'span',undefined,'rm-icon');arrow.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 5-7 7 7 7"/></svg>';node(heading,'h1','岗位版优化');
 const sourceCard=node(root,'section',undefined,'ro-source-card');
 const picker=node(sourceCard,'form',undefined,'ro-picker');picker.onsubmit=e=>{e.preventDefault();void analyze();};
 const select=(title,rows,value)=>{const label=node(picker,'label',title),s=node(label,'select');s.setAttribute('aria-label',title);for(const [id,text]of rows)s.add(new Option(text,id));s.value=value;return s;};
 const resume=select('简历',saved.map(r=>[r.id,r.name]),selectedId),job=select('目标岗位',data.jobs.map(j=>[j.key,[j.company,j.title].filter(Boolean).join(' · ')]),selectedJob),run=button(picker,'✧ AI 分析并优化',()=>void analyze(),'primary');
 job.dataset.wideOptions='true';
 const hasJobs=data.jobs.length>0;
 if(!hasJobs){job.add(new Option('暂无可选岗位',''));job.value='';}
 const jobEmpty=node(sourceCard,'div',undefined,'ro-job-empty');jobEmpty.hidden=true;
 const jobIcon=node(jobEmpty,'span',undefined,'ro-job-empty-icon');jobIcon.setAttribute('aria-hidden','true');jobIcon.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M3 7h18v13H3zM8 7V4h8v3M3 12h18"/></svg>';
 const jobCopy=node(jobEmpty,'div',undefined,'ro-job-empty-copy');node(jobCopy,'strong','没有目标岗位');node(jobCopy,'p','添加岗位后，即可按岗位要求优化简历。');
 const goJobs=node(jobEmpty,'a','前往我的岗位','ro-job-empty-link');goJobs.href='/my-jobs';
 const statusLine=node(root,'div',undefined,'ro-status-line'),status=node(statusLine,'p','','ro-status');status.role='status';status.setAttribute('aria-live','polite');watchActionFeedback(status);
 const configure=node(statusLine,'a','前往 AI 配置','ui-action-link secondary');configure.href='/api-config';configure.hidden=true;
 const edit=node(statusLine,'a','打开编辑','ui-action-link secondary');edit.hidden=true;
 const completeJob=node(statusLine,'a','查看岗位信息','ui-action-link secondary');completeJob.hidden=true;
 const assessment=node(root,'details',undefined,'ro-assessment');assessment.hidden=true;const summary=node(assessment,'summary'),assessmentBody=node(assessment,'div',undefined,'ro-assessment-body');
 const factNotice=node(root,'p',factConflictMessage,'ro-fact-conflict');factNotice.role='status';factNotice.hidden=true;
 const jd=node(sourceCard,'details',undefined,'ro-jd');const jdSummary=node(jd,'summary'),jdSummaryLabel=node(jdSummary,'span','查看岗位要求');jdSummary.classList.add('ui-disclosure-summary');jdSummary.append(dropdownChevron());const jdBody=node(jd,'div',undefined,'ro-jd-body'),jdTitle=node(jdBody,'strong'),jdText=node(jdBody,'p'),jdError=node(jdBody,'div',undefined,'ro-jd-error');
 const mobileTabs=node(root,'div',undefined,'ro-mobile-tabs');mobileTabs.role='group';mobileTabs.setAttribute('aria-label','切换对比简历');
 const grid=node(root,'div',undefined,'ro-grid');
 const switchPane=key=>{grid.dataset.mobilePane=key;for(const b of mobileTabs.children)b.setAttribute('aria-pressed',String(b.dataset.pane===key));};
 const originalTab=button(mobileTabs,'母版原文',()=>switchPane('original'));originalTab.dataset.pane='original';
 const resultTab=button(mobileTabs,'优化结果',()=>switchPane('result'));resultTab.dataset.pane='result';
 const prior=pageState('resume-optimization',()=>alive?{itemId:selectedId,jobKey:selectedJob,pane:grid.dataset.mobilePane,requirements:jd.open}:null);
 const returning=prior.itemId===selectedId&&prior.jobKey===selectedJob;switchPane(returning&&prior.pane==='original'?'original':'result');jd.open=returning&&prior.requirements===true;
 const left=node(grid,'section',undefined,'ro-pane'),lh=node(left,'header'),originalTitle=node(lh,'h2','母版原文'),sourceName=node(lh,'span'),original=node(left,'article',undefined,'ro-document');
 const right=node(grid,'section',undefined,'ro-pane ro-result'),rh=node(right,'header');const resultTitle=node(rh,'h2','优化后的简历');resultTitle.setAttribute('aria-live','polite');const restore=button(rh,'恢复原文',()=>void restoreOriginal(),'rm-text-button');restore.hidden=true;
 const empty=node(right,'div',undefined,'ro-result-empty');node(empty,'span','✧','ro-spark');node(empty,'h3','尚无优化结果');
 const result=node(right,'article',undefined,'ro-document');result.hidden=true;result.setAttribute('aria-label','优化后的简历');
 const choices=node(root,'section',undefined,'ro-job-choices');choices.hidden=true;
 const choicesHeader=node(choices,'header');node(choicesHeader,'h2','可采纳的建议');
 const rejectButton=button(choicesHeader,'不采纳本次建议',()=>void reject(),'rm-text-button');
 const options=node(choices,'div',undefined,'ro-job-options');
 const footer=node(root,'footer',undefined,'ro-footer'),nameLabel=node(footer,'label','岗位版名称'),name=node(nameLabel,'input');name.maxLength=200;name.setAttribute('aria-label','岗位版名称');nameLabel.hidden=true;
 const selectedCount=node(footer,'span','','ro-job-count');selectedCount.setAttribute('aria-live','polite');selectedCount.hidden=true;
 const actions=node(footer,'div',undefined,'ro-footer-actions');const supplement=node(actions,'a','补充真实资料','ro-fact-link');supplement.href='/profile';supplement.title='前往我的经历';
 const saveButton=button(actions,'保存岗位版',()=>void save(true),'primary');saveButton.disabled=true;
 result.addEventListener('focusin',event=>{
  const control=event.target;
  if(!control.matches('[data-restore-point]')||getComputedStyle(footer).position!=='sticky')return;
  requestAnimationFrame(()=>{if(control===document.activeElement&&control.isConnected&&control.getBoundingClientRect().bottom+5>footer.getBoundingClientRect().top)control.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});});
 });
 let clearDifferences=()=>{};
 function paintOriginal(ids=[],removed=new Set()){
  const s=proposal?resultSource():source();sourceName.textContent=s?.name??'';
  const title=scoped()?'岗位简历原稿':'母版原文';originalTitle.textContent=originalTab.textContent=title;original.setAttribute('aria-label',title);
  original.innerHTML=s?resumeBlocks(s.document,{editableIds:ids}).join(''):'';
  for(const field of original.querySelectorAll('[data-resume-bullet-id]')){
   const id=field.dataset.resumeBulletId;field.dataset.sourceBullet=id;delete field.dataset.resumeBulletId;field.classList.toggle('ro-material-removed',removed.has(id));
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
  for(const control of result.querySelectorAll('[data-restore-point]'))control.disabled=busy;
  if(!inPlace)for(const f of result.querySelectorAll('[data-resume-bullet-id]'))f.contentEditable=busy?'false':'true';
  if(context?.factConflict)status.textContent='';
  else if(pending)status.textContent='选择已变化，重新分析后可保存。当前结果已保留。';
 }
 function textChangeCount(current){return proposal.suggestions.reduce((count,s)=>count+Number(descriptionChanged(s.text,current(s))),0);}
 function resultFeedback(){const count=textChangeCount(s=>s.after);return count?'已调整 '+count+' 处经历描述。':'';}
 function updateResultTitle(){
  const edited=proposal.suggestions.some(s=>descriptionChanged(s.after,values.get(s.bulletId)??s.after));
  resultTitle.textContent=textChangeCount(s=>values.get(s.bulletId)??s.after)===0?'正文无改动':edited?'岗位版草稿':'优化后的简历';
  result.setAttribute('aria-label',resultTitle.textContent);
 }
 function clearResult(){
  proposal=null;values.clear();replacements.clear();rewrites.clear();options.replaceChildren();
  assessment.hidden=choices.hidden=restore.hidden=nameLabel.hidden=result.hidden=true;empty.hidden=false;
  resultTitle.textContent='优化后的简历';result.setAttribute('aria-label',resultTitle.textContent);result.replaceChildren();paintOriginal();
 }
 function paintWhole(recover=false){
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
   if(entry)entry[row.entryType==='manual'?'body':'text']=text;
  }
  result.innerHTML=resumeBlocks(content,{editableIds:[...values.keys()]}).join('');
  for(const field of result.querySelectorAll('[data-resume-bullet-id]')){
   const id=field.dataset.resumeBulletId;field.contentEditable='true';field.role='textbox';field.tabIndex=0;field.setAttribute('aria-multiline','true');
   const change=proposal.suggestions.find(s=>s.bulletId===id);if(!change)continue;
   field.setAttribute('aria-label','编辑经历表达：'+change.title);const restoreText=change.correctedText??change.text;
   const undo=button(field.parentElement,'恢复本条',()=>{
    if(busy)return;writePoints(field,restoreText);values.set(id,restoreText);undo.hidden=true;updateResultTitle();remember();
    clearDifferences();clearDifferences=compareDescriptions(original,result);field.focus({preventScroll:true});
   },'rm-text-button');
   field.after(undo);undo.dataset.restorePoint=id;undo.hidden=values.get(id)===restoreText;
   bindPoints(field,text=>{values.set(id,text);undo.hidden=text===restoreText;updateResultTitle();remember();});
  }
  updateResultTitle();name.oninput=remember;empty.hidden=true;nameLabel.hidden=result.hidden=restore.hidden=false;
  const a=proposal.assessment??{strengths:[],gaps:[]};assessment.hidden=false;
  summary.textContent=(proposal.analysisReused?'已复用岗位分析':'已分析岗位要求')+'：'+a.strengths.length+' 条匹配依据，'+a.gaps.length+' 项待补';
  assessmentBody.replaceChildren();for(const [title,rows]of [['匹配依据',a.strengths],['需要补充',a.gaps]]){const col=node(assessmentBody,'section');node(col,'h3',title);if(!rows.length)node(col,'p','暂无内容');else for(const row of rows){node(col,'p',row.text);if(row.requirement_quote)node(col,'blockquote',row.requirement_quote);}}
  if(!recover)switchPane('result');paintOriginal([...values.keys()]);remember();update();
 }
 function paintMaterialPreview(){
  const s=resultSource();if(!s)return;
  const taking=proposal.replacements.filter(r=>replacements.has(r.id)),writing=proposal.suggestions.filter(r=>rewrites.has(r.bulletId));
  const corrections=materialCount()?(proposal.corrections??[]):[],added=taking.map(r=>'job-preview-'+r.id);
  const changed=[...writing,...corrections].map(r=>r.bulletId),removed=new Set(taking.map(r=>r.before.bulletId));
  const projected=projectJobResumeMaterials(s.document,{replacements:taking,rewrites:writing,corrections,additionIds:added});
  const visible=proposal.replacements.length>0||proposal.suggestions.length>0;
  empty.hidden=visible;result.hidden=!visible;resultTitle.textContent=materialCount()?'优化后的简历':'优化预览';
  result.setAttribute('aria-label',resultTitle.textContent);
  result.innerHTML=visible?resumeBlocks(projected,{editableIds:[...changed,...added]}).join(''):'';
  for(const f of result.querySelectorAll('[data-resume-bullet-id]'))if(added.includes(f.dataset.resumeBulletId))f.classList.add('ro-material-added');
  paintOriginal([...changed,...removed],removed);
 }
 function paintMaterials(recover=false){
  assessment.hidden=nameLabel.hidden=restore.hidden=true;
  options.replaceChildren();replacements.clear();rewrites.clear();
  const draft=recover?stored(proposal):null;
  for(const r of proposal.replacements)if(draft?.replacements?.includes?.(r.id))replacements.add(r.id);
  for(const r of proposal.suggestions)if(draft?.rewrites?.includes?.(r.bulletId))rewrites.add(r.bulletId);
  const option=(title,label,id,set,body)=>{
   const row=node(options,'label',undefined,'ro-job-suggestion'),c=node(row,'input'),detail=node(row,'div');c.type='checkbox';c.checked=set.has(id);c.setAttribute('aria-label',label);
   node(detail,'strong',title);body(detail);c.onchange=()=>{if(c.checked)set.add(id);else set.delete(id);paintMaterialPreview();remember();update();};
  };
  for(const row of proposal.replacements)option('采纳「'+row.addition.title+'」','采纳替换：'+row.addition.title,row.id,replacements,detail=>{
   node(detail,'p','移出：'+row.before.title+' · '+(row.before.correctedText??row.before.text));node(detail,'p','加入：'+row.addition.text);
   node(detail,'small','来源：我的经历 · '+row.addition.title);node(detail,'small','对应岗位要求：'+row.requirement);
  });
  for(const row of proposal.suggestions)option('调整「'+row.title+'」的表达','采用表达：'+row.title,row.bulletId,rewrites,detail=>node(detail,'p',row.after));
  choices.hidden=!options.children.length;
  if(!recover&&!choices.hidden)switchPane('result');paintMaterialPreview();remember();update();
 }
 function paintProposal(recover){
  if(proposal.mode==='job_materials'){
   paintMaterials(recover);status.textContent=choices.hidden?'没有找到可采纳的建议，原简历未改动。':recover?'已恢复上次优化结果。':'勾选建议后，右侧同步预览完整简历。';
  }else{
   paintWhole(recover);status.textContent=recover?(dirty()?'已恢复上次编辑。':textChangeCount(s=>s.after)?'已恢复上次分析结果。':resultFeedback()):resultFeedback();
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
   proposal=(data.library.optimizations??[]).findLast(p=>p.mode===kind&&!p.pending&&!p.savedAt&&!p.appliedTo&&!p.declinedAt&&p.sourceId===id&&p.jobKey===key&&p.fingerprint===context.fingerprint)??null;
   if(proposal)paintProposal(true);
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
   const signature=await bindAIRequest(api,'resume',undefined,signal,{description:inPlace?modelDescription:undefined});
   if(!alive||signal.aborted)return;
   status.textContent=inPlace?'正在分析，原简历保持不变。':'正在分析，母版保持不变。';
   const p=await api('/api/profile/resumes/optimize',{id,expectedRevision:source().revision,jobKey:key,mode:kind},{signal,optimizationSignature:signature});
   if(!alive||signal.aborted)return;
   if(proposal)forget(proposal);clearResult();proposal=p;data.library.optimizations??=[];data.library.optimizations.push(p);context={...context,fingerprint:p.fingerprint};paintProposal(false);
  }catch(e){if(alive&&e.name!=='AbortError')status.textContent=explain(e);}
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
   await api('/api/profile/resumes',{operation:'reject_job_materials',id:selectedId,jobKey:selectedJob,expectedRevision:source().revision,proposalId:proposal.id});
   if(!alive)return;
   proposal.declinedAt=new Date().toISOString();forget(proposal);clearResult();status.textContent='未采纳，原简历未改动。';
  }catch(e){if(alive)status.textContent=explain(e);}finally{if(alive){busy=saving=false;update();}}
 }
 async function save(finish,allowPrevious=false){
  if(busy||!proposal||pending&&!allowPrevious)return null;
  const inPlace=proposal.mode==='job_materials';
  if(inPlace&&saveButton.disabled)return null;
  if(!inPlace){
   if(!name.value.trim()){status.textContent='请输入岗位版名称。';name.focus();return null;}
   if([...values.values()].some(text=>text.length>10000)){status.textContent='每条经历描述请控制在 10000 字以内。';return null;}
  }
  busy=saving=true;update();saveButton.textContent='正在保存…';
  try{
   const s=resultSource(),r=await api('/api/profile/resumes',{id:s.id,expectedRevision:s.revision,proposalId:proposal.id,...(inPlace?
    {operation:'apply_job_materials',jobKey:proposal.jobKey,replacementIds:[...replacements],rewriteIds:[...rewrites]}:
    {operation:'customize',name:name.value,acceptedIds:[...values.keys()],edits:[...values].filter(([id,text])=>text!==proposal.suggestions.find(s=>s.bulletId===id).after).map(([bulletId,text])=>({bulletId,text}))})});
   if(!alive)return null;
   baseline=currentSnapshot();forget(proposal);
   if(finish){proposal=null;await onSaved(r.item,{inPlace});}return r.item;
  }catch(e){if(alive)status.textContent=explain(e);return null;}
  finally{if(alive){busy=saving=false;update();}}
 }
 async function restoreOriginal(){
  if(!proposal||busy||scoped())return;
  if(dirty()&&!await confirmAction('恢复原文会替换未保存的修改。',{copyId:'P070',title:'恢复原文',confirmLabel:'恢复原文',danger:false}))return;
  for(const s of proposal.suggestions){const restored=s.correctedText??s.text;values.set(s.bulletId,restored);const field=[...result.querySelectorAll('[data-resume-bullet-id]')].find(n=>n.dataset.resumeBulletId===s.bulletId);if(field)writePoints(field,restored);}
  for(const control of result.querySelectorAll('[data-restore-point]'))control.hidden=true;
  clearDifferences();clearDifferences=compareDescriptions(original,result);updateResultTitle();remember();status.textContent=proposal.suggestions.some(row=>row.correctedText)?'已恢复原有表达，保留已确认的事实更正。':'右侧已恢复母版原文。';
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
 async function leave(next){
  if(saving)return;if(busy){request?.abort();busy=false;}
  if(dirty()){
   const choice=await chooseAction({copyId:'P071',title:'尚有未保存修改',message:'保存为岗位版，或离开并放弃本次修改。',actions:[{label:'取消',value:'cancel'},{label:'保存修改',value:'save',primary:true},{label:'放弃修改',value:'discard',danger:true}]});
   if(choice==='save'){if(!await save(false,true))return;}else if(choice!=='discard')return;else{forget(proposal);proposal=null;}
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
 const stopUnload=protectNavigation(dirty),linkGuard=e=>{const a=e.target.closest('a[href]');if(!a||e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||a.target==='_blank'||!dirty())return;e.preventDefault();e.stopImmediatePropagation();void leave(()=>{location.href=a.href;});};document.addEventListener('click',linkGuard,true);
 const onAIChange=()=>{if(scoped()&&!busy)void loadContext();};document.addEventListener('ai-configuration-changed',onAIChange);
 rememberJob();paintOriginal();void loadContext();
 return {destroy(){remember();alive=false;clearDifferences();request?.abort();contextRequest?.abort();contextTicket++;stopUnload();document.removeEventListener('click',linkGuard,true);document.removeEventListener('ai-configuration-changed',onAIChange);root.classList.remove('ro-page');}};
}
