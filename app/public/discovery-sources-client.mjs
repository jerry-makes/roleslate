import {installSourceFilters} from './source-evidence-filters.mjs';
import {setNotificationView} from './notification-center.mjs';
import {gearPreferences,autoSaveSetting} from './gear-preferences.mjs';
import {highlightSearch} from './search-highlight.mjs';
import {updateTourInventory} from './product-tour-examples.mjs';
import {JOB_POOL_CAPACITY} from '/public/job-pool-capacity.mjs';
import {settlePageRead,showReadPlaceholder} from './read-state.mjs';
import {showResultToast} from './ui-surfaces.mjs';
import {watchActionFeedback} from './action-feedback.mjs';
import {pageState} from './session-navigation.mjs';
import {installSourceLedger,sourceJobsLink} from './source-ledger.mjs';
import {installBulkSources} from './source-bulk.mjs';
import {sourceActionState,prioritizeSources,sourceLoginAction,sourceLoginSupported} from './source-priority.mjs';
import {discoveryChangeCount} from '/pool-progress.mjs';
const takeFeedbackTrigger=installFeedbackTriggers(document);
import {chooseAction,confirmAction,protectNavigation,anchoredPopover,emptyState,dialogTitleHelp,bindHoverHelp} from './ui-surfaces.mjs';
import { requestJson } from '/request-json.mjs';
import {readProgressResponse} from '/analysis-run-progress.mjs';

import { processingFeedback,installFeedbackTriggers } from '/processing-feedback.mjs';
import {taskDialog} from '/task-dialog.mjs';
import {afterSurfaceExit,reducedSurfaceMotion} from './surface-motion.mjs';
const $ = id => document.getElementById(id), root = $('discovery-app'), status = $('discovery-status');
watchActionFeedback(status);
const sourceHead=document.createElement('div');sourceHead.className='page-head';const sourceIntro=document.createElement('p');sourceIntro.textContent='管理公开招聘来源，查看同步结果。';sourceHead.append(sourceIntro);const sourceTools=document.querySelector('main>header>.actions');sourceTools.className='page-tools';const back=document.querySelector('main>header a[href="/opportunities"]');back.className='small';sourceTools.prepend(back);$('source-add-open').className='secondary small';sourceHead.append(sourceTools);root.before(sourceHead);document.querySelector('main>header').hidden=true;root.querySelector(':scope>p')?.remove();const sourceLedger=installSourceLedger({root,head:sourceHead,tools:sourceTools,onFilter:filterSources,onCategoryChange:animateSourceCategory});
let sourcesReady=false,aiSummary,hasAIUpdate=false,openingAIChanges=false;
dialogTitleHelp(sourceHead.querySelector('h2'),'普通来源由工作台同步。AI 检索来源可单独或批量核对原文，岗位统一在岗位池中查看。',{id:'source-management-help'});
const bulk=installBulkSources(root,{apply:applyBulkSources,isBusy:bulkBusy,onChange:()=>paintAIGroup()});
const failureId=new URL(location.href).searchParams.get('failureRun');
let batchReasons=new Map();
function showRuns(runs=[]){
 const current=runs.find(run=>run.runId===failureId);
 batchReasons=new Map(current?.failures.map(row=>[row.id,row]));
}
const inRun=row=>!failureId||row.dataset.automatic==='true'&&batchReasons.has(row.dataset.sourceId);
const lastSourceList=pageState('source-list',()=>({query:$('source-search').value,filter:sourceLedger.filter}));
if(!failureId&&typeof lastSourceList.query==='string')$('source-search').value=lastSourceList.query;
if(!failureId&&['enabled','disabled','action','removed'].includes(lastSourceList.filter))sourceLedger.select(lastSourceList.filter);

