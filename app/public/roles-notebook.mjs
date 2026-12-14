import {factChangePanel} from './fact-correction-view.mjs';
import {highlightSearch} from './search-highlight.mjs';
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

const $=id=>document.getElementById(id),node=(tag,text,parent,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;parent?.append(n);return n;};
const scopeFilters=document.createElement('nav');scopeFilters.className='roles-record-filters';scopeFilters.setAttribute('aria-label','方向记录范围');const allFilter=document.createElement('button');allFilter.id='roles-all-filter';allFilter.type='button';scopeFilters.append(allFilter,document.getElementById('roles-saved-filter'));document.querySelector('.roles-index-heading').after(scopeFilters);
$('roles-status').classList.add('action-feedback-live');
const root=$('roles-app'),index=$('roles-index-list'),documentView=$('roles-document'),status=$('roles-status'),search=$('roles-search');
let key=localStorage.getItem('career-profile-local-key');if(!key){key=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');localStorage.setItem('career-profile-local-key',key);}
const api=(path,data)=>requestJson(path,{method:data===undefined?'GET':'POST',headers:{'x-profile-key':key,...(data===undefined?{}:{'content-type':'application/json'})},...(data===undefined?{}:{body:JSON.stringify(data)})});
void mountExperienceNudge(root.querySelector('.roles-scope-bar'),()=>api('/api/profile'),'请在「我的经历」中添加项目、实习或工作经历，作为职业方向分析的依据。','afterend');
let state={latest:null,saved:[]},selectedId=null,busy=false,jobDirection=null,searchTerm='',savedOnly=false,loaded=false;
const prior=pageState('directions',()=>({selectedId,searchTerm,savedOnly}));
selectedId=prior.selectedId??null;searchTerm=prior.searchTerm??'';savedOnly=prior.savedOnly===true;search.value=searchTerm;
let explorationFocus='';const focusControls=[];
const draft=()=>({direction:$('roles-requested').value,context:$('roles-context').value,focus:explorationFocus}),signature=value=>JSON.stringify(value);let conditionsBaseline=signature(draft()),beforeForm=draft();
function restoreDraft(value){$('roles-requested').value=value.direction;$('roles-context').value=value.context;explorationFocus=value.focus??'';paintFocus();}
const conditionsDrawer=createDrawer('探索条件',()=>{},null,{unsavedCopyId:"P119",centered:true,saveOnClose:false,preserveScroll:true,isDirty:()=>signature(draft())!==signature(beforeForm),onDiscard:()=>restoreDraft(beforeForm),canClose:()=>!busy});
const jdDrawer=createDrawer('拿具体岗位来验证',()=>{},null,{unsavedCopyId:"P121",centered:true,saveOnClose:false,preserveScroll:true,canClose:()=>!busy});jdDrawer.dialog.id='roles-jd-dialog';
const rangeDrawer=createDrawer('探索发送范围',()=>{},null,{centered:true,saveOnClose:false,preserveScroll:true,canClose:()=>!busy});rangeDrawer.dialog.id='roles-range-dialog';rangeDrawer.dialog.classList.add('confirmation-surface');
conditionsDrawer.dialog.id='roles-conditions-dialog';for(const d of [conditionsDrawer,jdDrawer,rangeDrawer])d.dialog.classList.add('opportunity-design-dialog','roles-c-dialog');
protectNavigation(()=>signature(draft())!==conditionsBaseline);
const button=(parent,text,work,cls='')=>{const b=node('button',text,parent,cls);b.type='button';b.onclick=work;return b;};
function list(parent,title,values){if(!values?.length)return;const section=node('section',null,parent,'roles-document-section');node('h3',title,section);if(title==='下一步'&&values.length===1){node('p',values[0],section,'roles-next-step');return section;}const ul=node('ul',null,section,'roles-text-list');for(const value of values)node('li',value,ul);return section;}
function fullTitle(parent,text){const group=node('div',null,parent,'opportunity-full-title'),title=node('h2',text,group,'opportunity-clamp');overflowTitle(title);if(text.length>80){const toggle=button(group,'展开完整名称',()=>{const open=toggle.getAttribute('aria-expanded')!=='true';title.classList.toggle('opportunity-clamp',!open);toggle.setAttribute('aria-expanded',String(open));toggle.textContent=open?'收起名称':'展开完整名称';},'compact');toggle.setAttribute('aria-expanded','false');}return group;}
const supporting=direction=>(direction.dependencies?.evidence??[]).filter(e=>(direction.supporting_evidence_ids??[]).includes(e.id));
const skills=direction=>(direction.dependencies?.skills??[]).filter(s=>(direction.skill_ids??[]).includes(s.id));
const savedFor=direction=>state.saved.find(r=>r.id===direction.id||r.source_direction_id===direction.id)
 ?? state.saved.find(r=>r.name.trim().toLowerCase()===direction.name.trim().toLowerCase());
const retainedFor = id => state.unbookmarked?.find(item=>item.id===id||item.displayed_result_id===id);
function records(){
 const rows=new Map();
 for(const direction of state.latest?.directions??[]){
   rows.set(direction.id,{direction,saved:savedFor(direction),retained:retainedFor(direction.id)});
 }
 const excluded=new Set(state.excludedFromAll??[]);
 const represented=new Set([...rows.values()].map(row=>row.saved?.id));
 for(const saved of state.saved)if(!excluded.has(saved.id)&&!represented.has(saved.id))rows.set(saved.id,{direction:saved,saved});
 for(const retained of state.unbookmarked??[])if(!excluded.has(retained.id)&&!rows.has(retained.id)&&!rows.has(retained.displayed_result_id))rows.set(retained.id,{direction:retained,retained});
 return [...rows.values()];
}
function setBusy(value){busy=value;root.setAttribute('aria-busy',String(value));for(const b of document.querySelectorAll('.roles-c-page button,.roles-c-dialog button')){if(value){b.dataset.roleWasDisabled=String(b.disabled);b.disabled=true;}else if(b.dataset.roleWasDisabled!==undefined){b.disabled=b.dataset.roleWasDisabled==='true';delete b.dataset.roleWasDisabled;}}}
const errors={profile_evidence_needs_review:'请先在「我的经历」核实冲突记录，再探索方向。',no_active_evidence:'请先在我的经历中保存一条真实事实或技能。',exploration_unavailable:'探索未完成，上次结果与已保存方向仍保留。',task_timeout:'探索等待超时，原有方向已保留，可重试。',task_interrupted:'上次探索被中断，原有方向已保留。',beta_access_required:'测试访问已失效，请重新进入。',beta_rate_limit:'已达到本时间窗口的调用上限。',role_direction_unavailable:'这条方向需要重新查看，请重新探索。',profile_revision_conflict:'经历已变化，请使用最新事实重新探索。',task_in_progress:'已有操作正在处理，请等待完成。'};
async function action(work,label='正在保存…',local,showSuccess=true){if(busy)return false;setBusy(true);status.textContent=label;if(local)local.textContent=label;let success=false;try{await work();success=true;if(showSuccess)showResultToast('操作已完成');status.textContent='';if(local)local.textContent='';}catch(e){const text=errors[e.message]??(/\p{Script=Han}/u.test(e.message)?e.message:'操作未完成，原有记录和输入已保留，请重试。');status.textContent='';if(local)local.textContent='';showResultToast(text,{error:true,persistent:true});}finally{setBusy(false);if(success)render();}return success;}
function openConditions(name,context){if(busy)return;if(name!==undefined)$('roles-requested').value=name;if(context!==undefined)$('roles-context').value=context;beforeForm=draft();conditionsDrawer.open($('roles-form'),'探索条件');$('roles-requested').focus({preventScroll:true});}
function paintFocus(){for(const [b,value]of focusControls)b.setAttribute('aria-pressed',String(explorationFocus===value));}
for(const focus of ['了解日常工作','梳理经历依据','明确验证行动']){const b=button($('roles-focus-choices'),focus,()=>{explorationFocus=explorationFocus===focus?'':focus;paintFocus();},'compact');b.setAttribute('aria-pressed','false');focusControls.push([b,focus]);}
async function saveDirection(direction){const saved=savedFor(direction);if(saved&&(!saved.stale||(direction.stale&&!retainedFor(direction.id))))return;if(saved?.stale&&!await confirmAction('用本次探索更新已保存方向？原有备注会保留。',{copyId:"P073",title:'更新已保存方向？',confirmLabel:'确认更新',danger:false,parent:document.body}))return;await action(async()=>{state=(await api('/api/profile/roles/edit',{operation:saved?.stale?'replace_saved':'save',data:{direction_id:direction.id}})).roles;},undefined,undefined,false);}
function markSavedAction(parent,record){
 const {direction,saved}=record;
 if(saved){
   button(parent,'取消保存',async()=>{
     if(!await confirmAction('',{title:'取消保存方向「'+saved.name+'」？',confirmLabel:'取消保存',parent:document.body}))return;
     await action(async()=>{state=(await api('/api/profile/roles/edit',{operation:'delete',data:{direction_id:saved.id}})).roles;},'',undefined,false);
   },'secondary');
   if(saved.stale&&!direction.stale)button(parent,'更新已保存方向',()=>saveDirection(direction));
 }else{
   button(parent,'保存方向',()=>saveDirection(direction),'secondary');
 }
}
function findJobs(parent,direction){const a=node('a','找相关岗位',parent,'ui-action-link ui-primary primary');a.href='/opportunities?'+new URLSearchParams({q:direction.name,from:'direction'});return a;}
function addReexploreAction(actions,direction){if(direction.stale)button(actions,'重新探索',()=>openConditions(direction.name,direction.context),'compact');}

function renderEvidence(parent, direction) {
 const facts=direction.dependencies?.evidence??[], supported=new Set(direction.supporting_evidence_ids??[]);
 const gaps=direction.explicit_gaps??[], printed=new Set();
 const group=(root,title)=>{const s=node('section',null,root,'roles-document-section');node('h3',title,s);return s;};
 const quote=(section,fact,text)=>{
   const row=node('div',null,section,'roles-source-row');
   if(fact?.experience_title)node('h4',fact.experience_title,row);
   node('blockquote',text,row);
   if(fact?.raw_text===text)printed.add(fact.id);
 };
 list(parent,'这个方向做什么',direction.typical_work);
 list(parent,'为什么值得了解',(direction.why_explore??[]).map(why=>why.basis==='interest'?'你主动想了解：'+why.text:why.text));
 const columns=node('div',null,parent,'roles-evidence-columns');
 const known=facts.filter(fact=>supported.has(fact.id)),skillNames=[...new Set((direction.dependencies?.skills??[]).map(item=>item.name))];
 if(known.length||skillNames.length){
   const basis=group(columns,'已有基础');
   for(const fact of known)quote(basis,fact,fact.raw_text);
   if(skillNames.length){node('h4','技能声明',basis);const ul=node('ul',null,basis,'roles-text-list');for(const name of skillNames)node('li',name,ul);}
 }
 list(columns,'还需要验证',direction.unknown_or_to_validate);
 if(gaps.length){
   const section=group(parent,'明确提到的缺口');
   for(const gap of gaps){
     if(gap.description&&gap.description!==gap.source_quote)node('p',gap.description,section);
     const fact=facts.find(item=>item.id===gap.evidence_id);
     if(gap.source_quote&&!(printed.has(fact?.id)&&fact.raw_text===gap.source_quote))quote(section,fact,gap.source_quote);
   }
 }
 const remaining=facts.filter(item=>!printed.has(item.id));
 if(remaining.length){const section=group(parent,'原始经历依据');for(const fact of remaining)quote(section,fact,fact.raw_text);}
 list(parent,'下一步',direction.next_steps);
 if(direction.context)list(parent,'当时的探索背景',[direction.context]);
}
async function removeDirection(record) {
 const direction=record.direction,scope=savedOnly?'saved':'all';
 const alsoInAll=savedOnly&&records().some(row=>row.direction.id===direction.id||row.direction.id===direction.source_direction_id);
 const message=savedOnly?(alsoInAll?'将从已保存记录和全部记录中同时删除。':'仅删除已保存记录中的这份方向。'):(record.saved?'仅从全部记录中删除，已保存的方向会保留。':'仅从全部记录中删除。');
 if(busy||!await chooseAction({title:'删除方向「'+direction.name+'」？',message,actions:[{label:'取消',value:false},{label:'删除方向',value:true,danger:true}]}))return;
 await action(async()=>{state=(await api('/api/profile/roles/edit',{operation:'remove_direction',data:{direction_id:direction.id,scope}})).roles;},'',undefined,false);
}
let directionAnimations = [];
function selectDirection(record, row) {
 const id = record.direction.id;
 if (selectedId === id || busy) return;
 const previous = index.querySelector('[aria-pressed="true"]');
 previous?.setAttribute('aria-pressed','false');
 row.setAttribute('aria-pressed','true');
 selectedId = id;
 const scroll = document.getElementById('main-scroll');
 const top = scroll?.scrollTop;
 documentView.replaceChildren();
 renderDirection(record);
 if (scroll) scroll.scrollTop = top;
 if (!reducedSurfaceMotion()) {
   for (const section of documentView.children) {
     if (section.classList.contains('roles-result-actions')) continue;
     directionAnimations.push(section.animate([{opacity:.35,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{duration:165,easing:'ease-out'}));
   }
 }
}
function renderDirection(record) {
 for (const animation of directionAnimations) animation.cancel();
 directionAnimations = [];
 const d=record.direction;
 documentView.dataset.noteObject=d.id;
 const identity=node('header',null,documentView,'roles-document-identity');fullTitle(identity,d.name);
 const actions=node('div',null,documentView,'roles-result-actions');
 findJobs(actions,d);button(actions,'拿岗位验证',()=>openJD(d),'secondary');
 markSavedAction(actions,record);addReexploreAction(actions,d);
 button(actions,'删除方向',()=>removeDirection(record),'danger roles-remove-action');
 let report=documentView;
 if(d.factChanges){
   factChangePanel(documentView,d.factChanges)?.classList.add('roles-document-section');
   report=node('details',null,documentView,'roles-document-section');
   node('summary','查看当时的方向报告',report);
 }
 node('p',d.overview,report,'roles-document-lead');
 renderEvidence(report,d);
 const notes=record.saved?.notes??record.retained?.notes??d.notes;
 if(notes){const section=node('section',null,documentView,'roles-document-section');node('h3','探索备注',section);node('p',notes,section,'roles-note-summary');}
}
function directionSummary(d){
 if(d.factChanges)return d.factChanges.corrected[0]?.current.text??'有经历待核实';
 return d.stale?'资料已更新':supporting(d)[0]?.raw_text??skills(d)[0]?.name??'查看方向依据';
}
function render(){const scroll=document.getElementById('main-scroll'),top=scroll?.scrollTop??0,previousIndex=index.scrollTop,all=records(),scope=savedOnly?state.saved.map(saved=>({direction:saved,saved})):all,rows=scope.filter(r=>[r.direction.name,r.direction.factChanges?directionSummary(r.direction):r.direction.overview].join(' ').toLowerCase().includes(searchTerm.toLowerCase()));if(!rows.some(r=>r.direction.id===selectedId))selectedId=rows[0]?.direction.id??null;updateTourInventory('roles',all.length,loaded&&!savedOnly&&!searchTerm.trim());index.replaceChildren();root.dataset.view=rows.length?'records':all.length||state.saved.length?'filtered':'empty';scopeFilters.hidden=!all.length&&!state.saved.length;$('roles-count').textContent=rows.length+' 条';$('roles-index-scope').textContent='探索笔记';allFilter.textContent='全部记录 '+all.length;allFilter.setAttribute('aria-pressed',String(!savedOnly));$('roles-saved-filter').textContent='已保存记录 '+state.saved.length;$('roles-saved-filter').setAttribute('aria-pressed',String(savedOnly));for(const record of rows){const d=record.direction,b=button(index,'',()=>selectDirection(record,b),'roles-direction-item');b.dataset.directionId=d.id;b.setAttribute('aria-pressed',String(d.id===selectedId));const heading=node('span',null,b,'roles-index-title');overflowTitle(b,highlightSearch(node('strong',null,heading),d.name,searchTerm,{trim:false}));if(record.saved)node('span','已保存',heading,'roles-saved-badge');const summary=directionSummary(d);highlightSearch(node('small',null,b,'opportunity-clamp'),record.saved?summary:'本次探索：'+summary,searchTerm,{trim:false});b.disabled=busy;}if(!rows.length){const blank=node('section',null,index,'roles-index-empty');const mark=node('span','',blank,'roles-index-empty-mark');mark.setAttribute('aria-hidden','true');mark.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M5 3h14v18H5zM8 8h8M8 12h8M8 16h5"/></svg>';node('strong',all.length?(savedOnly?'还没有保存记录':'未找到匹配记录'):'还没有探索记录',blank);}documentView.replaceChildren();if(!rows.length){documentView.classList.add('roles-empty-document');emptyState(documentView,{title:all.length?(savedOnly&&!searchTerm.trim()?'还没有保存方向':'没有匹配的方向'):'从想了解的工作开始',icon:'compass',primary:all.length?{label:searchTerm.trim()?'清空搜索':'清空筛选',onClick:()=>{if(searchTerm.trim()){searchTerm='';search.value='';}else savedOnly=false;render();search.focus({preventScroll:true});}}:{label:'开始探索方向',onClick:()=>openConditions()}});}else{documentView.classList.remove('roles-empty-document');renderDirection(rows.find(r=>r.direction.id===selectedId));}if(busy)for(const b of root.querySelectorAll('button'))b.disabled=true;index.scrollTop=previousIndex;if(scroll)scroll.scrollTop=top;}
function openJD(direction){if(busy)return;const show=async()=>{if(jobDirection?.id!==direction.id&&$('roles-job-jd').value&&!await confirmAction('切换方向并放弃上次未创建的岗位文字？',{copyId:"P075",title:'切换验证方向？',parent:document.body}))return;if(jobDirection?.id!==direction.id)$('roles-job-jd').value='';jobDirection=direction;$('roles-job').dataset.noteObject=direction.id;jdDrawer.open($('roles-job'),'验证方向：'+direction.name);$('roles-job-jd').focus();};void show();}
drawerFormAction(jdDrawer,$('roles-job-form'),$('roles-job-form').querySelector('button[type=submit]'));$('roles-job-form').querySelector('.roles-document-actions').hidden=true;
for(const d of [conditionsDrawer,rangeDrawer])d.footer.querySelector('button').textContent='取消';
$('roles-job-form').onsubmit=async e=>{e.preventDefault();if(!jobDirection)return;await action(async()=>{const {workspace}=await api('/api/profile/workspaces',{jdText:$('roles-job-jd').value,title:jobDirection.name,role_direction_id:jobDirection.id});localStorage.setItem('career-workspace-id',workspace.id);jdDrawer.markFormSaved($('roles-job-form'));location.assign('/workspace?job='+encodeURIComponent(workspace.id));},'正在创建岗位…',$('roles-job-status'));};
$('roles-job-close').onclick=()=>jdDrawer.requestClose();
const primary=button(conditionsDrawer.footer,'核对探索范围',()=>$('roles-form').requestSubmit(),'primary');
$('roles-form').onsubmit=e=>{e.preventDefault();if(busy)return;const input={requested_direction:$('roles-requested').value,context:[$('roles-context').value,explorationFocus?'本次侧重：'+explorationFocus:''].filter(Boolean).join('\n')};const oldError=$('roles-input-error');oldError?.remove();const panel=node('section',null,$('roles-range-home'));panel.hidden=true;node('h3',input.requested_direction||'探索可能的方向',panel);if(input.context)node('p',input.context,panel,'roles-range-background');node('p','将向当前 AI 服务发送已保存的有效经历事实、技能声明和本次探索条件，可能产生费用。',panel);const local=node('p','',panel,'roles-local-status');local.role='status';rangeDrawer.open(panel,'探索发送范围');rangeDrawer.footer.querySelector('[data-explore-confirm]')?.remove();const confirm=button(rangeDrawer.footer,'确认开始探索',async()=>{const success=await action(async()=>{const {task}=await api('/api/profile/tasks',{action:'/api/profile/roles/explore',input});conditionsBaseline=signature(draft());await waitForTask(task,api,text=>{status.textContent=local.textContent=text;});state=(await api('/api/profile/roles')).roles;},'正在探索方向…',local);if(success){beforeForm=draft();rangeDrawer.close();conditionsDrawer.close();}},'primary');confirm.dataset.exploreConfirm='';};
allFilter.onclick=()=>{savedOnly=false;render();};search.oninput=()=>{searchTerm=search.value;render();};$('roles-saved-filter').onclick=()=>{savedOnly=true;render();};$('roles-new-exploration').onclick=()=>openConditions();
async function load(){updateTourInventory('roles',undefined);const done=beginRegionRead(root,{label:'正在读取方向',retain:loaded||root.dataset.loadError==='true'});try{const next=await api('/api/profile/roles');state=next.roles;loaded=true;root.hidden=false;$('roles-retry').hidden=true;root.removeAttribute('data-load-error');render();settlePageRead(['/roles']);}finally{done();}}
async function start(){status.classList.add('visually-hidden');status.textContent='正在读取方向…';$('roles-beta').hidden=true;try{await load();status.textContent='';status.classList.remove('visually-hidden');const {task}=await api('/api/profile/tasks');if(task?.task_type==='/api/profile/roles/explore'&&['pending','running'].includes(task.status)){restoreDraft({direction:task.input.requested_direction??'',context:task.input.context??'',focus:''});conditionsBaseline=signature(draft());await action(async()=>{await waitForTask(task,api,text=>status.textContent=text);await load();},'正在探索方向…');}else if(task?.task_type==='/api/profile/roles/explore'&&['failed','interrupted'].includes(task.status)){restoreDraft({direction:task.input.requested_direction??'',context:task.input.context??'',focus:''});conditionsBaseline=signature(draft());status.textContent='上次探索未完成，原有方向与条件已保留。';}}catch(e){status.classList.remove('visually-hidden');status.textContent='暂时无法读取方向，已有内容未被改写。';$('roles-retry').hidden=false;if(!loaded){root.hidden=false;root.dataset.loadError='true';documentView.replaceChildren();emptyState(documentView,{title:'方向暂时无法读取',description:'原有资料不会删除',primary:{label:'重新读取',onClick:()=>void start()}});}}}
$('roles-retry').onclick=()=>void start();$('roles-beta-form').onsubmit=async e=>{e.preventDefault();await action(async()=>{await requestJson('/api/beta-access',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({access_code:$('roles-code').value})});$('roles-code').value='';await start();},'正在进入…');};
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!busy&&loaded&&!document.querySelector('.roles-c-dialog[open]'))void load().catch(()=>{status.textContent='暂时无法读取方向，原有内容保留。';$('roles-retry').hidden=false;});});
requestJson('/api/beta-status').then(()=>start()).catch(()=>$('roles-beta').hidden=false).finally(()=>settlePageRead(['/roles']));
