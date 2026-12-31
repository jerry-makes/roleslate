import {certificateForm,createResumeDraft} from './appearance-page.mjs';
import {showReadPlaceholder,settlePageRead} from './read-state.mjs';
import {removeSurface} from './surface-motion.mjs';
import {appendTextElement as el,showResultToast} from './ui-surfaces.mjs';
import {referenceBrowser} from './resume-reference-browser.mjs';
import {PREVIEW_BASE_SCALE,previewPercent} from './resume-preview-scale.mjs';
import {resumePersonalInformation,personalInformationGroups,personalLocationLabel} from './profile-fields.mjs';
import {installLiveResume} from './resume-live-workspace.mjs';
import {RESUME_EXPERIENCE_KINDS as sectionKinds,RESUME_SECTION_LIMITS,resumeExperienceSource,resumeReferenceDifference,resumeReferenceRecord} from './resume-experience-source.mjs';
import {pageState} from './session-navigation.mjs';
import {hasJobResumeContent,resumeSignature} from './resume-document-state.mjs';
import {confirmAction,unsavedChanges,emptyState,protectNavigation,dropdownChevron,closeIcon} from './ui-surfaces.mjs';
import {DATE_FORMATS,TEMPLATES,OPTIONAL_STYLE_CHOICES,COLORS,EDITOR_COLORS,SECTION_LABELS,presentation,resumeCSS,templateCSS,resumeBlocks,paginateResume,hasResumeContent} from '/resume-layout.mjs';
import {requestJson,checkedProfileKey} from '/request-json.mjs';
import {waitForTask} from '/task-client.mjs';
import {renderModuleEditor} from '/resume-module-editor.mjs';
import {revealResumeArea} from '/resume-module-controls.mjs';
import {createResumeLibrary} from '/resume-library-client.mjs';
import {jobResumeDetailHref,jobResumePanelHref,readJobResumeEntry,resumeJobMatches} from './resume-edit-transition.mjs';
import {guidedInitialDraft,pendingGuidance,confirmedGuidanceDocument,hasPersonalSource,starterReferenceResume} from '/resume-example.mjs';
const $=id=>document.getElementById(id);
const key=localStorage.getItem('career-profile-local-key')??btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
localStorage.setItem('career-profile-local-key',key);
const general=['/resume','/personal-profile'].includes(location.pathname)||new URLSearchParams(location.search).get('scope')==='general';
const workspaceId=general?null:new URLSearchParams(location.search).get('job');
let storageKey='career-resume-draft:'+key+':'+(general?'general':workspaceId);
let baseline='',referenceStart=false;
let initialDraft=false,guidance=[],guidanceProfileRevision=0,referenceBase=null;
let state,doc,personal,education,dirty=false,sharedDirty=false,busy=false,historyId='',draftRevision=0,timer,paintTimer,changeCount=0;
let previewSignature='',customScale=PREVIEW_BASE_SCALE,currentScale=PREVIEW_BASE_SCALE,composing=false;
document.addEventListener('compositionstart',e=>{if(e.target.closest('#resume-controls'))composing=true;});document.addEventListener('compositionend',e=>{if(e.target.closest('#resume-controls')){composing=false;if(doc)preview();}});
function exportAvailability(){const item=library.current(),blocked=busy||!(item?.pendingJobKey?hasJobResumeContent(doc):hasResumeContent(doc));if($('resume-save-as'))$('resume-save-as').disabled=blocked||!!item?.pendingJobKey;if($('resume-new-entry'))$('resume-new-entry').disabled=busy;$('preparation-save').disabled=blocked||!!historyId||!!state?.savedAt&&!dirty;$('preparation-print').disabled=blocked;
  $('preparation-print').textContent=(dirty||!item?.savedAt)&&!historyId?'保存并预览':'导出预览';$('resume-delete-entry').disabled=busy||!!historyId||!item;}