let key = localStorage.getItem('career-profile-local-key');
if (!key) { key = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll('+','-').replaceAll('/','_').replaceAll('=',''); localStorage.setItem('career-profile-local-key', key); }
const request = (path, method = 'GET', body, signal, onProgress) => requestJson('/api/profile/' + path, { method, signal,
  headers: { 'x-profile-key': key, ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }, onProgress?(url,options)=>fetch(url,{...options,headers:{...options.headers,accept:'application/x-ndjson'}}).then(response=>readProgressResponse(response,onProgress)):undefined);
const api = (path, method, body, signal, onProgress) => request('job-discovery/' + path, method, body, signal,onProgress);
let busy = false, inspected = null, preview = null;
const activeSyncs=new Map(),lastSyncStates=new Map(),sourceMutations=new Set();
let switchingSourceId=null;
const platformPending=new Map(),sourceOrder=new Map(),sourceActionTimes=new Map();let sourceLoadVersion=0;
const errors = {discovery_source_busy:'该来源或同一网站正在读取，请稍后再试。',discovery_stop_pending:'停止仍在处理中，来源设置尚未改变；请等待后重试。',discovery_source_removed:'来源已删除，请先从已删除中恢复。',discovery_task_changed:'同步任务已变化，请刷新来源状态；未停止其他任务。', discovery_source_unsupported: '当前还不支持从这个来源批量发现岗位。',
  discovery_source_session_required:'该网站当前需要额外页面会话，暂不能自动采集。可保留原始链接。',
  discovery_source_access_restricted:'该网站的公开岗位接口当前受限，暂不能自动采集。',
  discovery_directory_restricted:'这个目录限制公开读取范围，需要目录方提供允许的数据入口。',
  discovery_source_disabled: '请先启用这个来源。', discovery_source_exists: '这个来源已经添加。',
  discovery_preview_expired: '预览已过期或应用已重启，请重新刷新来源。',
  discovery_source_capacity:'已登记 500 个来源，请先移除一个来源。',
  job_capacity_limit: `岗位池已达到 ${JOB_POOL_CAPACITY.toLocaleString('en-US')} 条容量上限，已有岗位保留。`,
  discovery_rate_limited: '公开来源暂时限制请求，请稍后手动重试。', task_in_progress: '岗位获取已有任务正在运行，请稍后再试。' };
errors.discovery_real_source_pending = '这个来源的使用条件待确认，当前不能启用采集或导入。';
errors.invalid_source_url='请输入不含账号密码的公开 HTTP 或 HTTPS 网址。';
errors.invalid_discovery_source='请填写有效的招聘官网地址和来源名称。';
errors.source_page_unavailable='招聘页面未能正常载入，请稍后重试或查看原站。';errors.source_timeout='来源读取超时，请稍后重试。';errors.source_access_required='原站未接受本次读取，可打开招聘网址核对。';errors.source_policy_restricted='已检测到限制自动读取的站点规则。';errors.discovery_source_unverified='尚未取得可核实的岗位信息。';errors.source_fetch_failed='来源暂时无法读取，请稍后重试。';
Object.assign(errors,{source_login_required:'请先登录 BOSS，再更新岗位池。',source_verification_required:'BOSS 要求验证，已停止读取。请重新登录。',source_rate_limited:'BOSS 暂时限制读取，请稍后重试。',source_session_busy:'BOSS 正在登录或同步，请先完成或停止当前操作。',source_browser_unavailable:'无法打开独立浏览器，请检查本机 Microsoft Edge。',source_login_window_closed:'登录窗口已关闭，请重新打开。',source_login_incomplete:'尚未检测到登录，请在独立窗口完成登录后重试。',source_encryption_unavailable:'本机安全存储不可用，未保存登录会话。',source_session_save_failed:'会话未能保存，请重试。已有岗位保留。'});
for(const code of ['source_login_required','source_verification_required','source_rate_limited','source_session_busy'])errors[code]=errors[code].replaceAll('BOSS','招聘平台');
errors.source_login_window_closed='登录窗口已关闭，登录未完成。请重新登录。';
errors.source_login_redirect_loop='登录页反复跳转，登录未完成，窗口已关闭。请稍后重新登录；若原站也无法打开，请先处理原站访问限制。';
errors.source_login_navigation_failed='官方登录页未能正常打开，登录窗口已关闭。请稍后重新登录；已有岗位和会话保留。';
errors.source_login_blank_page='BOSS 登录页退到了空白页，登录未完成，窗口已关闭。请稍后重新登录；也可先在普通浏览器核对官方登录页。';
errors.source_login_environment_rejected='BOSS 登录页在专用窗口触发环境检查并关闭，登录未完成。普通 Edge 的登录状态不会自动接入工作台。';
errors.source_browser_bridge_unavailable='尚未收到专用 Edge 的连接响应。请保留窗口，稍后重试。';
errors.source_browser_connector_outdated='连接扩展仍是旧版本。请在专用 Edge 的 edge://extensions 重新加载“求职工作台 · BOSS 浏览器连接”，再刷新 BOSS 页面。';
errors.source_browser_developer_mode_required='连接扩展被 Edge 停用。请在专用 Edge 新建标签页，打开 edge://extensions，开启“开发人员模式”并启用“求职工作台 · BOSS 浏览器连接”，然后返回 BOSS 页面。';
errors.source_browser_extension_disabled='连接扩展被 Edge 停用。请在专用 Edge 的 edge://extensions 查看“求职工作台 · BOSS 浏览器连接”的停用原因，并按浏览器要求处理。';
errors.source_browser_window_closed='BOSS 专用窗口已关闭，连接已中断。请重新连接后继续同步，已获取岗位保留。';
errors.source_browser_connection_lost='与 BOSS 专用窗口的连接已中断。已获取岗位保留，请重新连接后继续同步。';
errors.source_browser_in_use='专用 Edge 中有未完成的输入，已暂停读取。请先完成或取消该输入，再继续获取岗位。';
const add = (parent, tag, text) => { const node = document.createElement(tag); node.textContent = text; parent.append(node); return node; };
const button = (parent, label, action) => { const node = add(parent, 'button', label); node.type = 'button'; node.className = 'secondary'; node.onclick = action; return node; };
const addPanel=$('source-add-content');
let alternativeDraft=null,draftProbe=null,entryMode='ai',checkedFrom='manual';
const candidateViews=new Map(),wideSources=matchMedia('(min-width:960px)');
const candidatePane=$('source-candidate-pane'),paneStatus=$('source-pane-status');
const searchScroller=()=>wideSources.matches?$('source-ai-search'):addTask.body;
const detailScroller=()=>addTask.dialog.hasAttribute('data-source-split')?candidatePane:addTask.body;
let selectedCandidate=null,manualBeforeCandidate=null,manualCheck=null,resultsScroll=0,sampleScroll=0,sampleOpener=null;
// Only user inputs belong in the close guard. The inspection name, read
// result and replacement permission are transient and never a saved draft.
const retainedAddresses=new Map();
const urlKey=value=>URL.canParse(value)?new URL(value).href:(value??'').trim();
const addDraft=()=>JSON.stringify([$('discovery-url').value,$('discovery-name').value]);
let addBaseline=addDraft();
function changedAddress(){
 const original=urlKey(alternativeDraft.source.sourceUrl);
 return urlKey($('discovery-url').value)!==original&&(!inspected||urlKey(inspected.sourceUrl)!==original);
}
function canAddAlternative(){return draftVerified()&&changedAddress();}
function sourceFormDirty(){
 if(alternativeDraft)return !alternativeDraft.committed&&changedAddress();
 if(addDraft()!==addBaseline)return true;
 if(selectedCandidate&&JSON.stringify([manualBeforeCandidate.url,manualBeforeCandidate.name])!==manualBeforeCandidate.baseline)return true;
 // The active candidate is represented by the live inputs above, not its last cached name.
 return [...candidateViews.values()].some(view=>view!==selectedCandidate&&view.name!==undefined&&view.name!==view.initialName);
}
const addTask=taskDialog({unsavedCopyId:'P136',id:'source-add-dialog',title:'AI 搜索来源',nodes:[addPanel],parent:root,dirty:sourceFormDirty});
// Closing a trial must not prompt for an unrelated editor, but leaving the
// page must still protect it and any inputs explicitly kept on this page.
protectNavigation(()=>retainedAddresses.size>0||!!alternativeDraft?.otherEdits);
const addFooter=document.createElement('footer');addFooter.className='source-add-footer';
const searchPurpose='同一入口搜索招聘官网和公开岗位。普通来源可添加后同步；AI 检索岗位核对原文后自动入池，证据不足的结果标为待核实。';
const addHelp=dialogTitleHelp(addTask.dialog.querySelector('h2'),searchPurpose,{id:'source-add-purpose'});
const switchEntry=button(addFooter,'填写官网地址',()=>{
 if(busy)return;
 addTask.status.textContent='';status.textContent='';
 if(selectedCandidate&&wideSources.matches){returnToSearch();setEntryMode('manual');}
 else if(entryMode==='sample')backToSamples();
 else if(entryMode==='check'||entryMode==='inspect'){
  if(selectedCandidate)returnToSearch();
  else{manualCheck={url:$('discovery-url').value,name:$('discovery-name').value,inspected,probe:draftProbe};resetSourceCheck();setEntryMode('manual');}
 }else{
  if(entryMode==='ai')resultsScroll=searchScroller().scrollTop;
  setEntryMode(entryMode==='manual'?'ai':'manual');
  if(entryMode==='ai')void checkSearchAvailability();
  if(entryMode==='ai')searchScroller().scrollTop=resultsScroll;
 }
});switchEntry.classList.add('source-method-switch');
const bulkActions=add(addFooter,'div','');bulkActions.className='source-batch-actions';
const bulkAdd=button(bulkActions,'一键添加全部',addVerifiedSources);
bulkAdd.hidden=bulkAdd.disabled=true;
const cancelAdd=button(addFooter,'取消',()=>addTask.close());
const checkSource=button(addFooter,'检查来源',null);checkSource.type='submit';checkSource.setAttribute('form','discovery-inspect');checkSource.className='';
const saveSource=button(addFooter,'确认添加',null);saveSource.type='submit';saveSource.setAttribute('form','discovery-add');saveSource.className='';saveSource.hidden=true;
const migrateLabel=add($('discovery-add'),'label','');migrateLabel.className='source-replace-option';migrateLabel.hidden=true;
const migrateCheck=document.createElement('input');migrateCheck.type='checkbox';migrateCheck.setAttribute('aria-describedby','source-alternative-note');
const migrateText=document.createElement('span');migrateLabel.append(migrateCheck,migrateText);
const paneActions=add(addFooter,'div','');paneActions.className='source-pane-actions';paneActions.hidden=true;
const closePane=button(paneActions,'关闭详情',()=>{if(!busy)returnToSearch();});
function backToSamples(){
 setEntryMode('check',false);
 detailScroller().scrollTop=sampleScroll;
 (sampleOpener?.isConnected?sampleOpener:$('source-probe-draft')).focus({preventScroll:true});
}
addTask.dialog.append(addFooter);addTask.status.setAttribute('aria-atomic','true');
addTask.body.prepend(addTask.status);
addTask.dialog.addEventListener('cancel',event=>{
 if(!busy&&!selectedCandidate)return;
 event.preventDefault();event.stopImmediatePropagation();
 if(!busy){if(entryMode==='sample')backToSamples();else returnToSearch();}
},true);
$('source-ai-search').addEventListener('scroll',()=>{
 if(wideSources.matches&&!$('source-ai-search').hidden)resultsScroll=$('source-ai-search').scrollTop;
});
addTask.body.addEventListener('scroll',()=>{
 if(!wideSources.matches&&entryMode==='ai')resultsScroll=addTask.body.scrollTop;
});
wideSources.addEventListener('change',()=>{
 if(!addTask.dialog.open)return;
 setEntryMode(entryMode,false);
 if(!$('source-ai-search').hidden)searchScroller().scrollTop=resultsScroll;
});
let panelSlide=null;
window.addEventListener('resize',()=>panelSlide?.cancel());
function setEntryMode(mode,focus=true){
 const changed=entryMode!==mode;
 entryMode=mode;const ai=mode==='ai',manual=mode==='manual',checking=mode==='check';
 const reading=mode==='inspect',sample=mode==='sample',detail=checking||sample||reading;
 const split=!!selectedCandidate&&wideSources.matches&&detail;
 const shifting=addTask.dialog.open&&wideSources.matches&&split!==addTask.dialog.hasAttribute('data-source-split');
 const previousLeft=shifting?addTask.dialog.getBoundingClientRect().left:0;
 if(shifting)panelSlide?.cancel();
 addTask.dialog.toggleAttribute('data-source-split',split);addPanel.dataset.step=mode;
 if(shifting&&!reducedSurfaceMotion()){
  const targetLeft=parseFloat(getComputedStyle(addTask.dialog).left);
  if(Number.isFinite(targetLeft)&&Math.abs(targetLeft-previousLeft)>1){
   panelSlide=addTask.dialog.animate([{left:previousLeft+'px'},{left:targetLeft+'px'}],{duration:250,easing:'cubic-bezier(.32,0,.25,1)'});
  }
 }
 $('source-ai-search').hidden=!(ai||split);
 bulkActions.hidden=!(ai||split);
 if(!bulkActions.hidden&&cancelAdd.parentElement!==bulkActions)bulkActions.append(cancelAdd);
 if(bulkActions.hidden&&cancelAdd.parentElement!==addFooter)addFooter.insertBefore(cancelAdd,checkSource);
 updateBulkAdd();$('discovery-inspect').hidden=!manual&&!(alternativeDraft&&checking);
 candidatePane.hidden=!detail;paneStatus.hidden=!reading;
 $('discovery-add').hidden=!checking;$('source-sample-detail').hidden=!sample;
 checkSource.hidden=!manual||!!alternativeDraft;saveSource.hidden=!checking;
 const mayReplace=alternativeDraft?.source.id.startsWith('beisen_api:')&&inspected?.adapterId==='beisen_api'&&canAddAlternative();
 migrateLabel.hidden=!checking||!mayReplace;
 if(!mayReplace)migrateCheck.checked=false;
 if(alternativeDraft)showAlternativeStep(checking);
 syncSourceConfirmation();
 $('discovery-name').readOnly=busy||selectedCandidate?.row.status==='duplicate';
 paneActions.hidden=!split;closePane.hidden=!split;
 const saveParent=split?paneActions:addFooter;
 if(saveSource.parentElement!==saveParent)saveParent.append(saveSource);
 switchEntry.hidden=!!alternativeDraft&&!sample;
 switchEntry.textContent=ai||split?'填写官网地址':sample?'返回样本列表':checking&&!selectedCandidate?'返回官网地址':candidateViews.size?'返回搜索结果':'返回 AI 搜索';
 $('source-add-purpose').textContent=ai||split?searchPurpose:'官网用于反复同步；一次性导入请使用岗位池的“新增岗位 → 读取公开岗位链接”。';
 addHelp.setVisible(!alternativeDraft&&(!sample||split));
 if(!ai&&!split)limitPopup.hide();
 if(manual&&searchControl)stopTargetSearch();
 if(changed)detailScroller().scrollTop=0;
 if(focus&&!reading)(sample?$('source-sample-detail').querySelector('h3'):$(ai?'source-ai-query':manual?'discovery-url':'discovery-name')).focus({preventScroll:true});
}
function resetSourceCheck(clearStatus=true){inspected=null;draftProbe=null;$('source-probe-controls').hidden=true;showDraftProbe(null);saveSource.disabled=false;$('discovery-add').hidden=true;checkSource.hidden=false;saveSource.hidden=true;addTask.status.textContent='';if(clearStatus)status.textContent='';}
$('discovery-url').addEventListener('input',()=>{
 if(!alternativeDraft){
  const previous=inspected??manualCheck?.inspected;
  if(previous&&$('discovery-name').value===previous.name)$('discovery-name').value='';
  manualCheck=null;
 }
 resetSourceCheck();setEntryMode('manual',false);
});
const previewTask=taskDialog({id:'source-preview-dialog',title:'发现结果预览',nodes:[$('discovery-preview')],parent:root});
$('source-add-open').onclick=()=>{finishAddExit?.();addTask.show();setEntryMode(entryMode);if(entryMode==='ai'||selectedCandidate)void openBackgroundSearch();if(selectedCandidate&&entryMode==='inspect')void selectCandidate(selectedCandidate);};
const addressNote=$('source-alternative-note'),trialButton=$('source-probe-draft');
const trialHeading=trialButton.parentElement,sourceNameField=$('discovery-add').querySelector('.source-name-field');
function setAlternativeForm(open){
 addTask.dialog.toggleAttribute('data-alternative',open);
 const title=open?'试用新招聘网址':'AI 搜索来源';
 addTask.dialog.querySelector('h2').textContent=title;
 addTask.dialog.querySelector('header .drawer-close').setAttribute('aria-label',open?'关闭网址试读':'关闭'+title);
 $('discovery-inspect').querySelector('label').textContent=open?'新招聘网址':'招聘官网地址';
 $('discovery-url').placeholder=open?'粘贴新的官方招聘网址':'粘贴企业招聘官网网址';
 $('discovery-url').setAttribute('aria-describedby',open?'source-alternative-note':'source-add-purpose');
 // Keep the ordinary add/search form and its sample controls intact on return.
 trialHeading.querySelector('h3').hidden=open;
 $('discovery-add').insertBefore($('source-probe-controls'),open?sourceNameField:migrateLabel);
 if(!open){
  trialHeading.append(trialButton);trialButton.className='secondary small';trialButton.hidden=false;
  sourceNameField.hidden=false;addressNote.hidden=true;
  $('source-check-result').hidden=false;$('discovery-source-info').hidden=false;
 }
}
function showAlternativeStep(checking){
 const supported=checking&&inspected.probeSupported,verified=checking&&draftVerified();
 const pending=checking&&inspected.accessState==='PENDING_SOURCE_AUTHORIZATION';
 const changedUrl=checking&&urlKey(inspected.sourceUrl)!==urlKey($('discovery-url').value);
 const trialInFooter=entryMode==='manual'||(supported&&!verified);
 if(trialInFooter&&trialButton.parentElement!==addFooter)addFooter.insertBefore(trialButton,saveSource);
 if(!trialInFooter&&trialButton.parentElement!==trialHeading)trialHeading.append(trialButton);
 trialButton.hidden=!trialInFooter&&!supported;
 trialButton.className=trialInFooter?'primary':'secondary small';
 saveSource.hidden=sourceNameField.hidden=!checking||!canAddAlternative();
 saveSource.disabled=saveSource.hidden||busy;
 if(checking){
  // A canonical destination different from the input must remain visible.
  $('source-check-result').hidden=!pending&&!changedUrl;
  $('discovery-source-info').hidden=!changedUrl;
  candidatePane.hidden=!pending&&!changedUrl&&!draftProbe;
 }
}
function syncSourceConfirmation(){
 saveSource.textContent=migrateCheck.checked?'确认替换':'确认添加';
 if(!alternativeDraft)return;
 if(entryMode!=='check')addressNote.textContent='';
 else if(!inspected.probeSupported)addressNote.textContent='这个网址不支持试读，请核对官方招聘网址。';
 else if(!canAddAlternative())addressNote.textContent='';
 else if(migrateCheck.checked)addressNote.textContent='点击「确认替换」后，原来源改用新网址。';
 else addressNote.textContent='确认添加后会新增一条来源，原来源保留。';
 addressNote.hidden=!addressNote.textContent;
}
migrateCheck.onchange=syncSourceConfirmation;
function openAlternative(source){
 if(busy||addTask.dialog.open)return;
 finishAddExit?.();
 migrateCheck.checked=false;migrateText.textContent='这是同一雇主，替换「'+source.name+'」的招聘网址';
 const key=JSON.stringify([source.id,source.sourceUrl]),retained=retainedAddresses.get(key);
 alternativeDraft={source,key,retained,otherEdits:sourceFormDirty(),selectedCandidate,url:$('discovery-url').value,name:$('discovery-name').value,baseline:addBaseline,inspected,probe:draftProbe,mode:entryMode,checkedFrom};
 retainedAddresses.delete(key);
 selectedCandidate=null;$('discovery-url').value=retained?.url??source.sourceUrl??'';$('discovery-name').value='';
 resetSourceCheck();
 setAlternativeForm(true);setEntryMode('manual',false);
 addTask.show();$('discovery-url').select();$('discovery-url').focus();
}
new MutationObserver(()=>{for(const task of [addTask,previewTask,detailTask])if(task.dialog.open)task.status.textContent=status.textContent;}).observe(status,{childList:true,characterData:true,subtree:true});
function animateSourceCategory(buttons,apply){
 const surface=root.querySelector('.source-ledger-surface');
 const targets=[surface,...buttons].filter(Boolean),animate=surface?.animate&&!reducedSurfaceMotion();
 const paint=button=>{
  const {backgroundColor,borderColor,boxShadow,color}=getComputedStyle(button);
  return {backgroundColor,borderColor,boxShadow,color};
 };
 // Continue from what was painted if the user switches again mid-transition.
 const from=animate?buttons.map(paint):[];
 for(const element of targets)for(const motion of element.getAnimations())if(motion.id==='source-category-enter')motion.cancel();
 apply();
 if(!animate)return;
 const to=buttons.map(paint),start=document.timeline.currentTime,options={duration:180,easing:'cubic-bezier(.2,.65,.3,1)'};
 const play=(element,keyframes)=>{
  const motion=element.animate(keyframes,options);
  motion.id='source-category-enter';
  if(start!==null)motion.startTime=start;
 };
 play(surface,[{opacity:.84,transform:'translateY(4px)'},{opacity:1,transform:'translateY(0)'}]);
 buttons.forEach((button,index)=>play(button,[from[index],to[index]]));
}
const highlightedQueries=new WeakMap();
function filterSources(){
 const q=$('source-search').value.trim().toLowerCase(),scope=sourceLedger.filter;
 document.getElementById('source-empty')?.remove();
 const rows=[...$('discovery-list').querySelectorAll(':scope>tr[data-source-id]')];let visible=0;
 for(const row of rows){
  row.hidden=!inRun(row)||!sourceLedger.matches(row)||!row.dataset.search.includes(q);
  if(!row.hidden){visible++;if((highlightedQueries.get(row)??'')===q)continue;highlightedQueries.set(row,q);const title=row.querySelector('.source-identity h3'),link=row.querySelector('.source-identity a');highlightSearch(title,row.source.name,q);if(link)highlightSearch(link,sourceHost(row.source.sourceUrl),q);}
 }
 if(sourcesReady){bulk.sync();paintAIGroup();}
 if(visible)return;
 const tr=document.createElement('tr');tr.id='source-empty';const cell=document.createElement('td');cell.colSpan=4;tr.append(cell);$('discovery-list').append(tr);
 emptyState(cell,{title:rows.length?(scope==='action'&&!q?'当前没有需要处理的来源':'没有符合条件的来源'):'还没有招聘来源',
  primary:rows.length?{label:q?'清空搜索':'清空筛选',onClick:()=>sourceLedger.clear(q?scope:'all')}:{label:'添加来源',onClick:()=>$('source-add-open').click()}});
}
$('source-search').oninput=filterSources;
const detailContent=document.createElement('div');detailContent.className='source-detail-content';
const detailTask=taskDialog({id:'source-detail-dialog',title:'来源详情',nodes:[detailContent],parent:root});
const loginHelp=dialogTitleHelp(detailTask.dialog.querySelector('h2'),'',{id:'source-login-scope',label:'登录信息与读取范围'});
loginHelp.setVisible(false);
let detailSourceId=null,detailSignature='',detailNameExpanded=false,detailOpener=null,platformPoll=null,detailProbe=null;
function schedulePlatformPoll(source){
 clearTimeout(platformPoll);if(!source.platform||source.connection?.status!=='login_pending'||!detailTask.dialog.open)return;
 platformPoll=setTimeout(async()=>{if(!detailTask.dialog.open||detailSourceId!==source.id)return;if(busy){schedulePlatformPoll(source);return;}try{const current=await request('opportunity-discovery/platforms/'+source.platform);if(JSON.stringify(current.connection)!==JSON.stringify(source.connection))await load();else schedulePlatformPoll(source);}catch{schedulePlatformPoll(source);}},2000);
}
const detailFooter=document.createElement('footer');detailTask.dialog.append(detailFooter);
const detailNameObserver=new ResizeObserver(()=>syncDetailName());
let detailNameLines;
function syncDetailName(){
 const name=detailContent.querySelector('#source-detail-name');
 if(!name?.isConnected||!detailTask.dialog.open){detailNameObserver.disconnect();return;}
 if(!name.clientHeight)return;
 const expand=detailContent.querySelector('.source-name-expand');
 // Measure actual overflow. When open, use the CSS clamp without briefly folding the title.
 const open=name.classList.contains('is-expanded');
 const style=getComputedStyle(name);
 if(!open)detailNameLines=parseInt(style.webkitLineClamp,10);
 const limit=open?detailNameLines*parseFloat(style.lineHeight):name.clientHeight;
 const clipped=name.scrollHeight>limit+1;
 if(!clipped)detailNameExpanded=false;
 name.classList.toggle('is-expanded',detailNameExpanded);
 if(!clipped&&document.activeElement===expand)name.focus({preventScroll:true});
 // Resizing a disclosure must not restart the dialog's intrinsic-size animation.
 if(expand.hidden!==!clipped)expand.hidden=!clipped;
 const caption=detailNameExpanded?'收起名称':'展开完整名称';
 if(expand.textContent!==caption)expand.textContent=caption;
 expand.setAttribute('aria-expanded',String(detailNameExpanded));
}
function searchSourceScale(source){
 const stats=source.searchStats;
 if(!stats)return '暂无统计';
 const outdated=Date.now()>=Date.parse(stats.asOf+'T00:00:00+08:00')+86400000;
 return stats.activeJobs.toLocaleString('zh-CN')+' 个 · '+stats.asOf+(outdated?'（已过期）':'');
}
function updateSourceDetail(){
 if(!detailTask.dialog.open||!detailSourceId)return;
 const row=[...$('discovery-list').children].find(n=>n.dataset.sourceId===detailSourceId);if(!row){void detailTask.close(true);return;}
 const controls=[...row.querySelectorAll('[data-source-sync],[data-source-manage]')];
 const signature=JSON.stringify([row.source,row.dataset.state,busy,platformPending.get(detailSourceId),controls.map(n=>[n.textContent,n.disabled]),detailProbe]);if(signature===detailSignature)return;detailSignature=signature;
 const source=row.source,active=activeSyncs.get(source.id),scroll=detailTask.dialog.scrollTop,focused=document.activeElement;
 const focusKey=focused?.dataset.detailAction?'[data-detail-action="'+focused.dataset.detailAction+'"]':focused?.dataset.platformAction?'[data-platform-action="'+focused.dataset.platformAction+'"]':focused?.dataset.detailControl?'[data-detail-control="'+focused.dataset.detailControl+'"]':null;
 const historyOpen=detailContent.querySelector('[data-source-history]')?.open??false;
 const state=active?(active.stopRequested?'stopping':'running'):source.status==='running'?'running':row.dataset.state??source.status;
 const connection=source.connection??{},reading=state==='running'||state==='stopping'||connection.status==='busy';
 const actionState=sourceActionState(source,{state,active:!!active,platformOperation:platformPending.get(source.id)}),date=value=>value&&Number.isFinite(Date.parse(value))?new Date(value).toLocaleString('zh-CN'):null;
 const incomplete=['partial','stopped','interrupted','deferred'].includes(state);
 const label=source.searchOnly&&!source.removed?'仅搜索':source.kind==='ai'?(source.removed?'已删除':!source.enabled?'已停用':aiState[source.status]??'尚未检索'):reading?(state==='stopping'?syncLabels.stopping:syncLabels.running):actionState.label??(incomplete&&!controls.some(n=>n.hasAttribute('data-source-sync')&&!n.disabled)?'未完成':syncLabels[state]??({never:'尚未同步',unsupported:'暂不覆盖',verification:'待核验'}[state]??'待核验'));
 const sample=detailProbe?.sourceId===source.id&&detailProbe.url===source.sourceUrl?detailProbe.value:null;
 const reason=source.failureReason??source.verification?.reason,knownReason=reason?(errors[reason]??(/^[a-z][a-z0-9_]+$/i.test(reason)?'本轮未能读取岗位，可重试或打开原站核对。':reason)):null;
 detailNameObserver.disconnect();
 detailContent.replaceChildren();
 const identity=add(detailContent,'div','');identity.className='source-detail-identity';const copy=add(identity,'div','');copy.className='source-detail-copy';
 const name=add(copy,'h3',source.name);name.id='source-detail-name';name.className='source-detail-name source-detail-long';name.tabIndex=-1;
 const expand=button(copy,'展开完整名称',()=>{detailNameExpanded=!detailNameExpanded;syncDetailName();});
 expand.className='source-name-expand';expand.hidden=true;expand.dataset.detailControl='name';expand.setAttribute('aria-controls',name.id);
 if(Number.isSafeInteger(source.discoveredEntries)){const entries=add(copy,'p','本轮新发现 '+source.discoveredEntries+' 个企业招聘入口');entries.className='source-detail-scope';}
 if(source.coverage){const scope=add(copy,'p',source.coverage);scope.className='source-detail-scope';}
 const result=add(detailContent,'section','');result.className='source-detail-result';result.dataset.state=actionState.tone??state;const resultState=add(result,'span',label);resultState.className='source-state-label';resultState.dataset.state=actionState.tone??state;
 let message=source.removed||reading?null:connection.status==='login_pending'&&connection.loginError==='source_verification_required'?'请由你在专用 Edge 完成网站验证，再点击“完成登录”。':connection.loginError?(errors[connection.loginError]??'登录页未能正常打开，请重新登录。'):connection.status==='login_pending'?(connection.transport==='normal-edge-bridge'?'在专用 Edge 登录并进入岗位列表，再点击“完成登录”。':'在独立窗口完成登录，再点击“完成登录”。'):actionState.group==='disabled'?null:knownReason;
 if(!reading&&source.connectionRestored&&source.enabled&&!source.removed&&!active&&connection.status==='connected')message='连接已恢复，可继续同步；已获取岗位保留。';
 else if(!source.removed&&source.enabled&&!reading&&!message&&connection.transport==='normal-edge-bridge'&&connection.status==='connected')message='采集期间保持专用 Edge 开启；关闭后需重新连接再继续同步。';
 if(source.searchOnly)message=null;
 if(message){const note=add(result,'p',message);if(connection.loginError)note.role='alert';}
 const selectedFailure=row.querySelector('[data-batch]');
 if(selectedFailure&&batchReasons.get(source.id)?.reason!==message)add(result,'p',selectedFailure.textContent);
 const upstreamFields=[];
 const snapshot=source.freshness;
 const hasSnapshot=!!(snapshot&&(snapshot.asOf||snapshot.publishedAt||snapshot.status||snapshot.retained));
 const indexSource=!!snapshot||source.adapterId==='jobradar_snapshot';
 const syncedAt=source.lastSyncAt??source.lastRunAt;
 const fields=[['启用状态',source.removed?'已删除':source.policyUrl&&source.enabled?'仅原站查看':source.enabled?'已启用':source.activationState==='setup'?'未启用':'已停用'],['最近同步',date(syncedAt)??'—']];
 // Report only a finished read. A skipped or failed attempt is not a zero-result update.
 if(!reading&&syncedAt&&!source.removed&&['completed','partial'].includes(source.status)&&
    !Number.isInteger(source.discoveredEntries)&&source.kind!=='ai'){
  const found=source.lastResultSummary?.found??source.found;
  if(Number.isSafeInteger(found)&&found>=0)fields.push(['最近结果','发现 '+found+' 个岗位']);
 }
 if((!hasSnapshot||source.lastSuccessAt)&&(!syncedAt||source.lastSuccessAt!==syncedAt))fields.push(['最近成功',date(source.lastSuccessAt)??'尚无成功记录']);
 if(!reading&&source.failureStage)fields.push(['失败环节',source.failureStage]);
 if(!reading&&source.waitingForRetry&&date(source.nextRetryAt))fields.push(['最早可重试',date(source.nextRetryAt)]);
 if(source.searchOnly)fields.splice(1,fields.length,
  ['搜索结果','先显示本地岗位，外部结果稍后加入同一列表，每次最多 10 条。'],
  ['保存岗位','点“保存到岗位池”后才入库。'],
  ['联网时机','打开页面或打字时不联网查询。停用后不查询，此来源不参加同步。'],
  ['全站在招',searchSourceScale(source)+'，仅表示来源规模，不计入本地或本次结果。']);
 if(hasSnapshot){
  const {publishedAt,asOf,status,retained}=snapshot;
  if(!retained||asOf)upstreamFields.push(['快照附件更新',date(publishedAt)??'未知'],['上游最近成功采集',date(asOf)??'未知'],
   ['索引时效',status==='expired'?'超过 48 小时，已保存岗位保留。':status==='recent'?'近 48 小时有成功采集。':'未知']);
  if(retained)upstreamFields.push(['已保留快照',date(retained.asOf)??'观测时间未知'],
   ['保留快照时效',retained.status==='expired'?'已过期（超过 48 小时）':retained.status==='recent'?'近 48 小时有成功采集':'未知']);
 }
 const help=['failed','partial','blocked','unsupported','interrupted','verification'].includes(state)||source.waitingForRetry||source.freshness?.status==='expired'||actionState.group==='unavailable';
 const code=source.failureCode??source.verification?.reason;
 const canRecover=!source.searchOnly&&!reading&&help&&!source.removed&&!sourceLoginAction(source);
 const canProbe=canRecover&&!indexSource&&source.probeSupported&&!source.waitingForRetry&&!source.catalogDisabled&&!needsPolicyCheck(code);
 if(canRecover&&!source.waitingForRetry&&(knownReason||state!=='partial')){
  if(indexSource&&code==='source_rate_limited')fields.push(['下一步','等限流解除后再同步，或查看来源索引。']);
  else if(source.freshness?.status==='expired')fields.push(['下一步','等待索引更新，或同步其他来源。']);
  else if(!canProbe)fields.push(['下一步',indexSource?'查看来源索引，稍后再同步。':'前往招聘官网查看岗位。']);
 }
 if(sourceLoginSupported(source))fields.push(['连接状态',connection.status==='not_connected'&&source.publicRead&&!source.needsLogin?'公开读取':connection.transport==='normal-edge-bridge'&&connection.status==='expired'?'需要重新连接 Edge':connection.status==='login_pending'&&connection.loginError==='source_browser_connector_outdated'?'等待更新扩展':connection.status==='login_pending'&&['source_browser_developer_mode_required','source_browser_extension_disabled'].includes(connection.loginError)?'等待启用扩展':connection.status==='login_pending'&&['source_browser_bridge_unavailable','source_browser_connection_lost'].includes(connection.loginError)?'等待 Edge 连接':bossConnectionLabels[connection.status]??'尚未连接']);
 const facts=add(detailContent,'div','');facts.className='source-fact-groups';
 function renderFacts(entries,title){
  if(!entries.length)return;
  const group=add(facts,'section','');
  if(title)add(group,'h4',title);
  const list=add(group,'dl','');list.className='source-detail-facts';
  for(const [label,value] of entries){add(list,'dt',label);add(list,'dd',value);}
 }
 renderFacts(fields,upstreamFields.length?'工作台同步':'');
 renderFacts(upstreamFields,'来源快照');
 const origin=document.createElement('section');origin.className='source-detail-origin';
 if(source.sourceUrl){
  const link=add(origin,'a','');link.className='source-entry-link';link.href=source.sourceUrl;link.target='_blank';link.rel='noopener noreferrer';link.dataset.detailControl='origin';
  add(link,'strong',indexSource?'查看来源索引':'打开招聘网址');add(link,'span',sourceHost(source.sourceUrl));
  const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('aria-hidden','true');
  const path=document.createElementNS(icon.namespaceURI,'path');path.setAttribute('d','M13 4h7v7m0-7-9 9m-1-8H5v15h14v-5');icon.append(path);link.append(icon);
 }
 const canMigrate=!reading&&!source.removed&&source.id.startsWith('beisen_api:');
 if(source.policyUrl||(canRecover&&!indexSource)||canMigrate){
  const recovery=add(origin,'div','');recovery.className='source-recovery-actions';
  if(source.policyUrl){
   const policy=add(recovery,'a','查看网站规则');policy.className='ui-action-link secondary small';policy.href=source.policyUrl;policy.target='_blank';policy.rel='noopener noreferrer';policy.dataset.detailControl='policy';
  }
  function addressAction(key,label,description,handler){
   const row=add(recovery,'div','');row.className='source-address-action';
   const control=button(row,label,handler);control.dataset.detailControl=key;control.disabled=busy;
   const help=add(row,'p',description);help.id='source-address-'+key;
   control.setAttribute('aria-describedby',help.id);
   return control;
  }
  if(canProbe){
   const test=addressAction('test','试读当前网址','读取少量岗位或公告，不会启动整轮更新。',()=>runProbe(test,'正在试读当前网址…',async()=>{
    const value=(await api('sources/probe','POST',{sourceId:source.id})).probe;
    if(detailTask.dialog.open&&detailSourceId===source.id)detailProbe={sourceId:source.id,url:source.sourceUrl,value};
    updateSourceDetail();status.textContent='';
   }));test.disabled=busy||!!active;
  }
  if(sample&&(canRecover||canMigrate)){
   const outcome=add(recovery,'p',probeMessage(sample));outcome.role='status';outcome.className='source-probe-outcome';
  }
  if((canRecover&&!indexSource)||canMigrate){
   addressAction('alternative','试用新网址','原网址打不开时，粘贴新的官方招聘网址试读。确认前不会更改来源。',()=>openAlternative(source));
  }
 }
 if(origin.childElementCount)detailContent.append(origin);
 const historyState=source.lastReadStatus??(row.dataset.automatic!=='true'&&source.lastRunAt&&!['running','stopping'].includes(source.status)?source.status:null);
 const historyReason=source.lastReadReason??(source.connectionRestored||actionState.group==='disabled'?knownReason:null);
 const counts=Object.entries({found:'发现',new:'新岗位',duplicate:'已存在',pending:'待核实',updated:'更新',failed:'失败'})
  .filter(([key])=>Number.isInteger(source.lastResultSummary?.[key])&&source.lastResultSummary[key]>=0);
 if(syncedAt||source.lastSuccessAt||historyState||historyReason||counts.length){
  const history=add(detailContent,'details','');history.dataset.sourceHistory='';history.open=historyOpen;const summary=add(history,'summary','同步记录');summary.dataset.detailControl='history';
  const records=add(history,'div','');records.className='source-detail-records';
  if(syncedAt||historyState||historyReason||counts.length){
   const record=add(records,'div','');
   const incompleteRead=source.lastReadHasMore&&['partial','stopped','interrupted'].includes(historyState);
   add(record,'strong',incompleteRead?'读取未完成':(source.kind==='ai'?aiState[historyState]:syncLabels[historyState])??'最近同步');
   if(date(syncedAt))add(record,'time',date(syncedAt));
   if(historyReason)add(record,'p',historyReason);
   if(counts.length){
    const totals=add(record,'dl','');totals.className='source-detail-counts';
    for(const [key,label]of counts){const item=add(totals,'div','');add(item,'dt',label);add(item,'dd',String(source.lastResultSummary[key]));}
   }
  }
  if(source.lastSuccessAt&&source.lastSuccessAt!==syncedAt){
   const successful=add(records,'div','');add(successful,'strong','最近成功');add(successful,'time',date(source.lastSuccessAt)??'时间未提供');
  }
 }
 detailFooter.replaceChildren();const primary=add(detailFooter,'div','');primary.className='source-detail-main-actions';const manage=add(detailFooter,'div','');manage.className='source-detail-manage-actions';
 const requiresLogin=sourceLoginSupported(source)&&(source.needsLogin||!source.publicRead);
 loginHelp.setVisible(requiresLogin);
 if(requiresLogin){
  const scope=connection.transport==='normal-edge-bridge'&&source.platform==='boss'?'使用专用 Edge 时，登录会话保留在这个浏览器里。重启工作台后需重新确认连接。工作台不读取或导出 Cookie。':connection.persistent?'登录会话由系统加密保存在本机，不随备份或诊断文件导出。':'使用网页版时，登录会话只保留到本次服务结束。服务重启后需重新登录。';
  const tip=$('source-login-scope');
  if(tip.firstChild?.textContent!==scope){tip.replaceChildren();add(tip,'span',scope);add(tip,'span','只读取搜索条件内的岗位，不导入简历、不发送消息或投递。验证或访问限制出现时停止。');}
 }
 if(sourceLoginSupported(source))renderPlatformConnection(source,sourceLoginAction(source)?primary:manage);
 schedulePlatformPoll(source);
 if(source.kind==='ai'){
  const run=button(primary,'检索岗位',()=>refreshAI([source.id]));run.disabled=bulkBusy()||!source.enabled||source.removed;
 }
 for(const control of controls){const key=control.hasAttribute('data-source-sync')?'sync':control.dataset.sourceManage;const action=button(key==='sync'?primary:manage,key==='sync'&&!active?(reading?'同步中':incomplete&&!control.disabled?(source.canResume?'继续同步':'重新同步'):'同步岗位'):control.textContent,()=>{const current=[...$('discovery-list').children].find(n=>n.dataset.sourceId===detailSourceId);const target=current?.querySelector(key==='sync'?'[data-source-sync]':'[data-source-manage="'+key+'"]');if(target&&!target.disabled)target.click();});action.dataset.detailAction=key;action.disabled=control.disabled;action.setAttribute('aria-busy',String(key==='sync'&&!!active||sourceMutations.has(source.id)));if(key==='remove')action.classList.add('danger');}
 syncDetailName();detailNameObserver.observe(name);
 detailTask.dialog.scrollTop=scroll;if(focusKey){const target=detailTask.dialog.querySelector(focusKey);if(target&&!target.disabled)target.focus({preventScroll:true});}
}
function sourceHost(value){try{return new URL(value).host;}catch{return value;}}
function showSourceDetails(source){detailProbe=null;detailNameExpanded=false;detailSourceId=source.id;detailSignature='';detailOpener=document.activeElement;setNotificationView(detailTask.dialog,'source:'+source.id);detailTask.show();detailTask.dialog.scrollTop=0;updateSourceDetail();}
function revealSourceControl(target){if(!target)return;target.focus({preventScroll:true});const rect=target.getBoundingClientRect();if(rect.top<64||rect.bottom>innerHeight-12)target.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches||document.documentElement.dataset.reduceMotion==='true'?'instant':'smooth'});}
detailTask.dialog.addEventListener('close',()=>{if(detailTask.dialog.open)return;detailNameObserver.disconnect();setNotificationView(detailTask.dialog,null);const id=detailSourceId;clearTimeout(platformPoll);detailSourceId=null;detailSignature='';if(!document.querySelector('dialog[open]')){const row=[...$('discovery-list').children].find(row=>row.dataset.sourceId===id&&!row.hidden);const target=detailOpener?.isConnected&&detailOpener.checkVisibility()?detailOpener:row?.querySelector('[data-source-details]')??sourceLedger.activeControl();revealSourceControl(target);detailOpener=null;}});
const syncLabels={removed:'已删除',running:'同步中',stopping:'停止中',stopped:'已停止',completed:'同步完成',partial:'部分同步',failed:'同步失败',deferred:'未执行',blocked:'同步受限',skipped:'按需同步'};
const bossConnectionLabels={not_connected:'未连接',login_pending:'等待完成登录',connected:'已连接',busy:'正在读取',expired:'登录已失效',verification_required:'需要重新登录并完成验证',rate_limited:'暂时限制读取'};
async function platformAction(source,operation){
 const platform=source.platform,name=platform==='boss'?'BOSS':source.name;
 if(busy||sourceMutations.size||platformPending.has(source.id)){showResultToast('请先完成当前操作。');return;}
 if(operation==='disconnect'&&!await confirmAction(source.connection?.transport==='normal-edge-bridge'?'移除专用 Edge 的本机连接记录后，已获取的岗位保留。专用 Edge 中的网站登录仍由你管理。':'本机保存的'+name+'登录会话删除后，已获取的岗位和关联资料保留。',{title:'断开'+name+'连接？',confirmLabel:'断开连接'}))return;
 platformPending.set(source.id,operation);
 try{return await action(operation==='login'?'正在打开登录窗口…':'正在更新连接…',async()=>{
  const path='opportunity-discovery/platforms/'+platform+(operation==='disconnect'?'':'/'+operation);
  try{await request(path,operation==='disconnect'?'DELETE':'POST',operation==='disconnect'?{confirmed:true}:{});}catch(error){await load().catch(()=>{});throw error;}await load();
  if(detailTask.dialog.open&&detailSourceId===source.id){const focus=detailFooter.querySelector(operation==='finish'?'[data-detail-action=sync]':'[data-platform-action=finish]')??detailFooter.querySelector('[data-platform-action]');(focus&&!focus.disabled?focus:detailTask.dialog).focus({preventScroll:true});}
  status.textContent=operation==='finish'?name+'已连接，可以更新岗位池。':operation==='cancel'?'已取消登录。':operation==='disconnect'?name+'已断开连接，岗位保留。':'';
 });}finally{platformPending.delete(source.id);paintSyncControls();}
}
function renderPlatformConnection(source,actions){
 const name=source.platform==='boss'?'BOSS':source.name,connection=source.connection??{status:'not_connected'};
 const connectionButton=(label,operation)=>{const pending=platformPending.get(source.id),node=button(actions,pending===operation?(operation==='login'?'正在打开…':'处理中…'):label,()=>platformAction(source,operation));node.dataset.platformAction=operation;node.disabled=busy||!!pending;node.setAttribute('aria-busy',String(pending===operation));if(['login','finish'].includes(operation)&&connection.status!=='connected'&&(!source.publicRead||source.needsLogin||connection.status==='login_pending'))node.classList.add('primary');return node;};
 if(!source.removed){if(connection.status==='login_pending'){connectionButton('完成登录','finish');connectionButton('取消登录','cancel');}else if(connection.status!=='busy'){connectionButton(connection.transport==='normal-edge-bridge'&&connection.status==='expired'?'重新连接':connection.status==='not_connected'&&!connection.loginError?'登录 '+name:'重新登录','login');if(connection.connectedAt)connectionButton('断开连接','disconnect');}}
}
let sourcePins;
const savingPins=new Set();
const pinned=source=>!source.removed&&(Object.hasOwn(sourcePins??{},source.id)?sourcePins[source.id]:source.defaultPinned===true);
function paintPin(control,source){
 const on=pinned(source),label=on?'取消置顶':'置顶';
 if(!control.firstChild){
  const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
  icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('aria-hidden','true');
  const path=document.createElementNS(icon.namespaceURI,'path');
  path.setAttribute('d','M14.5 3 21 9.5l-1.5 1.4-1.6-.4-4.2 5.2-.2 2.5-1.2 1.1-7.6-7.6 1.1-1.2 2.5-.2 5.2-4.2-.4-1.6Z M8.5 15.5 3 21');
  icon.append(path);control.append(icon);
 }
 control.setAttribute('aria-pressed',String(on));
 control.setAttribute('aria-label',label);
 control.title=label;
}
async function togglePin(control,source){
 if(savingPins.has(source.id))return;
 savingPins.add(source.id);control.setAttribute('aria-busy','true');
 try{
  const preferences=await searchPrefs.save({sourcePin:{id:source.id,pinned:!pinned(source)}});
  sourcePins=preferences.sourcePins;
  const list=$('discovery-list'),before=visibleSourcePositions(list);
  const row=[...list.children].find(item=>item.dataset.sourceId===source.id);
  const pin=row?.querySelector('[data-source-pin]');
  if(pin)paintPin(pin,row.source);
  orderSourceRows(before,list,source.id);
  moveVisibleSources(list,before);
 }catch{showResultToast('置顶设置未保存，请重试。',{error:true});}
 finally{savingPins.delete(source.id);control.removeAttribute('aria-busy');}
}
// Preserve measured off-screen heights, checkboxes and focus on untouched rows.
function publishSourceRows(list,fragment,visible){
 if(!list.childElementCount){list.append(fragment);return;}
 const current=new Map([...list.children].map(row=>[row.dataset.sourceId,row]));
 let next=list.firstElementChild;
 for(const fresh of [...fragment.children]){
  const id=fresh.dataset.sourceId,old=current.get(id);
  current.delete(id);
  const reuse=old&&old.dataset.automatic===fresh.dataset.automatic&&old.dataset.pending===fresh.dataset.pending&&
   JSON.stringify(old.source)===JSON.stringify(fresh.source);
  const row=reuse?old:fresh;
  if(old&&!reuse){
   if(next===old)next=fresh;
   // A newly mounted auto-contained row otherwise reports the off-screen
   // estimate in the first layout read, shifting every following row.
   if(visible.has(id)){
    fresh.style.contentVisibility='visible';
    requestAnimationFrame(()=>{fresh.style.contentVisibility='';});
   }
   old.replaceWith(fresh);
  }
  if(row!==next){
   if(row.isConnected&&list.moveBefore)list.moveBefore(row,next);
   else list.insertBefore(row,next);
  }
  next=row.nextElementSibling;
 }
 for(const row of current.values())row.remove();
}
const rowTransitions=new WeakMap();
function visibleSourcePositions(list){
 const positions=new Map();
 const scroller=document.getElementById('main-scroll');
 // Chrome anchors to the focused button when its row moves. Keep the window
 // at the user's current location even when animations are disabled.
 if(scroller)positions.scrollTop=scroller.scrollTop;
 if(!list.childElementCount||reducedSurfaceMotion())return positions;
 const frame=list.closest('#source-ledger-scroll')?.getBoundingClientRect();
 const scroll=document.getElementById('main-scroll')?.getBoundingClientRect();
 const top=Math.max(0,frame?.top??0,scroll?.top??0),bottom=Math.min(innerHeight,frame?.bottom??innerHeight,scroll?.bottom??innerHeight);
 for(const row of list.querySelectorAll(':scope>tr[data-source-id]:not([hidden])')){
  const rect=row.getBoundingClientRect();
  if(rect.height&&rect.bottom>top-rect.height&&rect.top<bottom+rect.height){
   positions.set(row.dataset.sourceId,{row,top:rect.top,height:rect.height,visible:rect.bottom>top&&rect.top<bottom});
  }
 }
 return positions;
}
function moveVisibleSources(list,before){
 const scroller=document.getElementById('main-scroll');
 if(scroller&&before?.scrollTop!=null&&scroller.scrollTop!==before.scrollTop)scroller.scrollTop=before.scrollTop;
 if(!before?.size)return;
 for(const {row} of before.values())rowTransitions.get(row)?.cancel();
 const after=visibleSourcePositions(list);
 const options={duration:200,easing:'cubic-bezier(.2,.7,.25,1)'};
 const positions=new Map([...list.children].map(row=>[row.dataset.sourceId,row]));
 const leaving=[];
 let shortShift=false;
 for(const [id,old] of before){
  if(after.has(id)||!old.visible)continue;
  const row=positions.get(id);
  if(!row||row.hidden){shortShift=true;continue;}
  leaving.push({row,offset:old.top-row.getBoundingClientRect().top});
 }
 // The destination can be thousands of pixels away. Keep the departing
 // row over its old slot only while its neighbours close the gap. No clones
 // or duplicate controls, and never reveal the intermediate offscreen rows.
 for(const {row,offset} of leaving){
  const animation=row.animate([
   {transform:'translateY('+offset+'px)',opacity:1,pointerEvents:'none'},
   {transform:'translateY('+(offset-Math.sign(offset)*8)+'px)',opacity:0,pointerEvents:'none'}
  ],options);
  rowTransitions.set(row,animation);
 }
 for(const [id,{row,top,height}] of after){
  const old=before.get(id);
  const delta=old?old.top-top:8;
  if(Math.abs(delta)<1)continue;
  const adjacent=old&&!shortShift&&Math.abs(delta)<=Math.max(height,old.height)+4;
  const distance=adjacent?delta:Math.sign(delta)*Math.min(8,Math.abs(delta));
  rowTransitions.set(row,row.animate([
   {transform:'translateY('+distance+'px)',opacity:adjacent?1:.48},
   {transform:'none',opacity:1}
  ],options));
 }
}
function orderSourceRows(previousPositions,list=$('discovery-list'),onlyId){
 const rows=[...list.children].filter(row=>row.dataset.sourceId),byId=new Map(rows.map(row=>[row.source.id,row])),stateFor=source=>({state:source.status==='running'?'running':lastSyncStates.get(source.id)??source.status,pending:byId.get(source.id)?.dataset.pending==='true',active:activeSyncs.has(source.id),platformOperation:platformPending.get(source.id)});
 for(const row of rows){if(onlyId&&row.source.id!==onlyId)continue;if(!sourceOrder.has(row.source.id))sourceOrder.set(row.source.id,sourceOrder.size);const state=sourceActionState(row.source,stateFor(row.source));row.dataset.needsAction=String(state.needsAction);row.dataset.priorityGroup=state.group;const badge=row.querySelector('.source-state-label');if(state.label){badge.textContent=state.label;badge.dataset.state=state.tone??badge.dataset.state;}const enabled=row.querySelector('.source-enabled-label');if(enabled)enabled.hidden=(!row.source.searchOnly&&row.source.enabled)||badge.textContent===enabled.textContent||row.source.removed;}
 const focus=document.activeElement,focusedRow=focus?.closest?.('#discovery-list>tr[data-source-id]');
 const sorted=prioritizeSources(rows.map(row=>row.source),{order:sourceOrder,stateFor});
 const rank=s=>newSourceOrder.get(registration(s))??0;
 sorted.sort((a,b)=>Number(pinned(b))-Number(pinned(a))||rank(b)-rank(a));
 const query=$('source-search').value.trim().toLowerCase();
 // A detached batch has no previous geometry and will be filtered once on insertion.
 const changes=list.isConnected&&!previousPositions&&(sorted.some((source,i)=>source!==rows[i].source)||rows.some(row=>row.hidden===(inRun(row)&&sourceLedger.matches(row)&&row.dataset.search.includes(query))));
 const positions=previousPositions??(changes?visibleSourcePositions(list):null);
 if(onlyId&&byId.has(onlyId)){
  const index=sorted.findIndex(item=>item.id===onlyId);
  const row=byId.get(onlyId),next=byId.get(sorted[index+1]?.id)??null;
  if(row.nextElementSibling!==next){
   if(list.moveBefore)list.moveBefore(row,next);
   else list.insertBefore(row,next);
  }
  if(focusedRow&&focus.isConnected&&document.activeElement!==focus)focus.focus({preventScroll:true});
  return positions;
 }
 let position=list.firstElementChild;
 for(const source of sorted){const row=byId.get(source.id);if(row!==position){if(typeof list.moveBefore==='function')list.moveBefore(row,position);else list.insertBefore(row,position);}position=row.nextElementSibling;}
 if(focusedRow&&focus.isConnected&&document.activeElement!==focus)focus.focus({preventScroll:true});
 return positions;
}
function paintSyncControls(previousPositions,ordered=false,onlyId){
 for(const card of $('discovery-list').children){if(!card.dataset.sourceId)continue;
  if(onlyId&&card.dataset.sourceId!==onlyId)continue;
  const id=card.dataset.sourceId,active=activeSyncs.get(id),changing=sourceMutations.has(id),sync=card.querySelector('[data-source-sync]');
  const blocked=changing||(!switchingSourceId&&sourceMutations.size>0);
  const connect=card.querySelector('[data-platform-connect]');if(connect){const opening=platformPending.get(id)==='login';connect.disabled=busy||platformPending.has(id)||blocked||activeSyncs.size>0;connect.setAttribute('aria-busy',String(opening));connect.textContent=opening?'正在打开…':connect.dataset.platformLabel;}
  const quickStop=card.querySelector('[data-source-stop]');if(quickStop){quickStop.hidden=!active;quickStop.disabled=!!active?.stopRequested||changing;quickStop.textContent=active?.stopRequested?'停止中':'停止同步';}
  const failed=(lastSyncStates.get(id)??card.source.status)==='failed';
  const retry=failed&&sync?.dataset.baseDisabled!=='true'&&!card.source.waitingForRetry&&!card.source.needsLogin;
  if(sync){const label=active?(active.stopRequested||changing?'停止中':'停止'):retry?'重试':'同步';if(sync.textContent!==label)sync.textContent=label;sync.disabled=active?!!active.stopRequested||changing:sync.dataset.baseDisabled==='true'||card.source.status==='running'||card.source.connection?.status==='busy'||card.source.waitingForRetry||activeSyncs.size>0||blocked;sync.onclick=active?()=>stopSourceSync(active):sync.startSync;sync.setAttribute('aria-busy',String(!!active));}
  for(const control of card.querySelectorAll('.source-switch,[data-source-manage]'))control.disabled=control.dataset.baseDisabled==='true'||blocked||activeSyncs.size>0&&!active;
  const oldReason=card.querySelector('.source-failure');if(oldReason)oldReason.hidden=!!active||card.source.status==='running';
  const state=card.querySelector('.source-state-label'),value=card.source.removed?'removed':active?(active.stopRequested||changing?'stopping':'running'):card.source.status==='running'?'running':card.dataset.enabled==='true'?lastSyncStates.get(id):null;
  if(state&&value){state.textContent=syncLabels[value]??value;state.dataset.state=value;card.dataset.state=value;}
  const aiRun=card.querySelector('[data-source-ai-run]');if(aiRun)aiRun.disabled=bulkBusy(blocked)||!card.source.enabled;
 }
 if(onlyId&&!previousPositions){updateSourceDetail();return;}
 const positions=ordered?previousPositions:orderSourceRows(previousPositions,$('discovery-list'),onlyId);sourceLedger.update();filterSources();
 moveVisibleSources($('discovery-list'),positions);updateSourceDetail();
}
// A successful toggle already returns the authoritative source. Keep the
// other controls mounted, including the keyboard target and hovered buttons.
function applySourceSwitch(source,automatic,result){
 const list=$('discovery-list');
 const old=[...list.children].find(row=>row.dataset.sourceId===source.id);
 const changed=result?.source??result?.sources?.find(item=>item.id===source.id);
 if(!old||changed?.id!==source.id||typeof changed.enabled!=='boolean')return false;
 const next=automatic?{...changed,isNew:source.isNew,createdAt:source.createdAt}
  :source.kind==='ai'?changed:{...source,...changed};
 const fresh=document.createElement('tr');
 fresh.className='source-ledger-row';
 layoutSource(fresh,next,{automatic,pending:old.dataset.pending==='true'});
 const before=visibleSourcePositions(list);
 if(before.has(source.id)){
  fresh.style.contentVisibility='visible';
  requestAnimationFrame(()=>{fresh.style.contentVisibility='';});
 }
 old.replaceWith(fresh);
 paintSyncControls(before,false,source.id);
 return true;
}
async function manageSource(source,operation,automatic){
 if(sourceMutations.has(source.id))return;
 if(sourceMutations.size){showResultToast('请先完成当前操作。');return;}
 const onlyId=operation==='toggle'&&!activeSyncs.size?source.id:undefined;
 switchingSourceId=onlyId;
 const version=sourceLoadVersion;
 sourceMutations.add(source.id);paintSyncControls(null,false,onlyId);
 let active,restoreFocus,applied=false;
 try{
  if(operation==='remove'&&!await confirmAction('来源会停用并移入“已删除”，可以恢复。已获取岗位及其关联资料保留。',{copyId:"P022",title:'删除这个来源？',confirmLabel:'删除来源'}))return;
  active=activeSyncs.get(source.id);if(active&&!active.taskId)await active.ready;
  if(activeSyncs.get(source.id)===active&&active){active.stopRequested=true;paintSyncControls();}
  status.textContent=active?'正在停止同步并保存来源设置…':'';
  const path=source.kind==='ai'?'job-discovery/ai-sources/'+source.id:(automatic?'opportunity-discovery/':'job-discovery/')+'sources/'+source.id;
  const result=await request(path,operation==='remove'?'DELETE':'PATCH',operation==='remove'?undefined:operation==='restore'?{removed:false}:{enabled:!source.enabled});
  lastSyncStates.delete(source.id);if(operation==='remove'&&preview?.sourceId===source.id){preview=null;$('discovery-preview').hidden=true;}
  if(onlyId&&version===sourceLoadVersion){
   sourceMutations.delete(source.id);
   applied=applySourceSwitch(source,automatic,result);
   if(!applied)sourceMutations.add(source.id);
  }
  if(!applied)await load();
  if(operation==='remove'&&detailSourceId===source.id)await detailTask.close(true);
  status.textContent=operation==='remove'?'来源已删除。':operation==='restore'?'来源已恢复，当前为停用状态。':'';
  restoreFocus=!detailTask.dialog.open&&document.activeElement===document.body;
 }catch(error){if(active&&activeSyncs.get(source.id)===active)active.stopRequested=false;status.textContent=errors[error.message]??'来源设置未完成，请刷新确认状态后重试。';}
 finally{
  sourceMutations.delete(source.id);switchingSourceId=null;
  if(!applied){
   paintSyncControls(null,false,onlyId);
   // A filter or fallback reload during the request may have locked the bulk controls.
   if(onlyId){bulk.sync();paintAIGroup();}
  }
  if(restoreFocus){
   const row=[...$('discovery-list').children].find(n=>n.dataset.sourceId===source.id&&!n.hidden);
   (row?.querySelector('[data-source-manage]')??sourceLedger.activeControl()).focus({preventScroll:true});
  }
 }
}
async function applyBulkSources(operation,rows){
 if(!rows.length||bulkBusy())return;
 const name={enable:'启用',disable:'停用',remove:'删除'}[operation],target=rows.map(row=>({source:row.source,automatic:row.dataset.automatic==='true'}));
 if(operation==='remove'&&!await confirmAction('所选来源会移入「已删除」，可以恢复。已有岗位和关联资料保留。',{title:'删除 '+target.length+' 个来源？',confirmLabel:'确认删除',danger:true}))return;
 if(bulkBusy())return;
 sourceMutations.add('bulk');paintSyncControls();let changed=0,failed=0;
 try{
  for(const {source,automatic} of target){
   try{const path=source.kind==='ai'?'job-discovery/ai-sources/'+source.id:(automatic?'opportunity-discovery/':'job-discovery/')+'sources/'+source.id;await request(path,operation==='remove'?'DELETE':'PATCH',operation==='remove'?undefined:{enabled:operation==='enable'});
    changed++;lastSyncStates.delete(source.id);bulk.selected.delete(source.id);
    if(operation==='remove'&&preview?.sourceId===source.id){preview=null;$('discovery-preview').hidden=true;}
   }catch{failed++;}
  }
  await load();status.textContent='已'+name+' '+changed+' 个来源'+(failed?'，'+failed+' 个未完成，可重试。':'。');
 }catch{status.textContent='已'+name+' '+changed+' 个来源，列表未能刷新。';}
 finally{sourceMutations.delete('bulk');paintSyncControls();}
}
function bulkBusy(mutating=sourceMutations.size>0){return busy||mutating||activeSyncs.size>0||platformPending.size>0;}
async function stopSourceSync(active){
 if(active.stopRequested)return;active.stopRequested=true;paintSyncControls();status.textContent='正在停止同步，已获取的岗位仍保留。';
 if(!active.taskId)return;
 try{await api('stop','POST',{taskId:active.taskId,sourceId:active.sourceId});active.stopSent=true;}
 catch(error){if(activeSyncs.get(active.sourceId)!==active)return;active.stopRequested=false;status.textContent=errors[error.message]??'停止请求未完成，请重试；同步状态仍在确认。';paintSyncControls();}
}
async function syncSource(source,automatic,existingTask){
 let ready;const active={sourceId:source.id,taskId:existingTask?.task_id,stopRequested:false,ready:new Promise(resolve=>ready=resolve)};activeSyncs.set(source.id,active);lastSyncStates.delete(source.id);paintSyncControls();
 try{
  let current=existingTask??(automatic?await request('opportunity-discovery/refresh','POST',{force:true,sourceId:source.id}):await api('sources/'+source.id+'/run','POST',{})).task;
  active.taskId=current.task_id;ready();
  if(active.stopRequested&&!active.stopSent){active.stopRequested=false;await stopSourceSync(active);}
  while(['pending','running'].includes(current.status)){await new Promise(done=>setTimeout(done,300));current=(await request('tasks?id='+encodeURIComponent(active.taskId))).task;if(current?.task_id!==active.taskId)throw Error('discovery_task_changed');}
  if(current.status!=='completed')throw Error(current.result?.error??current.error??'discovery_unavailable');
  const result=automatic?current.result.discovery:await api('runs/'+current.result.runId);
  const entry=result.sources?.find(row=>row.source?.id===source.id);
  lastSyncStates.set(source.id,entry?.status??result.status);sourceActionTimes.set(source.id,entry?.finishedAt??result.finishedAt??current.finished_at??new Date().toISOString());activeSyncs.delete(source.id);await load();
  if(source.id==='offerbiu-company-directory'&&entry){
   const summary='本轮读取 '+(entry.diagnostics?.listed??0)+' 条招聘信息，新增 '+(entry.discoveredEntries??0)+' 个企业招聘入口。';
   if(entry.status==='stopped')status.textContent='已停止，进度已保留。'+summary;
   else if(entry.status==='completed')status.textContent=summary;
   else if(entry.status==='deferred')status.textContent=entry.nextRetryAt?'来源等待重试，时间可在详情中查看。':'此来源本轮尚未读取，可继续同步。';
   else status.textContent='同步未完成。'+summary;
  }else if(result.status==='stopped')status.textContent='已停止同步，已获取和已有岗位仍保留。';
  else if(automatic){
   const added=discoveryChangeCount(result,'imported')??0;
   if(entry?.status==='deferred')status.textContent=entry.nextRetryAt?'来源等待重试，时间可在详情中查看。':'此来源本轮尚未读取，可继续同步。';
   else if(result.blockedSources?.length)status.textContent=added?'同步受限，已新增 '+added+' 个岗位。':'同步受限，请查看来源状态。';
   else if(result.status==='completed')status.textContent=source.name+'同步完成，新增 '+added+' 个岗位';
   else if(result.status==='partial')status.textContent='部分同步，已新增 '+added+' 个岗位。';
   else status.textContent='同步未完成，请查看来源状态。';
  }
  else{renderPreview(result);status.textContent='已完成预览，尚未导入岗位池。';}
 }catch(error){activeSyncs.delete(source.id);if(active.taskId)lastSyncStates.set(source.id,'failed');else lastSyncStates.delete(source.id);try{await load();}catch{/* keep the original task error */}throw error;}
 finally{ready();activeSyncs.delete(source.id);paintSyncControls();}
}
const sourceRows=$('discovery-list'),newSourceOrder=new Map(),seenSources=new Set();
const registration=source=>source.registrationId||source.id;
function observeSource(event){
 const row=event.target.closest('tr[data-source-id]'),badge=row?.querySelector('.source-new');
 if(!badge)return;
 const id=registration(row.source);
 if(seenSources.has(id))return;
 seenSources.add(id);badge.hidden=true;
 void api('source-seen','POST',{id}).then(()=>badge.remove()).catch(()=>{
   seenSources.delete(id);badge.hidden=false;
 });
}
for(const event of ['pointerover','focusin'])sourceRows.addEventListener(event,observeSource);
sourceRows.addEventListener('click',event=>{const row=event.target.closest('tr[data-source-id]');if(row?.parentElement===sourceRows&&!event.target.closest('button,a,input,select,label,summary')&&!getSelection()?.toString())showSourceDetails(row.source);});
sourceRows.addEventListener('keydown',event=>{const row=event.target;if(row.parentElement===sourceRows&&row.source&&['Enter',' '].includes(event.key)){event.preventDefault();showSourceDetails(row.source);}});
function layoutSource(card,source,{pending=false,automatic=false}={}){
 source={...source,removed:source.removed??!!source.removedAt};const observed=Date.parse(source.lastSyncAt??source.lastRunAt),local=Date.parse(sourceActionTimes.get(source.id));if(!activeSyncs.has(source.id)&&Number.isFinite(local)&&Number.isFinite(observed)&&observed>=local){lastSyncStates.delete(source.id);sourceActionTimes.delete(source.id);}card.source=source;card.dataset.sourceId=source.id;card.dataset.automatic=String(automatic);card.dataset.pending=String(pending);card.dataset.removed=String(source.removed);card.dataset.search=(source.name+' '+source.sourceUrl+' '+(source.coverage??'')).toLowerCase();card.dataset.enabled=String(!!source.enabled&&!source.removed);card.dataset.state=source.removed?'removed':pending?'verification':source.status??'never';
 const identity=add(card,'td','');identity.className='source-identity';const copy=add(identity,'div','');copy.className='grow';const titleLine=add(copy,'div','');titleLine.className='source-title-line';
 const heading=add(titleLine,'h3',source.name);
 if(!source.removed){
  const control=button(titleLine,'',()=>togglePin(control,source));
  control.dataset.sourcePin='';paintPin(control,source);
 }
 const id=registration(source);
 if(source.isNew&&!source.removed){
  newSourceOrder.set(id,Date.parse(source.createdAt)||1);
  if(!seenSources.has(id))add(heading,'span','新').className='source-new';
 }
 const link=add(copy,'a',sourceHost(source.sourceUrl));link.className='workbench-text-link';link.setAttribute('aria-label','打开'+source.name+'招聘入口：'+source.sourceUrl);link.href=source.sourceUrl;link.title=source.sourceUrl;link.target='_blank';link.rel='noopener noreferrer';
 if(source.searchOnly&&!source.removed)add(copy,'p','全站在招 '+searchSourceScale(source));
 if(source.kind==='ai'){card.dataset.sourceKind='ai';aiBadge(copy);}
 const state=add(card,'td',''),enabledLabel=add(state,'span',source.removed?'已删除':source.enabled?'已启用':source.activationState==='setup'?'未启用':'已停用');enabledLabel.className='source-enabled-label';enabledLabel.dataset.enabled=String(!!source.enabled&&!source.removed);
 const time=add(card,'td','');time.className='source-time';add(time,'p',source.lastSyncAt||source.lastRunAt?new Date(source.lastSyncAt??source.lastRunAt).toLocaleString('zh-CN'):'—');if(source.lastSuccessAt){const last=add(time,'p','成功：'+new Date(source.lastSuccessAt).toLocaleString('zh-CN'));last.className='source-last-success';}
 state.className='source-status';state.dataset.status=source.status??'';const label=add(state,'span',source.removed?'已删除':pending?'待核验':!source.enabled?'已停用':((source.kind==='ai'?aiState[source.status]:syncLabels[source.status])??({unsupported:'暂不覆盖',never:'尚未同步'}[source.status]??'已登记')));state.prepend(label);label.className='source-state-label';label.dataset.state=source.removed?'removed':!source.enabled?'disabled':source.status??'never';
 if(automatic&&source.verification?.status==='verified')Number.isFinite(source.jobCount)&&add(state,'p','岗位池 '+source.jobCount+' 个');if(!source.searchOnly&&source.status!=='running'&&source.connection?.status!=='busy'&&source.failureReason&&(source.enabled||source.activationState==='setup')){const reason=add(state,'p',source.failureReason);reason.className='source-failure';reason.title=source.failureReason==='网站协议限制自动读取。'?'网站限制自动读取':source.failureReason;}
 if(source.searchOnly&&!source.removed)add(state,'p','外部结果稍后显示');
 const selected=automatic&&batchReasons.get(source.id);
 if(selected){
  const same=state.querySelector('.source-failure');
  if(same?.textContent===selected.reason)same.remove();
  const reason=add(state,'p','所选批次：'+(selected.reason||'读取失败'));
  reason.className='source-failure';reason.dataset.batch=failureId;
 }
 const actions=add(card,'td','');actions.className='actions source-actions';
  if(!source.removed){
   const login=sourceLoginAction(source);
   if(source.kind!=='ai'&&source.needsLogin&&source.sourceUrl){
    const original=add(actions,'a','去原站');original.href=source.sourceUrl;original.target='_blank';original.rel='noopener noreferrer';
   }
   if(source.kind==='ai'){
    const run=button(actions,'检索岗位',()=>refreshAI([source.id]));run.dataset.sourceAiRun='';run.disabled=!source.enabled;
   }else if(login){
    const connect=button(actions,login.label,()=>{showSourceDetails(source);void platformAction(source,login.operation);});
    connect.dataset.platformConnect='';connect.dataset.platformLabel=login.label;
   }else if(!source.searchOnly&&!source.policyUrl&&(!source.needsLogin||sourceLoginSupported(source)&&source.connection?.status==='connected')&&(!selected||source.status!=='completed')){
    const sync=button(actions,'同步',()=>sourceMutations.size?showResultToast('请先完成当前操作。'):action('正在同步岗位…',()=>syncSource(source,automatic)));
    sync.dataset.sourceSync='';sync.dataset.baseDisabled=String(pending||!source.enabled||automatic&&!source.automaticEnabled||source.automatic&&!automatic);sync.startSync=sync.onclick;sync.disabled=sync.dataset.baseDisabled==='true';
   }
  }
 const details=button(actions,'详情',()=>showSourceDetails(source));details.dataset.sourceDetails='';
 for(const [operation,text]of source.removed?[['restore','恢复来源']]:[['toggle',source.enabled?'停用':'启用'],['remove','删除']]){const control=button(actions,text,()=>manageSource(source,operation,automatic));control.dataset.sourceManage=operation;control.dataset.baseDisabled=String(operation==='toggle'&&(pending||source.catalogDisabled));control.disabled=control.dataset.baseDisabled==='true';if(operation==='remove')control.classList.add('source-remove','danger');}
 sourceJobsLink(actions,source);bulk.decorate(card);
 details.classList.add('small');card.tabIndex=0;card.setAttribute('aria-label',source.name);
  if(source.removed)add(state,'p','恢复后保持停用');else if(pending||source.automatic&&!automatic)add(state,'p','下次更新时核验');else if(automatic&&!source.searchOnly&&!source.automaticEnabled)add(state,'p','请先在岗位池启用岗位更新。');
}
function setSourceActionBusy(value){
 busy=value;updateBulkAdd();paintSyncControls();
 if(value&&!addTask.dialog.open)return;
 if(value)addTask.dialog.setAttribute('aria-busy','true');
 else addTask.dialog.removeAttribute('aria-busy');
 $('discovery-url').readOnly=value;
 $('discovery-name').readOnly=value||selectedCandidate?.row.status==='duplicate';
 $('source-probe-draft').disabled=value;migrateCheck.disabled=value;cancelAdd.disabled=value;switchEntry.disabled=value;
 if(alternativeDraft)saveSource.disabled=value||!canAddAlternative();
 addTask.dialog.querySelector(':scope>header>button').disabled=value;
}
async function action(label, fn) {
  if(busy)return;
  const trigger=takeFeedbackTrigger();setSourceActionBusy(true);status.textContent=label;
  const done=processingFeedback(root,status,label,{trigger,visual:!trigger?.hasAttribute('data-source-sync')});
  if(addTask.dialog.open)addTask.status.dataset.state='waiting';
  try { await fn(); if (status.textContent === label) status.textContent = '已完成'; }
  catch (error) {if(addTask.dialog.open)addTask.status.dataset.state='error';status.textContent = errors[error.message] ?? '读取或保存未完成，请稍后重试；现有岗位不受影响。'; }
  finally { done();setSourceActionBusy(false);if(trigger===$('source-probe-draft'))trigger.textContent=draftProbeLabel(draftProbe);if(preview)updateImportControls(); }
}
// A quick area switch can pass through the remembered sources page. Do not
// build hundreds of rows in a document that is already navigating away.
// A cancelled navigation or a history restore still needs the original read.
function initialSourceView() {
  let departure;
  const events=new AbortController();
  window.navigation?.addEventListener('navigate',event=>{
    if(!event.destination.sameDocument && event.downloadRequest==null)departure=event;
  },{signal:events.signal});
  return async (finish=true)=>{
    while(departure&&!departure.defaultPrevented&&!departure.signal.aborted){
      const current=departure;
      await new Promise(resume=>{
        const ready=()=>{
          current.signal.removeEventListener('abort',ready);
          window.removeEventListener('pageshow',restored);
          if(departure===current)departure=null;
          resume();
        };
        const restored=event=>{if(event.persisted)ready();};
        current.signal.addEventListener('abort',ready,{once:true});
        window.addEventListener('pageshow',restored);
      });
    }
    if(finish)events.abort();
  };
}
const beforeFirstRender=initialSourceView();
async function load(first=false){
 updateTourInventory('sources',undefined);
 const version=++sourceLoadVersion,[registeredResult,automatic,ai,pins]=await Promise.all([api('sources'),request('opportunity-discovery/sources'),api('ai-sources'),
  sourcePins??searchPrefs.read().then(prefs=>prefs.sourcePins??{}).catch(()=>null)]);
 if(first)await beforeFirstRender(false);
 if(version!==sourceLoadVersion)return;
 const started=performance.now();
 sourcePins??=pins;
 showRuns(automatic.failureRuns);
 const {sources,pendingAdapters=[]}=registeredResult;
 const focused=document.activeElement,focusedRow=focused?.closest?.('#discovery-list>tr[data-source-id]'),focusedId=focusedRow?.dataset.sourceId,focusedAction=focused?.hasAttribute('data-source-sync')?'[data-source-sync]':focused?.hasAttribute('data-source-manage')?'[data-source-manage="'+focused.dataset.sourceManage+'"]':focused?.hasAttribute('data-source-details')?'[data-source-details]':focused?.hasAttribute('data-platform-connect')?'[data-platform-connect]':null;const rows=document.createDocumentFragment();
 const registrations=new Map(sources.map(s=>[s.id,s]));
 for(const source of automatic.sources){const registeredRow=registrations.get(source.registrationId);if(registeredRow)Object.assign(source,{isNew:registeredRow.isNew,createdAt:registeredRow.createdAt});const card=add(rows,'tr','');card.className='source-ledger-row';layoutSource(card,source,{automatic:true});}
 const registered=new Set(automatic.sources.map(s=>s.registrationId).filter(Boolean));
 for(const row of sources.filter(s=>!registered.has(s.id)&&(Object.hasOwn(s,'isNew')||!['greenhouse','lever'].includes(s.adapterId)))){const failed=(row.lastResultSummary?.failed??0)>0;const source={...row,probeSupported:['beisen_api','hotjob'].includes(row.adapterId),status:row.verification?.status==='failed'?'failed':row.lastRunAt?failed?(row.lastResultSummary.found?'partial':'failed'):'completed':'never',failureReason:row.verification?.reason?(errors[row.verification.reason]??'来源核验未完成，请稍后重试。'):null};const card=add(rows,'tr','');card.className='source-ledger-row';layoutSource(card,source,{pending:pendingAdapters.includes(source.adapterId)});}
 for(const source of ai.sources){const row=add(rows,'tr','');row.className='source-ledger-row';layoutSource(row,source);}
 // Keep keyboard and sidebar events responsive while a large, detached
 // table is prepared. Publish only a complete, still-current set of rows.
 if(first){
  if(performance.now()-started>=12)await globalThis.scheduler?.yield?.();
  await beforeFirstRender();
  if(version!==sourceLoadVersion)return;
 }
 aiSummary=ai.summary;hasAIUpdate=ai.hasLatestUpdate;
 const previousPositions=visibleSourcePositions($('discovery-list'));
 orderSourceRows(null,rows);
 publishSourceRows($('discovery-list'),rows,previousPositions);
 updateTourInventory('sources',sources.length+automatic.sources.length+ai.sources.length,sourceLedger.filter==='all');paintSyncControls(previousPositions,true);if(focusedId&&document.activeElement===document.body){const row=[...$('discovery-list').children].find(row=>row.dataset.sourceId===focusedId);if(row&&!row.hidden){const target=focusedAction?row.querySelector(focusedAction):row;(target&&!target.disabled?target:row.querySelector('[data-source-details]')??row)?.focus({preventScroll:true});}}
}
function renderPreview(result) {
  preview = result; $('discovery-preview').hidden = false;
  if(addTask.dialog.open)addTask.close(true);previewTask.show();
  const s = result.summary; $('discovery-summary').textContent = `发现 ${s.found} 条，可导入 ${s.new} 条、已存在 ${s.duplicate} 条、信息不全或解析失败 ${s.unparseable} 条、读取失败 ${s.failed} 条`;
  if (result.diagnostics.candidateLimitReached) $('discovery-summary').textContent += '（已达 100 条预览上限）';
  if (result.diagnostics.captureMode === 'synthetic_fixture') $('discovery-summary').textContent += ' · 合成离线数据，仅用于隔离测试';
  $('discovery-diagnostics').textContent = JSON.stringify(result.diagnostics, null, 2);
  $('discovery-candidates').replaceChildren();
  for (const row of result.candidates) {
    const card = add($('discovery-candidates'), 'article', ''); card.className = 'workspace-section';
    const label = add(card, 'label', ''), checkbox = document.createElement('input'); checkbox.type = 'checkbox'; checkbox.value = row.candidateId; checkbox.disabled = !row.importable;checkbox.onchange=updateImportControls; label.append(checkbox, document.createTextNode(row.title ?? '无法识别岗位名称'));
    add(card, 'p', `${row.company ?? '公司未提供'}（${row.location ?? '地点未提供'}），发布时间：${row.publishedAt ?? '未提供'}`);
    add(card, 'p', `${row.duplicateState === 'duplicate' ? '已在岗位池或本轮重复' : row.importable ? '可导入的新岗位' : '暂不可导入'}`);
    if (row.detailState) {
      const states = { detail_complete: '详情完整', detail_incomplete: '详情不完整', detail_unavailable: '详情不可获取' };
      add(card, 'p', `${row.employmentType ?? '招聘类型未提供'}（${states[row.detailState] ?? '详情待核实'}）`);
      if (row.detailState === 'detail_complete' && !row.company)
        add(card, 'p', 'JD 已完整获取，但缺少已核实的公司名称，暂无法导入。');
      else if (['detail_incomplete', 'detail_unavailable'].includes(row.detailState)) {
        const reasons = { missing_sections: '缺少有效的职责或任职要求正文。',
          identity_mismatch: '岗位身份与列表不一致。', title_missing: '未提取到详情中的岗位标题。',
          company_mismatch: '详情公司与列表不一致。', detail_structure_ambiguous: '详情正文结构存在歧义，无法可靠解析。',
          source_access_required: '页面提示登录、访问受限或尚未加载完成。', detail_budget: '本轮尚未读取此岗位详情。' };
        add(card, 'p', reasons[row.failureReason] ?? '尚未取得可核实的完整 JD，可打开原始岗位核对。');
      }
      if (row.sourceUrl) { const link = add(card, 'a', '打开原始岗位');link.className='workbench-text-link'; link.href = row.sourceUrl; link.target = '_blank'; link.rel = 'noopener noreferrer'; }
      if (row.description) { const detail = add(card, 'details', ''); add(detail, 'summary', '查看岗位详情'); add(detail, 'p', row.description); }
    }
    if (result.diagnostics.captureMode === 'transient_live_preview')
      add(card, 'p', '来源使用权限待确认，暂不可导入。');
    if (row.existingId) { const link = add(card, 'a', '打开已有岗位');link.className='workbench-text-link'; link.href = '/opportunities#opportunity=' + encodeURIComponent(row.existingId); }
  }
  updateImportControls();
}
function updateImportControls(){const all=preview?.candidates.some(row=>row.importable),selected=$('discovery-candidates').querySelector('input:checked:not(:disabled)');$('discovery-import').disabled=!selected;$('discovery-import-all').disabled=!all;if(selected)$('discovery-import').removeAttribute('title');else $('discovery-import').title=all?'先勾选岗位':'没有可导入的新岗位';if(all)$('discovery-import-all').removeAttribute('title');else $('discovery-import-all').title='没有可导入的新岗位';}
async function followTask(task) {
  while (['pending','running'].includes(task.status)) {
    await new Promise(resolve => setTimeout(resolve, 250));
    const next = (await request('tasks?id='+encodeURIComponent(task.task_id))).task;
    if (!next || next.task_id !== task.task_id) throw new Error('task_in_progress'); task = next;
  }
  if (task.status !== 'completed') throw new Error(task.result?.error ?? task.error);
  renderPreview(await api('runs/' + task.result.runId)); await load(); status.textContent = '已完成预览，尚未导入岗位池。';
}
const needsPolicyCheck=code=>['source_policy_restricted','source_rules_unverified'].includes(code);
Object.assign(errors,{
 discovery_source_probe_unsupported:'这个网址不支持试读，请在招聘官网核对。',
 source_network_failed:'未能连接招聘网站，请检查网络后再试。',
 source_recruitment_paused:'企业已暂停招聘，可稍后在官网查看。',
 source_sign_in_required:'此页面要求登录，请在原站查看。',
 source_script_required:'此页面需要运行脚本，请在浏览器中查看。',
 source_too_large:'页面超过读取上限，请在原站查看。',
 discovery_incomplete_jd:'读到岗位名称，但没有可核对的职责或要求。',
 source_address_blocked:'招聘网址指向本地或内部地址，已停止读取。',
 source_redirect_limit:'招聘网址多次跳转，请核对网址。',
 discovery_source_identity_mismatch:'招聘网址或岗位信息不一致，请在招聘官网核对。',
 source_replacement_mismatch:'未能核实雇主或岗位是否一致，未替换原网址。',
 discovery_source_structure_changed:'招聘页面结构暂不兼容，可试读其他官方招聘网址。',
 source_content_type:'招聘页面格式暂不支持读取。',
 source_rules_unverified:'暂时无法核对网站的读取规则。'
});
// The detail button is rebuilt while busy, and the draft button is disabled.
// Only restore the initiating focus when the browser dropped it during the read.
async function runProbe(trigger,label,read){
 const restore=trigger===document.activeElement;
 const dialog=trigger.closest('dialog'),sourceId=detailSourceId;
 await action(label,read);
 if(!restore||!dialog.open||document.activeElement!==document.body||sourceId!==detailSourceId)return;
 const target=trigger.isConnected?trigger:dialog.querySelector('[data-detail-control="test"]');
 target?.focus({preventScroll:true});
}
function draftProbeLabel(probe){
 return alternativeDraft?(probe?'重新试读':'试读新网址'):(probe?'重新测试':'测试读取');
}
function probeMessage(probe,trial=true){
 if(probe.status==='announcements')return (trial?'试读成功，读到 ':'已读取 ')+probe.sampleAnnouncements+' 条招聘公告。';
 if(probe.status==='readable')return trial?'试读成功，读到 '+(probe.samples?.length||probe.sampleJobs||1)+' 个岗位样本。':'测试通过，已读到 1 个样本岗位。';
 if(probe.status==='empty')return trial?'已打开网址，未读到岗位或公告。':'已读取列表，未取得样本岗位。';
 const retry=probe.nextRetryAt?' 最早可重试 '+new Date(probe.nextRetryAt).toLocaleString('zh-CN')+'。':'';
 if(probe.error==='source_recruitment_paused')return errors.source_recruitment_paused;
 return (trial?'试读未成功。':'')+(probe.stage?probe.stage+'：':'')+(errors[probe.error]??'暂未确认读取失败的原因。')+(probe.httpStatus?'（HTTP '+probe.httpStatus+'）':'')+retry;
}
function showDraftProbe(probe){
 const output=$('source-probe-result'),list=$('source-sample-list');
 output.hidden=!probe;
 output.classList.toggle('visually-hidden',!alternativeDraft&&probe?.status==='readable'&&!!probe.samples?.length);
 output.textContent=probe?probeMessage(probe,!!alternativeDraft):'';
 list.replaceChildren();list.hidden=!probe?.samples?.length;
 for(const sample of probe?.samples??[]){
  const item=add(list,'li',''),open=button(item,sample.title,()=>openSample(sample,open));
  open.className='source-sample-link';open.setAttribute('aria-label','查看样本岗位 '+sample.title);
 }
 $('source-probe-draft').textContent=draftProbeLabel(probe);
}
function openSample(sample,trigger){
 const detail=$('source-sample-detail'),title=detail.querySelector('h3'),facts=detail.querySelector('dl'),link=detail.querySelector('a');
 title.textContent=sample.title;facts.replaceChildren();
 for(const [label,value] of [['公司',sample.company],['工作地点',sample.location]])if(value){add(facts,'dt',label);add(facts,'dd',value);}
 link.removeAttribute('href');link.hidden=true;
 if(sample.url){try{const url=new URL(sample.url);if(['https:','http:'].includes(url.protocol)&&!url.username&&!url.password){link.href=url.href;link.hidden=false;}}catch{}}
 sampleOpener=trigger;sampleScroll=detailScroller().scrollTop;setEntryMode('sample',false);title.focus({preventScroll:true});
}
function draftVerified(){return draftProbe?.status==='readable'||inspected?.adapterId==='public_feed'&&draftProbe?.status==='announcements';}
function paintSourceCheck(){
 setEntryMode(inspected?'check':entryMode,false);
 const showProbe=!selectedCandidate&&!!inspected?.probeSupported;
 $('source-probe-controls').hidden=!showProbe||!!alternativeDraft&&!draftProbe;
 if(!alternativeDraft)saveSource.disabled=selectedCandidate?.row.status==='duplicate'||inspected?.adapterId==='public_feed'&&!draftVerified();
 if(!inspected)return;
 $('discovery-source-info').textContent=inspected.sourceUrl;
 const pending=inspected.accessState==='PENDING_SOURCE_AUTHORIZATION';
 $('source-check-result').dataset.pending=String(pending);
 $('source-check-result').querySelector('strong').textContent=pending?(alternativeDraft?'使用条件待确认':'使用条件待确认，将仅登记来源'):alternativeDraft?'实际招聘网址':'已识别来源';
 showDraftProbe(showProbe?draftProbe:null);
}
async function inspectAddress(){
 const {preview}=await api('sources/inspect','POST',{url:$('discovery-url').value});
 if(['greenhouse','lever'].includes(preview.adapterId))throw Error('discovery_source_unsupported');
 return preview;
}
trialButton.onclick=async()=>{
 if(selectedCandidate||busy)return;
 const trial=!!alternativeDraft;
 if(trial&&!$('discovery-inspect').reportValidity())return;
 if(!trial&&!inspected?.probeSupported)return;
 const fromUrl=document.activeElement===$('discovery-url');
 await runProbe(trialButton,trial?'正在试读新网址…':'正在测试入口…',async()=>{
  // Inspection stays local. Read only on the user's explicit trial, using
  // the token issued for this input. Editing the URL invalidates both.
  if(trial&&!inspected){
   inspected=await inspectAddress();
   const kept=alternativeDraft.retained;
   const restoreName=kept&&urlKey(kept.url)===urlKey($('discovery-url').value);
   $('discovery-name').value=restoreName?kept.name??inspected.name:inspected.name;
  }
  try{
   draftProbe=inspected.probeSupported?(await api('sources/probe','POST',{token:inspected.token})).probe:null;
  }catch(error){
   if(trial){draftProbe=null;paintSourceCheck();}
   throw error;
  }
  paintSourceCheck();status.textContent='';
 });
 if(trial&&addTask.dialog.open){
  if(!inspected?.probeSupported)$('discovery-url').focus();
  else if(fromUrl&&document.activeElement===$('discovery-url'))trialButton.focus();
 }
};
const inspectSource=async()=>{
 const label='正在检查来源…';
 await action(label,async()=>{
  checkedFrom=entryMode;resetSourceCheck();setEntryMode(checkedFrom,false);status.textContent=label;
  inspected=await inspectAddress();$('discovery-name').value=inspected.name;paintSourceCheck();
  status.textContent='';
 });
 if(inspected&&addTask.dialog.open)$('discovery-name').focus({preventScroll:true});
};
$('discovery-inspect').onsubmit=event=>{
 event.preventDefault();if(busy)return;
 if(alternativeDraft){trialButton.click();return;}
 if(manualCheck?.url===$('discovery-url').value){
  inspected=manualCheck.inspected;draftProbe=manualCheck.probe;$('discovery-name').value=manualCheck.name;
  paintSourceCheck();$('discovery-name').focus({preventScroll:true});return;
 }
 inspectSource();
};

