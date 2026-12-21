import {highlightSearch} from './search-highlight.mjs';
import {holdPanel,panelPlaceholder,revealPanelContent} from './panel-motion.mjs';
import {beginPanelRead} from './read-state.mjs';
import {captureTab,animateTab} from './navigation-indicator.mjs';
import {pageState} from './session-navigation.mjs';
import {overflowTitle} from './text-overflow-title.mjs';
import {updateTourInventory} from './product-tour-examples.mjs';
import {taskNames,triggerSummary,effectiveZone} from './automation-schedule.mjs';

const labels={completed:'已完成',failed:'运行失败',partial:'部分完成',running:'运行中',cancelled:'已停止',interrupted:'执行中断',missed:'已错过',deduplicated:'触发已合并',never:'尚未运行',account_removed:'邮箱已移除',waiting_authorization:'未执行'};
const mailTypes={interview:'面试邀请',written_test:'笔试邀请',assessment:'测评邀请',offer:'Offer 通知',screening:'简历筛选',applied:'投递通知',rejection:'拒信',recruitment:'招聘提醒'};
export function automationScope(task,accounts=[]){
 const c=task.conditions??{},rows=[];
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
export const automationCount=(value,unit)=>Number.isSafeInteger(value)&&value>=0?value+' '+unit:'—';
export function automationResultSummary(run){
 if(!run)return '尚未运行';if(run.status==='waiting_authorization')return '当时的 AI 配置不可用';if(run.error)return run.error;const v=run.result;if(!v)return labels[run.status]??run.status??'等待结果';
 if(run.type==='update_jobs'&&v.status==='disabled')return '没有可用来源，本次未获取岗位';
 if(run.type==='update_jobs')return `新增 ${automationCount(v.added,'个岗位')}、更新 ${automationCount(v.updated,'个岗位')}`+(v.unexecutedSources?.length?`、${v.unexecutedSources.length} 个来源未执行`:'');
 if(run.type==='search_public_jobs'&&v.jobs)return '匹配 '+v.jobs.length+' / '+v.searchLimit+' 个岗位，新增 '+v.added+' 个';
  if(run.type==='search_public_jobs')return '新增 '+automationCount(v.added,'条岗位')+'，确认在招 '+automationCount(v.active,'条')+'，重复 '+automationCount(v.duplicates,'条');
 if(run.type==='sync_mail')return `已检查 ${automationCount(v.processed,'封')}、新增 ${automationCount(v.added,'封')}`;
 const names={newJobs:'新增岗位',newMail:'新增招聘通知',mail:'待处理邮件',dueSoon:'临近日程',staleApplications:'未跟进申请'};
 const rows=Object.entries(v.counts??{}).filter(([key])=>names[key]).map(([key,count])=>`${count} 项${names[key]}`);
 return rows.join('、')||labels[run.status]||'结果已保存';
}
export function createAutomationWorkspace({root,controls,actions,automationLogs}){
 const {el,localButton,btn,options,field,emptyState}=controls;
 const prior=pageState('tasks',()=>({view,filter,query,historyTask,historyStatus,historyDate,historyPage,expanded:[...expanded]}));
 let view=prior.view==='history'?'history':'tasks',filter=prior.filter??'all',query=prior.query??'',historyTask=prior.historyTask??'',historyStatus=prior.historyStatus??'',historyDate=prior.historyDate??'',historyPage=prior.historyPage||1,current,expanded=new Set(prior.expanded??[]);
 const button=(parent,title,fn,kind='small')=>{const b=localButton(parent,title,fn);b.className=kind;return b;};
 const mutation=(parent,title,fn,kind='small')=>{const b=btn(parent,title,fn);b.className=kind;return b;};
 const badge=(parent,status)=>{const n=el('span',labels[status]??status??'尚未运行',parent);n.className='automation-status';n.dataset.status=status??'never';return n;};
 const time=(value,task)=>{if(!value)return '—';try{return new Date(value).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false,...(task?{timeZone:effectiveZone(task)}:{})});}catch{return '时间暂不可用';}};
 const next=task=>task.requiresResume?'待重新启用':task.frequency==='once'&&!task.nextRunAt?'已结束':!task.enabled?'已暂停':task.nextRunAt?((task.triggers??[]).includes('startup')?'启动应用 / ':'')+time(task.nextRunAt,task):'下次启动应用';
 const runningIds=()=>current.runningIds??(current.running?[current.running]:[]);
 const last=task=>[...current.runs].reverse().find(r=>r.taskId===task.id);
 function taskDetail(cell,task){
  const outer=el('div',undefined,cell);outer.className='automation-row-reveal';outer.id='automation-scope-'+task.id;
  const clip=el('div',undefined,outer);clip.className='automation-reveal-clip';const body=el('div',undefined,clip);body.className='automation-scope-body';
  const scope=el('section',undefined,body);el('h3','读取范围',scope);const rows=automationScope(task,current.accounts);
  if(rows.length===1&&rows[0][0]==='读取范围')el('p',rows[0][1],scope);
  else{const dl=el('dl',undefined,scope);for(const [label,value]of rows){el('dt',label,dl);el('dd',value,dl);}}
  const ai=el('section',undefined,body);ai.className='automation-ai-scope';el('h3','AI 调用',ai);
  if(task.aiModelId){
   el('p',task.aiReady?'使用当前模型':task.needsStructured?'请先测试当前模型的结构化输出能力':'当前模型暂不可用',ai);
   if(task.requiresResume)el('p','计划已暂停。核对当前连接后，打开任务开关以恢复后续计划。',ai);
   if(!task.aiReady)button(ai,'前往 AI 配置',()=>actions.configureAI(),'secondary small');
  }
  else el('p',task.type==='search_public_jobs'?'读取公开招聘目录，不调用 AI':'本地整理，不调用 AI',ai);
  const zone=el('p',undefined,body);zone.className='automation-scope-zone';el('span','执行时区',zone);el('span',task.timeZoneMode==='system'?'跟随系统时区':task.timeZone,zone);
  return outer;
 }
 function renderTasks(content){
  const toolbar=el('div',undefined,content);toolbar.className='automation-toolbar';const filters=el('div',undefined,toolbar);filters.className='automation-filters';filters.setAttribute('aria-label','任务状态筛选');
  for(const [key,name]of [['all','全部'],['enabled','已启用'],['paused','已暂停']]){const count=current.automations.filter(t=>key==='all'||(key==='enabled'?t.enabled:!t.enabled)).length;const b=button(filters,name,()=>{filter=key;render(current);},'small automation-filter');b.dataset.automationFocus='filter:'+key;el('span',String(count),b).className='automation-filter-count';b.setAttribute('aria-pressed',String(filter===key));}
  const search=el('input',undefined,toolbar);search.type='search';search.value=query;search.placeholder='搜索任务';search.setAttribute('aria-label','搜索任务');search.dataset.automationFocus='query';search.oninput=()=>{query=search.value;render(current);};
  const tasks=current.automations.filter(t=>(filter==='all'||(filter==='enabled'?t.enabled:!t.enabled))&&[t.title,taskNames[t.type]].some(v=>v?.toLowerCase().includes(query.trim().toLowerCase())));
  if(!tasks.length){
   const primary=current.automations.length?{label:query.trim()?'清空搜索':'清空筛选',onClick(){
    if(query.trim())query='';else filter='all';render(current);root.querySelector('[data-automation-focus=query]')?.focus({preventScroll:true});
   }}:undefined;
   emptyState(content,{title:current.automations.length?'没有符合条件的任务':'还没有自动化任务',icon:'task',primary});return;
  }
  const panel=el('div',undefined,content);panel.className='automation-table-panel';const table=el('table',undefined,panel);table.className='automation-task-table';table.setAttribute('aria-label','自动化任务');const head=el('tr',undefined,el('thead',undefined,table));for(const name of ['任务','执行计划','下次执行','最近结果','启用','操作'])el('th',name,head).scope='col';const body=el('tbody',undefined,table);
  for(const task of tasks){
   const row=el('tr',undefined,body);row.dataset.automationId=task.id;const nameCell=el('td',undefined,row);nameCell.className='automation-name-cell';
   const title=button(nameCell,task.title,()=>{const open=!expanded.has(task.id);if(open)expanded.add(task.id);else expanded.delete(task.id);setOpen(open);},'automation-title');const titleText=highlightSearch(el('span'),task.title,query);title.replaceChildren(titleText);overflowTitle(title,titleText);title.dataset.automationFocus='task:'+task.id;title.setAttribute('aria-controls','automation-scope-'+task.id);

   const plan=el('td',undefined,row);plan.dataset.label='执行计划';el('span',triggerSummary(task),plan).className='muted';
   const upcoming=el('td',next(task),row);upcoming.dataset.label='下次执行';
   const result=el('td',undefined,row);result.dataset.label='最近结果';const run=last(task);if(run){const b=button(result,'',()=>actions.result(run),'automation-result-link');b.setAttribute('aria-label','查看'+task.title+'的最近结果');badge(b,run.status);el('time',time(run.startedAt,task),result);}else badge(result,task.lastStatus);
   const enable=el('td',undefined,row);enable.dataset.label='启用';
   const paintToggle=value=>{
    toggle.classList.toggle('on',value);
    toggle.setAttribute('aria-checked',String(value));
   };
   const toggle=mutation(enable,'',async()=>{
    paintToggle(!task.enabled);
    try{
     const saved=await actions.toggle(task);
     if(saved===false){paintToggle(task.enabled);return false;}
     const transitions=toggle.getAnimations({subtree:true}).filter(animation=>animation instanceof CSSTransition);
     if(transitions.length)await Promise.race([Promise.allSettled(transitions.map(animation=>animation.finished)),new Promise(done=>setTimeout(done,280))]);
     return saved;
    }catch(error){paintToggle(task.enabled);throw error;}
   },'switch'+(task.enabled?' on':''));
   if(task.frequency==='once'&&!task.nextRunAt)toggle.disabled=true;
   toggle.role='switch';toggle.setAttribute('aria-label',task.title+'开关');toggle.setAttribute('aria-checked',String(task.enabled));toggle.dataset.controlKey='automation:'+task.id+':enabled';
   const operations=el('td',undefined,row);operations.className='automation-task-actions';const actionsRow=el('div',undefined,operations);actionsRow.className='actions';const running=current.runs.some(r=>runningIds().includes(r.id)&&r.taskId===task.id);
   const blocked=running||(task.runBlocked??!!current.running);
   if(task.frequency!=='once'){const runButton=mutation(actionsRow,running?'运行中':'运行一次',()=>actions.run(task));runButton.dataset.reserveLabel='运行一次';runButton.disabled=blocked||!!task.aiModelId&&!task.aiReady;runButton.title=running?'':blocked?'已有任务正在运行':task.aiModelId&&!task.aiReady?'展开任务，前往 AI 配置检查当前模型':'';
   button(actionsRow,'编辑任务',()=>actions.edit(task));}const remove=mutation(actionsRow,'删除任务',()=>actions.remove(task),'small danger');remove.disabled=running;if(running)remove.title='先停止任务再删除';
   const detail=el('tr',undefined,body);detail.className='automation-detail-row';const detailCell=el('td',undefined,detail);detailCell.colSpan=6;const reveal=taskDetail(detailCell,task);
   function setOpen(open){title.setAttribute('aria-expanded',String(open));row.dataset.expanded=String(open);reveal.dataset.open=String(open);reveal.inert=!open;reveal.setAttribute('aria-hidden',String(!open));}
   setOpen(expanded.has(task.id));
  }
 }
 function historyParams(){
  const params=new URLSearchParams({page:historyPage,task:historyTask,status:historyStatus});
  if(historyDate){
   const start=new Date(historyDate+'T00:00:00'),end=new Date(start);
   end.setDate(end.getDate()+1);params.set('from',start.toISOString());params.set('until',end.toISOString());
  }
  return params;
 }
 let waitingHistory;
 function switchView(next){
  if(waitingHistory&&next==='history')return;
  waitingHistory?.();waitingHistory=null;
  const trigger=root.querySelector('#automation-view-tab-'+next);
  trigger?.focus({preventScroll:true});
  const nav=trigger?.closest('.automation-tabs');
  if(nav&&(next==='history'||view===next)&&trigger.getAttribute('aria-selected')!=='true'){
   const from=captureTab(nav);
   for(const tab of nav.querySelectorAll('[role=tab]')){
    tab.setAttribute('aria-selected',String(tab===trigger));
    tab.tabIndex=tab===trigger?0:-1;
   }
   animateTab(nav,from);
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
  const release=holdPanel(root.querySelector('#automation-current-view'),trigger,commit);
  waitingHistory=release;
  request.then(commit,commit);
 }
 async function renderHistory(content,changed,request){
  const bar=el('div',undefined,content);bar.className='automation-history-toolbar';const task=options(field(bar,'任务','select'),[['','全部任务'],...current.automations.map(t=>[t.id,t.title]),...current.historyTasks.filter(r=>!current.automations.some(t=>t.id===r.id)).map(r=>[r.id,r.id==='manual'?r.title:r.title+'（已删除）'])],historyTask);task.dataset.automationFocus='history-task';task.onchange=()=>{historyTask=task.value;historyPage=1;render(current,task.dataset.automationFocus);};const status=options(field(bar,'状态','select'),[['','全部状态'],...Object.entries(labels).filter(([key])=>key!=='never')],historyStatus);status.dataset.automationFocus='history-status';status.onchange=()=>{historyStatus=status.value;historyPage=1;render(current,status.dataset.automationFocus);};
  const day=field(bar,'执行日期','date',historyDate);day.dataset.automationFocus='history-date';day.onchange=()=>{historyDate=day.value;historyPage=1;render(current,day.dataset.automationFocus);};
  const clean=mutation(bar,'清理已错过记录',()=>actions.clean(current.missedCount,current.revision),'secondary small');clean.disabled=!current.missedCount;
  let result;
  const pending=el('div',undefined,content);
  const finishRead=request?()=>{}:beginPanelRead(pending);
  if(request)panelPlaceholder(pending,'正在读取运行记录');
  content.setAttribute('aria-busy','true');
  try{result=await (request??actions.history(historyParams()));}catch(error){if(content.isConnected){actions.error(error.message);button(content,'重新读取',()=>render(current));}return;}
  finally{
    finishRead();pending.remove();content.removeAttribute('aria-busy');
    if(changed)revealPanelContent(content);
  }
  if(!content.isConnected)return;
  const pages=Math.max(1,Math.ceil(result.total/result.size));
  if(historyPage>pages){historyPage=pages;render(current);return;}
  const runs=result.rows;
  if(!runs.length){emptyState(content,{title:current.runCount?'没有符合条件的记录':'还没有运行记录',icon:'task'});return;}
  const panel=el('div',undefined,content);panel.className='automation-table-panel';const table=el('table',undefined,panel);table.className='automation-history-table';table.setAttribute('aria-label','运行记录');const head=el('tr',undefined,el('thead',undefined,table));for(const name of ['任务 / 本次结果','状态','执行时间','操作'])el('th',name,head).scope='col';let body,lastDay;
  const calendar=new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'long',day:'numeric'});
  const clocks=new Map(),localZone=calendar.resolvedOptions().timeZone;
  function historyTime(date,task,day){
   if(!date||!Number.isFinite(date.getTime()))return '—';
   const zone=(task&&effectiveZone(task))||localZone;
   try{
    if(!clocks.has(zone))clocks.set(zone,{day:new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'long',day:'numeric',timeZone:zone}),clock:new Intl.DateTimeFormat('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false,timeZone:zone})});
    const format=clocks.get(zone);
    // A task can use a different calendar day from the date filter's local day.
    return format.day.format(date)===day?format.clock.format(date):time(date,task);
   }catch{return time(date,task);}
  }
  for(const run of runs){
   const started=run.startedAt?new Date(run.startedAt):null;
   const day=started&&Number.isFinite(started.getTime())?calendar.format(started):'时间未记录';
   if(day!==lastDay){
    body=el('tbody',undefined,table);
    const group=el('tr',undefined,body);group.className='automation-run-day';
    const heading=el('th',day,group);heading.colSpan=4;heading.scope='rowgroup';
    lastDay=day;
   }
   const row=el('tr',undefined,body);row.dataset.runId=run.id;const identity=el('td',undefined,row);el('strong',run.title,identity);el('p',automationResultSummary(run),identity);badge(el('td',undefined,row),run.status);el('td',historyTime(started,current.automations.find(t=>t.id===run.taskId),day),row);button(el('td',undefined,row),'明细',()=>actions.result(run),'secondary automation-run-detail');}
  if(pages>1){
   const nav=el('div',undefined,content);nav.className='actions';
   for(const [label,delta] of [['上一页',-1],['下一页',1]]){
    const next=historyPage+delta,b=button(nav,label,()=>{historyPage=next;render(current,'tab:history');});
    b.disabled=next<1||next>pages;
    if(delta===-1)el('span',historyPage+' / '+pages,nav);
   }
  }
 }
 function ensureTabs(){
  const existing=root.querySelector(':scope > .automation-view-head > .automation-tabs');
  if(existing)return existing;
  root.replaceChildren();
  root.classList.add('automation-workspace');
  const heading=el('div',undefined,root);
  heading.className='automation-view-head';
  const nav=el('nav',undefined,heading);
  nav.className='automation-tabs';
  nav.role='tablist';
  nav.setAttribute('aria-label','自动化任务视图');
  for(const [key,label]of [['tasks','任务'],['history','运行记录']]){
   const tab=button(nav,label,()=>switchView(key));
   tab.dataset.automationFocus='tab:'+key;
   tab.classList.add('automation-view-tab');
   tab.role='tab';
   tab.id='automation-view-tab-'+key;
   tab.setAttribute('aria-controls','automation-current-view');
  }
  nav.onkeydown=e=>{
   if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
   e.preventDefault();
   switchView(e.key==='Home'?'tasks':e.key==='End'?'history':e.target.id==='automation-view-tab-tasks'?'history':'tasks');
  };
  button(heading,'新建任务',actions.create,'secondary small');
  return nav;
 }
 function render(value,focusKey,request){
  waitingHistory?.();waitingHistory=null;
  const outgoing=request?null:captureTab(root.querySelector('.automation-tabs'));
  current=value;updateTourInventory('automations',value.automations?.length);const focus=document.activeElement,owner=focus?.closest('.v3-select')?.querySelector('select[data-automation-focus]'),key=focusKey??focus?.dataset.automationFocus??owner?.dataset.automationFocus,pos=focus?.selectionStart;
  const nav=ensureTabs();
  for(const tab of nav.querySelectorAll('[role=tab]')){
   const active=tab.id==='automation-view-tab-'+view;
   tab.setAttribute('aria-selected',String(active));
   tab.tabIndex=active?0:-1;
  }
  // Keep the heading, keyboard focus and indicator mounted while the panel changes.
  const heading=nav.parentElement;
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
  if(view==='history')void renderHistory(content,changed,request);
  else{renderTasks(content);if(changed)revealPanelContent(content);}
  if(!request)animateTab(nav,outgoing);
  if(key){const control=root.querySelector('[data-automation-focus="'+CSS.escape(key)+'"]');control?.focus({preventScroll:true});if(control?.type==='search')control.setSelectionRange(pos,pos);}
 }
 function showHistory(){view='history';render(current);}
  // A notification refers to one historical run, even when its task has since run again.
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
   event.preventDefault();void openNotifiedRun(event.detail.id);
  });
 return {render,showHistory,openNotifiedRun};
}
