// @ts-check
/**
 * @typedef {import('../../ui/automation-contract.ts').Workspace} Workspace
 * @typedef {import('../../ui/automation-contract.ts').HistoryPage} HistoryPage
 * @typedef {import('../../ui/automation-contract.ts').Session} Session
 * @typedef {import('../../ui/src/TaskRows.tsx').Task} Task
 * @typedef {import('../../ui/src/RunMetrics.tsx').HistoryItem} Run
 */
import {createMark,mountTaskList} from './appearance-page.mjs';
import {highlightSearch} from './search-highlight.mjs';
import {holdPanel,panelPlaceholder,revealPanelContent} from './panel-motion.mjs';
import {beginPanelRead} from './read-state.mjs';
import {pageState} from './session-navigation.mjs';
import {overflowTitle} from './text-overflow-title.mjs';
import {updateTourInventory} from './product-tour-examples.mjs';
import {taskNames,triggerSummary,effectiveZone} from './automation-schedule.mjs';

/** @type {Record<string,string>} */
const labels={completed:'已完成',failed:'运行失败',partial:'部分完成',running:'运行中',cancelled:'已停止',interrupted:'执行中断',missed:'已错过',deduplicated:'触发已合并',never:'尚未运行',account_removed:'邮箱已移除',waiting_authorization:'未执行'};
/** @type {Record<string,string>} */
const mailTypes={interview:'面试邀请',written_test:'笔试邀请',assessment:'测评邀请',offer:'Offer 通知',screening:'简历筛选',applied:'投递通知',rejection:'拒信',recruitment:'招聘提醒'};
/** @param {Task} task @param {Workspace['accounts']} [accounts] */
export function automationScope(task,accounts=[]){
 const c=task.conditions??{};
 /** @type {[string,string][]} */ const rows=[];
 if(c.cities?.length&&task.type==='search_public_jobs')rows.push(['工作城市',c.cities.join('、')]);
  if(task.type==='search_public_jobs')rows.push(['岗位关键词',c.query||'不限'],['发布时间',c.recentDays?'最近 '+c.recentDays+' 天':'不限'],['入库岗位上限',(c.searchLimit??10)+' 条']);
 if(task.type==='update_jobs')rows.push(['岗位来源','允许自动更新的来源'],['新增岗位上限',c.maxNewJobs?c.maxNewJobs+' 条':'沿用岗位池设置']);
 if(task.type==='summarize_jobs')rows.push(['岗位方向',c.directions?.join('、')||'不限'],['城市',c.cities?.join('、')||'不限'],['招聘类型',c.recruitmentType||'全部'],['首次汇总范围',`近 ${c.lookbackDays??7} 天新增的岗位`]);
 if(task.type==='summarize_jobs'&&c.salaryDisclosure)rows.push(['薪资说明',c.salaryDisclosure==='disclosed'?'薪资已说明':'薪资未说明']);
 if(task.type==='check_mail')rows.push(['通知类型',(c.mailTypes??[]).map(v=>mailTypes[v]??v).join('、')||'未选择通知类型'],['检查前同步',c.syncFirst?'同步选定邮箱':'不先同步']);
 if(c.reminderDays!==undefined)rows.push(['临近日程',`未来 ${c.reminderDays} 天`]);
 if(c.staleDays!==undefined)rows.push(['未跟进申请',`超过 ${c.staleDays} 天`]);
 if(task.type==='sync_mail'||c.syncFirst){const account=accounts.find(a=>a.id===task.accountId);rows.push(['同步邮箱',account?.email??'原邮箱已不可用'],['同步邮件上限',(c.mailLimit??200)+' 封']);}
 if(!rows.length)rows.push(['读取范围',task.type==='update_jobs'?'已启用的岗位来源':'本机求职记录']);
 return rows;
}
/** @param {number|undefined} value @param {string} unit */
export const automationCount=(value,unit)=>Number.isSafeInteger(value)&&/** @type {number} */(value)>=0?value+' '+unit:'—';
/** @param {Run|undefined} run */
export function automationResultSummary(run){
 if(!run)return '尚未运行';if(run.status==='waiting_authorization')return '当时的 AI 配置不可用';if(run.error)return run.error;const v=run.result;if(!v)return labels[String(run.status)]??run.status??'等待结果';
 if(run.type==='update_jobs'&&v.status==='disabled')return '没有可用来源，本次未获取岗位';
 if(run.type==='update_jobs')return `新增 ${automationCount(v.added,'个岗位')}、更新 ${automationCount(v.updated,'个岗位')}`+(v.unexecutedSources?.length?`、${v.unexecutedSources.length} 个来源未执行`:'');
 if(run.type==='search_public_jobs'&&v.jobs)return '匹配 '+v.jobs.length+' / '+v.searchLimit+' 个岗位，新增 '+v.added+' 个';
  if(run.type==='search_public_jobs')return '新增 '+automationCount(v.added,'条岗位')+'，确认在招 '+automationCount(v.active,'条')+'，重复 '+automationCount(v.duplicates,'条');
 if(run.type==='sync_mail')return `已检查 ${automationCount(v.processed,'封')}、新增 ${automationCount(v.added,'封')}`;
 /** @type {Record<string,string>} */
 const names={newJobs:'新增岗位',newMail:'新增招聘通知',mail:'待处理邮件',dueSoon:'临近日程',staleApplications:'未跟进申请'};
 const rows=Object.entries(v.counts??{}).filter(([key])=>names[key]).map(([key,count])=>`${count} 项${names[key]}`);
 return rows.join('、')||labels[String(run.status)]||'结果已保存';
}
/** @param {import('../../ui/automation-contract.ts').AutomationHost} host */
export function createAutomationWorkspace({root,controls,actions,automationLogs}){
 const {el,localButton,btn,options,field,emptyState}=controls;
 /** @type {Session} */
 const prior=pageState('tasks',()=>({view,filter,query,historyTask,historyStatus,historyDate,historyPage,expanded:[...expanded]}));
 /** @type {NonNullable<Session['view']>} */
 let view=prior.view==='history'?'history':'tasks',filter=prior.filter??'all',query=prior.query??'',historyTask=prior.historyTask??'',historyStatus=prior.historyStatus??'',historyDate=prior.historyDate??'',historyPage=prior.historyPage||1;
 const expanded=new Set(prior.expanded??[]);
 /** @type {Workspace} */ let current;
 /** @param {HTMLElement} parent @param {string} title @param {()=>unknown} fn */
 const button=(parent,title,fn,kind='small')=>{const b=localButton(parent,title,fn);b.className=kind;return b;};
 /** @param {HTMLElement} parent @param {string} title @param {()=>Promise<unknown>} fn */
 const mutation=(parent,title,fn,kind='small')=>{const b=btn(parent,title,fn);b.className=kind;return b;};
 /** @param {Date|string|null|undefined} value @param {Task} [task] */
 const time=(value,task)=>{if(!value)return '—';try{return new Date(value).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false,...(task?{timeZone:effectiveZone(task)}:{})});}catch{return '时间暂不可用';}};
 /** @param {Task} task */
 const next=task=>task.requiresResume?'待重新启用':task.frequency==='once'&&!task.nextRunAt?'已结束':!task.enabled?'已暂停':task.nextRunAt?((task.triggers??[]).includes('startup')?'启动应用 / ':'')+time(task.nextRunAt,task):'下次启动应用';
 const runningIds=()=>current.runningIds??(current.running?[current.running]:[]);
 /** @param {Task} task */
 const last=task=>[...current.runs].reverse().find(r=>r.taskId===task.id);
 /** @type {(()=>void)|undefined|null} */
 let releaseTasks;
 /** @param {HTMLElement} content */
 function renderTasks(content){
  releaseTasks=mountTaskList(content,{
   tasks:current.automations,taskNames,query,filter,
   select(key){filter=key;render(current);},
   search(value){query=value;render(current);},
   empty(){
    const primary=current.automations.length?{label:query.trim()?'清空搜索':'清空筛选',onClick(){
     if(query.trim())query='';else filter='all';
     render(current);
     /** @type {HTMLInputElement|null} */(root.querySelector('[data-automation-focus=query]'))?.focus({preventScroll:true});
    }}:undefined;
    emptyState(content,{title:current.automations.length?'没有符合条件的任务':'还没有自动化任务',icon:'task',primary});
   },
   row(task){
    const run=last(task),running=current.runs.some(r=>runningIds().includes(r.id)&&r.taskId===task.id);
    return {task,plan:triggerSummary(task),next:next(task),scope:automationScope(task,current.accounts),
     last:run,started:run?time(run.startedAt,task):undefined,running,blocked:running||(task.runBlocked??!!current.running)};
   },
   expanded,names:labels,actions,mutate:controls.mutate,
   mark(button,label,text){highlightSearch(label,text,query);overflowTitle(button,label);}
  });
 }
 function historyParams(){
  const params=new URLSearchParams({page:String(historyPage),task:historyTask,status:historyStatus});
  if(historyDate){
   const start=new Date(historyDate+'T00:00:00'),end=new Date(start);
   end.setDate(end.getDate()+1);params.set('from',start.toISOString());params.set('until',end.toISOString());
  }
  return params;
 }
 /** @type {(()=>void)|undefined|null} */
 let waitingHistory;
 /** @param {NonNullable<Session['view']>} next */
 function switchView(next){
  if(waitingHistory&&next==='history')return;
  waitingHistory?.();waitingHistory=null;
  const trigger=/** @type {HTMLButtonElement} */(root.querySelector('#automation-view-tab-'+next));
  trigger?.focus({preventScroll:true});
  const nav=/** @type {HTMLElement | null} */ (trigger?.closest('.automation-tabs'));
  if(nav&&(next==='history'||view===next)&&trigger.getAttribute('aria-selected')!=='true'){
   for(const tab of /** @type {NodeListOf<HTMLButtonElement>} */(nav.querySelectorAll('[role=tab]'))){
    tab.setAttribute('aria-selected',String(tab===trigger));
    tab.tabIndex=tab===trigger?0:-1;
   }
  }
  if(view===next)return;
  if(next!=='history'){view=next;render(current,'tab:'+next);return;}
  // The tab already responded. Only replace the panel once data or the slow state is ready.
  const request=actions.history(historyParams());
  const commit=()=>{
   if(waitingHistory!==release)return;
   release();waitingHistory=null;
   view=next;render(current,'tab:'+next,request);
  };
  const release=holdPanel(/** @type {HTMLElement | null} */ (root.querySelector('#automation-current-view')),trigger,commit);
  waitingHistory=release;
  request.then(commit,commit);
 }
 /** @param {HTMLSelectElement|HTMLInputElement} field @param {string} key @param {(value:string)=>void} select */
 function bindFilter(field,key,select){
  field.dataset.automationFocus=key;
  field.onchange=()=>{
   select(field.value);
   historyPage=1;
   render(current,field.dataset.automationFocus);
  };
 }
 /** @param {HTMLElement} content @param {boolean} changed @param {Promise<HistoryPage>} [request] */
 async function renderHistory(content,changed,request){
  const bar=el('div',undefined,content);
  bar.className='automation-history-toolbar';
  const tasks=current.automations;
  const archived=current.historyTasks.filter(run=>!tasks.some(task=>task.id===run.id));
  const task=options(field(bar,'任务','select'),[
    ['','全部任务'],...tasks.map(task=>[task.id,task.title]),
    ...archived.map(run=>[run.id,run.id==='manual'?run.title:run.title+'（已删除）'])
  ],historyTask);
  bindFilter(task,'history-task',value=>{historyTask=value;});
  const status=options(field(bar,'状态','select'),[
    ['','全部状态'],...Object.entries(labels).filter(([key])=>key!=='never')
  ],historyStatus);
  bindFilter(status,'history-status',value=>{historyStatus=value;});
  const day=field(bar,'执行日期','date',historyDate);
  bindFilter(day,'history-date',value=>{historyDate=value;});
  const clean=mutation(bar,'清理已错过记录',()=>actions.clean(current.missedCount,current.revision),'secondary small');
  clean.disabled=!current.missedCount;
  let result,views;
  const pending=el('div',undefined,content);
  const finishRead=request?()=>{}:beginPanelRead(pending);
  if(request)panelPlaceholder(pending,'正在读取运行记录');
  content.setAttribute('aria-busy','true');
  try{
    [result,views]=await Promise.all([request??actions.history(historyParams()),import('./appearance-page.mjs')]);
  }catch(error){if(content.isConnected){actions.error(/** @type {Error} */(error).message);button(content,'重新读取',()=>render(current));}return;}
  finally{
    finishRead();pending.remove();content.removeAttribute('aria-busy');
    if(changed)revealPanelContent(content);
  }
  if(!content.isConnected)return;
  const pages=Math.max(1,Math.ceil(result.total/result.size));
  if(historyPage>pages){historyPage=pages;render(current);return;}
  const runs=result.rows;
  if(!runs.length){emptyState(content,{title:current.runCount?'没有符合条件的记录':'还没有运行记录',icon:'task'});return;}
  const panel=el('div',undefined,content);panel.className='automation-table-panel';
  /** @param {Run} run */
  const taskFor=run=>current.automations.find(task=>task.id===run.taskId);
  views.mountRunHistory(panel,{
    runs,labels,summary:automationResultSummary,
    zone(run){const task=taskFor(run);return task&&effectiveZone(task);},
    fullTime:(date,run)=>time(date,taskFor(run)),
    open:run=>actions.result(run)
  });
  if(pages>1){
   const nav=el('div',undefined,content);nav.className='actions';
   for(const [label,delta] of /** @type {const} */([['上一页',-1],['下一页',1]])){
    const next=historyPage+delta,b=button(nav,label,()=>{historyPage=next;render(current,'tab:history');});
    b.disabled=next<1||next>pages;
    if(delta===-1)el('span',historyPage+' / '+pages,nav);
   }
  }
 }
 function ensureTabs(){
  const existing=root.querySelector(':scope > .automation-view-head > .automation-tabs');
  if(existing)return /** @type {HTMLElement} */(existing);
  root.replaceChildren();
  root.classList.add('automation-workspace');
  const heading=el('div',undefined,root);
  heading.className='automation-view-head';
  const nav=el('nav',undefined,heading);
  nav.className='automation-tabs';
  nav.role='tablist';
  nav.setAttribute('aria-label','自动化任务视图');
  for(const [key,label]of /** @type {const} */([['tasks','任务'],['history','运行记录']])){
   const tab=button(nav,label,()=>switchView(key));
   tab.prepend(createMark(key==='tasks'?'automation':'history','tab-mark'));
   tab.dataset.automationFocus='tab:'+key;
   tab.classList.add('automation-view-tab');
   tab.role='tab';
   tab.id='automation-view-tab-'+key;
   tab.setAttribute('aria-controls','automation-current-view');
  }
  nav.onkeydown=e=>{
   if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
   e.preventDefault();
   switchView(e.key==='Home'?'tasks':e.key==='End'?'history':/** @type {HTMLElement} */(e.target).id==='automation-view-tab-tasks'?'history':'tasks');
  };
  button(heading,'新建任务',actions.create,'secondary small');
  return nav;
 }
 /** @param {Workspace} value @param {string} [focusKey] @param {Promise<HistoryPage>} [request] */
 function render(value,focusKey,request){
  waitingHistory?.();waitingHistory=null;
  const outgoing=request?null:root.querySelector('.automation-tabs [aria-selected=true]');
  current=value;updateTourInventory('automations',value.automations?.length);const focus=/** @type {(HTMLElement & {selectionStart?: number|null})|null} */(document.activeElement);
  const owner=/** @type {HTMLSelectElement|null|undefined} */(focus?.closest('.v3-select')?.querySelector('select[data-automation-focus]'));
  const key=focusKey??focus?.dataset.automationFocus??owner?.dataset.automationFocus;
  const pos=/** @type {number|null} */(focus?.selectionStart);
  const nav=ensureTabs();
  for(const tab of /** @type {NodeListOf<HTMLButtonElement>} */(nav.querySelectorAll('[role=tab]'))){
   const active=tab.id==='automation-view-tab-'+view;
   tab.setAttribute('aria-selected',String(active));
   tab.tabIndex=active?0:-1;
  }
  // Keep the heading, keyboard focus and indicator mounted while the panel changes.
  const heading=/** @type {HTMLElement} */(nav.parentElement);
  releaseTasks?.();releaseTasks=null;
  while(heading.nextSibling)heading.nextSibling.remove();
  for(const id of runningIds()){
   const r=current.runs.find(r=>r.id===id),active=el('div',undefined,root);
   active.className='automation-running';active.role='status';
   el('span',(r?.title??'任务')+'（运行中）',active);
   const stop=mutation(active,'停止本次任务',()=>actions.stop(id));
   stop.dataset.controlKey='automation:'+id+':stop';
   if(runningIds().length>1&&r)stop.setAttribute('aria-label','停止本次任务 · '+r.title);
  }
  const content=el('section',undefined,root);content.id='automation-current-view';content.className='automation-view-body';content.role='tabpanel';content.setAttribute('aria-labelledby','automation-view-tab-'+view);
  const changed=!!request||outgoing&&outgoing.id!=='automation-view-tab-'+view;
  if(view==='history')void renderHistory(content,!!changed,request);
  else{renderTasks(content);if(changed)revealPanelContent(content);}
  if(key){
   const control=/** @type {HTMLInputElement|HTMLButtonElement|HTMLSelectElement|null} */(root.querySelector('[data-automation-focus="'+CSS.escape(key)+'"]'));
   control?.focus({preventScroll:true});
   if(control?.type==='search')control.setSelectionRange(pos,pos);
  }
 }
 function showHistory(){view='history';render(current);}
  // A notification refers to one historical run, even when its task has since run again.
  /** @param {string} [id] */
  async function openNotifiedRun(id){
   showHistory();
   const {header,footer,dialog,body}=automationLogs;
   header.querySelector('.automation-run-meta')?.remove();
   footer.querySelector('.automation-recovery-actions')?.remove();
   footer.querySelector('[data-delete-run]')?.remove();
   const pending=el('section');pending.setAttribute('role','status');
   const note=el('p',id?'正在读取运行记录…':'这条通知没有运行编号，请在运行记录中查找。',pending);
   note.className='automation-run-absence';
   automationLogs.open(pending,'运行明细');
   if(!id)return;
   const active=()=>dialog.open&&body.contains(pending);
   try{
     const {rows}=await actions.history(new URLSearchParams({run:id}));
     if(!active())return;
     if(rows.length!==1||rows[0].id!==id){note.textContent='这条运行记录已删除或不存在。';return;}
     actions.result(rows[0]);
   }catch{
     if(!active())return;
     note.textContent='暂时无法读取这条运行记录。';
     localButton(pending,'重试',()=>openNotifiedRun(id)).className='secondary';
   }
  }
  document.addEventListener('workbench-open-run',event=>{
   if(!current)return;
   event.preventDefault();void openNotifiedRun(/** @type {CustomEvent<{id?:string}>} */(event).detail.id);
  });
 return {render,showHistory,openNotifiedRun};
}
