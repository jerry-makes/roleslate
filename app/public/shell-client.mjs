// @ts-check
/**
 * @typedef {Pick<import('../../ui/src/career-contract').CareerState['workspaces'][number], 'id'|'title'|'company'> & {advice?:unknown,needsUpdate?:boolean,resumeStatus?:string}} HeaderJob
 * @typedef {{items:{job_workspace_id:string,status?:string,statusLabel?:string,next_action?:string}[]}} Applications
 * @typedef {import('../../ui/src/ShellIssue').ShellIssue} ShellIssue
 */
import {watchActionFeedback} from './action-feedback.mjs';
import {settlePageRead} from './read-state.mjs';
import {installSafeErrorLog} from './presentation-settings.mjs';
installSafeErrorLog();
// Only explicit operation channels. Counts, consent, field help and business states stay in flow.
for(const id of ['beta-access-status','profile-beta-status','jobs-status','search-status','roles-status','roles-job-status','workbench-feedback'])watchActionFeedback(document.getElementById(id));
import { contextUrl, jobProgress, currentJob } from './shell-view.mjs';
import {installPageTour} from './product-tour.mjs';
import {modelRequest} from './request-json.mjs';
import {installMatchingProgress} from './matching-progress.mjs';
import {installFloatingNotes as installQuickNote} from './floating-notes.mjs';
import {installUpdateNotice} from './update-notice.mjs';
import {createNotificationPanel,mountShellIssue} from './appearance-page.mjs';
import {installNotifications} from './notification-center.mjs';
import {installAIStatusChip} from './ai-status-chip.mjs';
const path = location.pathname;
addEventListener('pointerdown', () => document.documentElement.toggleAttribute('data-pointer-focus', true), {capture:true, passive:true});
addEventListener('keydown', event => {
  if (!['Shift','Control','Alt','Meta'].includes(event.key)) document.documentElement.removeAttribute('data-pointer-focus');
}, true);
// Typography follows the physical viewport, not scrollbar-dependent CSS vw.
const stableViewport = () => document.documentElement.style.setProperty('--shell-viewport-unit', `${innerWidth / 100}px`);
stableViewport();
if(path==='/assistant') void import('./agent-client.mjs').then(({installJobAgent})=>installJobAgent());
addEventListener('resize', stableViewport);
document.body.classList.toggle('shell-settings', path === '/settings');
document.body.classList.toggle('shell-profile-page', path === '/profile');
if (!localStorage.getItem('career-profile-local-key')) {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  localStorage.setItem('career-profile-local-key', btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replaceAll('=',''));
}
// Start the career read in parallel with the editor graph, before secondary
// toolbar refreshes. Consume this once and only for the original profile.
let openingCareer=['/my-jobs','/organizer'].includes(path)?{
  owner:localStorage.getItem('career-profile-local-key'),result:get('/api/profile/career')
}:null;
openingCareer?.result.catch(()=>{}); // mountCareerManager owns the error and retry UI
installNotifications(createNotificationPanel);
installUpdateNotice();
// Canonical V3 navigation is installed by workbench-layout.
installMatchingProgress();
if(document.documentElement.hasAttribute('data-acceptance-roadmap')){
  void import('./roadmap-tour.mjs').then(module=>module.installRoadmap());
}else installPageTour();
/** @template {keyof HTMLElementTagNameMap} K @param {K} tag @param {string} [text] @param {HTMLElement} [parent] */
const make = (tag, text, parent) => { const element = document.createElement(tag); if (text) element.textContent = text; parent?.append(element); return element; };
/** @param {HTMLElement} parent @param {string} text @param {string} href */
const link = (parent, text, href) => { const element = make('a', text, parent); element.href = href; return element; };
// Keep the initial server-rendered sidebar binding. workbench-layout owns its interactions.
const sidebar = document.getElementById('app-sidebar');
document.querySelectorAll('.page > header a:not([data-page-action]), .page > header nav').forEach(node=>/** @type {HTMLElement} */(node).hidden=true);
if (path === '/my-jobs' || path === '/workspace') {
  document.body.classList.add('job-page');
  const heading=document.querySelector('h1'); if (heading) heading.textContent=path === '/my-jobs' ? '我的岗位' : '岗位判断';
  const eyebrow=document.querySelector('.eyebrow');if(eyebrow)eyebrow.textContent='当前求职工作';
}
function prioritizeWorkspace() {
  if (path !== '/workspace') return;
  const result=document.getElementById('profile-job-result');
  const editor=/** @type {HTMLDetailsElement|null} */ (document.getElementById('profile-job-editor'));
  if (!result || !editor) return;
  if(!editor.closest('dialog'))editor.before(result);
  const hasResult=!result.hidden;
  if(editor.dataset.hasResult!==String(hasResult)) editor.open=!hasResult;
  editor.dataset.hasResult=String(hasResult);
}
document.addEventListener('workspace-view-updated',prioritizeWorkspace);
prioritizeWorkspace();
/** @param {string} url */
async function get(url,contextual=false) {
  const response=await fetch(url,{headers:{'x-profile-key':localStorage.getItem('career-profile-local-key') ?? '', ...(contextual && jobId ? {'x-job-workspace-id':jobId} : {})}});
  if (!response.ok) {const error=/** @type {Error & {status:number}} */ (new Error(response.status === 401 ? '请先输入测试访问码。' : '暂时无法读取，请重试。'));error.status=response.status;throw error;}
  return response.json();
}
function selectedJobId(){return new URLSearchParams(location.search).get('job') ?? (['/workspace','/preparation'].includes(path)?null:localStorage.getItem('career-workspace-id'));}
let jobId = selectedJobId();
const content=document.getElementById('shell-content');
/** @type {(() => void)|undefined} */
let releaseIssue;
function clearIssue() {
  releaseIssue?.();
  releaseIssue = undefined;
}
async function load() {
  jobId = selectedJobId();
  if(path==='/'){
    installQuickNote();
    const {renderHome}=await import('./home-view.mjs');
    clearIssue();
    await renderHome(/** @type {HTMLElement} */ (content),get);

    return;
  }
  if(path==='/organizer'||path==='/my-jobs'){
    installQuickNote();
    const organizer=path==='/organizer', [{mountCareerManager},timeView]=await Promise.all([import('./career-client.mjs'),organizer?null:import('./time-route-view.mjs')]);
    timeView?.prepareTimeRouteHeader();
    const opening=openingCareer;openingCareer=null;
    const initialRead=opening?.owner===localStorage.getItem('career-profile-local-key')?opening?.result:undefined;
    return mountCareerManager(/** @type {HTMLElement} */ (document.getElementById(organizer?'organizer-root':'tracked-opportunities')),{organizer,initialRead});
  }
  if (path === '/api-config') { const {renderAIModels}=await import('./ai-models-client.mjs');clearIssue();await renderAIModels(/** @type {HTMLElement} */ (content), (url,input,options)=>{
      if(url===modelsUrl&&input===undefined&&openingModels){
        const first=openingModels;openingModels=null;
        if(first.owner===localStorage.getItem('career-profile-local-key'))return first.result;
      }
      return modelRequest(url,input,options);
    }); }
  if(path==='/settings') {
    const {renderSettings}=await import('./settings-workspace.mjs');
    clearIssue();
    await renderSettings(/** @type {HTMLElement} */ (content),get);
  }
  installQuickNote();
  document.getElementById('job-tabs')?.remove();
  document.getElementById('current-job-context')?.remove();
  if(['/workspace','/preparation','/preparation/print'].includes(path)) {
    /** @type {[{workspaces:HeaderJob[]},Applications]} */
    const [{workspaces:jobs},navApps]=await Promise.all([get('/api/profile/workspaces'),get('/api/profile/applications')]);
    const job=currentJob(jobs,jobId);
    const surface=make('section');surface.id='current-job-context';surface.setAttribute('aria-label','当前岗位');/** @type {Element} */ (document.querySelector('.page>header')).after(surface);
    const header=make('header','',surface);
    make('h2',job?.title||(jobId?'当前岗位不可用':'选择当前岗位'),header);if(job?.company)make('p',job.company,header);
    link(header,'查看全部岗位','/my-jobs');
    const selector=make('details','',surface);make('summary','切换岗位',selector);const select=make('select','',selector);select.setAttribute('aria-label','切换当前岗位');
    if(!job){const placeholder=make('option',jobId?'原岗位不可用':'请选择岗位',select);placeholder.value='';placeholder.selected=true;placeholder.disabled=true;}
    for(const item of jobs){const option=make('option',[item.company,item.title||'未命名岗位'].filter(Boolean).join(' · '),select);option.value=item.id;option.selected=job?.id===item.id;}
    select.onchange=()=>{const existing=path==='/workspace'?/** @type {HTMLSelectElement|null} */ (document.getElementById('profile-switch-job')):null;if(existing?.querySelector('option[value="'+CSS.escape(select.value)+'"]')){existing.value=select.value;existing.dispatchEvent(new Event('change'));return;}localStorage.setItem('career-workspace-id',select.value);location.assign(contextUrl(path==='/preparation'?'/preparation':'/workspace',select.value));};
    if(job){const [{job:detail},{task}]=await Promise.all([get('/api/profile',true),get('/api/profile/tasks',true)]),application=navApps.items.find(item=>item.job_workspace_id===job.id),progress=jobProgress({...job,running:task?.status==='running'||task?.status==='pending'},detail?.workspace,application);
      const actions=make('nav','',surface);actions.setAttribute('aria-label','当前岗位操作');for(const [index,[name,url]]of [['岗位判断',contextUrl('/workspace',job.id)],['补充信息',contextUrl('/workspace',job.id)+'#profile-reasons'],['编辑简历',contextUrl('/preparation',job.id)],['投递记录',contextUrl('/my-jobs',job.id)+'&panel=records']].entries()){const a=link(actions,name,url);make('small',progress[[0,1,3,4][index]]?.[1]??'',a);}
      if(application?.next_action)make('p','下一步：'+application.next_action,surface);
    }
  }
}
/** @param {string} code */
async function submitAccess(code) {
  const response = await fetch('/api/beta-access', {
    method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({access_code:code}),
  });
  if (!response.ok) throw new Error('访问码无效，请重试。');
  location.reload();
}
/** @param {ShellIssue} error */
function showIssue(error) {
  if (!content) return;
  clearIssue();
  releaseIssue = mountShellIssue(content,error,submitAccess,()=>location.reload());
}
// Only the first configuration read of this document is shared with its
// status chip. Further focus, settings and account changes always read afresh.
const modelsUrl='/api/profile/ai-models';
let openingModels=path==='/api-config'?{
  owner:localStorage.getItem('career-profile-local-key'),result:modelRequest(modelsUrl)
}:null;
openingModels?.result.catch(()=>{}); // the configuration view handles errors after import
let refreshQueue=Promise.resolve();
function refresh() { refreshQueue=refreshQueue.then(load).finally(()=>settlePageRead(['/','/organizer','/my-jobs','/api-config','/settings'])).catch(showIssue); }
document.addEventListener('workspace-view-updated',refresh);
refresh();

installAIStatusChip(undefined,openingModels);