const searchForm=$('source-ai-query-form'),searchField=$('source-ai-query');
const searchStatus=$('source-ai-status'),searchResults=$('source-ai-results'),searchConfig=$('source-ai-config');
const searchDetails=$('source-ai-verification-details');
const failureList=document.createElement('ul');failureList.className='source-verification-failures';
const failureDialog=taskDialog({id:'source-verification-dialog',title:'未通过核验',nodes:[failureList],parent:root});
const viewFailures=button($('source-ai-feedback-heading'),'查看未通过',()=>openVerificationFailures());
viewFailures.classList.add('small');viewFailures.setAttribute('aria-haspopup','dialog');viewFailures.setAttribute('aria-controls',failureDialog.dialog.id);viewFailures.hidden=true;
let searchFailures=[];
const searchSubmit=searchForm.querySelector('[type=submit]');
const limitButton=$('source-ai-settings'),limitPanel=$('source-ai-limit-panel'),limitField=$('source-ai-limit');
const budgetField=$('source-ai-token-budget'),budgetPause=$('source-ai-budget-pause'),continueSearch=$('source-ai-continue');
let pausedRunId=null;
function paintBudgetPause(id){pausedRunId=id;budgetPause.hidden=!id;}
$('source-ai-budget-settings').onclick=event=>{event.preventDefault();limitPopup.show();budgetField.focus();};
continueSearch.onclick=()=>{if(pausedRunId)void runSearch(pausedRunId);};
// The same user setting bounds both result sources and actual job writes.
$('source-ai-limit-label').textContent='可添加来源与入库岗位上限';
const limitPopup=anchoredPopover(limitButton,limitPanel,{width:300,above:false});
const searchPrefs=gearPreferences(key);
const positiveDigits=value=>/^0*[1-9][0-9]*$/.test(value);
const savePref=(name,field,check)=>autoSaveSetting(()=>{
 const value=field.value.trim();return !value||check(value)?value:undefined;
},value=>searchPrefs.save({[name]:value}),()=>showResultToast('搜索设置未保存，请重试。',{error:true}));
const limitSave=savePref('searchLimit',limitField,positiveDigits);
const validRecentDays=value=>positiveDigits(value)&&Number.isSafeInteger(Number(value));
const evidence=installSourceFilters(searchForm,{add,searchPrefs,validRecentDays});
const {recentDays,deadline}=evidence;
// A manual popover stays under the confirmation dialog. Native light
// dismiss would otherwise close it before the budget input even blurs.
limitPanel.popover='manual';
const gearOpen=()=>limitPanel.matches(':popover-open');
let unlimitedAllowed=false,decidingBudget,lastBudget='500000';
const budgetSave=autoSaveSetting(()=>{
 const v=budgetField.value.trim();
 if(v&&validRecentDays(v))return v;
 return !v&&unlimitedAllowed?'':undefined;
},async value=>{await searchPrefs.save({sourceSearchTokenBudget:value});lastBudget=value;},()=>showResultToast('搜索预算未保存，请重试。',{error:true}));
const needsDecision=()=>searchSettingsLoaded&&!budgetField.value.trim()&&!unlimitedAllowed;
async function confirmBudget(){
 if(decidingBudget)return decidingBudget;
 if(!needsDecision())return;
 decidingBudget=Promise.resolve().then(()=>chooseAction({
  title:'取消本轮搜索的预算上限？',message:'不设上限可能消耗大量 Token，并产生较高费用。',hideClose:true,opener:budgetField,
  actions:[{label:'恢复默认',value:'default'},{label:'我已知晓',value:'unlimited',primary:true}]
 })).then(answer=>{
  budgetField.value=answer==='unlimited'?'':answer==='default'?'500000':lastBudget;
  unlimitedAllowed=budgetField.value==='';
  budgetField.defaultValue=budgetField.value;
  if(gearOpen())budgetField.focus({preventScroll:true});
 }).finally(()=>{decidingBudget=null;});
 return decidingBudget;
}
const commitSearchSettings=async()=>{
 if(!searchSettingsLoaded)throw Error('invalid_gear_preferences');
 await confirmBudget();
 await Promise.all([limitSave.commit(),evidence.commit(),budgetSave.commit()]);
};
const saveSearchSettings=()=>void commitSearchSettings().catch(()=>{});
budgetField.addEventListener('blur',()=>{if(needsDecision())saveSearchSettings();});
budgetField.addEventListener('input',()=>{if(validRecentDays(budgetField.value.trim()))unlimitedAllowed=false;});
function leaveGear(event){
 if(!gearOpen()||decidingBudget)return;
 if(needsDecision()){
  event?.preventDefault();event?.stopImmediatePropagation();saveSearchSettings();return;
 }
 limitPopup.hide();
}
window.addEventListener('pointerdown',event=>{
 if(!gearOpen()||decidingBudget||limitPanel.contains(event.target)||limitButton.contains(event.target))return;
 leaveGear(event);
},true);
window.addEventListener('keydown',event=>{
 if(event.key!=='Escape'||!gearOpen()||decidingBudget||document.querySelector('#ui-confirm-dialog[open]'))return;
 event.preventDefault();event.stopImmediatePropagation();leaveGear(event);
 if(!gearOpen())limitButton.focus({preventScroll:true});
},true);
limitButton.addEventListener('click',event=>{
 if(gearOpen()){event.preventDefault();leaveGear(event);}
});
limitPanel.addEventListener('beforetoggle',event=>{
 if(event.newState==='closed'){
  if(searchSettingsLoaded&&!decidingBudget)saveSearchSettings();
  if(budgetField.value.trim()&&!validRecentDays(budgetField.value.trim()))budgetField.value=budgetField.defaultValue;
  if(limitField.value.trim()&&!positiveDigits(limitField.value.trim()))limitField.value=limitField.defaultValue;
 }else{
  limitField.defaultValue=limitField.value;budgetField.defaultValue=budgetField.value;
 }
});
for(const field of [limitField,budgetField])field.onchange=saveSearchSettings;
addTask.dialog.addEventListener('close',()=>limitPopup.hide());
let searchAvailability,setupCheck=0,searchSettingsLoaded=false;
function paintSearchAvailability(state){
 searchAvailability=state;
 searchForm.hidden=!!state;
 $('source-ai-search').querySelector('h3').hidden=true;
 if(state)limitPopup.hide();
 updateBulkAdd();
 if(state==='checking')searchMessage('正在检查 AI 配置。');
 if(state==='setup'||state==='unsupported'){
  renderSourceSearch([]);
  searchMessage(searchErrors[state],true);
 }
}
function restoreSearchPreferences(prefs){
 if(!prefs||searchSettingsLoaded)return;
  limitField.value=prefs.searchLimit??limitField.defaultValue;
  evidence.restore(prefs);
  budgetField.value=prefs.sourceSearchTokenBudget??budgetField.defaultValue;
  lastBudget=budgetField.value;budgetSave.reset(lastBudget);unlimitedAllowed=lastBudget==='';
  limitSave.reset(limitField.value);searchSettingsLoaded=true;
}
function preferencesUnavailable(retry=checkSearchAvailability){
 paintSearchAvailability('preferences');
 searchMessage('未能读取搜索设置。');
 button(searchDetails,'重新读取设置',()=>void retry()).className='secondary small';
 searchDetails.hidden=false;
}
async function checkSearchAvailability(){
 if(searchControl)return;
 const turn=++setupCheck;
 paintSearchAvailability('checking');
 const [info,prefs]=await Promise.allSettled([api('sources/search'),searchSettingsLoaded?null:searchPrefs.read()]);
 if(turn!==setupCheck||!addTask.dialog.open||!(entryMode==='ai'||selectedCandidate))return;
 if(prefs.status==='fulfilled')restoreSearchPreferences(prefs.value);
 const code=info.status==='rejected'?searchErrorCode(info.reason.message):'';
 if(code==='setup'||code==='unsupported'){paintSearchAvailability(code);return;}
 if(!searchSettingsLoaded){preferencesUnavailable();return;}
 paintSearchAvailability('');
 searchMessage('');
 if(info.status==='rejected')searchMessage(sourceSearchFailure(info.reason.message));
 if(document.activeElement===document.body||document.activeElement===addTask.dialog)searchField.focus({preventScroll:true});
}
function validSourceLimit(){
 const value=limitField.value.trim();
 limitField.setCustomValidity(!value||/^0*[1-9][0-9]*$/.test(value)?'':'请输入正整数。');
 const days=recentDays.value.trim();recentDays.setCustomValidity(recentDays.disabled||!days||validRecentDays(days)?'':'请输入正整数天数。');
 const budget=budgetField.value.trim();budgetField.setCustomValidity(!budget||validRecentDays(budget)?'':'请输入有效的正整数。');
 deadline.setCustomValidity(deadline.disabled||!deadline.value.trim()||validRecentDays(deadline.value.trim())?'':'请输入正整数天数。');
 const invalid=[limitField,recentDays,deadline,budgetField].find(field=>!field.validity.valid);
 if(!invalid)return true;
 if(limitPanel.contains(invalid))limitPopup.show();else evidence.expand(true);
 invalid.focus();invalid.reportValidity();return false;
}
for(const field of [limitField,budgetField]){
 field.oninput=()=>field.setCustomValidity('');
 field.onkeydown=event=>{
 if(event.key==='Enter'||event.key==='Escape'){
  event.preventDefault();event.stopPropagation();
  if(event.key==='Enter'&&!validSourceLimit())return;
  leaveGear(event);if(!gearOpen())limitButton.focus({preventScroll:true});
 }
 };
}
let searchControl,searchComplete=false;
function stopTargetSearch(){
 const stopped=searchControl;
 if(!stopped)return;
 if(stopped.runId){searchSubmit.disabled=true;searchMessage('正在停止搜索…',false,true);void api('sources/search/background/stop','POST',{id:stopped.runId}).catch(()=>{if(searchControl===stopped){searchSubmit.disabled=false;searchMessage('未能停止，请重试。');}});return;}
 stopped.abort();searchControl=null;searchSubmit.disabled=false;searchSubmit.textContent='搜索';
 const progress=stopped.searchProgress;
 const rows=progress?.rows??[];
 paintVerificationFailures(progress?.failures);
 searchComplete=rows.length>0;
 if(searchComplete)renderSourceSearch(rows);else updateBulkAdd();
 paintStoppedSearch(progress);
}