function lock(value){busy=value;for(const n of document.querySelectorAll('#resume-controls input,#resume-controls textarea,#resume-controls button'))n.disabled=value||!!historyId||n.dataset.resumeUnavailable==='true';$('resume-history').disabled=value;$('resume-copy').disabled=value;$('resume-use-latest').disabled=value;$('preparation-generate').disabled=value||!!historyId||!state?.analysisReady;exportAvailability();}
const style=document.createElement('style');style.textContent=resumeCSS+templateCSS;document.head.append(style);
function button(parent,text,fn){const b=el(parent,'button',text);b.type='button';b.className='secondary';b.onclick=fn;return b;}
async function api(path,body){return requestJson(path,{method:body===undefined?'GET':'POST',headers:{'x-profile-key':key??'',...(general?{'x-resume-scope':'general'}:{'x-job-workspace-id':workspaceId??''}),...(body===undefined?{}:{'content-type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});}
function setVariantState(text){
  exportAvailability();
  const metadata=document.querySelector('.resume-document-metadata');
  if(metadata)metadata.hidden=!text;
  const item=library.current();
  $('preparation-variant-state').textContent=text==='草稿已保留'
    ? item?.pendingJobKey?'草稿已保留，保存后关联岗位':item?.savedAt?'草稿已保留，点“保存”更新版本':'草稿已保留，保存后创建版本'
    : text;
}
function message(text){if(text&&!/未保存|恢复草稿|已恢复未保存/.test(text)){const status=$('preparation-status');status.textContent='';showResultToast(text,{error:/失败|无法|未能|异常|错误|请重试|未完成/.test(text)});return;}const compact=['恢复草稿已保留，尚未保存。','已恢复未保存内容。'].includes(text),changeNotice=compact||/^已(?:更新基本信息和求职意向|引用 \d+ 项)，当前简历尚未保存。$/.test(text);const status=$('preparation-status');status.dataset.changeNotice=String(changeNotice);status.classList.remove('visually-hidden');status.textContent=compact||changeNotice&&!dirty?'':text;if(compact&&dirty)setVariantState('草稿已保留');}
const copies={variant_revision_conflict:'资料或简历已更新。请先复制本次修改，再重新打开核对。',resume_draft_conflict:'简历草稿已更新。请先复制本次修改，再重新打开草稿。',resume_sources_changed:'所选经历事实已变化，请移除该项并从最新事实重新添加。',new_fact_requires_profile_evidence:'文案包含资料中没有的数字或更强事实，请更正或先补充真实经历。',edited_text_review_required:'请勾选事实核对后再保存版本。'};
function reviewConflict(error){
  if(!['resume_revision_conflict','resume_draft_conflict'].includes(error.message))return false;
  const id=library.current()?.id;
  if(!id)return false;
  const feedback=$('preparation-status');
  message(error.message==='resume_draft_conflict'
    ? '这份简历的草稿已更新。你未保存的修改仍在编辑器中。'
    : '这份简历已更新。你未保存的修改仍在编辑器中。');
  button(feedback,'查看最新简历',async()=>{
    if(library.current()?.id!==id)return;
    const {d,body,status,footer}=sourceDialog('查看最新简历');
    d.classList.add('resume-revision-dialog');
    footer.firstElementChild.textContent='返回编辑';
    try{
      checkedProfileKey(key);
      const latest=(await api('/api/profile/resumes')).library?.items.find(item=>item.id===id);
      if(!d.open||library.current()?.id!==id)return;
      checkedProfileKey(key);
      if(!latest){status.textContent='这份简历已被移除。你未保存的修改仍在编辑器中。';return;}
      status.textContent='下方是简历《'+latest.name+'》的'+(latest.draft?'最新草稿':'已保存内容')+'。查看不会覆盖本次修改。';
      showPaperPreview(d,body,latest.draft?.document??latest.document);
      if(!library.current().pendingJobKey)button(footer,'将我的修改另存为',()=>{
        if(library.current()?.id!==id||localStorage.getItem('career-profile-local-key')!==key)return;
        d.close();void library.saveAs();
      });
    }catch{if(d.open)status.textContent='暂时无法读取最新简历。你未保存的修改仍在编辑器中。';}
  });
  return true;
}
function error(e){if(!reviewConflict(e))message('保存失败：'+(copies[e.message]??e.message??'请重试。'));}
function remember(){if(historyId)return;try{if(referenceStart&&!dirty&&!sharedDirty){localStorage.removeItem(storageKey);return;}localStorage.setItem(storageKey,JSON.stringify({baseRevision:state.expectedRevision,expectedDraftRevision:draftRevision,doc,personal,education,sharedDirty,initialDraft,guidance,guidanceProfileRevision,referenceBase,baseline}));}catch{message('本机草稿恢复空间不足，请先保存简历。');}}
function changed(change){
  if(change?.copyEntry){const {from,to}=change.copyEntry;guidance.push(...guidance.filter(i=>i.entryId===from).map(i=>({...structuredClone(i),entryId:to})));}
  // A typed field belongs to the user; excluding other reference fields must
  // not discard it. Structured reference entries still require explicit review.
  if(change?.editedField){const field=change.editedField;guidance=guidance.filter(i=>!(i.entryId===field.entryId&&i.educationId===field.educationId&&JSON.stringify(i.path)===JSON.stringify(field.path)));}
  guidance=pendingGuidance(doc,guidance);
  dirty=resumeSignature(doc)!==baseline;doc.status='draft';changeCount++;setVariantState(dirty?'未保存':state.savedAt?'已保存':'新简历');if(!dirty&&$('preparation-status').dataset.changeNotice==='true')message('');remember();clearTimeout(paintTimer);paintTimer=setTimeout(preview,40);clearTimeout(timer);timer=setTimeout(()=>persistDraft(),1400);
}
// A version can differ from a durable draft. Only the latter determines
// whether closing the window would lose this edit.
const draftQueue=createResumeDraft({
  document:()=>doc,current:()=>library.current(),signature:resumeSignature,
  expectedRevision:()=>state.expectedRevision,draftRevision:()=>draftRevision,
  updateRevision:value=>{draftRevision=value;},generation:()=>changeCount,
  cancelTimer:()=>clearTimeout(timer),writingVersion:()=>library.writingVersion,
  guided:()=>initialDraft||!!pendingGuidance(doc,guidance).length,
  dirty:()=>dirty,sharedDirty:()=>sharedDirty,readOnly:()=>!!historyId||busy,
  remember,discard:()=>library.discardDraft(),
  write:(value,revision)=>library.draft(value,revision),
  alreadyStored:()=>setVariantState('草稿已保留'),
  recovered:()=>message('恢复草稿已保留，尚未保存。'),failure:error
});
const {matchesStoredDraft,persistDraft,settleDraft}=draftQueue;
let orderPreview;
function preview(){if(!doc||composing)return;const root=$('resume-preview'),scroll=$('resume-preview-scroll');
  // A newly opened editor has no paper to scroll. Reading offsets here would
  // force layout of the entire editor before the first sheet exists.
  const position=root.firstElementChild?[scroll.scrollTop,scroll.scrollLeft]:null;
  const reference=$('resume-modules').dataset.reference==='true';const value=orderPreview??doc;
  // Color cannot change geometry: retain the measured pages rather than repaginating.
  const markup=resumeBlocks(value).join('');
  const signature=JSON.stringify([value.editorVersion??1,value.presentation.template,value.presentation.layout,value.presentation.font,value.presentation.density,value.presentation.pageMargin])+markup;
  if(signature!==previewSignature&&paginateResume(document,value,root,markup)!==null)previewSignature=signature;
  for(const page of root.children)page.style.setProperty('--accent',(doc.editorVersion===2?EDITOR_COLORS:COLORS)[doc.presentation.color]);
  root.dataset.example=String(reference);$('resume-example-status').textContent='';$('resume-example-status').hidden=true;$('resume-example-toggle').hidden=true;
  $('resume-page-count').textContent=(root.dataset.pages??1)+' 页';
  exportAvailability();zoom();
  if(position){scroll.scrollTop=position[0];scroll.scrollLeft=position[1];}
}
function sizePreview(root,width,scale){
  currentScale=scale;
  const height=root.offsetHeight;
  root.style.transform=`scale(${scale})`;
  $('resume-preview-scale').style.width=width*scale+'px';
  $('resume-preview-scale').style.height=height*scale+'px';
}
function zoom(reset=false){const scroll=$('resume-preview-scroll'),root=$('resume-preview'),width=root.offsetWidth||794,height=root.firstElementChild?.offsetHeight||1123;const mode=$('resume-zoom').value;
  const padding=getComputedStyle(scroll),availableWidth=Math.max(0,Math.floor(scroll.clientWidth-parseFloat(padding.paddingLeft)-parseFloat(padding.paddingRight))-1);
  const scale=mode==='custom'?customScale:mode==='1'?PREVIEW_BASE_SCALE:Math.max(.01,Math.min(1.5*PREVIEW_BASE_SCALE,availableWidth/width,mode==='page'?(scroll.clientHeight-parseFloat(padding.paddingTop)-parseFloat(padding.paddingBottom)-1)/height:PREVIEW_BASE_SCALE));
  previewWidth=scroll.clientWidth;
  previewHeight=scroll.clientHeight;
  sizePreview(root,width,scale);
  const custom=$('resume-zoom').querySelector('[value=custom]'),label=previewPercent(scale)+'%';
  if(custom.textContent!==label)custom.textContent=label;
  if(reset){scroll.scrollTop=0;scroll.scrollLeft=0;}document.querySelector('.resume-editor-columns').dispatchEvent(new Event('resume-preview-updated'));
}
// Fit-to-page is a layout mode. Its displayed percentage can change between
// the edit and preview panes even when the user's zoom preference is unchanged.
export function captureResumePreviewZoom(){
  const owner=storageKey, version=historyId, control=$('resume-zoom');
  const mode=control.value, previousCustomScale=customScale, previousRenderedScale=currentScale;
  return ()=>{
    if(storageKey!==owner || historyId!==version || !control.isConnected)return false;
    const input=document.activeElement;
    if(input?.matches('.resume-zoom-stepper input'))input.blur();
    control.value=mode;
    customScale=previousCustomScale;
    if(doc){
      // Remove scrollbars introduced by the lesson before measuring a fitted page.
      const root=$('resume-preview');
      sizePreview(root,root.offsetWidth||794,previousRenderedScale);
      zoom();
    }
    return true;
  };
}
function fitColumns(){
  const columns=document.querySelector('.resume-editor-columns'),dialog=columns.closest('dialog');
  if(!dialog&&document.body.dataset.route==='/resume'){preview();return;}
  const bottom=general?(dialog?dialog.getBoundingClientRect().bottom-parseFloat(getComputedStyle(dialog).paddingBottom)-1:$('resume-editor').getBoundingClientRect().bottom):innerHeight-16,height=Math.max(general?80:320,Math.floor(bottom-columns.getBoundingClientRect().top))+'px';columns.style.height=height;columns.style.setProperty('--resume-workspace-height',height);preview();}
let layoutHeader=()=>{};
function arrangeWorkspace(){
 const toolbar=document.querySelector('.resume-editor-toolbar'),actions=document.querySelector('.resume-editor-header>.actions'),more=el(actions,'div');more.className='resume-legacy-controls';const menu=el(more,'div');menu.id='resume-secondary-actions';more.hidden=true;menu.hidden=true;menu.append($('resume-history').closest('label'),$('resume-copy'),$('preparation-review-edits').closest('label'));
 $('preparation-back').hidden=true;$('resume-use-latest').hidden=true;
 $('resume-editor').classList.add('live-workspace','workspace-fill');document.querySelector('.resume-editor-header').classList.add('compact-document-head');document.querySelector('.resume-editor-columns').classList.add('product-resume-workspace');$('resume-controls').classList.add('product-editor-controls');const scroll=$('resume-preview-scroll'),preview=document.createElement('section');preview.className='resume-preview-workspace product-preview-workspace';scroll.before(preview);const header=el(preview,'header');header.className='live-preview-toolbar';el(header,'strong','A4 实时预览');header.append($('resume-zoom').closest('label'),$('resume-zoom-reset'));$('resume-zoom').value='1';el(header,'span').id='resume-page-count';preview.append($('resume-example-status'),scroll);toolbar.hidden=true;
 installLiveResume({columns:document.querySelector('.resume-editor-columns'),controls:$('resume-controls'),preview,scroll,fitPage:()=>{$('resume-zoom').value='page';if(doc)zoom(true);},isFitPage:()=>$('resume-zoom').value==='page',getScale:()=>currentScale/PREVIEW_BASE_SCALE,setScale:v=>{customScale=v*PREVIEW_BASE_SCALE;$('resume-zoom').value='custom';if(doc)zoom(true);},layout:()=>{if(doc)fitColumns();},resizable:!general});
 const oldStyle=$('resume-templates').parentElement,panel=document.createElement('section');panel.className='resume-style-panel live-style-panel';oldStyle.before(panel);panel.append($('resume-templates'),$('resume-colors'));oldStyle.remove();$('resume-shared-summary').hidden=true;
 menu.append($('resume-context'));document.querySelector('main').dataset.resumeScope=general?'general':'job';
 const fileTools=document.createElement('div');fileTools.setAttribute('role','navigation');fileTools.className='resume-document-nav';fileTools.setAttribute('aria-label','简历管理');document.querySelector('.resume-editor-header>div:first-child').append(fileTools);document.querySelector('.resume-editor-header').classList.add('resume-document-b');
 const metadata=el(fileTools.parentElement,'dl');metadata.className='resume-document-metadata';metadata.hidden=true;const metadataRow=(label,value)=>{const row=el(metadata,'div');row.className='resume-document-meta-row';el(row,'dt',label);el(row,'dd').append(value);};metadataRow('关联岗位',$('resume-job'));metadataRow('保存状态',$('preparation-variant-state'));
 const versions=button(actions,'选择简历',()=>library.list('select'));versions.id='resume-versions-entry';
 $('resume-history').closest('label').hidden=true;
 const stack=el(actions,'div'),business=el(actions,'div'),auxiliary=el(actions,'div');
 stack.className='resume-document-actions resume-editor-action-stack';business.className='resume-business-actions';auxiliary.className='resume-auxiliary-actions';
 const fileRow=el(stack,'div'),outputRow=el(stack,'div');
 fileRow.className='resume-editor-action-row resume-editor-file-row';outputRow.className='resume-editor-action-row resume-editor-output-row';
 for(const [group,label]of [[fileRow,'选择或新建简历'],[outputRow,'当前简历操作']]){group.setAttribute('role','group');group.setAttribute('aria-label',label);}
 fileRow.append(versions);
 const jobTitle=metadata.parentElement.querySelector('h1'),jobHeading=document.createElement('div');jobHeading.className='resume-title-group';jobTitle.before(jobHeading);jobHeading.append(jobTitle);const targetRow=el(jobHeading,'p');targetRow.id='resume-job-title';targetRow.className='resume-job-title';targetRow.hidden=true;
 const remove=button(outputRow,'',()=>{const item=library.current();if(item)void library.remove(item);});remove.id='resume-delete-entry';remove.className='secondary danger resume-delete-current';
 remove.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5m4-5v5"/></svg><span></span>';
 const move=(parent,n)=>{if(n&&n.parentElement!==parent)parent.append(n);};
 const placeOutput=()=>{
   fileTools.hidden=true;
   move(fileRow,$('resume-new-entry'));
   const outputButtons=['resume-save-as','preparation-print','resume-delete-entry','preparation-save'].map($).filter(Boolean);
   if(outputButtons.some((b,i)=>outputRow.children[i]!==b))outputRow.append(...outputButtons);
   move(business,$('resume-job-copy-entry'));
   $('preparation-print').textContent=(dirty||!state?.savedAt)&&!historyId?'保存并预览':'导出预览';$('preparation-print').hidden=!doc;
   outputRow.hidden=!doc;move(business,more);move(auxiliary,$('context-rail-launcher'));
 };layoutHeader=placeOutput;
 document.addEventListener('context-rail-layout',placeOutput);placeOutput();
 const collectAuxiliary=()=>{for(const id of ['current-job-context'])move(menu,$(id));placeOutput();};const auxiliaryObserver=new MutationObserver(collectAuxiliary);auxiliaryObserver.observe(actions,{childList:true});auxiliaryObserver.observe(document.body,{childList:true});document.addEventListener('context-rail-layout',collectAuxiliary);addEventListener('pagehide',()=>auxiliaryObserver.disconnect(),{once:true});collectAuxiliary();

}
arrangeWorkspace();
function keepEditsAfterSave(item){
  baseline=resumeSignature(item.document);
  dirty=resumeSignature(doc)!==baseline;
  draftQueue.clearError();
  setVariantState(dirty?'未保存':'已保存');
  remember();
  clearTimeout(timer);
  if(dirty)timer=setTimeout(persistDraft,1400);
}
const library=createResumeLibrary({api,getDocument:formalDocument,editGeneration:()=>changeCount,onSavedWithNewEdits:keepEditsAfterSave,onConflict:reviewConflict,isDirty:()=>dirty,settle:settleDraft,onMetadata:(item,data)=>{if(state){state.expectedRevision=item.revision;state.savedAt=item.savedAt;draftRevision=item.draft?.revision??0;document.querySelector('.resume-editor-header h1').textContent=item.name;renderBindings(item,data);document.dispatchEvent(new CustomEvent('workbench-agent-context',{detail:{resumeId:item.id}}));}},onOpen:openIndependent,onEmpty:()=>{dirty=false;doc=null;state=null;renderJobIdentity(null,{});layoutHeader();message('');$('resume-editor').hidden=true;document.querySelector('.resume-editor-header h1').textContent='简历制作';$('resume-job').textContent='';setVariantState('');exportAvailability();showResumeEmpty();},status:message});
function showResumeEmpty(){
 if(document.getElementById('resume-empty'))return;const root=el(document.querySelector('main'),'section');root.id='resume-empty';root.className='v3-resume-empty';const left=el(root,'div');const start=emptyState(left,{title:'从一份简历开始',icon:'resume',primary:{label:'新建简历',onClick:()=>library.create()}});const create=start.querySelector('button');create.id='resume-empty-create';create.className='primary';const right=el(root,'div','A4 实时预览');right.className='resume-empty-paper';
 $('preparation-save').hidden=true;
}
$('resume-versions-entry').textContent='选择简历';$('resume-versions-entry').onclick=()=>library.list('select');const saveAs=button(document.querySelector('.resume-editor-output-row'),'另存为',()=>library.saveAs());saveAs.id='resume-save-as';
const newResume=button(document.querySelector('.resume-editor-file-row'),'＋ 新建简历',()=>library.create());newResume.id='resume-new-entry';
$('preparation-print').onclick=()=>library.exportCurrent();$('preparation-save').textContent='保存';$('preparation-print').hidden=!doc;
$('preparation-review-edits').closest('label').hidden=true;$('resume-copy').hidden=true;
let leavingPage=false,approvedNavigation=false;
async function goToPage(url){if(leavingPage)return;leavingPage=true;try{if(await library.guard()){approvedNavigation=true;location.href=url;}}finally{leavingPage=false;}}
document.addEventListener('click',event=>{const link=event.target.closest?.('a[href]');if(!link||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||link.hasAttribute('download')||link.target&&link.target!=='_self')return;const url=new URL(link.href,location.href);if(url.origin!==location.origin||url.pathname===location.pathname&&url.search===location.search)return;event.preventDefault();event.stopImmediatePropagation();void goToPage(url.href);},true);
function syncBasics(){guidance=guidance.filter(i=>i.path?.[0]!=='basics');doc.basics={...resumePersonalInformation(personal),name:personal.name??'',contact:[personal.phone,personal.email].filter(Boolean).join(' · '),education:education.filter(e=>e.title.trim()||e.details.institution).map(e=>({title:e.title||e.details.institution,...e.details}))};}
function field(root,label,value,oninput,type='text'){const l=el(root,'label',label),input=el(l,type==='textarea'?'textarea':'input');if(type!=='textarea')input.type=type;input.value=value??'';input.oninput=()=>oninput(input.value);return input;}
function sourceDialog(title,reading=false,dispose){
 const opener=document.activeElement,d=el(document.body,'dialog');d.className='round2-shared-dialog resume-versions-dialog resume-source-dialog';
 const head=el(d,'header'),h=el(head,'h2',title);h.id='resume-source-'+crypto.randomUUID();d.setAttribute('aria-labelledby',h.id);
 button(head,'关闭',()=>d.close()).setAttribute('aria-label','关闭'+title);
 const body=el(d,'section');body.className='resume-versions-body';const status=el(body,'p','');status.role='status';showReadPlaceholder(status,'正在读取…');
 const footer=el(d,'footer');button(footer,'取消',()=>d.close());
 d.addEventListener('close',()=>{void removeSurface(d).then(removed=>{if(removed)dispose?.();});opener?.focus({preventScroll:true});},{once:true});const surface={d,body,status,footer};
 if(!reading){d.showModal();return surface;}
 // Commit fast reads before opening. A slower read gets one cancellable dialog.
 const pending=new AbortController(),original=doc;
 const stop=()=>{clearTimeout(timer);pending.abort();};
 const cancel=()=>{stop();d.remove();};
 const show=()=>{
  if(pending.signal.aborted)return;
  if(!d.isConnected||doc!==original||historyId){cancel();return;}
  stop();d.showModal();
 };
 const timer=setTimeout(show,140);
 d.dataset.referenceLoading='true';
 for(const name of ['pointerdown','keydown','pagehide'])window.addEventListener(name,cancel,{capture:true,signal:pending.signal});
 surface.current=()=>d.open||(!pending.signal.aborted&&d.isConnected&&doc===original);
 surface.ready=()=>{delete d.dataset.referenceLoading;show();};
 return surface;
}
async function updatePersonal(){
 if(busy||historyId)return;
 const referenceDoc=doc,view=sourceDialog('更新个人资料',true),{d,body,status,footer}=view;
 d.classList.add('resume-personal-picker','resume-reference-b');
 const close=d.querySelector('header button');close.classList.add('resume-personal-close');closeIcon(close,'关闭更新个人资料');
 try{
  const latest=await library.sources();if(!view.current()||doc!==referenceDoc)return;
  const p=latest.profile.personalInformation??{},source=resumePersonalInformation(p,{includeSupplemental:true});
  if(source.location)source.location=personalLocationLabel(source.location);
  const labels=new Map(personalInformationGroups(p).filter(g=>g.title!=='求职意向').flatMap(g=>g.fields));
  labels.set('photo','头像');
  const available=[...labels].filter(([k])=>typeof source[k]==='string'&&source[k].trim());
  const entries=available.filter(([key])=>String(referenceDoc.basics?.[key]??'').trim()!==source[key].trim());
  status.replaceChildren();
  if(!entries.length&&available.length){d.dataset.referenceEmpty='true';emptyState(body,{title:'个人资料已与当前简历一致',icon:'profile',heading:'h3',compact:true});return;}
  if(!entries.length){
   d.dataset.referenceEmpty='true';
   emptyState(body,{title:'还没有保存个人资料。',icon:'profile',heading:'h3',compact:true,primary:{label:'填写个人资料',onClick:()=>{d.close();void goToPage('/profile?view=personal');}}});
   return;
  }
  const panel=el(body,'section');panel.className='resume-personal-selection';
  const bar=el(panel,'div');bar.className='resume-personal-selectbar';
  const allLabel=el(bar,'label'),all=el(allLabel,'input');all.type='checkbox';
  el(allLabel,'span','全选');
  const sourceLabel=el(bar,'span','来自「我的经历」');sourceLabel.id=d.querySelector('h2').id+'-source';
  const list=el(panel,'div');list.className='resume-personal-fields';list.setAttribute('role','group');list.setAttribute('aria-labelledby',sourceLabel.id);
  const count=el(footer,'span');count.className='resume-personal-count';count.setAttribute('aria-live','polite');
  const checks=new Map();let applying=false;
  const sync=()=>{
   const total=[...checks.values()].filter(c=>c.checked).length;
   count.textContent='已选 '+total+' / '+checks.size+' 项';
   apply.disabled=applying||total===0;
   all.checked=total===checks.size;all.indeterminate=total>0&&!all.checked;
  };
  all.onchange=()=>{for(const c of checks.values())c.checked=all.checked;sync();};
  for(const [key,label] of entries){
   const row=el(list,'label');row.className='resume-personal-field';
   const c=el(row,'input');c.type='checkbox';c.checked=true;c.setAttribute('aria-label','引用'+label);checks.set(key,c);c.onchange=sync;
   el(row,'span',label).className='resume-personal-field-name';
   const values=el(row,'span');values.className='resume-personal-values';
   const prev=referenceDoc.basics?.[key];
   if(key==='photo'){
    const img=el(values,'img');img.src=source.photo;img.alt='我的经历中的头像';img.className='resume-reference-avatar';
    if(prev&&prev!==source.photo)el(values,'span','将替换简历里的头像').className='resume-personal-previous';
   }else{
    el(values,'span',source[key]).className='resume-personal-source-value';
    if(typeof prev==='string'&&prev.trim()&&prev!==source[key])el(values,'span','简历当前：'+prev).className='resume-personal-previous';
   }
  }
  const apply=button(footer,'引用到当前简历',async()=>{
   if(applying||doc!==referenceDoc)return;
   const picked=Object.fromEntries(entries.filter(([k])=>checks.get(k).checked).map(([k])=>[k,source[k]]));if(!Object.keys(picked).length)return;
   applying=true;apply.disabled=true;
   try{
    const current=await library.sources();if(!d.open||doc!==referenceDoc)return;
    if(current.profile.revision!==latest.profile.revision){status.textContent='我的经历已变化，请重新打开；当前简历未改动。';return;}
    Object.assign(doc.basics,picked);
    if('phone' in picked||'email' in picked)doc.basics.contact=[doc.basics.phone,doc.basics.email].filter(Boolean).join(' · ');
    guidance=guidance.filter(i=>!(i.path?.[0]==='basics'&&(Object.hasOwn(picked,i.path[1])||i.path[1]==='contact'&&('phone' in picked||'email' in picked))));
    changed();render();d.close();message('已引用 '+Object.keys(picked).length+' 项，当前简历尚未保存。');
   }catch{if(d.open)status.textContent='未能核对最新资料，请重试。';}
   finally{applying=false;if(d.open)sync();}
  });apply.className='resume-primary';sync();
 }catch{if(view.current()){status.textContent='个人资料读取失败，当前简历未改动。';button(footer,'重试',()=>{d.close();void updatePersonal();});}}finally{view.ready();}
}

function referenceSection(section){if(!busy&&!historyId)return importExperiences(section);}
function addSourceCertificate(revision,onSaved){
 const {form,read,dispose}=certificateForm();
 const {d,body,status,footer}=sourceDialog('新增证书或荣誉',false,dispose);body.prepend(form);status.textContent='';let saving=false;
 const hasInput=()=>[...form.elements].some(input=>input.value.trim());
 const release=protectNavigation(()=>d.open&&(saving||hasInput()));d.addEventListener('close',release,{once:true});
 const close=async()=>{if(saving)return;if(!hasInput()||await unsavedChanges({parent:d,save:submit,copyId:'P142'}))d.close();};
 d.querySelector('header button').onclick=footer.firstElementChild.onclick=close;d.oncancel=e=>{e.preventDefault();void close();};
 const save=button(footer,'保存',submit);save.className='resume-primary';
 async function submit(){if(saving||!form.reportValidity())return;const data=read();if(!data.name){status.textContent='请填写证书或荣誉名称。';form.elements.name.focus();return;}saving=true;save.disabled=true;
  try{await api('/api/profile/edit',{operation:'save_certificate',expected_revision:revision,data});document.dispatchEvent(new Event('career-data-changed'));try{localStorage.setItem('career-profile-evidence-change',crypto.randomUUID());}catch{}d.close();await onSaved();}
  catch(e){if(e.message==='profile_revision_conflict'){const latest=await library.sources().catch(()=>null);if(latest){revision=latest.profile.revision;if(latest.profile.certificates?.some(c=>Object.entries(data).every(([k,v])=>(c[k]??'')===v))){d.close();await onSaved();return;}}status.textContent='资料已更新，请再次保存。';}else status.textContent='证书未保存，请重试。';}finally{saving=false;save.disabled=false;}
 }
 form.onsubmit=e=>{e.preventDefault();void submit();};form.elements.name.focus();
}
async function importExperiences(section,surface){
 if(busy||historyId)return;const view=surface??sourceDialog('引用'+(SECTION_LABELS[section]??'我的经历'),true),{d,body,status,footer}=view;d.classList.add('resume-reference-b');
 if(surface){d.dataset.referenceLoading='true';footer.hidden=false;body.replaceChildren(status);showReadPlaceholder(status,'正在读取…');footer.replaceChildren(footer.firstElementChild);footer.firstElementChild.textContent='取消';}
 try{const latest=await library.sources();if(!(surface?d.open:view.current()))return;delete d.dataset.referenceEmpty;
  const referenceDoc=doc;const choices=[],addChoice=(title,description,apply,{selected=true}={})=>{const check=document.createElement('input');check.type='checkbox';check.checked=selected;check.setAttribute('aria-label','选择 '+title);const choice={check,apply,replace:!selected,title,description};choices.push(choice);return choice;};
  const additions={experiences:[],education:[],certificates:[],skills:[]};
  const referenced=[];for(const raw of latest.availableExperiences.filter(e=>e.kind!=='education'&&(!section||sectionKinds[section]?.includes(e.kind)))){
   const source=resumeExperienceSource({...raw,resumeDetails:latest.profile.experiences.find(e=>e.id===raw.id)?.resumeDetails??{}});
   const current=doc.experiences.find(e=>e.experienceId===source.id),metadata=source.resumeDetails;
   if(!current)additions.experiences.push(addChoice(source.title,source.evidence.map(f=>f.text).join('；'),()=>doc.experiences.push({experienceId:source.id,title:source.title,kind:source.kind,resumeDetails:structuredClone(metadata),bullets:source.evidence.map(f=>({id:crypto.randomUUID(),text:f.text,evidenceIds:[f.id]}))})));
   else{referenced.push([source.title,source.evidence.map(f=>f.text).join('；'),source.id]);if(doc.presentation.hiddenExperienceIds.includes(source.id))continue;if(current.title!==source.title||JSON.stringify(current.resumeDetails??{})!==JSON.stringify(metadata))addChoice(source.title+'：更新经历信息','当前简历：'+current.title+' '+Object.values(current.resumeDetails??{}).filter(Boolean).join(' · ')+'\n我的经历：'+source.title+' '+Object.values(metadata).filter(Boolean).join(' · '),()=>{current.title=source.title;current.kind=source.kind;current.resumeDetails=structuredClone(metadata);current.bullets=current.bullets.filter(b=>!source.consumedHeaders.some(f=>b.text===f.text&&b.evidenceIds.includes(f.id)));},{selected:false});for(const fact of source.evidence){const existing=current.bullets.find(b=>b.evidenceIds.includes(fact.id));if(!existing)addChoice(source.title+'：补充要点',fact.text,()=>current.bullets.push({id:crypto.randomUUID(),text:fact.text,evidenceIds:[fact.id]}),{selected:false});else if(existing.evidenceIds.length===1&&existing.text!==fact.text)addChoice(source.title+'：使用原经历表达','当前简历：'+existing.text+'\n我的经历：'+fact.text,()=>{existing.text=fact.text;existing.evidenceIds=[fact.id];},{selected:false});}}
  }
  const educationSources=section&&section!=='education'?[]:latest.profile.experiences.filter(e=>e.kind==='education');
  const educationKey=e=>JSON.stringify(['title','institution','degree','major','start','end','location','courses','expectedGraduation'].map(k=>e[k]??''));
  const educationCounts=new Map();
  for(const source of educationSources){const k=educationKey({title:source.title,...source.resumeDetails});educationCounts.set(k,(educationCounts.get(k)??0)+1);}
  for(const source of educationSources){
   const value={id:source.id,title:source.title,...source.resumeDetails},key=educationKey(value),existing=doc.basics.education??[];
   const legacy=educationCounts.get(key)===1?existing.filter(e=>!e.id&&educationKey(e)===key):[];
   const current=existing.find(e=>e.id===source.id)??(legacy.length===1?legacy[0]:undefined);if(current){referenced.push([source.title,[value.institution,value.major,value.degree].filter(Boolean).join(' · '),current.id===source.id?source.id:null]);if(Object.entries(value).some(([k,v])=>current[k]!==v))addChoice(source.title+'：更新教育经历','当前简历：'+['title','institution','major','degree','start','end','location'].map(k=>current[k]).filter(Boolean).join(' · ')+'\n我的经历：'+['title','institution','major','degree','start','end','location'].map(k=>value[k]).filter(Boolean).join(' · '),()=>Object.assign(current,value),{selected:false});continue;}additions.education.push(addChoice(source.title+'：教育经历',[value.institution,value.major,value.degree].filter(Boolean).join(' · '),()=>{doc.basics.education??=[];doc.basics.education.push(value);}));}
  const skillKey=name=>name.trim().normalize('NFKC').toLowerCase();
  const skillNames=new Set(doc.skills.map(skill=>skillKey(skill.name)));
  for(const [key,rows] of [['skills',latest.profile.skills.filter(s=>!s.supportLost)],['certificates',latest.profile.certificates??[]]]){
   if(section&&section!==key)continue;
   for(const source of rows){
    const current=doc[key].find(item=>item.id===source.id);
    if(current){
     referenced.push([source.name,source.description??source.issuer,source.id]);
     const difference=resumeReferenceDifference(key,current,source);
     if(difference)addChoice(source.name+'：'+difference.label,difference.description,() => {
       const next=resumeReferenceRecord(source);
       if(key==='skills'&&current.description)next.description=current.description;
       doc[key][doc[key].indexOf(current)]=next;
     },{selected:false});
     continue;
    }
    if(key==='skills'&&skillNames.has(skillKey(source.name))){referenced.push([source.name]);continue;}
    const choice=addChoice(source.name,key==='skills'?(source.description||'技能'):([source.issuer,source.date,source.description].filter(Boolean).join(' · ')||'证书 / 荣誉'),()=>doc[key].push(resumeReferenceRecord(source)));
    if(key==='skills')skillNames.add(skillKey(source.name));
    additions[key].push(choice);
   }
  }
  const remaining=key=>RESUME_SECTION_LIMITS[key]-(key==='education'?(doc.basics.education??[]):doc[key]).length;
  const exceeding=()=>Object.keys(additions).find(key=>additions[key].filter(c=>c.check.checked).length>remaining(key));
  for(const [key,items] of Object.entries(additions))if(items.length>remaining(key))for(const choice of items)choice.check.checked=false;
  status.textContent='';
  if(!choices.length){
   footer.firstElementChild.textContent='关闭';
   if(referenced.length){
    footer.hidden=true;referenceBrowser(body,[],{referenced,toggleRow:true});
   }else{
    d.dataset.referenceEmpty='true';footer.hidden=true;
    const titles={work:'还没有可引用的实习与工作经历',education:'还没有可引用的教育经历',project:'还没有可引用的项目经历',campus:'还没有可引用的校园与组织经历',other:'还没有可引用的其他经历',skills:'还没有可引用的技能与工具',certificates:'还没有可引用的证书或荣誉'};
    const primary=section==='certificates'
     ?{label:'添加证书或荣誉',onClick:()=>addSourceCertificate(latest.profile.revision,()=>importExperiences(section,{d,body,status,footer}))}
     :{label:'前往我的经历',href:'/profile'};
    emptyState(body,{title:titles[section]??'还没有可引用的经历',icon:'resume',heading:'h3',compact:true,primary});
   }
   return;
  }
  let applying=false;const selectionBaseline=choices.map(c=>c.check.checked).join(','),selectionDirty=()=>choices.map(c=>c.check.checked).join(',')!==selectionBaseline;
  referenceBrowser(body,choices,{referenced,toggleRow:true});
  if(surface)choices[0].check.focus({preventScroll:true});
  const count=el(footer,'span');count.className='resume-reference-count';
  const apply=button(footer,'引用到当前简历',async()=>{if(applying)return;applying=true;update();try{const selected=choices.filter(x=>x.check.checked);if(!selected.length||doc!==referenceDoc)return;if(selected.some(x=>x.replace)&&!await confirmAction('按已勾选的资料更新当前简历？未勾选内容保留。',{copyId:"P041",title:'确认更新引用内容',confirmLabel:'更新所选内容',parent:d}))return;try{const current=await library.sources();if(current.profile.revision!==latest.profile.revision){status.textContent='我的经历已变化，请关闭后重新选择；当前简历未改动。';return;}}catch{status.textContent='未能核对最新资料，请重试。';return;}if(!d.open||doc!==referenceDoc||exceeding())return;
    // A reference can add several rows or only update an existing one.
    // Move to the first insertion in display order, never on a plain refresh.
    const referenceRows=()=>[...$('resume-modules').querySelectorAll('[data-module="'+CSS.escape(section)+'"] .resume-module-body > :is([data-source-id],[data-experience-id])')];
    const sourceId=row=>row.dataset.experienceId??row.dataset.sourceId;
    const previous=new Set(referenceRows().map(sourceId));
    for(const choice of selected)choice.apply();
    state.availableExperiences=latest.availableExperiences;changed();render();d.close();
    const added=referenceRows().find(row=>!previous.has(sourceId(row)));
    if(added)revealResumeArea(added);
    message('已引用 '+selected.length+' 项，当前简历尚未保存。');}finally{applying=false;if(d.open)update();}});
  const update=()=>{
   const n=choices.filter(x=>x.check.checked).length,over=exceeding();
   count.textContent='已选 '+n+' 项';
   apply.disabled=applying||!n||over;
   if(over){const label={experiences:'经历',education:'教育经历',certificates:'证书与荣誉',skills:'技能'}[over];status.dataset.skillLimit='true';status.textContent=remaining(over)?'还可引用 '+remaining(over)+' 项'+label+'，请调整选择。':'当前简历已有 '+RESUME_SECTION_LIMITS[over]+' 项'+label+'，请先移除要替换的'+label+'。';}
   else if(status.dataset.skillLimit){delete status.dataset.skillLimit;status.textContent='';}
  };body.addEventListener('change',event=>{update();});const close=async()=>{if(applying){status.textContent='正在核对资料，请稍候';return;}if(selectionDirty()&&!await confirmAction('放弃本次选择？当前简历尚未改动。',{copyId:"P042",title:'尚未引用资料',confirmLabel:'放弃选择',parent:d}))return;d.close();};d.querySelector('header button').onclick=()=>void close();footer.querySelector('button').onclick=()=>void close();d.addEventListener('cancel',e=>{e.preventDefault();void close();});update();
 }catch{if(surface?d.open:view.current()){delete d.dataset.referenceEmpty;d.dataset.referenceError='true';status.textContent='经历读取失败，当前简历未改动。';button(footer,'重试',()=>{delete d.dataset.referenceError;void importExperiences(section,{d,body,status,footer});});}}
 finally{if(surface)delete d.dataset.referenceLoading;else view.ready();}
}
function renderBasics(){const root=$('resume-basics');root.replaceChildren();$('resume-basics-panel').hidden=true;const summary=$('resume-shared-summary');summary.replaceChildren();
  if(general)$('preparation-back').textContent='我的经历';
  layoutHeader();
  summary.hidden=true;
  let initial=$('resume-initial-status');if(!initial){initial=el(document.querySelector('.resume-editor-header>div:first-child'),'span');initial.id='resume-initial-status';initial.className='resume-initial-status';}initial.hidden=true;initial.textContent='';
  $('resume-use-latest').hidden=true;
  if(doc.editorVersion===2||!general)return;const fields=el(root,'div');fields.className='resume-fields';
  for(const [k,label] of [['name','姓名'],['phone','联系电话'],['email','电子邮箱'],['location','当前城市']])field(fields,label,personal[k],value=>{personal[k]=value;sharedDirty=true;syncBasics();changed();$('resume-basics-status').textContent='共享资料未保存';});
  const photo=field(root,'照片（可选，PNG/JPEG）','',()=>{},'file');photo.accept='image/png,image/jpeg';photo.onchange=async()=>{const file=photo.files[0];if(!file)return;if(file.size>210000){$('resume-basics-status').textContent='请选择小于 210KB 的照片。';return;}const reader=new FileReader();reader.onload=()=>{personal.photo=reader.result;sharedDirty=true;syncBasics();changed();};reader.readAsDataURL(file);};
  const more=el(root,'a','更多个人资料与证书');more.className='workbench-text-link';more.href='/personal-profile';
  if(personal.photo)button(root,'移除照片',()=>{personal.photo='';sharedDirty=true;syncBasics();changed();renderBasics();});
  for(const e of education){const box=el(root,'div');box.className='resume-item';field(box,'教育经历名称',e.title,v=>{e.title=v;sharedDirty=true;syncBasics();changed();});const pair=el(box,'div');pair.className='resume-fields';for(const [k,label] of [['institution','学校'],['major','专业'],['degree','学历'],['start','入学时间'],['end','毕业时间']])field(pair,label,e.details[k],v=>{e.details[k]=v;sharedDirty=true;syncBasics();changed();});}
  button(root,'添加教育经历',()=>{education.push({title:'',details:{}});renderBasics();});
}
function renderTemplates(){
  const root=$('resume-templates'),colors=$('resume-colors');
  const owner=(library.current()?.id??doc.id??'')+'/'+historyId;
  const wasOpen=root.dataset.owner===owner&&root.querySelector('.resume-tuning-toggle')?.getAttribute('aria-expanded')==='true';
  root.dataset.owner=owner;root.replaceChildren();
  const updates=[];
  const defaults={template:'standard',color:'black'};
  for(const [key,choices] of Object.entries(OPTIONAL_STYLE_CHOICES))defaults[key]=choices[0][0];
  const current=key=>doc.presentation[key]??defaults[key];
  function update(){for(const paint of updates)paint();}
  function choose(key,id){
    if(historyId||current(key)===id)return;
    if(Object.hasOwn(OPTIONAL_STYLE_CHOICES,key)&&id===defaults[key])delete doc.presentation[key];
    else doc.presentation[key]=id;
    update();changed();
  }
  function option(parent,key,id,label,cls,visible=''){
    const b=button(parent,visible,()=>choose(key,id));b.className='secondary '+cls;
    b.disabled=!!historyId;b.setAttribute('aria-label',label);
    updates.push(()=>b.setAttribute('aria-pressed',String(current(key)===id)));
    return b;
  }

  el(root,'h3','简历样式');
  const grid=el(root,'div');grid.className='resume-template-grid';grid.role='group';grid.setAttribute('aria-label','模板');
  for(const [id,name] of TEMPLATES){
    const b=option(grid,'template',id,name,'resume-template');
    const thumb=el(b,'span');thumb.className='resume-template-thumb thumb-'+id;thumb.setAttribute('aria-hidden','true');
    thumb.innerHTML='<i></i><em></em><b></b><em></em><em></em>';el(b,'strong',name);
  }
  const settings=el(root,'div');settings.className='resume-style-settings';
  for(const [key,label] of [['layout','布局'],['font','字体']]){
    const field=el(settings,'label');el(field,'span',label);
    const control=el(field,'select');control.id='resume-style-'+key;control.disabled=!!historyId;
    control.setAttribute('aria-label',label);
    for(const [id,name] of OPTIONAL_STYLE_CHOICES[key])el(control,'option',name).value=id;
    updates.push(()=>{if(control.value!==current(key)){control.value=current(key);control.dispatchEvent(new Event('input',{bubbles:true}));}});
    control.onchange=()=>choose(key,control.value);
  }
  settings.append(colors);colors.replaceChildren();colors.className='resume-style-colors';
  el(colors,'span','配色');
  const swatches=el(colors,'div');swatches.className='resume-color-row';swatches.role='group';swatches.setAttribute('aria-label','配色');
  for(const [id,ink] of Object.entries(EDITOR_COLORS)){
    const label={black:'黑色',red:'红色',green:'绿色',gray:'灰色'}[id];
    const b=option(swatches,'color',id,label,'resume-color');el(b,'i').style.background=ink;
  }

  const advanced=el(root,'div');advanced.className='resume-tuning';
  const toggle=button(advanced,'排版微调',()=>{
    const open=toggle.getAttribute('aria-expanded')!=='true';
    expand(open);
    if(open)revealResumeArea(controls,{heading:toggle,duration:180});
  });
  toggle.className='secondary resume-tuning-toggle';toggle.setAttribute('aria-controls','resume-tuning-fields');
  toggle.append(dropdownChevron());
  const fold=el(advanced,'div');fold.id='resume-tuning-fields';fold.className='resume-tuning-fold';
  const clip=el(fold,'div');clip.className='resume-tuning-clip';
  const controls=el(clip,'div');controls.className='resume-tuning-controls';
  for(const [key,title,ids] of [['density','内容密度',['compact','standard','relaxed']],['pageMargin','页边距',['narrow','standard','wide']]]){
    const line=el(controls,'div');line.className='resume-tuning-line';el(line,'span',title);
    const group=el(line,'div');group.className='resume-tuning-options';group.role='group';group.setAttribute('aria-label',title);
    for(const id of ids){const label=OPTIONAL_STYLE_CHOICES[key].find(([value])=>value===id)[1];option(group,key,id,title+'：'+label,'resume-tuning-choice',label);}
  }
  const reset=button(controls,'恢复默认样式',()=>{
    if(historyId||Object.keys(defaults).every(key=>current(key)===defaults[key]))return;
    doc.presentation.template=defaults.template;doc.presentation.color=defaults.color;
    for(const key of Object.keys(OPTIONAL_STYLE_CHOICES))delete doc.presentation[key];
    update();changed();
  });
  reset.className='secondary resume-style-reset';reset.disabled=!!historyId;
  function expand(open){toggle.setAttribute('aria-expanded',String(open));fold.inert=!open;fold.setAttribute('aria-hidden',String(!open));fold.dataset.open=String(open);}
  expand(!!wasOpen);update();
}
function move(array,i,d){const j=i+d;if(j>=0&&j<array.length)[array[i],array[j]]=[array[j],array[i]];}
function renderCapabilities(){$('resume-capabilities').replaceChildren();$('resume-capabilities-label').closest('details').hidden=true;}
let previousSections=pageState('resume-editor',()=>{
 const fields=$('resume-modules');
 return !historyId&&fields.querySelector('details.resume-module')?{id:library.current()?.id,open:[...fields.querySelectorAll('.resume-module[open]')].map(el=>el.dataset.module)}:null;
});
function render({opening=false}={}){
  guidance=pendingGuidance(doc,guidance);
  renderTemplates();renderBasics();renderCapabilities();
  const fields=$('resume-modules');
  renderModuleEditor(fields,doc,{changed,previewOrder:value=>{orderPreview=value;preview();},readonly:!!historyId,independent:true,updatePersonal,referenceSection});
  if(previousSections?.id&&previousSections.id===library.current()?.id&&!historyId){
    for(const box of fields.querySelectorAll('.resume-module'))box.open=previousSections.open.includes(box.dataset.module);
    previousSections=null;
  }
  $('resume-controls').querySelectorAll('input,textarea,button,select').forEach(n=>n.disabled=!!historyId||n.dataset.resumeUnavailable==='true');$('preparation-save').disabled=!!historyId;$('preparation-print').disabled=false;$('resume-copy').hidden=!historyId;$('resume-use-latest').hidden=true;

  $('resume-capabilities-label').textContent='资料引用与复制';
  setVariantState(historyId?'历史版本（只读）':dirty?'未保存':state.savedAt?'已保存（修订 '+state.expectedRevision+'）':'新简历（未保存）');$('preparation-generate').disabled=!!historyId||!state.analysisReady;
  // Opening finishes the binding and saved state before the first A4 measurement.
  if(!opening)preview();
}
async function saveShared(){
  if(historyId||busy)return false;clearTimeout(timer);await draftQueue.pending;lock(true);
  try{$('resume-basics-status').textContent='正在保存…';const rows=education.filter(e=>e.title.trim()||e.details.institution).map(e=>({...e,title:e.title||e.details.institution}));
    const legacy=await api('/api/profile/preparation/editor');const result=await api('/api/profile/preparation/editor',{operation:'shared',expectedRevision:legacy.expectedRevision,profileRevision:legacy.profile.revision,personal,education:rows});state.profile=result.profile;
    education=result.profile.experiences.filter(e=>e.kind==='education').map(e=>({id:e.id,title:e.title,details:{...e.resumeDetails}}));sharedDirty=false;remember();$('resume-basics-status').textContent='共享资料已保存；当前稿与历史版本保持不变';return true;
  }catch(e){$('resume-basics-status').textContent='未保存：'+(copies[e.message]??e.message);remember();return false;}finally{lock(false);}
}
async function formalDocument(){
 const pending=pendingGuidance(doc,guidance);
 const sections=new Map();for(const item of pending)sections.set(item.section,(sections.get(item.section)??0)+1);const scope=[...sections].map(([key,n])=>(key==='basics'?'基本信息':SECTION_LABELS[key]??key)+' '+n+' 项').join('、');
 if(pending.length&&!await confirmAction('将清除未确认的初始模拟内容：'+scope+'。\n仅保存你已填写或从真实资料引用的字段。',{copyId:"P043",copyValues:{context:[['将清除的字段',scope]]},title:'清除未确认的初始内容？',confirmLabel:'清除并保存',cancelLabel:'返回上一步',danger:true}))return null;
 return confirmedGuidanceDocument(doc,pending);
}
async function saveVersion(){return library.save();}
async function guard(){return library.guard();}
async function ai(path,body){if(busy||historyId)return;if(dirty&&!await confirmAction('将当前修改保存为正式版本，随后生成新草稿。',{title:'保存后继续生成？',confirmLabel:'保存并继续',cancelLabel:'继续编辑',danger:false}))return;if(dirty&&!await saveVersion())return;if(Object.hasOwn(body,'expected_revision'))body.expected_revision=state.expectedRevision;lock(true);try{message('正在处理 AI 简历请求…');const {task}=await api('/api/profile/tasks',{action:path,input:body});await waitForTask(task,api,t=>message(t));await load(false);message('AI 草稿已生成，请核对后保存为新版本。');}catch(e){error(e);}finally{lock(false);}}
function renderJobIdentity(item,data){
 const key=item?.pendingJobKey??(item?.kind==='custom'&&item.jobKeys.length===1?item.jobKeys[0]:null);
 const job=key&&data.jobs?.find(row=>resumeJobMatches(row,key));
 const header=$('resume-job-title'),title=document.querySelector('.resume-editor-header h1');
 header.hidden=!job;header.textContent=job?.company??'';
 if(item)title.textContent=item.pendingJobKey&&job?job.title:item.name;
 const draftJob=!!item?.pendingJobKey;
 $('preparation-save').textContent=draftJob?'保存并关联':'保存';
 $('preparation-save').classList.add('primary');$('preparation-save').classList.remove('secondary');
 $('resume-save-as').disabled=draftJob;
 if(draftJob){$('resume-save-as').title='先保存这份岗位简历，再另存。';$('resume-save-as').setAttribute('aria-description',$('resume-save-as').title);}
 else{$('resume-save-as').removeAttribute('title');$('resume-save-as').removeAttribute('aria-description');}
 $('preparation-print').classList.add('secondary');
 const remove=$('resume-delete-entry'),label=item?.savedAt?'删除简历':'删除草稿';
 remove.querySelector('span').textContent=label;remove.setAttribute('aria-label',label);remove.title=label;
 const target=$('resume-job');
 target.textContent=draftJob?'待关联':item?.jobKeys.map(key=>data.jobs?.find(row=>resumeJobMatches(row,key))?.title??'原关联岗位已移除').join('、')||'未关联';
}
const renderBindings=renderJobIdentity;
function normalizeEditorDocument(doc){
  doc.editorVersion=2;doc.manualEntries??=[];doc.presentation=presentation(doc.presentation);return doc;
}
function openIndependent(item,data,recover=true){document.getElementById('resume-empty')?.remove();document.getElementById('resume-empty-create')?.remove();$('preparation-save').hidden=false;
  const fields=$('resume-modules');
  if(fields.dataset.documentId&&fields.dataset.documentId!==item.id)fields.replaceChildren();
  fields.dataset.documentId=item.id;
  storageKey='career-resume-independent:'+key+':'+item.id;draftQueue.clearError();
  state={profile:data.profile,availableExperiences:data.availableExperiences,expectedRevision:item.revision,savedAt:item.savedAt,history:data.history,otherResumes:[],analysisReady:false,workspace:null};
  draftRevision=item.draft?.revision??0;doc=structuredClone(item.draft?.document??item.document);historyId='';dirty=!!item.draft;sharedDirty=false;initialDraft=false;guidance=[];referenceBase=null;
  let recovered=false;const baseDocument=normalizeEditorDocument(structuredClone(item.document));
  if(recover){try{const local=JSON.parse(localStorage.getItem(storageKey));if(local?.baseRevision===item.revision&&local.doc){doc=local.doc;dirty=true;recovered=true;initialDraft=local.initialDraft===true;guidance=local.guidance??[];}}catch{}}
  else localStorage.removeItem(storageKey);
  $('resume-modules').dataset.reference=(item.starterMode==='reference'||(!item.starterMode&&localStorage.getItem('career-resume-reference:'+item.id)==='true'))?'true':'false';
  normalizeEditorDocument(doc);personal={...(state.profile.personalInformation??{})};education=state.profile.experiences.filter(e=>e.kind==='education').map(e=>({id:e.id,title:e.title,details:{...e.resumeDetails}}));
  referenceStart=$('resume-modules').dataset.reference==='true'&&!item.savedAt&&!hasResumeContent({...baseDocument,basics:{...baseDocument.basics,photo:''}});
  let referenceDocument;
  if(referenceStart){
    // Reuse displayed education IDs for recovered samples while comparing content.
    const existingEducation=(recovered||item.draft)?doc.basics?.education:undefined;
    referenceDocument=starterReferenceResume({...baseDocument,presentation:presentation(baseDocument.presentation)},existingEducation);
    if(!item.draft&&!recovered)doc=referenceDocument;
    referenceDocument=structuredClone(referenceDocument);
  }
  document.querySelector('.resume-editor-header h1').textContent=item.name;renderBindings(item,data);
  // Rebuild both sides with the current comparison rules. Cached signatures from
  // previous releases are not authoritative; the saved document is.
  $('resume-editor').hidden=false;$('resume-ai-panel').hidden=true;$('resume-context').replaceChildren();$('resume-versions-entry').textContent='选择简历';render({opening:true});
  // The untouched reference is a starting view, not a user edit or a recovery draft.
  baseline=resumeSignature(referenceDocument??baseDocument);dirty=resumeSignature(doc)!==baseline;remember();setVariantState(dirty?'未保存':state.savedAt?'已保存':'新简历');fitColumns();
  // A reload may have recovered newer input from the page cache after a failed write.
  message(dirty&&matchesStoredDraft()?'已恢复未保存内容。':'');
}
async function load(){
  const url=new URL(location.href),newResume=url.hash==='#new-resume';
  const fromJob=newResume?url.searchParams.get('fromJob'):null;
  const additionalForJob=newResume&&fromJob===null&&url.searchParams.has('newForJob');
  const requestedJob=additionalForJob?url.searchParams.get('newForJob'):fromJob;
  let target,missingJob=false;
  if(requestedJob!==null){
    try{target=await readJobResumeEntry(requestedJob);}
    catch(error){if(error.message!=='resume_job_not_found')throw error;missingJob=true;}
    if(target?.hasLinkedResume&&!additionalForJob){location.replace(jobResumeDetailHref(target.key));return;}
  }
  if(!newResume&&url.searchParams.has('jobMotherFor')){
    // A saved URL from the previous two-step flow still opens its original draft.
    // It does not attach or rewrite that draft as a side effect.
    url.searchParams.delete('jobMotherFor');url.searchParams.delete('jobMotherAdditional');
    history.replaceState(history.state,'',url);
  }
  await library.load(workspaceId,{directJob:!!target});settlePageRead(['/resume','/preparation']);
  if(newResume){
    const current=new URL(location.href);
    current.hash='';current.searchParams.delete('fromJob');current.searchParams.delete('newForJob');history.replaceState(history.state,'',current);
    if(missingJob)message('来源岗位已不存在，请返回我的岗位核对。');
    else if(target){
      if(await library.prepareForJob(target,additionalForJob)===false){
        const back=new URL(jobResumePanelHref(target.key),location.origin);
        if(!additionalForJob)back.searchParams.delete('panel');
        location.replace(back.href);
        return;
      }
    }
    else await library.create();
  }
  const seen='resume-reference-seen:'+key;
  if(doc&&!hasResumeContent(doc))localStorage.setItem(seen,'1');
}
$('preparation-back').onclick=()=>{remember();location.href=general?'/profile':'/my-jobs?job='+encodeURIComponent(workspaceId);};
$('resume-save-basics').onclick=saveShared;$('preparation-save').onclick=()=>library.save();$('resume-use-latest').onclick=updatePersonal;
$('preparation-generate').onclick=async()=>{
 if(busy||historyId)return;
 const replace=!!state.expectedRevision;
 if(replace&&!dirty&&!await confirmAction('新草稿将替换当前岗位草稿，保留已保存的版本。',{title:'替换当前草稿？',confirmLabel:'替换草稿'}))return;
 await ai('/api/profile/preparation/generate',{confirm_replace:replace,preserve_selection:replace});
};
$('resume-history').onchange=()=>{};
function showPaperPreview(d,body,content){
  const viewport=el(body,'div');viewport.className='resume-reference-preview';const surface=el(viewport,'div'),root=el(surface,'div');root.style.width='794px';
  paginateResume(document,content,root);root.style.transformOrigin='top left';
  const resize=()=>{const scale=Math.min(1,(viewport.clientWidth-16)/794);root.style.transform='scale('+scale+')';surface.style.height=root.offsetHeight*scale+'px';surface.style.width=794*scale+'px';};
  const observer=new ResizeObserver(resize);observer.observe(viewport);resize();d.addEventListener('close',()=>observer.disconnect(),{once:true});
}
$('resume-zoom').onchange=()=>{zoom(true);};$('resume-zoom-reset').onclick=()=>{customScale=PREVIEW_BASE_SCALE;$('resume-zoom').value='custom';zoom(true);};
function wheelZoom(event){if(!event.ctrlKey)return;event.preventDefault();const scroll=$('resume-preview-scroll'),root=$('resume-preview'),rect=root.getBoundingClientRect(),old=currentScale,x=(event.clientX-rect.left)/old,y=(event.clientY-rect.top)/old;
  const minimum=Number(document.querySelector('.resume-zoom-stepper input')?.min||50)/100;
  customScale=Math.max(minimum*PREVIEW_BASE_SCALE,Math.min(1.5*PREVIEW_BASE_SCALE,old*Math.exp(-event.deltaY*.002)));$('resume-zoom').value='custom';zoom();const next=root.getBoundingClientRect();scroll.scrollLeft+=next.left+x*currentScale-event.clientX;scroll.scrollTop+=next.top+y*currentScale-event.clientY;
}
$('resume-preview-scroll').addEventListener('wheel',wheelZoom,{passive:false});
let resizeFrame,previewWidth,previewHeight;
const layoutObserver=new ResizeObserver(()=>{
  cancelAnimationFrame(resizeFrame);
  if(!doc)return;
  const scroll=$('resume-preview-scroll');
  if(document.body.dataset.route==='/resume'&&!scroll.closest('dialog')&&
    scroll.clientWidth===previewWidth&&scroll.clientHeight===previewHeight)return;
  resizeFrame=requestAnimationFrame(()=>{if(doc)fitColumns();});
});layoutObserver.observe(document.querySelector('.resume-editor-page'));layoutObserver.observe($('resume-preview-scroll'));layoutObserver.observe($('resume-editor'));layoutObserver.observe(document.querySelector('.resume-editor-header'));
window.addEventListener('beforeunload',event=>{
  if(approvedNavigation||(!dirty&&!sharedDirty&&!draftQueue.writing&&!draftRevision))return;
  remember();
  if(!sharedDirty&&!composing&&!draftQueue.writing&&!draftQueue.failed&&!library.writingVersion&&
    !initialDraft&&!pendingGuidance(doc,guidance).length&&matchesStoredDraft())return;
  event.preventDefault();event.returnValue='';
});
window.addEventListener('pagehide',()=>{clearTimeout(timer);clearTimeout(paintTimer);cancelAnimationFrame(resizeFrame);layoutObserver.disconnect();});
window.addEventListener('pageshow',event=>{approvedNavigation=false;if(event.persisted){layoutObserver.observe(document.querySelector('.resume-editor-page'));if(doc)fitColumns();}});
document.addEventListener('career-data-changed',()=>{if(!dirty&&!sharedDirty&&!busy&&!historyId&&!document.querySelector('.resume-source-dialog[open],.resume-job-base-dialog[open]'))load(false).catch(error);});
if(!workspaceId&&!general){message('');for(const id of ['preparation-back','preparation-save','preparation-print'])$(id).hidden=true;emptyState(document.querySelector('main'),{title:'先选择要准备的岗位',description:'岗位简历使用独立草稿，保留通用简历和投递时版本。',icon:'job',primary:{label:'选择岗位',href:'/my-jobs'},secondary:{label:'编辑通用简历',href:'/resume'}});}else load().catch(e=>message('简历读取失败：'+(copies[e.message]??'请返回重试，原资料未改动。'))).finally(()=>settlePageRead(['/resume','/preparation']));
if(!workspaceId&&!general)settlePageRead(['/preparation']);
