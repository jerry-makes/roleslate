import {highlightSearch} from './search-highlight.mjs';
import {pageState,returningToPage} from './session-navigation.mjs';
import {overflowTitle} from './text-overflow-title.mjs';
import {journeyStatus,journeyProgressRecords} from './job-journey.mjs';
import {dayKey} from './calendar-client.mjs';
import {makeElement as make,emptyState} from './ui-surfaces.mjs';
import {holdPanel,revealPanelContent} from './panel-motion.mjs';
import {revealJobPanel} from './job-panel-read.mjs';
import {navigationIcons} from './shell-view.mjs';
const button=(parent,text,run,cls='secondary')=>{const b=make(parent,'button',text,cls);b.type='button';b.onclick=run;return b;};
export function careerViewIcon(path){const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),shape=document.createElementNS(svg.namespaceURI,'path');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('width','16');svg.setAttribute('height','16');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.7');svg.setAttribute('aria-hidden','true');svg.classList.add('mj-icon');shape.setAttribute('d',navigationIcons[path]??navigationIcons['/my-jobs']);svg.append(shape);return svg;}
export function careerPanelSymbol(path){const badge=make(null,'span',undefined,'career-panel-symbol');badge.append(careerViewIcon(path));return badge;}
const validDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}(T|$)/.test(value)&&Number.isFinite(Date.parse(value));
export const actionTime=value=>!value?'未定日期':dayKey(value).replaceAll('-','.')+' · '+(value.includes('T')?new Date(value).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}):'全天');
export function projectJobActions(data){
  const byOpportunity=new Map(),byWorkspace=new Map();
  for(const job of data.jobs){if(job.opportunity)byOpportunity.set(job.opportunity.id,job);if(job.workspace)byWorkspace.set(job.workspace.id,job);}
  const dated=[],pending=[],seen=new Set(),recorded=new Set();
  for(const item of data.calendar??[]){const job=byOpportunity.get(item.jobOpportunityId)??byWorkspace.get(item.workspaceId);if(!job)continue;recorded.add(job.key);if(item.completed)continue;seen.add(job.key);const row={job,item};if(validDate(item.dueAt))dated.push(row);else pending.push(row);}
  for(const job of data.jobs)if(!seen.has(job.key)&&job.application?.status!=='closed')pending.push({job,item:{id:'unplanned:'+job.key,title:recorded.has(job.key)?'暂无待处理行动':job.application?.next_action||'尚未设置下一步',dueAt:null,unplanned:true}});
  dated.sort((a,b)=>dayKey(a.item.dueAt).localeCompare(dayKey(b.item.dueAt))||(a.item.dueAt.includes('T')?Date.parse(a.item.dueAt):-Infinity)-(b.item.dueAt.includes('T')?Date.parse(b.item.dueAt):-Infinity));
  return {dated,pending};
}
export function jobProgress(data,job){
 if(job.application?.status==='closed'){
  const last=journeyProgressRecords(job.application).at(-1);
  return {ended:true,title:last?.title||journeyStatus(job.application).label,dueAt:last?.occurred_at};
 }
 const projection=projectJobActions({...data,jobs:[job]});
 return projection.dated[0]?.item??(projection.pending.find(r=>r.item.id==='next:'+job.application?.id)??projection.pending[0])?.item;
}
export function primaryJobAction(data,job){
  const projection=projectJobActions({...data,jobs:[job]});
  return [...projection.dated,...projection.pending].find(r=>r.item.id==='next:'+job.application?.id)??projection.dated[0]??projection.pending[0]??null;
}
export function prepareTimeRouteHeader(){
  const header=document.querySelector('.page>header');
  const tools=header.querySelector(':scope>.time-header-actions')??make(header,'div',undefined,'time-header-actions');
  const launcher=document.getElementById('context-rail-launcher');if(launcher&&launcher.parentElement!==tools)tools.append(launcher);
  const total=header.querySelector(':scope>.time-route-total')??make(header,'p','','time-route-total');
  document.dispatchEvent(new Event('context-rail-layout'));return total;
}
export function jobContentTabs(parent,selected,choose){
  const nav=make(parent,'nav',undefined,'mj-tabs');
  nav.setAttribute('aria-label','岗位内容');nav.role='group';
  for(const [key,label,route] of [
    ['概览','岗位进度','/organizer'],['简历','简历','/resume'],['岗位判断','岗位分析','/analysis'],
    ['投递记录','投递记录','/applications'],['招聘邮箱','邮件','/mailbox']
  ]){
    const tab=button(nav,label,()=>choose(key),'secondary');
    tab.prepend(careerViewIcon(route));tab.dataset.managementTab=key;
    tab.setAttribute('aria-pressed',String(selected===key));
  }
  return nav;
}
export function mountTimeRoute(root,options){
 const priorPane=pageState('job-pane',()=>({detail:root.classList.contains('managed-show-detail')}));
 const {statuses,onManage,onSelect,onSchedule,onRemove,renderPanel,beforeChange=async()=>true}=options;
 let autoSelectFirst=options.autoSelectFirst!==false;
 document.title='我的岗位 · RoleSlate 求职工作台';root.classList.add('time-route-workspace','managed-jobs-workspace','my-jobs-a');
 let data,selectedKey=null,selectedTab='概览',changeTicket=0,state={search:'',status:''};const previews=new Map();
 function paintBadge(badge,job){const preview=previews.get(job.key),app=preview?.application??job.application,value=journeyStatus(app);badge.textContent=value.label;badge.dataset.status=app?.status??'following';badge.dataset.outcome=value.state;badge.dataset.pending=String(!!preview);}
 try{const saved=JSON.parse(sessionStorage.getItem('career-time-route-view')||'{}');for(const k of ['search','status'])if(typeof saved[k]==='string')state[k]=saved[k];}catch{}
 const total=prepareTimeRouteHeader(),filterRegion=make(root,'div',undefined,'managed-job-filters'),stages=make(filterRegion,'nav',undefined,'round2-job-stages');stages.setAttribute('aria-label','岗位进度分类');
 const tools=make(filterRegion,'div',undefined,'time-tools'),label=make(tools,'label',undefined,'time-search');make(label,'span','搜索岗位或公司','visually-hidden');const search=make(label,'input');search.type='search';search.placeholder='搜索岗位或公司';search.setAttribute('aria-label','搜索岗位或公司');search.value=state.search;
 const navigation=make(tools,'nav',undefined,'managed-job-navigation');navigation.setAttribute('aria-label','岗位相关页面');for(const [label,href]of [['岗位池','/opportunities'],['查看日程','/organizer']]){const a=make(navigation,'a',label,'ui-action-link secondary');a.href=href;}
 const records=make(root,'div',undefined,'density-split managed-job-records'),master=make(records,'section',undefined,'density-master'),lists=make(master,'div',undefined,'time-job-lists'),detail=make(records,'aside',undefined,'density-detail');master.setAttribute('aria-label','岗位列表');detail.setAttribute('aria-label','选中岗位工作区');
 lists.setAttribute('role','toolbar');lists.setAttribute('aria-label','岗位列表');lists.setAttribute('aria-orientation','vertical');
 let tabRow=null;
 function setListTab(row){
  if(tabRow===row)return;
  if(tabRow)tabRow.tabIndex=-1;
  tabRow=row;
  if(row)row.tabIndex=0;
 }
 lists.addEventListener('focusin',e=>{const row=e.target.closest('[data-job-key]');if(row)setListTab(row);});
 lists.addEventListener('keydown',e=>{
  const row=e.target;
  if(!row.matches('[data-job-key]')||e.altKey||e.metaKey||e.ctrlKey||e.shiftKey)return;
  const moves={ArrowDown:row.nextElementSibling,ArrowUp:row.previousElementSibling,Home:lists.firstElementChild,End:lists.lastElementChild};
  if(!Object.hasOwn(moves,e.key))return;
  e.preventDefault();(moves[e.key]??row).focus();
 });
 function rememberSelection(){if(!autoSelectFirst&&!selectedKey)return;const job=data?.jobs.find(j=>j.key===selectedKey),u=new URL(location.href);for(const key of ['job','opportunity','application','panel'])u.searchParams.delete(key);if(job){if(job.opportunity)u.searchParams.set('opportunity',job.opportunity.id);else if(job.workspace)u.searchParams.set('job',job.workspace.id);u.searchParams.set('panel',({'概览':'progress','简历':'resume','岗位判断':'analysis','投递记录':'records','招聘邮箱':'mail'})[selectedTab]??'progress');}history.replaceState(null,'',u);}
 const matchesQuery=job=>[job.title,job.company,job.location].filter(Boolean).join(' ').toLowerCase().includes(state.search.trim().toLowerCase());
 const matches=job=>(!state.status||(job.application?.status??'following')===state.status)&&matchesQuery(job);
 const remember=()=>{try{sessionStorage.setItem('career-time-route-view',JSON.stringify(state));}catch{}};
 async function change(run){const own=++changeTicket;if(!await beforeChange()||own!==changeTicket)return false;run();return true;}
 function paintSelection(key=selectedKey){for(const card of lists.querySelectorAll('[data-job-key]')){const active=card.dataset.jobKey===key;card.classList.toggle('selected',active);card.setAttribute('aria-pressed',String(active));}}
 function select(job,scroll=false,tab=selectedTab){const changed=!!job&&selectedKey!==job.key;if(job)autoSelectFirst=true;selectedKey=job?.key??null;selectedTab=tab;onSelect(job??null);paintSelection();drawSelected(changed);if(scroll&&job){root.classList.add('managed-show-detail');if(innerWidth<=760)detail.querySelector('.managed-back')?.focus({preventScroll:true});}}
 let cancelHold;
 function drawSelected(enter=false){
  cancelHold?.();cancelHold=null;
  // An old job must never appear beneath a different job's heading.
  const previousBody=enter&&detail.getClientRects().length&&detail.querySelector('.density-detail-content:not([hidden])');
  const otherJob=previousBody&&previousBody.dataset.owner!==selectedKey;
  const prior=previousBody&&(otherJob?previousBody:previousBody.querySelector('.mj-panel:not([hidden])'));
  const job=data?.jobs.find(j=>j.key===selectedKey&&matches(j));detail.hidden=!job;detail.replaceChildren();rememberSelection();if(!job){root.classList.remove('managed-show-detail');return;}detail.dataset.jobKey=job.key;
  const body=make(detail,'div',undefined,'density-detail-content'),back=button(body,'‹ 返回岗位列表',()=>void change(()=>{root.classList.remove('managed-show-detail');revealPanelContent(master);lists.querySelector('[data-job-key="'+CSS.escape(selectedKey)+'"]')?.focus({preventScroll:true});}),'secondary managed-back');
  const heading=make(body,'header',undefined,'mj-heading'),mark=make(heading,'span',(job.company||job.title||'岗').slice(0,1),'time-company-mark'),identity=make(heading,'div',undefined,'mj-identity');
  body.dataset.owner=job.key;
  back.title='返回岗位列表';back.setAttribute('aria-label',back.title);back.textContent='‹';heading.prepend(back);
  make(identity,'h2',job.title||'未命名岗位');make(identity,'p',[job.company,job.location].filter(Boolean).join(' · '),'density-company');
  const actions=make(heading,'div',undefined,'mj-heading-actions');button(actions,'岗位信息',()=>void change(()=>onManage(job,'岗位信息')),'secondary mj-text-button').dataset.managementTab='岗位信息';
  if(onRemove)button(actions,'移出我的岗位',()=>void change(()=>onRemove(job)),'secondary mj-text-button');
  const switchTab=key=>void change(()=>{
    if(selectedTab===key)return;
    selectedTab=key;drawSelected(true);detail.querySelector('.mj-tabs [data-management-tab="'+CSS.escape(key)+'"]')?.focus({preventScroll:true});
  });
  const tabs=jobContentTabs(body,selectedTab,switchTab);
  const panel=make(body,'section',undefined,'mj-panel');panel.dataset.managementTab=selectedTab;
  if(enter)panel.setAttribute('data-job-tab-enter','');
  renderPanel(panel,job,selectedTab,{schedule:()=>void change(()=>onSchedule?.(job)),selectTab:switchTab});
  if(!prior||!panel.hasAttribute('aria-busy')){revealJobPanel(panel);return;}
  const trigger=otherJob?lists.querySelector('[data-job-key="'+CSS.escape(selectedKey)+'"]'):tabs.querySelector('[aria-pressed=true]');
  const indicate=key=>{
    if(otherJob)paintSelection(key);
    else for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.dataset.managementTab===key));
  };
  const next=otherJob?body:panel;
  indicate(otherJob?prior.dataset.owner:prior.dataset.managementTab);
  next.hidden=true;
  next.before(prior);
  function commit(){
    prior.remove();next.hidden=false;
    indicate(otherJob?selectedKey:selectedTab);
    revealJobPanel(panel);
  }
  const release=holdPanel(prior,trigger,commit);
  const observer=new MutationObserver(()=>{
    if(panel.hasAttribute('aria-busy'))return;
    cancelHold();cancelHold=null;
    if(next.hidden)commit();
  });
  observer.observe(panel,{attributes:true,attributeFilter:['aria-busy']});
  cancelHold=()=>{observer.disconnect();release();};
 }
 function card(job){
  const row=make(lists,'article',undefined,'career-job time-all-row');row.dataset.jobKey=job.key;row.tabIndex=-1;row.role='button';row.setAttribute('aria-label','打开'+(job.title||'未命名岗位'));make(row,'span',(job.company||job.title||'岗').slice(0,1),'time-company-mark');const copy=make(row,'div',undefined,'time-job-copy');const title=highlightSearch(make(copy,'h3'),job.title||'未命名岗位',job.title?state.search:'');overflowTitle(row,title);highlightSearch(make(copy,'p',undefined,'time-job-meta'),[job.company,job.location].filter(Boolean).join(' · '),state.search);
  const badge=make(copy,'span',undefined,'time-status');paintBadge(badge,job);
  const action=jobProgress(data,job),next=make(copy,'div',undefined,'mj-card-next');make(next,'p',action?.ended?'最后进展 · '+action.title:action&&!action.unplanned?action.title:job.application?.next_action||'尚未设置下一步');if(action?.dueAt)make(next,'small',actionTime(action.dueAt));
  row.onclick=e=>{if(e.target.closest('a,button,input,select,textarea'))return;void change(()=>select(job,true));};row.onkeydown=e=>{if(e.target===row&&['Enter',' '].includes(e.key)){e.preventDefault();void change(()=>select(job,true));}};
 }
 function draw(){if(!data)return;remember();const jobs=data.jobs.filter(matches),scroll=lists.scrollTop,restoreListFocus=lists.contains(document.activeElement),tabKey=tabRow?.dataset.jobKey;total.textContent=data.jobs.length+' 个岗位';stages.replaceChildren();lists.replaceChildren();
  for(const [value,label]of [['','全部'],...Object.entries(statuses)]){
   const count=data.jobs.filter(j=>!value||(j.application?.status??'following')===value).length;
   const b=button(stages,label+' '+count,()=>void change(()=>{
    const restore=document.activeElement===b;state.status=value;root.classList.remove('managed-show-detail');draw();
    if(restore)stages.querySelector('button[aria-pressed=true]')?.focus({preventScroll:true});
   }));
   b.dataset.jobStatus=value;b.setAttribute('aria-pressed',String(state.status===value));
  }
   if(autoSelectFirst&&!jobs.some(j=>j.key===selectedKey)){selectedKey=jobs[0]?.key??null;selectedTab='概览';onSelect(jobs[0]??null);}if(!data.jobs.length)emptyState(lists,{title:'还没有开始跟进的岗位',icon:'job',primary:{label:'添加已有岗位',href:'/opportunities#new-from-my-jobs'},secondary:{label:'去岗位池找',href:'/opportunities'}});else if(!jobs.length){
    const elsewhere=state.status&&state.search.trim()?data.jobs.filter(matchesQuery).length:0;
    const acrossStages=elsewhere?{label:'跨阶段查看（'+elsewhere+'）',onClick:()=>void change(()=>{
      state.status='';root.classList.remove('managed-show-detail');draw();
      stages.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
    })}:undefined;
    emptyState(lists,{secondary:acrossStages,title:'没有符合条件的岗位',icon:'search',primary:{label:state.search.trim()?'清空搜索':'清空筛选',onClick:()=>{if(state.search.trim())search.value=state.search='';else state.status='';remember();draw();search.focus({preventScroll:true});}}}).classList.add('mj-filter-empty');
   }else jobs.forEach(card);
  const findRow=key=>key?lists.querySelector('[data-job-key="'+CSS.escape(key)+'"]'):null;
  setListTab(findRow(tabKey)??findRow(selectedKey)??lists.querySelector('[data-job-key]'));
  if(restoreListFocus)tabRow?.focus({preventScroll:true});
  records.classList.toggle('managed-empty',!jobs.length);root.classList.toggle('managed-no-results',!jobs.length);drawSelected();paintSelection();lists.scrollTop=scroll;
 }
 search.oninput=async()=>{const value=search.value;if(!await change(()=>{state.search=value;root.classList.remove('managed-show-detail');draw();}))search.value=state.search;};
 return{update(value,initial){
  data=value;previews.clear();
  const requested=initial?.key&&data.jobs.find(job=>job.key===initial.key);
  if(requested){
   if(state.status&&state.status!==(requested.application?.status??'following'))state.status='';
   if(!matches(requested))state.search=search.value='';
   selectedKey=requested.key;selectedTab=initial.tab;onSelect(requested);root.classList.toggle('managed-show-detail',priorPane.detail!==false);
  }
  draw();
  if(requested&&!returningToPage()&&innerWidth<=760)detail.querySelector('.managed-back')?.focus({preventScroll:true});
 },previewJourney(key,application,dirty){if(dirty)previews.set(key,{application});else previews.delete(key);const job=data.jobs.find(job=>job.key===key);if(!dirty)for(const [index,b]of [...stages.children].entries()){const [value,label]=[['','全部'],...Object.entries(statuses)][index]??[];if(label)b.textContent=label+' '+data.jobs.filter(j=>!value||(j.application?.status??'following')===value).length;}if(job)for(const badge of root.querySelectorAll('.time-status'))if(badge.closest('[data-job-key]')?.dataset.jobKey===key)paintBadge(badge,job);},selectKey(key,tab,{render=true}={}){selectedKey=key;if(tab)selectedTab=tab;paintSelection();if(render)drawSelected();},setTab(tab){selectedTab=tab;drawSelected();},restoreContext(){const job=data.jobs.find(j=>j.key===selectedKey&&matches(j));onSelect(job??null);return!!job;},get selectedKey(){return selectedKey;}};
}