const searchErrors={
 setup:'请在 AI 配置中选择可用的搜索模型。',unsupported:'当前搜索模型未接入工作台的联网搜索。\n目前支持 DeepSeek 官方 API 的 deepseek-flash（Responses）。',
 auth:'AI 服务认证失败，请检查 API Key。',changed:'AI 配置已改变，请重新搜索。',
 not_run:'服务商没有执行联网搜索，请换一组关键词。',failed:'联网搜索未完成，请稍后重试。',
 rate_limited:'AI 服务暂时限流，请稍后重试。',balance:'AI 服务账户余额不足。',busy:'AI 正在处理其他请求，请稍后重试。',
 model_timeout:'模型联网搜索超时，请重试或缩小关键词范围。',verify_timeout:'招聘原文核验超时。已核验入池的岗位会保留。',
 timeout:'搜索超时，请稍后重试。',network:'无法连接 AI 服务，请检查网络。',provider:'AI 服务拒绝了搜索请求，请核对服务状态。',
 usage_unavailable:'AI 服务未返回本次用量，已停止搜索。',
 response:'AI 服务返回的搜索结果无法读取，请稍后重试。'
};
function searchErrorCode(error){return ['ai_key_required','ai_model_required','ai_strength_required','ai_vault_unavailable'].includes(error)?'setup':error.replace(/^discovery_ai_search_/,'');}
function sourceSearchFailure(error){
 const code=searchErrorCode(error);
 return (searchErrors[code]??errors[error]??'搜索未完成，请稍后重试。')+' 可手动添加来源。';
}
function searchMessage(message,config=false,loading=false,details=[]){
 searchStatus.textContent=message;searchStatus.hidden=!message;searchConfig.hidden=!config;
 searchDetails.replaceChildren();
 for(const detail of details){
  if(typeof detail==='string'){add(searchDetails,'p',detail);continue;}
  const line=add(searchDetails,'p','');line.className='source-search-metrics';
  for(const metric of detail)add(line,'span',metric);
 }
 searchDetails.hidden=!details.length;
 if(loading){showReadPlaceholder(searchStatus,message);searchStatus.querySelector('.visually-hidden')?.classList.replace('visually-hidden','source-search-progress-label');}
}
function verificationLabel(checked,passed){return '已核验 '+checked+' 个链接 · '+passed+' 个通过';}
function verificationSummary(check){
 if(!check)return [];
 const {sources=0,jobs=0,notices=0,duplicates=0}=check.byOutcome??{};
 const {added=0,updated=0,active=0,unconfirmed=0}=check.jobWrites??{};
 const breakdown=['来源链接 '+sources,'岗位链接 '+jobs,'公告链接 '+notices,'重复链接 '+duplicates];
 if(check.knownDuplicates)breakdown.push('已有来源未重核 '+check.knownDuplicates);
 const writes=added||updated?['岗位入库：新增 '+added+' 条','更新 '+updated+' 条']:null;
 if(writes&&(active||unconfirmed))writes.push('确认在招 '+active+' 条','招聘状态未确认 '+unconfirmed+' 条');
 return [verificationLabel(check.checked,check.passed),breakdown,writes].filter(Boolean);
}
function paintSearchSummary(messages,check,notes=[]){
 const [headline,...details]=verificationSummary(check);
 searchMessage([...messages,headline].filter(Boolean).join('\n'),false,false,[...details,...notes.filter(Boolean)]);
}
function paintStoppedSearch(progress){
 paintSearchSummary(['已停止搜索。'],progress?.checked?progress:null,[progress?.byOutcome?.notices?'公告已添加至「岗位池 → 招聘公告」。':'']);
}
const verificationReasons={filtered:'原文不足以证明符合筛选条件',outsideCity:'工作地点不符合指定城市',outsideRole:'岗位名称不符合搜索条件',noticeExcluded:'本次只找岗位原文，不收录公告',unknownAvailability:'原文未能确认仍在招',jobLimit:'已达到本次岗位入库上限',notRecruitmentEvidence:'\u4e0d\u662f\u53ef\u6838\u9a8c\u7684\u62db\u8058\u539f\u6587',timeout:'读取原文超时',invalidAddress:'链接不是可读取的公开网址',rateLimited:'原站限制访问频率',accessLimited:'原站限制访问或需登录验证',needsRendering:'未能读取动态页面内容',unreadable:'原文无法读取',notFound:'原文已删除或链接失效',closedJob:'原站显示岗位已下线或停止招聘',missingDate:'无法确认发布日期',outsideWindow:'不在设定日期范围内',multipleJobs:'同页有多条岗位，无法确认对应岗位',identityConflict:'岗位名称、公司或链接不一致',jobNotSaved:'岗位已读到，但未能保存',noEvidence:'未能核实招聘入口或岗位信息'};
function paintVerificationFailures(rows=[]){
 searchFailures=rows;viewFailures.hidden=!rows.length;
 if(rows.length)viewFailures.textContent='查看未通过（'+rows.length+'）';
}
function addSearchAddress(parent,url,clickable=true){
 const address=add(parent,'p','');address.className='source-result-url';
 let target;try{target=new URL(url);}catch{}
 if(clickable&&target&&['http:','https:'].includes(target.protocol)&&!target.username&&!target.password){
  const link=add(address,'a','');link.className='workbench-text-link';link.href=target.href;link.title=url;link.target='_blank';link.rel='noopener noreferrer';
  add(link,'span',url);
 }else{const label=add(address,'span',url);label.title=url;}
}
function openVerificationFailures(rows=searchFailures){
 if(!rows.length)return;
 failureList.replaceChildren();
 for(const row of rows){
  const item=add(failureList,'li',''),header=add(item,'div','');header.className='source-verification-heading';
  add(header,'strong',row.name);const kind=add(header,'span',({source:'来源候选',job:'岗位候选'})[row.kind]??'招聘链接');kind.className='source-verification-kind';
  addSearchAddress(item,row.url,row.reason!=='invalidAddress');
  const reason=add(item,'p',verificationReasons[row.reason]??verificationReasons.noEvidence);reason.className='source-verification-reason';
 }
 failureDialog.show();failureDialog.dialog.scrollTop=0;
}
const unreadableOriginal=new Set(['timeout','rateLimited','accessLimited','needsRendering','unreadable','notFound']);
function emptySearchMessage(data,lookbackDays){
 const check=data.verification;
 const existing=!!(check?.knownDuplicates||check?.byOutcome?.duplicates||data.results.some(row=>['duplicate','job_duplicate'].includes(row.status)));
 const reasons=Object.keys(verificationReasons).filter(code=>check?.skipped?.[code]>0).sort((a,b)=>check.skipped[b]-check.skipped[a]);
 const unreadable=reasons.filter(code=>unreadableOriginal.has(code));
 const rejected=reasons.filter(code=>!unreadableOriginal.has(code));
 if(check?.candidates===0&&!existing&&!reasons.length&&!data.announcementCount)return '本轮没有搜到候选链接。';
 const header=check?.candidates>0&&!existing&&!check.passed&&!data.announcementCount
  ?'找到 '+check.candidates+' 个候选链接，但没有通过核验。'
  :'本轮没有可添加的新来源或岗位。';
 const detail=[];
 if(existing)detail.push('已在库的来源或岗位无需再次添加。');
 if(unreadable.length)detail.push('原文无法读取：'+unreadable.slice(0,2).map(code=>verificationReasons[code]).join('；')+'。');
 if(rejected.length)detail.push(rejected.slice(0,2).map(code=>verificationReasons[code]).join('；')+'。');
 if(check||existing||data.announcementCount)return [header,...detail].join('\n');
 return lookbackDays?'没有找到在所设天数内发布、且能核实的来源或岗位。':'本轮没有找到能核实的公开招聘来源或岗位。';
}
function rememberCandidate(view){
 if(view.inspected&&inspected===view.inspected&&['check','sample'].includes(entryMode))view.name=$('discovery-name').value;
 view.open.setAttribute('aria-expanded','false');
}
async function selectCandidate(view){
 if(busy||view.row.status!=='addable'||(selectedCandidate===view&&entryMode!=='inspect'))return;
 if(selectedCandidate)rememberCandidate(selectedCandidate);
 else{
  resultsScroll=searchScroller().scrollTop;
  addPanel.style.setProperty('--source-search-height',Math.ceil($('source-ai-search').getBoundingClientRect().height)+'px');
  manualBeforeCandidate={url:$('discovery-url').value,name:$('discovery-name').value,baseline:addBaseline};
 }
 status.textContent='';addTask.status.textContent='';
 selectedCandidate=view;checkedFrom='ai';view.open.setAttribute('aria-expanded','true');
 inspected=null;draftProbe=null;$('discovery-url').value=view.row.url;$('discovery-name').value=view.name??view.row.name;addBaseline=addDraft();
 if(!view.inspected){
  setEntryMode('inspect',false);showReadPlaceholder(paneStatus,'正在检查来源…');
  if(!view.loading)view.loading=api('sources/inspect','POST',{url:view.row.url,fromSearch:true}).then(({preview})=>{
   if(['greenhouse','lever'].includes(preview.adapterId))throw Error('discovery_source_unsupported');
   view.inspected=preview;
  }).finally(()=>{view.loading=null;});
  try{await view.loading;}
  catch(error){
   if(selectedCandidate===view&&addTask.dialog.open){
    paneStatus.textContent=errors[error.message]??'读取未完成，请稍后重试。';
    button(paneStatus,'重试',()=>selectCandidate(view));
   }
   return;
  }
 }
 if(selectedCandidate!==view||!addTask.dialog.open)return;
 inspected=view.inspected;draftProbe=view.probe;view.initialName??=view.row.name||inspected.name;
 $('discovery-name').value=view.name??view.initialName;addBaseline=JSON.stringify([view.row.url,view.initialName]);
 paintSourceCheck();detailScroller().scrollTop=0;
 if(!wideSources.matches)$('discovery-name').focus({preventScroll:true});
}
function canBulkAdd(view){
 return view.row.status==='ai_addable'&&!!view.row.token||view.row.status==='addable'&&view.probe?.status==='readable'&&view.probe.sampleJobs>0;
}

