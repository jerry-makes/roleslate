// @ts-check
/** @import {Direction,Entry,Notebook,DirectionDraft,NotebookRequests,ElementFor} from '../../ui/src/direction-records' */
import {directionViews} from './appearance-page.mjs';
import {searchTextParts} from './search-highlight.mjs';
import {reducedSurfaceMotion} from './surface-motion.mjs';
import {pageState} from './session-navigation.mjs';
import {overflowTitle} from './text-overflow-title.mjs';
import {updateTourInventory} from './product-tour-examples.mjs';
import {settlePageRead,beginRegionRead} from './read-state.mjs';
import {showResultToast,mountExperienceNudge} from './ui-surfaces.mjs';
import {requestJson} from './request-json.mjs';
import {waitForTask} from './task-client.mjs';
import {confirmAction,chooseAction,protectNavigation,emptyState} from './ui-surfaces.mjs';
import {createDrawer,drawerFormAction} from './workbench-drawer.mjs';

/** @template {string} K @param {K} id */
const $=id=>/** @type {ElementFor<K>} */ (document.getElementById(id));
/** @template {keyof HTMLElementTagNameMap} K @param {K} tag @param {string} text @param {HTMLElement} parent @param {string} cls */
const node=(tag,text,parent,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;parent?.append(n);return n;};
const scopeFilters=document.createElement('nav');scopeFilters.className='roles-record-filters';scopeFilters.setAttribute('aria-label','方向记录范围');const allFilter=document.createElement('button');allFilter.id='roles-all-filter';allFilter.type='button';scopeFilters.append(allFilter,/** @type {HTMLButtonElement} */ (document.getElementById('roles-saved-filter')));/** @type {HTMLElement} */ (document.querySelector('.roles-index-heading')).after(scopeFilters);
$('roles-status').classList.add('action-feedback-live');
const root=$('roles-app'),index=$('roles-index-list'),documentView=$('roles-document'),status=$('roles-status'),search=$('roles-search');
let key=localStorage.getItem('career-profile-local-key');if(!key){key=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');localStorage.setItem('career-profile-local-key',key);}
/** @type {NotebookRequests} */
const api=/** @param {string} path @param {object} [data] */ (path,data)=>requestJson(path,{method:data===undefined?'GET':'POST',headers:{'x-profile-key':key,...(data===undefined?{}:{'content-type':'application/json'})},...(data===undefined?{}:{body:JSON.stringify(data)})});
void mountExperienceNudge(root.querySelector('.roles-scope-bar'),()=>api('/api/profile'),'可用已保存的技能或经历探索方向，资料越完整，建议越具体。','afterend');
/** @type {Notebook} */
let state={latest:null,saved:[]};
/** @type {string|null} */
let selectedId=null;
let busy=false;
/** @type {Direction|null} */
let jobDirection=null;
let searchTerm='',savedOnly=false,loaded=false;
const prior=pageState('directions',()=>({selectedId,searchTerm,savedOnly}));
selectedId=prior.selectedId??null;searchTerm=prior.searchTerm??'';savedOnly=prior.savedOnly===true;search.value=searchTerm;
const focusChoices=directionViews.mountFocusChoices($('roles-focus-choices'));
const draft=()=>({direction:$('roles-requested').value,context:$('roles-context').value,focus:focusChoices.value});
/** @param {DirectionDraft} value */
const signature=value=>JSON.stringify(value);let conditionsBaseline=signature(draft()),beforeForm=draft();
/** @param {DirectionDraft} value */
function restoreDraft(value){$('roles-requested').value=value.direction;$('roles-context').value=value.context;focusChoices.select(value.focus??'');}
const conditionsDrawer=createDrawer('探索条件',()=>{},null,{unsavedCopyId:"P119",centered:true,saveOnClose:false,preserveScroll:true,isDirty:()=>signature(draft())!==signature(beforeForm),onDiscard:()=>restoreDraft(beforeForm),canClose:()=>!busy});
const jdDrawer=createDrawer('拿具体岗位来验证',()=>{},null,{unsavedCopyId:"P121",centered:true,saveOnClose:false,preserveScroll:true,canClose:()=>!busy});jdDrawer.dialog.id='roles-jd-dialog';
conditionsDrawer.dialog.id='roles-conditions-dialog';for(const d of [conditionsDrawer,jdDrawer])d.dialog.classList.add('opportunity-design-dialog','roles-c-dialog');
protectNavigation(()=>signature(draft())!==conditionsBaseline);
/** @param {HTMLElement} parent @param {string} text @param {()=>void} work */
const button=(parent,text,work,cls='')=>{const b=node('button',text,parent,cls);b.type='button';b.onclick=work;return b;};
/** @type {(()=>void)|undefined} */
let releaseIndex;
/** @type {(()=>void)|null} */
let releaseDirection;
function clearDirection(){
 releaseDirection?.();releaseDirection=null;documentView.replaceChildren();
}
/** @param {boolean} value */
function setBusy(value){
 busy=value;root.setAttribute('aria-busy',String(value));
 for(const b of /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll('.roles-c-page button,.roles-c-dialog button'))){
  if(b.closest('#roles-index-list,.roles-record-filters')||b.matches('#roles-search-clear'))continue;
  if(value){
   if(b.dataset.roleWasDisabled===undefined)b.dataset.roleWasDisabled=String(b.disabled);
   b.disabled=true;
  }else if(b.dataset.roleWasDisabled!==undefined){b.disabled=b.dataset.roleWasDisabled==='true';delete b.dataset.roleWasDisabled;}
 }
}
/** @type {Record<string,string>} */
const errors={profile_evidence_needs_review:'请先在「我的经历」核实冲突记录，再探索方向。',no_active_evidence:'请先在我的经历中保存一条真实事实或技能。',exploration_unavailable:'探索未完成，上次结果与已保存方向仍保留。',task_timeout:'探索等待超时，原有方向已保留，可重试。',task_interrupted:'上次探索被中断，原有方向已保留。',beta_access_required:'测试访问已失效，请重新进入。',beta_rate_limit:'已达到本时间窗口的调用上限。',role_direction_unavailable:'这条方向需要重新查看，请重新探索。',profile_revision_conflict:'经历已变化，请使用最新事实重新探索。',task_in_progress:'已有方向探索正在进行，请完成后再试。'};
/** @param {()=>Promise<void>} work @param {HTMLElement} [local] */
async function action(work,label='正在保存…',local,showSuccess=true){if(busy)return false;setBusy(true);status.textContent=label;if(local)local.textContent=label;let success=false;try{await work();success=true;if(showSuccess)showResultToast('操作已完成');status.textContent='';if(local)local.textContent='';}catch(e){const text=errors[/** @type {Error} */ (e).message]??(/\p{Script=Han}/u.test(/** @type {Error} */ (e).message)?/** @type {Error} */ (e).message:'操作未完成，原有记录和输入已保留，请重试。');status.textContent='';if(local)local.textContent='';showResultToast(text,{error:true,persistent:true});}finally{setBusy(false);if(success)render();}return success;}
/** @param {string} [name] @param {string} [context] */
function openConditions(name,context){if(busy)return;if(name!==undefined)$('roles-requested').value=name;if(context!==undefined)$('roles-context').value=context;beforeForm=draft();conditionsDrawer.open($('roles-form'),'探索条件');$('roles-requested').focus({preventScroll:true});}
/** @param {Direction} direction */
async function saveDirection(direction){const saved=directionViews.savedFor(state,direction);if(saved&&(!saved.stale||(direction.stale&&!directionViews.retainedFor(state,direction.id))))return;if(saved?.stale&&!await confirmAction('用本次探索更新已保存方向？原有备注会保留。',{copyId:"P073",title:'更新已保存方向？',confirmLabel:'确认更新',danger:false,parent:document.body}))return;await action(async()=>{state=(await api('/api/profile/roles/edit',{operation:saved?.stale?'replace_saved':'save',data:{direction_id:direction.id}})).roles;},undefined,undefined,false);}
/** @param {Direction} saved */
async function revokeDirection(saved){
 if(!await confirmAction('',{title:'取消保存方向「'+saved.name+'」？',confirmLabel:'取消保存',parent:document.body}))return;
 await action(async()=>{state=(await api('/api/profile/roles/edit',{operation:'delete',data:{direction_id:saved.id}})).roles;},'',undefined,false);
}
/** @param {Entry} record */
async function removeDirection(record) {
 const direction=record.direction;
 const {scope,message}=directionViews.removal(state,record,savedOnly);
 if(busy||!await chooseAction({title:'删除方向「'+direction.name+'」？',message,actions:[{label:'取消',value:false},{label:'删除方向',value:true,danger:true}]}))return;
 await action(async()=>{state=(await api('/api/profile/roles/edit',{operation:'remove_direction',data:{direction_id:direction.id,scope}})).roles;},'',undefined,false);
}
/** @type {Animation[]} */
let directionAnimations = [];
/** @param {Entry} record @param {HTMLButtonElement} row */
function selectDirection(record, row) {
 const id = record.direction.id;
 if (selectedId === id) return;
 const previous = index.querySelector('[aria-pressed="true"]');
 previous?.setAttribute('aria-pressed','false');
 row.setAttribute('aria-pressed','true');
 selectedId = id;
 const scroll = document.getElementById('main-scroll');
 const top = scroll?.scrollTop;
 clearDirection();
 renderDirection(record);
 if (scroll) scroll.scrollTop = /** @type {number} */ (top);
 if (!reducedSurfaceMotion()) {
   for (const section of documentView.children) {
     if (section.classList.contains('roles-result-actions')) continue;
     directionAnimations.push(section.animate([{opacity:.35,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{duration:165,easing:'ease-out'}));
   }
 }
}
/** @param {Entry} record */
function renderDirection(record) {
 for (const animation of directionAnimations) animation.cancel();
 directionAnimations = [];
 const d=record.direction;
 documentView.dataset.noteObject=d.id;
 releaseDirection=directionViews.mountDetail(documentView,{
  entry:record,overflow:overflowTitle,
  corrections:d.factChanges,
  openJD:()=>openJD(d),save:()=>saveDirection(d),revoke:()=>revokeDirection(/** @type {Direction} */ (record.saved)),
  explore:()=>openConditions(d.name,d.context),remove:()=>removeDirection(record)
 });
 if(busy)setBusy(true);
}
function render(){
 const scroll=document.getElementById('main-scroll'),top=scroll?.scrollTop??0,previousIndex=index.scrollTop;
 const {all,rows,selectedId:nextId}=directionViews.notebookView(state,savedOnly,searchTerm,selectedId);
 selectedId=nextId;
 updateTourInventory('roles',all.length,loaded&&!savedOnly&&!searchTerm.trim());
 releaseIndex?.();
 root.dataset.view=rows.length?'records':all.length||state.saved.length?'filtered':'empty';
 scopeFilters.hidden=!all.length&&!state.saved.length;
 $('roles-count').textContent=rows.length+' 条';
 $('roles-index-scope').textContent='探索笔记';
 allFilter.textContent='全部记录 '+all.length;
 allFilter.setAttribute('aria-pressed',String(!savedOnly));
 $('roles-saved-filter').textContent='已保存记录 '+state.saved.length;
 $('roles-saved-filter').setAttribute('aria-pressed',String(savedOnly));
 releaseIndex=directionViews.mountIndex(index,{
   rows,selectedId,busy:false,summary:directionViews.directionSummary,select:selectDirection,overflow:overflowTitle,
   titleParts:text=>searchTextParts(text,searchTerm,{trim:false}),
   empty:all.length?(savedOnly?'还没有保存记录':'未找到匹配记录'):'还没有探索记录'
 });
 clearDirection();
 if(!rows.length){documentView.classList.add('roles-empty-document');emptyState(documentView,{title:all.length?(savedOnly&&!searchTerm.trim()?'还没有保存方向':'没有匹配的方向'):'从想了解的工作开始',icon:'compass',primary:all.length?{label:searchTerm.trim()?'清空搜索':'清空筛选',onClick:()=>{if(searchTerm.trim()){searchTerm='';search.value='';}else savedOnly=false;render();search.focus({preventScroll:true});}}:{label:'开始探索方向',onClick:()=>openConditions()}});}else{documentView.classList.remove('roles-empty-document');renderDirection(/** @type {Entry} */ (rows.find(r=>r.direction.id===selectedId)));}if(busy)setBusy(true);index.scrollTop=previousIndex;if(scroll)scroll.scrollTop=top;}
/** @param {Direction} direction */
function openJD(direction){if(busy)return;const show=async()=>{if(jobDirection?.id!==direction.id&&$('roles-job-jd').value&&!await confirmAction('切换方向并放弃上次未创建的岗位文字？',{copyId:"P075",title:'切换验证方向？',parent:document.body}))return;if(jobDirection?.id!==direction.id)$('roles-job-jd').value='';jobDirection=direction;$('roles-job').dataset.noteObject=direction.id;jdDrawer.open($('roles-job'),'验证方向：'+direction.name);$('roles-job-jd').focus();};void show();}
drawerFormAction(jdDrawer,$('roles-job-form'),/** @type {HTMLButtonElement} */ ($('roles-job-form').querySelector('button[type=submit]')));/** @type {HTMLElement} */ ($('roles-job-form').querySelector('.roles-document-actions')).hidden=true;
/** @type {HTMLButtonElement} */ (conditionsDrawer.footer.querySelector('button')).textContent='取消';
$('roles-job-form').onsubmit=async e=>{e.preventDefault();if(!jobDirection)return;await action(async()=>{const {workspace}=await api('/api/profile/workspaces',{jdText:$('roles-job-jd').value,title:/** @type {Direction} */ (jobDirection).name,role_direction_id:/** @type {Direction} */ (jobDirection).id});localStorage.setItem('career-workspace-id',workspace.id);jdDrawer.markFormSaved($('roles-job-form'));location.assign('/workspace?job='+encodeURIComponent(workspace.id));},'正在创建岗位…',$('roles-job-status'));};
$('roles-job-close').onclick=()=>jdDrawer.requestClose();
button(conditionsDrawer.footer,'开始探索',()=>$('roles-form').requestSubmit(),'primary');
const localStatus=node('p','',$('roles-form'),'roles-local-status');localStatus.role='status';
$('roles-form').onsubmit=async e=>{
 e.preventDefault();if(busy)return;
 const input={requested_direction:$('roles-requested').value,context:[$('roles-context').value,focusChoices.value?'本次侧重：'+focusChoices.value:''].filter(Boolean).join('\n')};
 $('roles-input-error')?.remove();
 const fields=[$('roles-requested'),$('roles-context')];
 for(const field of fields)field.readOnly=true;
 try{
  const success=await action(async()=>{
   const {task}=await api('/api/profile/tasks',{action:'/api/profile/roles/explore',input});
   conditionsBaseline=signature(draft());
   await waitForTask(task,api,text=>{status.textContent=localStatus.textContent=text;});
   state=(await api('/api/profile/roles')).roles;
  },'正在提交…',localStatus);
  if(success){beforeForm=draft();conditionsDrawer.close();}
 }finally{for(const field of fields)field.readOnly=false;}
};
allFilter.onclick=()=>{savedOnly=false;render();};search.oninput=()=>{searchTerm=search.value;render();};$('roles-saved-filter').onclick=()=>{savedOnly=true;render();};$('roles-new-exploration').onclick=()=>openConditions();
async function load(){updateTourInventory('roles',undefined);const done=beginRegionRead(root,{label:'正在读取方向',retain:loaded||root.dataset.loadError==='true'});try{const next=await api('/api/profile/roles');state=next.roles;loaded=true;root.hidden=false;$('roles-retry').hidden=true;root.removeAttribute('data-load-error');render();settlePageRead(['/roles']);}finally{done();}}
async function start(){status.classList.add('visually-hidden');status.textContent='正在读取方向…';$('roles-beta').hidden=true;try{await load();status.textContent='';status.classList.remove('visually-hidden');const {task}=await api('/api/profile/tasks?scope=exploration');if(task?.task_type==='/api/profile/roles/explore'&&['pending','running'].includes(task.status)){restoreDraft({direction:task.input.requested_direction??'',context:task.input.context??'',focus:''});conditionsBaseline=signature(draft());await action(async()=>{await waitForTask(task,api,text=>status.textContent=text);await load();},'正在探索方向…');}else if(task?.task_type==='/api/profile/roles/explore'&&['failed','interrupted'].includes(task.status)){restoreDraft({direction:task.input.requested_direction??'',context:task.input.context??'',focus:''});conditionsBaseline=signature(draft());status.textContent='上次探索未完成，原有方向与条件已保留。';}}catch(e){status.classList.remove('visually-hidden');status.textContent='暂时无法读取方向，已有内容未被改写。';$('roles-retry').hidden=false;if(!loaded){root.hidden=false;root.dataset.loadError='true';documentView.replaceChildren();emptyState(documentView,{title:'方向暂时无法读取',description:'原有资料不会删除',primary:{label:'重新读取',onClick:()=>void start()}});}}}
$('roles-retry').onclick=()=>void start();$('roles-beta-form').onsubmit=async e=>{e.preventDefault();await action(async()=>{await requestJson('/api/beta-access',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({access_code:$('roles-code').value})});$('roles-code').value='';await start();},'正在进入…');};
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!busy&&loaded&&!document.querySelector('.roles-c-dialog[open]'))void load().catch(()=>{status.textContent='暂时无法读取方向，原有内容保留。';$('roles-retry').hidden=false;});});
requestJson('/api/beta-status').then(()=>start()).catch(()=>$('roles-beta').hidden=false).finally(()=>settlePageRead(['/roles']));