function orderSearchResults(){
 const rank=view=>view.row.status==='announcement'?4:view.row.kind==='ai'?(canBulkAdd(view)?2:3):(canBulkAdd(view)?0:1);
 const ordered=[...candidateViews.values()].sort((a,b)=>rank(a)-rank(b));
 ordered.forEach(({item},index)=>{const current=searchResults.children[index];if(current!==item)searchResults.insertBefore(item,current??null);});
}
function updateBulkAdd(){
 bulkAdd.hidden=bulkActions.hidden||!!searchAvailability||!searchComplete||!!searchControl||![...candidateViews.values()].some(canBulkAdd);
 bulkAdd.disabled=busy||bulkAdd.hidden;
}
async function registerVerifiedSource(view,name){
 const {preview}=await api('sources/inspect','POST',{url:view.row.url,fromSearch:true});
 const save=()=>api('sources','POST',{token:preview.token,name,checked:true});
 try{return await save();}
 catch(error){
  if(error.message!=='discovery_source_unverified')throw error;
  // A long-open search can outlive its server-side proof. Check this site again before saving it.
  const {probe}=await api('sources/probe','POST',{token:preview.token});
  if(probe.status!=='readable'||!probe.sampleJobs)throw Error(probe.error||'discovery_source_unverified');
  return save();
 }
}
async function addVerifiedSources(event){
 if(event.detail>1||busy||searchControl||bulkAdd.hidden)return;
 const pending=[...candidateViews.values()].filter(canBulkAdd);
 if(!pending.length)return;
 takeFeedbackTrigger();setSourceActionBusy(true);
 let changed=false;
 try{
  for(const view of pending){
   let name=view===selectedCandidate?$('discovery-name').value:view.name??view.row.name;
   try{
    const result=view.row.kind==='ai'?await api('ai-sources','POST',{token:view.row.token}):await registerVerifiedSource(view,name);
    name=result.source.name;
   }catch(error){
    if(error.message!=='discovery_source_exists')continue;
    name=view.row.name;
   }
   markRegistered(view,name);changed=true;
  }
  // Registration has already committed. Refreshing the ledger does not change a result's status.
  if(changed){orderSearchResults();try{await load();}catch{/* The ledger reloads on its next visit. */}}
 }finally{setSourceActionBusy(false);}
}
function markRegistered(view,name){
 view.row.status='duplicate';view.name=name;view.initialName=name;
 view.title.textContent=name;view.state.textContent='已在来源中';view.state.hidden=false;view.open.hidden=true;
 if(view===selectedCandidate){
  $('discovery-name').value=name;$('discovery-name').readOnly=true;
  saveSource.disabled=true;addBaseline=addDraft();
 }
}
function returnToSearch(added=false,registeredName){
 const view=selectedCandidate;
 if(!view)return;
 if(wideSources.matches)resultsScroll=searchScroller().scrollTop;
 rememberCandidate(view);
 if(added)markRegistered(view,registeredName??view.name??view.row.name);
 selectedCandidate=null;resetSourceCheck();
 $('discovery-url').value=manualBeforeCandidate.url;$('discovery-name').value=manualBeforeCandidate.name;addBaseline=manualBeforeCandidate.baseline;
 manualBeforeCandidate=null;setEntryMode('ai',false);
 searchScroller().scrollTop=resultsScroll;
 const focusTarget=added?view.title:view.open;
 focusTarget.focus({preventScroll:true});
}
function renderSourceSearch(results,append=false){
 if(!append){searchResults.replaceChildren();candidateViews.clear();}
 for(const row of results){
  if(row.status==='ai_pending'||candidateViews.has(row.url))continue;
  const item=add(searchResults,'li',''),identity=add(item,'div','');identity.className='source-result-identity';
  const header=add(identity,'div','');header.className='source-ai-result-heading';
  const title=add(header,'strong',row.name);title.tabIndex=-1;
  const meta=add(header,'div','');meta.className='source-ai-result-meta';
  const state=add(meta,'span',row.status==='duplicate'?'已在来源中':row.status==='unsupported'?'暂不支持自动获取':row.probe?.status==='readable'?'可添加':'');
  state.className='source-result-state';state.hidden=!state.textContent;
  if(row.probe?.status==='readable')item.dataset.readable='true';
  addSearchAddress(identity,row.url);
  const view={row,item,title,state,probe:row.probe??null};
  if(row.status==='clue'){
   meta.insertBefore(aiBadge(meta),state);state.textContent='待核实';state.hidden=false;
   view.open=button(item,'查看线索',()=>openVerificationFailures([row.clue]));view.open.classList.add('small');
   candidateViews.set(row.url,view);continue;
  }
  if(row.kind==='ai'){
   meta.insertBefore(aiBadge(meta),state);
   state.textContent=row.status==='announcement'?'已添加至招聘公告':row.status==='ai_addable'?'可添加':row.status==='job_duplicate'?'岗位已在岗位池':'已在来源中';state.hidden=false;
   const actions=add(item,'div','');actions.className='source-ai-result-actions';
   if(row.jobId){const link=add(actions,'a','查看岗位');link.className='workbench-text-link';link.href='/opportunities#opportunity='+encodeURIComponent(row.jobId);}
   if(row.status==='ai_addable')view.open=button(actions,'添加来源',()=>action('正在添加来源…',async()=>{
    const saved=await api('ai-sources','POST',{token:row.token});
    markRegistered(view,saved.source.name);orderSearchResults();updateBulkAdd();await load();
   }));
   else{view.open=button(actions,'添加来源',()=>{});view.open.hidden=true;}
   candidateViews.set(row.url,view);continue;
  }
  if(canBulkAdd(view))view.open=button(item,'添加来源',()=>action('正在添加来源。',async()=>{
   const saved=await registerVerifiedSource(view,view.row.name);
   markRegistered(view,saved.source.name);orderSearchResults();updateBulkAdd();await load();
  }));
  else view.open=button(item,'选用此来源',()=>selectCandidate(view));view.open.classList.add('small');if(!canBulkAdd(view)){view.open.setAttribute('aria-controls','source-candidate-pane');view.open.setAttribute('aria-expanded','false');}view.open.hidden=row.status!=='addable';
  candidateViews.set(row.url,view);
 }
 orderSearchResults();searchResults.hidden=!candidateViews.size;updateBulkAdd();
}
// Trial and search share a live form. Stop work on close, but don't swap the
// visible title, input or footer until exit ends. A quick reopen consumes the
// pending reset before it prepares the next form, even before 'close' fires.
let finishAddExit;
addTask.dialog.addEventListener('beforetoggle',event=>{
 if(event.newState!=='closed')return;
 setNotificationView($('source-ai-search'),null);
 const url=new URL(location.href);
 if(url.searchParams.has('sourceSearch')){url.searchParams.delete('sourceSearch');history.replaceState(history.state,'',url);}
 setupCheck++;limitPopup.hide();limitField.setCustomValidity('');recentDays.setCustomValidity('');budgetField.setCustomValidity('');
 const keepPartial=searchResults.children.length>0&&searchSubmit.textContent==='停止搜索';
 if(searchControl){searchControl.abort();searchControl=null;searchSubmit.disabled=false;searchSubmit.textContent='搜索';}
 const finish=()=>{
  if(finishAddExit!==finish)return;
  finishAddExit=null;
  restoreSourceForm(keepPartial);
 };
 finishAddExit=finish;
});
// Probing rebuilds the buttons behind the dialog. Restore the logical
// opener only if native focus restoration lost its element, never steal focus.
function restoreTrialOpener(sourceId){
 if(!sourceId||detailSourceId!==sourceId||addTask.dialog.open||!detailTask.dialog.open)return;
 // During a nested confirmation the browser can still report the closing
 // dialog's Cancel button as active until the next frame.
 if(document.activeElement!==document.body&&!addTask.dialog.contains(document.activeElement))return;
 detailTask.dialog.querySelector('[data-detail-control="alternative"]:enabled')?.focus({preventScroll:true});
}
addTask.dialog.addEventListener('close',()=>{
 if(addTask.dialog.open||!finishAddExit)return;
 restoreTrialOpener(alternativeDraft?.source.id);
 afterSurfaceExit(addTask.dialog,finishAddExit);
});
function restoreSourceForm(keepPartial){
 if(!alternativeDraft&&!keepPartial&&!sourceFormDirty()){
  selectedCandidate=null;manualBeforeCandidate=null;manualCheck=null;resetSourceCheck(false);$('discovery-url').value='';$('discovery-name').value='';addBaseline=addDraft();
  searchComplete=false;searchField.value='';searchMessage('');paintBudgetPause(null);paintVerificationFailures();renderSourceSearch([]);entryMode='ai';resultsScroll=0;
 }
 if(alternativeDraft){
  const saved=alternativeDraft;
  if(!saved.committed&&changedAddress()){
   // Retain input only, never a verification token, proof or consent to replace.
   const url=$('discovery-url').value;
   const editedName=$('discovery-name').value;
   const name=inspected?(editedName!==inspected.name?editedName:undefined)
    :saved.retained&&urlKey(saved.retained.url)===urlKey(url)?saved.retained.name:undefined;
   retainedAddresses.set(saved.key,{url,name});
  }
  alternativeDraft=null;selectedCandidate=saved.selectedCandidate;
  $('discovery-url').value=saved.url;$('discovery-name').value=saved.name;addBaseline=saved.baseline;
  inspected=saved.inspected;draftProbe=saved.probe;entryMode=saved.mode;checkedFrom=saved.checkedFrom;paintSourceCheck();
  setAlternativeForm(false);
 }
}
searchSubmit.addEventListener('click',event=>{
 if(searchControl&&searchSubmit.textContent==='停止搜索'){event.preventDefault();if(event.detail<2)stopTargetSearch();}
});
searchField.addEventListener('keydown',event=>{if(event.key==='Enter'&&searchControl)event.preventDefault();});
function paintBackgroundResult(run){
  const data=run.result;
  const clues=(data.failures??[]).filter(row=>row.kind==='job'&&['noEvidence','accessLimited','needsRendering'].includes(row.reason));
  searchComplete=true;
  renderSourceSearch([...data.results,...clues.map(clue=>({url:clue.url,name:clue.name,kind:'ai',status:'clue',clue}))],!!run.result&&candidateViews.size>0);
  paintVerificationFailures(data.failures);paintBudgetPause(run.resumable?run.id:null);
  if(!hasAIUpdate&&data.counts){aiSummary=data.counts;paintAIGroup();}
  if(run.status==='cancelled')return; // The caller presents the stop state, never a zero-result conclusion.
  const newResults=data.results.some(row=>row.status==='addable'||row.status==='ai_addable')||data.verification?.jobWrites?.added||data.verification?.jobWrites?.updated;
  const failure=data.interrupted&&!run.resumable?data.interrupted:data.modelSearchError;
  paintSearchSummary([failure?sourceSearchFailure(failure):'',
   run.status!=='completed'||newResults||data.rateLimitedBoard||data.interrupted||failure?'':emptySearchMessage(data,run.recentDays)],data.verification,[
   data.rateLimitedBoard?('SmartRecruiters / '+data.rateLimitedBoard+' 限制了读取频率，仍可使用本轮已核验的结果。可稍后重试。'):'',
   data.searchMode==='public_directory'?(data.modelUsed===false?'\u672c\u8f6e\u4f7f\u7528\u516c\u5f00\u62db\u8058\u76ee\u5f55\uff0c\u672a\u8c03\u7528 AI\u3002':'\u672c\u8f6e\u4fdd\u7559\u5df2\u6838\u9a8c\u7684\u516c\u5f00\u76ee\u5f55\u7ed3\u679c\u3002'):'',
   data.announcementCount?'公告已添加至「岗位池 → 招聘公告」。':'']);
}
const searchPause=signal=>new Promise((resolve,reject)=>{
 const onAbort=()=>{clearTimeout(timer);reject(signal.reason);};
 const timer=setTimeout(()=>{signal.removeEventListener('abort',onAbort);resolve();},700);
 signal.addEventListener('abort',onAbort,{once:true});
 if(signal.aborted)onAbort();
});
async function followBackground(run,control){
 control.runId=run.id;
 setNotificationView($('source-ai-search'),'search:'+run.id);
 while(['running','stopping'].includes(run.status)){
  if(control.signal.aborted)return;
  searchSubmit.textContent='停止搜索';searchSubmit.disabled=run.status==='stopping';
  if(run.rows?.length)renderSourceSearch(run.rows,true);
  searchMessage(run.status==='stopping'?'正在停止搜索…':run.checked?verificationLabel(run.checked,run.found):run.verifying?'正在核验招聘原文…':'正在搜索公开招聘入口…',false,true);
  await searchPause(control.signal);
  run=(await api('sources/search/background?id='+encodeURIComponent(run.id),'GET',undefined,control.signal)).run;
  if(!run)throw Error('discovery_ai_search_failed');
 }
 if(control.signal.aborted)return;
 if(run.result)paintBackgroundResult(run);
 else if(run.error&&run.status!=='cancelled')throw Error(run.error);
 else if(run.rows?.length){searchComplete=true;renderSourceSearch(run.rows,true);}
 if(run.status==='cancelled'){
  if(!run.result)paintVerificationFailures(run.failures);
  paintStoppedSearch(run.progress);
 }
}
function finishSearch(control){
 if(searchControl!==control)return;
 searchControl=null;searchSubmit.disabled=false;searchSubmit.textContent='搜索';updateBulkAdd();
}
async function openBackgroundSearch(id){
 if(searchControl)return;
 const control=new AbortController();searchControl=control;searchSubmit.disabled=true;
 try{
  const path='sources/search/background'+(id?'?id='+encodeURIComponent(id):'');
  const {run}=await api(path,'GET',undefined,control.signal);
  if(!control.signal.aborted&&run){
   if(!searchSettingsLoaded)restoreSearchPreferences(await searchPrefs.read().catch(()=>null));
   if(control.signal.aborted)return;
   if(!searchSettingsLoaded){preferencesUnavailable(()=>openBackgroundSearch(id));return;}
   searchAvailability='';paintSearchAvailability('');searchField.value=run.query;searchComplete=false;
   await followBackground(run,control);
  }else if(id&&!control.signal.aborted)searchMessage('此搜索记录已失效，可以重新搜索。');
  else if(!control.signal.aborted){finishSearch(control);await checkSearchAvailability();}
 }catch(error){if(!control.signal.aborted)searchMessage(sourceSearchFailure(error.message));}
 finally{finishSearch(control);}
}
searchForm.onsubmit=event=>{event.preventDefault();void runSearch();};
async function runSearch(continuationId){
 if(busy||searchControl||searchAvailability||decidingBudget||!validSourceLimit())return;
 const query=searchField.value.trim(),maxResults=limitField.value.trim().replace(/^0+(?=\d)/,'');
 const filters=evidence.values();
 const lookbackDays=!recentDays.disabled?Number(recentDays.value.trim()):0;
 limitPopup.hide();
 const control=new AbortController();searchControl=control;searchComplete=false;searchSubmit.disabled=true;continueSearch.disabled=true;updateBulkAdd();
 searchMessage('正在检查 AI 搜索配置…',false,true);
 try{
  await commitSearchSettings();
  const info=await api('sources/search','GET',undefined,control.signal);

  if(control.signal.aborted)return;
  if(selectedCandidate)returnToSearch();
  if(!continuationId){renderSourceSearch([]);paintVerificationFailures();resultsScroll=0;}
  paintBudgetPause(null);searchMessage('正在搜索公开招聘入口…',false,true);
  searchSubmit.textContent='停止搜索';searchSubmit.disabled=false;
  const data=continuationId?{continuationId,configurationSignature:info.configurationSignature}:{query,configurationSignature:info.configurationSignature,mixed:true,filters,recentDays:lookbackDays,...(maxResults?{maxResults}:{})};
  const {run}=await api('sources/search/background','POST',data);
  if(!control.signal.aborted)await followBackground(run,control);
 }catch(error){
  if(control.signal.aborted)return;
  const code=searchErrorCode(error.message);
  if(code==='setup'||code==='unsupported'){paintSearchAvailability(code);return;}
  if(continuationId&&!control.runId)paintBudgetPause(continuationId);
  searchMessage(sourceSearchFailure(error.message),['setup','unsupported','auth','balance'].includes(code));
 }finally{continueSearch.disabled=false;finishSearch(control);}
}
$('discovery-add').onsubmit=event=>{
 event.preventDefault();
 if(busy||!inspected||selectedCandidate?.row.status==='duplicate')return;
 if(alternativeDraft&&(entryMode!=='check'||!canAddAlternative()||migrateCheck.checked&&migrateLabel.hidden))return;
 const trialSource=alternativeDraft?.source.id;
 const addingAlternative=!!alternativeDraft,migrating=addingAlternative&&migrateCheck.checked;
 action(migrating?'正在替换招聘网址…':'正在添加来源…',async()=>{
  const save=()=>api('sources','POST',{token:inspected.token,name:$('discovery-name').value,...(alternativeDraft?{checked:true,...(migrateCheck.checked?{replaceSourceId:alternativeDraft.source.id}:{})}:{})});
  try{await save();}
  catch(error){
   if(migrating&&error.message==='discovery_source_identity_mismatch')throw Error('source_replacement_mismatch');
   if(error.message==='discovery_source_exists'&&selectedCandidate){returnToSearch(true);throw error;}
   if(error.message!=='discovery_preview_expired'||!selectedCandidate)throw error;
   inspected=(await api('sources/inspect','POST',{url:selectedCandidate.row.url,fromSearch:true})).preview;
   selectedCandidate.inspected=inspected;
   await save();
  }
  if(selectedCandidate){returnToSearch(true);}
  else{
   const keepBatch=!alternativeDraft&&candidateViews.size>0;
   const matchingRow=keepBatch&&candidateViews.get(inspected.sourceUrl);
   if(matchingRow)markRegistered(matchingRow,$('discovery-name').value);
   if(alternativeDraft)alternativeDraft.committed=true;
   if(keepBatch){
    $('discovery-url').value='';$('discovery-name').value='';manualCheck=null;
    addBaseline=addDraft();resetSourceCheck();setEntryMode('ai',false);
    searchScroller().scrollTop=resultsScroll;(matchingRow?.title||switchEntry).focus({preventScroll:true});
   }else{
    addBaseline=addDraft();
    addTask.close(true);
   }
  }
  try{await load();status.textContent=migrating?'招聘网址已替换。':addingAlternative?'已添加新来源，原来源已保留。':'来源已添加。';}catch{status.textContent='来源已保存，列表读取未完成，请刷新页面。';}
 }).then(()=>restoreTrialOpener(trialSource));
};
const importSelected = all => action('正在导入岗位…', async () => {
  if (!preview) return;
  const ids = all ? preview.candidates.filter(row => row.importable).map(row => row.candidateId) : [...$('discovery-candidates').querySelectorAll('input:checked')].map(node => node.value);
  if (!ids.length) { status.textContent = '请选择可导入的新岗位。'; return; }
  const result = await api('runs/' + preview.runId + '/import', 'POST', { sourceId: preview.sourceId, candidateIds: ids });
  const skipped=new Set(result.skippedCandidates??[]);
  for (const row of preview.candidates) if (ids.includes(row.candidateId)&&!skipped.has(row.candidateId)) { row.importable = false; row.duplicateState = 'duplicate'; }
  renderPreview(preview); status.textContent = `已导入 ${result.imported.length} 个岗位；已有 ${result.existing.length} 个。`+(skipped.size?`岗位池容量已满，${skipped.size} 个未导入。`:'');
});
$('discovery-import').onclick = () => importSelected(false); $('discovery-import-all').onclick = () => importSelected(true);
const aiState={completed:'检索完成',partial:'部分结果待核实',failed:'检索失败',never:'尚未检索'};
const aiNotes='由 AI 发现公开招聘原文。工作台核对原文后保存岗位；未能核对的结果不会入库。';
function aiBadge(parent){const badge=add(parent,'span','AI 检索');badge.className='source-ai-badge';badge.tabIndex=0;bindHoverHelp(badge,aiNotes);return badge;}
const aiGroup=document.createElement('section');aiGroup.className='ai-source-group';aiGroup.hidden=true;
const sourceControls=document.createElement('div');sourceControls.className='source-list-controls';
const searchTools=root.querySelector('.source-tools');
searchTools.before(sourceControls);
sourceControls.append(searchTools,aiGroup,root.querySelector('.source-bulk-toolbar'));
const aiCounter=add(aiGroup,'span','');aiCounter.className='ai-source-totals';aiCounter.setAttribute('aria-live','polite');
const aiMetrics=[['new','新增'],['duplicate','重复'],['pending','待核实']].map(([key,label])=>{
 const entry=add(aiCounter,'span',label+' ');
 const number=add(entry,'strong','');entry.append(' 条');
 return {key,label,number};
});
const aiCommands=add(aiGroup,'div','');aiCommands.className='ai-source-commands';
const batchAI=button(aiCommands,'更新此分类',()=>refreshAI(aiRows().filter(r=>!bulk.selected.size||bulk.selected.has(r.source.id)).map(r=>r.source.id)));
const aiChanges=button(aiCommands,'\u67e5\u770b\u66f4\u65b0\u660e\u7ec6',async()=>{
  if(openingAIChanges)return;
  openingAIChanges=true;paintAIGroup();
  try{
   const {latestUpdate}=await api('ai-sources/latest-update');
   if(aiChanges.getClientRects().length&&latestUpdate)showAIChanges(latestUpdate);
  }catch{showResultToast('\u672a\u80fd\u8bfb\u53d6\u66f4\u65b0\u660e\u7ec6\uff0c\u8bf7\u91cd\u8bd5\u3002',{error:true});}
  finally{openingAIChanges=false;paintAIGroup();}
 });aiChanges.hidden=true;
function aiRows(){return [...$('discovery-list').querySelectorAll('tr[data-source-kind=ai]:not([hidden])')].filter(r=>r.source.enabled&&!r.source.removed);}
function aiCounts(counts){return aiMetrics.map(({key,label})=>label+' '+(counts?.[key]??0)+' 条').join(' · ');}
function paintAIGroup(){
 if(!sourcesReady)return;
 aiGroup.hidden=sourceLedger.category!=='ai';
 for(const {key,number} of aiMetrics){
  const value=String(aiSummary?.[key]??0);
  if(number.textContent!==value)number.textContent=value;
 }
 batchAI.textContent=bulk.selected.size?'更新所选（'+bulk.selected.size+'）':'更新此分类';
 batchAI.disabled=bulkBusy()||!aiRows().some(r=>!bulk.selected.size||bulk.selected.has(r.source.id));
 aiChanges.hidden=!hasAIUpdate;aiChanges.setAttribute('aria-busy',String(openingAIChanges));
  aiChanges.setAttribute('aria-disabled',String(openingAIChanges));
}
const updateContent=document.createElement('div');updateContent.className='ai-source-change-list';
const aiUpdateDialog=taskDialog({id:'ai-source-updates',title:'更新明细',nodes:[updateContent],parent:root});
const updateTime=document.createElement('time'),updateFilter=document.createElement('div');
updateFilter.className='source-update-filter';
aiUpdateDialog.dialog.querySelector('.drawer-close').before(updateTime,updateFilter);
const updateStatus=add(updateFilter,'select','');
updateStatus.setAttribute('aria-label','筛选更新状态');
updateStatus.dataset.menuMinWidth='186';
const updateLabels={added:'新增岗位',updated:'岗位更新',closed:'已停止招聘',expired:'已截止',reopened:'恢复招聘',unchanged:'无变化',duplicate:'重复发现',missing:'本轮未找到',pending:'待核实',failed:'检索失败'};

function appendUpdateRecord(items,change){
 const row=add(items,'li','');
 const badge=add(row,'strong',updateLabels[change.kind]??change.kind);
 badge.dataset.kind=change.kind;
 const copy=add(row,'div','');
 add(copy,'span',change.title||change.source||'—');
 if(change.title&&change.source&&change.source!==change.title)add(copy,'span',change.source);
 if(change.url){
  const link=add(row,'a','原文');link.href=change.url;link.target='_blank';link.rel='noopener noreferrer';
  link.setAttribute('aria-label','查看原文：'+(change.title||change.source||change.url));
 }
}

function showAIChanges({counts={},changes=[],completedAt}){
 updateContent.replaceChildren();
 updateTime.textContent=completedAt?new Date(completedAt).toLocaleString('zh-CN'):'';
 updateTime.dateTime=completedAt||'';
 const frequencies=new Map();
 for(const {kind} of changes)frequencies.set(kind,(frequencies.get(kind)||0)+1);
 updateFilter.hidden=!changes.length;
 updateStatus.replaceChildren(new Option('全部状态（'+changes.length+'）',''));
 for(const [kind,n] of frequencies)updateStatus.add(new Option((updateLabels[kind]??kind)+'（'+n+'）',kind));
 updateStatus.value='';

 // Run totals group unchanged jobs with duplicates. A failed source may have no detail row.
 const summary=add(updateContent,'dl','');summary.className='source-update-summary';
 const metric=(label,count,key)=>{
  const item=add(summary,'div','');item.dataset.kind=key;
  add(item,'dt',label);add(item,'dd',String(count??0));
 };
 metric('新增岗位',counts.new,'added');
 metric('岗位更新',counts.updated,'updated');
 metric(frequencies.has('unchanged')?'重复或无变化':'重复发现',counts.duplicate,'duplicate');
 metric('待核实',counts.pending,'pending');
 if(counts.failed)metric('检索失败',counts.failed,'failed');

 if(!changes.length){
  add(updateContent,'p',counts.failed?'本轮没有可查看的岗位明细。':'本轮没有岗位变化。').className='source-update-empty';
  updateStatus.onchange=null;
 }else{
  const list=add(updateContent,'ul','');list.tabIndex=0;
  list.setAttribute('aria-label','本轮记录');
  let motion;
  function render(){
   const kind=updateStatus.value;
   // Keep the heading and its filter in place when fewer rows match.
   if(kind&&!list.style.blockSize)list.style.blockSize=list.offsetHeight+'px';
   if(!kind)list.style.removeProperty('block-size');
   const items=document.createDocumentFragment();
   for(const change of changes)if(!kind||change.kind===kind)appendUpdateRecord(items,change);
   list.replaceChildren(items);list.scrollTop=0;
   motion?.cancel();
   if(aiUpdateDialog.dialog.open&&!reducedSurfaceMotion()){
    motion=list.animate([{opacity:.84,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{duration:180,easing:'cubic-bezier(.2,.65,.3,1)'});
   }
  }
  updateStatus.onchange=render;render();
 }
 aiUpdateDialog.show();aiUpdateDialog.dialog.scrollTop=0;
}
function refreshAI(ids){
 if(!ids.length||bulkBusy())return;
 return action('正在核对招聘原文…',async()=>{
  const data=await api('ai-sources/refresh','POST',{ids});aiSummary=data.counts;hasAIUpdate=true;
  await load();status.textContent=aiCounts(data.counts)+(data.counts.updated?' · 更新 '+data.counts.updated+' 条':'')+(data.counts.failed?' · 失败 '+data.counts.failed+' 条':'');
 });
}

let poolRunTimer;
function watchPoolRun(task){
  if(task?.task_type!=='/api/profile/opportunity-discovery/refresh'||task.input?.sourceId||!['pending','running'].includes(task.status))return;
  clearTimeout(poolRunTimer);
  poolRunTimer=setTimeout(async()=>{
    try{
      const {task:next}=await request('tasks?scope=collection');
      if(!busy&&!sourceMutations.size)await load();
      watchPoolRun(next);
    }catch{watchPoolRun(task);}
  },2500);
}
async function start() {
  const auth = await fetch('/api/beta-status'); if (!auth.ok) { $('discovery-beta').hidden = false; return; }
  $('discovery-beta').hidden = true; root.hidden = false; sourcesReady=true; await load(true);settlePageRead(['/crawler']);
  const params=new URLSearchParams(location.search),sourceId=params.get('source'),searchId=params.get('sourceSearch');
  if(searchId){finishAddExit?.();addTask.show();setEntryMode('ai');void openBackgroundSearch(searchId);}
  if(sourceId){
    const row=[...$('discovery-list').children].find(item=>item.dataset.sourceId===sourceId);
    row?.querySelector('[data-source-details]')?.click();
  }
  const { task } = await request('tasks?scope=collection');
  watchPoolRun(task);
  if(task?.input?.sourceId&&['/api/profile/job-discovery/run','/api/profile/opportunity-discovery/refresh'].includes(task.task_type)){
    const automatic=task.task_type==='/api/profile/opportunity-discovery/refresh',source={id:task.input.sourceId};
    if(['pending','running'].includes(task.status))await action('正在同步岗位…',()=>syncSource(source,automatic,task));
    else if(task.status==='completed'&&automatic){
      const row=[...$('discovery-list').children].find(card=>card.dataset.sourceId===source.id);
      const finishedAt=task.result?.discovery?.finishedAt;
      if(row&&(row.source.status==='running'||Date.parse(finishedAt)>(Date.parse(row.source.lastSyncAt)||0)))await load();
    }else if(task.status==='interrupted'||task.status==='completed'){
      const row=[...$('discovery-list').children].find(card=>card.dataset.sourceId===source.id);
      if(!row||row.source.status==='running')return;
      const result=task.status==='interrupted'?task:await api('runs/'+task.result.runId).catch(()=>null);
      const at=result?.finishedAt??task.finished_at??task.updated_at;
      if(result&&Date.parse(at)>=(Date.parse(row.source.lastRunAt??row.source.lastSyncAt)||0)){
        lastSyncStates.set(source.id,result.status);sourceActionTimes.set(source.id,at);paintSyncControls();
      }
    }
  }

}
$('discovery-beta-form').onsubmit = async event => { event.preventDefault(); try {
  await requestJson('/api/beta-access', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ access_code: $('discovery-code').value }) }); $('discovery-code').value = ''; await start();
} catch { status.textContent = '访问码无效，请重试。'; } };
start().catch(() => { status.textContent = '读取来源失败，请刷新重试。'; }).finally(()=>settlePageRead(['/crawler']));
