import {createNotificationSignal,installNotificationMotion} from './notification-motion.mjs';
import {afterPrimaryRead} from './read-state.mjs';
import {reducedSurfaceMotion} from './surface-motion.mjs';
import {anchoredPopover,confirmAction,showResultToast} from './ui-surfaces.mjs';
import {confirmNotificationBadge,notificationProfile as profile,notificationProfileKey,readNotificationBadge,restoreNotificationBadge} from './notification-badge-state.mjs';
const kinds={source:['招聘来源','/crawler','M3 7h18M7 3v8m10-8v8M4 14h16v6H4z'],pool:['岗位池','/opportunities','M3 7h18v13H3zM8 7V4h8v3m-13 6h18'],automation:['自动化任务','/automations','M12 5v7l4 2m5-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z'],mail:['招聘邮箱','/mailbox','M3 5h18v14H3zM3 6l9 7 9-7'],calendar:['日程提醒','/organizer','M4 6h16v14H4zM4 10h16M8 3v5m8-5v5'],assistant:['求职助理回复','/assistant','M4 5h16v11H9l-5 4V5zM8 9h8m-8 3h5']};
const phases={mail_review:'待确认',mail_event:'查看邮件',mail_done:'已处理',reminder:'提醒',replied:'已回复',starting:'正在准备',pending:'排队中',running:'进行中',stopping:'正在停止',completed:'已完成',partial:'部分完成',failed:'未完成',stopped:'已停止',cancelled:'已停止',interrupted:'已中断',missed:'已错过',unsupported:'暂不支持',disabled:'没有可用来源',no_retryable_failures:'没有可重试来源',deduplicated:'已跳过',waiting_authorization:'未执行',scheduled:'待运行'};
const running=new Set(['starting','pending','running','stopping']),attention=new Set(['mail_review','partial','failed','interrupted','missed','waiting_authorization']);
const sourceKey=()=> 'career-notifications-source-v1:'+profile();
const legacyReadKey=key=>'career-notifications-seen-v1:'+key;
const notificationApi='/api/profile/workbench/notifications';
const pageSize=32;
const viewedKey=key=>'career-notifications-in-view-v1:'+key;
function read(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}}
function save(key,value){try{localStorage.setItem(key,JSON.stringify(value));}catch{/* The current window keeps its state. */}}
function readLegacyReceipts(key){
 const ids=read(legacyReadKey(key),[]);
 return new Set(Array.isArray(ids)?ids.filter(id=>typeof id==='string'&&id.length<=240&&/^(?:reply|pool|calendar|run|mail|search|local-sync):[^\u0000-\u001f]+$/.test(id)):[]);
}
async function saveDisposition(key,action,ids){
 const input={action,ids};
 let result;
 if(globalThis.desktopAPI?.notificationDisposition)result=await globalThis.desktopAPI.notificationDisposition(input);
 else{
  const response=await fetch(notificationApi+'/disposition',{method:'POST',headers:{'x-profile-key':key,'content-type':'application/json'},
   body:JSON.stringify(input),keepalive:true,signal:AbortSignal.timeout(7000)});
  if(!response.ok)throw Error('notification disposition');
  result=await response.json();
 }
 if(!result?.ok||!result.disposition)throw Error('notification disposition');
 return result.disposition;
}
// Mark content only after its owning view has loaded the corresponding target.
export function setNotificationView(surface,target){
 if(!target){surface.removeAttribute('data-notification-view');return;}
 if(surface.dataset.notificationView===target)return;
 surface.dataset.notificationView=target;
 surface.dataset.notificationViewSince=String(Date.now());
}
function visibleTarget(row,since){
 const at=Date.parse(row.eventTime??'');
 if(!row.view||!(at>=since)||document.hidden||!document.hasFocus()||kinds[row.type]?.[1]!==location.pathname)return null;
 return [...document.querySelectorAll('[data-notification-view="'+CSS.escape(row.view)+'"]')].find(el=>{
  if(!(at>=Number(el.dataset.notificationViewSince))||el.closest('[inert]')||!el.checkVisibility({checkVisibilityCSS:true,checkOpacity:true}))return false;
  const r=el.getBoundingClientRect(),left=Math.max(0,r.left),right=Math.min(innerWidth,r.right),top=Math.max(0,r.top),bottom=Math.min(innerHeight,r.bottom);
  if(left>=right||top>=bottom)return false;
  return [0.15,0.5,0.85].some(part=>el.contains(document.elementFromPoint(left+(right-left)*part,(top+bottom)/2)));
 });
}
const sourceRows=new Map();
const persistedSources=()=>{const raw=read(sourceKey(),[]);return (Array.isArray(raw)?raw:raw?[raw]:[]).filter(r=>r?.id);};
export function trackSourceSearch({mode='search'}={}){
 const id=crypto.randomUUID(),startedAt=new Date().toISOString();let finished=false;
 const publish=(status,metrics={})=>{const item={...metrics,id,startedAt,status,mode,...(running.has(status)?{}:{finishedAt:new Date().toISOString()})};sourceRows.set(id,item);save(sourceKey(),[item,...persistedSources().filter(r=>r.id!==id)].slice(0,12));document.dispatchEvent(new CustomEvent('workbench-notifications-changed',{detail:item}));};
 const handle={update(metrics){if(!finished)publish('running',metrics);},finish(status,metrics){if(finished)return;finished=true;removeEventListener('pagehide',leave);publish(status,metrics);}};
 const leave=()=>handle.finish('cancelled');addEventListener('pagehide',leave,{once:true});publish('running');return handle;
}
function localSources(){return persistedSources().map(r=>sourceRows.get(r.id)??(running.has(r.status)&&Date.now()-Date.parse(r.startedAt)>600000?{...r,status:'interrupted'}:r));}
const num=(n,unit)=>Number.isSafeInteger(n)&&n>=0?n.toLocaleString('zh-CN')+' '+unit:null;
const metric=(label,n,unit)=>{const count=num(n,unit);return count==null?null:label+' '+count;};
const line=(...values)=>values.filter(Boolean).join(' · ');
const row=(type,id,title,status,time,detail,extra={})=>({type,id,title,status,time,detail,...extra});
export function notificationRows({pool,runs=[],accounts=[],mailEvents=[],syncs=[],upcoming=[],sourceSearches=[],calendar=[],replies=[],settings={}}={},local,{viewed,cleared,recentLimit=pageSize}={}){
 const rows=[];
 for(const source of [...sourceSearches,...(Array.isArray(local)?local:local?[local]:[])]){if(!source.id)continue;const sync=source.mode==='sync',label=sync?'更新招聘来源':'AI 搜索招聘来源';rows.push(row('source',(sync?'local-sync:':'search:')+source.id,label,source.status,source.finishedAt??source.startedAt,running.has(source.status)?(sync?source.name:'正在查找招聘来源和岗位'):line(metric('找到',source.found,'项'),metric('新增',source.added,'个岗位'),source.failed>0?metric('失败',source.failed,'项'):null),{eventTime:source.finishedAt,done:source.done??source.checked,total:running.has(source.status)?source.total:null,searchRun:source.background?source.id:null,view:source.background?'search:'+source.id:null}));}
 if(pool?.runId&&phases[pool.status]){const type=pool.requestedSourceId?'source':'pool',live=running.has(pool.status),total=pool.totalSources>0?pool.totalSources:null,done=pool.completedSources??0;
  rows.push(row(type,'pool:'+pool.runId,type==='pool'?'岗位池更新':'同步招聘来源',pool.status,pool.finishedAt??pool.startedAt,live?line(typeof pool.source==='string'?pool.source:null,total?'已处理 '+done+' / '+total+' 个来源':null):line(metric('新增',Array.isArray(pool.imported)?pool.imported.length:pool.added,'个岗位'),metric('更新',Array.isArray(pool.updated)?pool.updated.length:pool.updated,'个岗位'),pool.failed>0?metric('失败',pool.failed,'个来源'):null),{eventTime:pool.finishedAt,done,total:live?total:null,view:pool.requestedSourceId?'source:'+pool.requestedSourceId:'pool:all'}));}
 for(const m of mailEvents){
  const id='mail:message:'+m.id;
  rows.push(row('mail',id,line(m.company,m.category),m.handled?'mail_done':m.review?'mail_review':'mail_event',m.time,m.subject===m.category?'':m.subject,{eventTime:m.time,mailId:m.id,view:id}));
 }
 const flights=new Map(syncs.map(s=>[s.accountId,s]));
 for(const a of accounts){const flight=flights.get(a.id),last=flight??a.lastSync;if(!last)continue;if(!flight&&last.status==='running')continue;
  const status=flight?(flight.stopping?'stopping':'running'):last.status;rows.push(row('mail','mail:'+a.id+':'+(last.startedAt??last.finishedAt),a.email?'同步 '+a.email:'同步招聘邮箱',status,last.finishedAt??last.startedAt,line(last.added===0&&!flight&&status==='completed'?'没有新邮件':metric('新增',last.added,'封'),last.recruitment>0?metric('招聘通知',last.recruitment,'封'):null),{eventTime:flight?null:last.finishedAt,done:last.processed??0,total:flight&&last.total>0?last.total:null,view:'mail:'+a.id+':'+(last.startedAt??last.finishedAt)}));}
 for(const r of runs){const detail=r.result??{};rows.push(row('automation','run:'+r.id,r.title||'自动化任务',r.status,r.finishedAt??r.startedAt, line(metric('新增',detail.added,r.type==='sync_mail'?'封':'条'),metric('更新',detail.updated,'条')),{eventTime:r.finishedAt,view:'automation:'+r.id,runId:typeof r.id==='string'?r.id:''}));}
 for(const entry of calendar)rows.push(row('calendar','calendar:'+entry.id+':'+entry.dueAt,entry.title,'reminder',entry.time,entry.allDay?'今天 · 全天':'安排时间：'+timestamp(entry.dueAt),{calendarId:entry.id,eventTime:entry.time,view:'calendar:'+entry.id}));
 for(const entry of replies)rows.push(row('assistant','reply:'+entry.id,entry.title||'求职助理有新回复','replied',entry.time,'',{sessionId:entry.sessionId,eventTime:entry.time,view:entry.sessionId?'assistant:'+entry.sessionId:null}));
 const visible=rows.filter(r=>settings[r.type]!==false&&!viewed?.has(r.id));
 visible.sort((a,b)=>((Date.parse(b.time)||0)-(Date.parse(a.time)||0)));
 return {active:visible.filter(r=>running.has(r.status)),recent:visible.filter(r=>!running.has(r.status)&&!cleared?.has(r.id)).slice(0,recentLimit),upcoming:(settings.automation===false?[]:upcoming).map(t=>row('automation','next:'+t.id,t.title||'自动化任务','scheduled',t.nextRunAt,''))};
}
const paths={bell:'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4',close:'M6 6l12 12M18 6 6 18',arrow:'m10 6 6 6-6 6',more:'M5 12h.01M12 12h.01M19 12h.01',check:'m5 12 4 4L19 6',settings:'M4 7h16M4 17h16M8 4v6m8 4v6'};
const icon=d=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+d+'"/></svg>';
function add(parent,tag,text,klass){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(klass)n.className=klass;parent.append(n);return n;}
function button(parent,label,klass){const b=add(parent,'button',label,klass);b.type='button';return b;}
const format=new Intl.DateTimeFormat('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function timestamp(time){const stamp=Date.parse(time);if(!Number.isFinite(stamp))return '';const d=new Date(stamp),now=new Date();return d.toDateString()===now.toDateString()?'今天 '+format.formatToParts(d).filter(p=>['hour','minute'].includes(p.type)).map(p=>p.value).join(':'):format.format(d);}
export function installNotifications(){
 const toggle=document.getElementById('notification-toggle');if(!toggle||document.getElementById('notification-center'))return;
 const panel=add(document.body,'dialog',null,'notification-panel');panel.id='notification-center';panel.setAttribute('aria-labelledby','notification-title');
 const head=add(panel,'header',null,'notification-head');const stamp=add(head,'span',null,'notification-mark');stamp.innerHTML=icon(paths.bell);
 const title=add(head,'h2','通知中心');title.id='notification-title';
 const settingsButton=button(head,null,'notification-settings-toggle secondary');
 settingsButton.innerHTML=icon(paths.settings);settingsButton.setAttribute('aria-label','通知设置');settingsButton.title='通知设置';settingsButton.setAttribute('aria-pressed','false');
 const close=button(head,null,'notification-close secondary');close.setAttribute('aria-label','关闭通知中心');close.innerHTML=icon(paths.close);
 const tools=add(panel,'div',null,'notification-tools');
 const group=add(tools,'div',null,'notification-tabs');group.setAttribute('role','group');group.setAttribute('aria-label','筛选通知');
 const tabs=[button(group,'全部'),button(group,'未读')];
 const actions=add(tools,'div',null,'notification-actions');
 const mark=button(actions,'全部已读','notification-read-all');
 const more=button(actions,null,'notification-more secondary');
 more.innerHTML=icon(paths.more);more.setAttribute('aria-label','更多通知操作');more.title='更多通知操作';
 const options=add(actions,'div',null,'notification-actions-menu');
 const optionsSurface=anchoredPopover(more,options,{width:150,above:false,menu:true,sideMenu:true});
 const clearRead=button(options,'清理已读'),clearUnread=button(options,'清理未读');
 // Let Chromium treat the trigger as the invoker, so light dismissal
 // cannot close and reopen the same menu during one pointer gesture.
 more.popoverTargetElement=options;
 more.popoverTargetAction='toggle';
 const content=add(panel,'div',null,'notification-content');
 content.tabIndex=0;content.setAttribute('role','region');content.setAttribute('aria-label','通知列表');
 const preferences=add(content,'fieldset',null,'notification-preferences');preferences.hidden=true;
 preferences.id='notification-display-options';settingsButton.setAttribute('aria-controls',preferences.id);
 add(preferences,'legend','显示哪些通知');
 const switches=Object.entries(kinds).map(([kind,[label]])=>{
  const line=add(preferences,'label',null,'notification-preference');
  add(line,'span',label);const checkbox=add(line,'input');checkbox.type='checkbox';checkbox.dataset.kind=kind;
  checkbox.onchange=()=>void setPreference(kind,checkbox.checked);
  return checkbox;
 });
 const settingsError=add(preferences,'p',null,'notification-settings-error');settingsError.setAttribute('role','status');
 const feed=add(content,'div',null,'notification-feed');
 const upcomingDock=add(panel,'div',null,'notification-upcoming');
 upcomingDock.setAttribute('role','region');upcomingDock.hidden=true;
 const upcomingClip=add(upcomingDock,'div',null,'notification-upcoming-clip');
 const upcomingInner=add(upcomingClip,'div',null,'notification-upcoming-inner');
 const upcomingHead=add(upcomingInner,'header',null,'notification-upcoming-head');
 const upcomingTitle=add(upcomingHead,'h3','接下来');upcomingTitle.id='notification-upcoming-title';
 upcomingDock.setAttribute('aria-labelledby',upcomingTitle.id);
 const upcomingMore=button(upcomingHead,'查看全部','notification-upcoming-more');
 const upcomingPreview=add(upcomingInner,'div',null,'notification-upcoming-preview');
 let upcomingViewMotion,notificationScroll=0;
 let motion;
 const signal=createNotificationSignal();
 const stage=toggle.querySelector('.notification-bell-stage');
 if(stage){
  motion=installNotificationMotion({toggle,panel,stage});
 }
 let unreadOnly=false,server={},loaded=false,error=false,timer,request,opener,painted;
 let owner=profile(),suspended=false,seen=new Set(),cleared=new Set(),legacySeen=readLegacyReceipts(owner);
 let showingSettings=false,pendingSetting=null,settingsEpoch=0,signalEpoch=-1;
 let showingUpcoming=false,upcomingStamp='',limit=pageSize,dispositionWrite=null,legacyWrite=null,confirmation=null;
 let viewedProfile,viewed=new Set(),pendingViewed=new Set(),savingViewed=false,foregroundSince=Infinity;
 const changedViews=new Set();
 function readViewed(key){
  const ids=read(viewedKey(key),[]);
  return Array.isArray(ids)?ids:[];
 }
 function useViewed(key=profile()){
  if(key!==viewedProfile){
   viewedProfile=key;viewed=new Set(readViewed(key));pendingViewed=new Set(viewed);
  }
 }
 function foreground(){
  if(document.hidden||!document.hasFocus())foregroundSince=Infinity;
  else if(!Number.isFinite(foregroundSince))foregroundSince=Date.now();
 }
 foreground();
 addEventListener('focus',foreground);
 addEventListener('blur',()=>{foregroundSince=Infinity;});
 document.addEventListener('visibilitychange',foreground);
 function consumeInView(row,alreadyDisplayed=false){
  const surface=visibleTarget(row,foregroundSince);
  if(!surface)return false;
  viewed.add(row.id);pendingViewed.add(row.id);
  if(!alreadyDisplayed)changedViews.add(surface);
  return true;
 }
 function persistViewed(){
  if(savingViewed||!pendingViewed.size)return;
  const pending=pendingViewed,ids=[...pending].slice(0,128);
  savingViewed=true;
  void fetch('/api/profile/workbench/notifications/in-view',{
   method:'POST',headers:{'x-profile-key':viewedProfile,'content-type':'application/json'},
   body:JSON.stringify({ids}),keepalive:true,signal:AbortSignal.timeout(7000)
  }).then(response=>{
   if(response.ok)for(const id of ids)pending.delete(id);
  }).catch(()=>{}).finally(()=>{
   savingViewed=false;
   if(pending!==pendingViewed||ids.every(id=>!pending.has(id)))persistViewed();
  });
 }
 function commitViewed(alreadyDisplayed=false){
  persistViewed();
  if(!changedViews.size&&!alreadyDisplayed)return;
  for(const id of readViewed(viewedProfile))viewed.add(id);
  save(viewedKey(viewedProfile),[...viewed]);
  for(const surface of changedViews)surface.dispatchEvent(new Event('workbench-notification-in-view'));
  changedViews.clear();
 }
 const notificationRead=id=>seen.has(id)||legacySeen.has(id)||viewed.has(id)||cleared.has(id);
 function mergeDisposition({readIds=[],clearedIds=[]}={}){
  for(const id of clearedIds){cleared.add(id);seen.delete(id);}
  for(const id of readIds)if(!cleared.has(id))seen.add(id);
 }
 function migrateLegacy(){
  if(legacyWrite||!loaded)return;
  const key=owner,ids=[...legacySeen].filter(id=>!seen.has(id)&&!cleared.has(id)).slice(0,256);
  if(!ids.length)return;
  const write={key};legacyWrite=write;
  void saveDisposition(key,'read',ids).then(disposition=>{
   if(owner===key&&profile()===key){mergeDisposition(disposition);paint();}
  }).catch(()=>{}).finally(()=>{if(legacyWrite===write)legacyWrite=null;});
 }
 function currentRows(){
  const rows=notificationRows(server,localSources(),{viewed,cleared,recentLimit:Infinity});
  const unread=rows.recent.filter(entry=>!notificationRead(entry.id));
  return {...rows,unread};
 }
 async function updateDisposition(action,ids,trigger){
  if(!loaded||!ids.length||dispositionWrite||owner!==profile())return false;
  const key=owner,write={};dispositionWrite=write;paint();
  try{
   for(let i=0;i<ids.length;i+=256){
    const disposition=await saveDisposition(key,action,ids.slice(i,i+256));
    if(key!==owner||key!==profile())return false;
    mergeDisposition(disposition);
   }
   return true;
  }catch{
   if(key===owner&&key===profile())showResultToast(action==='read'?'未能保存已读状态，请重试。':'未能清理通知，请重试。',{error:true,trigger});
   return false;
  }finally{
   if(dispositionWrite===write){dispositionWrite=null;paint();}
  }
 }
 mark.onclick=()=>void updateDisposition('read',currentRows().unread.map(entry=>entry.id),mark);
 async function clearNotifications(unread){
  if(confirmation||dispositionWrite||!loaded)return;
  const key=owner,action=unread?clearUnread:clearRead;
  const {recent}=currentRows(),ids=recent.filter(entry=>!notificationRead(entry.id)===unread).map(entry=>entry.id);
  if(!ids.length)return;
  optionsSurface.hide();
  const controller=new AbortController();confirmation=controller;
  try{
   const kind=unread?'未读':'已读';
   if(await confirmAction('这些通知将从通知中心移除，来源记录会保留。',{title:'清理这 '+ids.length+' 条'+kind+'通知？',
    confirmLabel:'确认清理',danger:true,parent:panel,opener:more,signal:controller.signal})&&panel.open&&key===owner&&key===profile()){
    await updateDisposition('clear',ids,action);
   }
  }finally{if(confirmation===controller)confirmation=null;}
 }
 clearRead.onclick=()=>void clearNotifications(false);
 clearUnread.onclick=()=>void clearNotifications(true);
 async function setPreference(kind,enabled){
  if(pendingSetting)return;
  const key=profile(),setting={kind,enabled};
  pendingSetting=setting;++settingsEpoch;settingsError.textContent='';paint();
  try{
   const r=await fetch('/api/profile/workbench/notifications/settings',{method:'POST',headers:{'x-profile-key':key,'content-type':'application/json'},body:JSON.stringify(setting),signal:AbortSignal.timeout(7000)});
   if(!r.ok)throw Error('notification settings');
   const {settings}=await r.json();
   if(key===profile()&&pendingSetting===setting)server={...server,settings};
  }catch{if(pendingSetting===setting)settingsError.textContent='设置没保存，请重试。';}
  finally{if(pendingSetting===setting){pendingSetting=null;++settingsEpoch;paint();void refresh();}}
 }
 async function go(entry,target){
  if(entry.status!=='scheduled'&&!running.has(entry.status)&&!notificationRead(entry.id)){
   if(!await updateDisposition('read',[entry.id],more)||!panel.open)return;
  }
  if(entry.type==='automation'&&entry.status!=='scheduled'){
   const id=entry.runId??'';
   if(location.pathname===target){
    panel.close();
    if(!document.dispatchEvent(new CustomEvent('workbench-open-run',{cancelable:true,detail:{id}})))return;
   }
   location.assign(target+'?run='+encodeURIComponent(id));return;
  }
  if(entry.mailId){location.assign('/mailbox?mail='+encodeURIComponent(entry.mailId));return;}
  if(entry.calendarId){location.assign('/organizer?calendar='+encodeURIComponent(entry.calendarId));return;}
  if(entry.sessionId){location.assign('/assistant?session='+encodeURIComponent(entry.sessionId));return;}
  if(entry.searchRun){location.assign('/crawler?sourceSearch='+encodeURIComponent(entry.searchRun));return;}
  if(location.pathname===target){
   panel.close();
   if(target==='/crawler'&&entry.id.startsWith('search:')&&!document.querySelector('#source-add-dialog[open]'))document.getElementById('source-add-open')?.click();
  }else location.assign(target);
 }
 function showItem(section,entry,{compact=false}={}){const [label,target,draw]=kinds[entry.type],isRunning=running.has(entry.status),fresh=!isRunning&&entry.status!=='scheduled'&&!notificationRead(entry.id);
  const item=button(section,null,'notification-item');item.dataset.kind=entry.type;item.dataset.status=entry.status;item.dataset.unread=String(fresh);item.dataset.notificationId=entry.id;
  const mark=add(item,'span',null,'notification-kind');mark.innerHTML=icon(draw);
  const body=add(item,'span',null,'notification-item-body');const top=add(body,'span',null,'notification-meta');add(top,'span',label);const clock=timestamp(entry.time);if(clock)add(top,'span',clock);
  add(body,'strong',entry.title);
  if(!compact){
   const pill=add(body,'span',phases[entry.status]??'状态待查看','notification-status');
   pill.dataset.tone=isRunning?'active':attention.has(entry.status)?'warn':['completed','replied'].includes(entry.status)?'good':'neutral';
   if(entry.status==='completed')pill.insertAdjacentHTML('afterbegin',icon(paths.check));
  }
  if(entry.detail)add(body,'span',entry.detail,'notification-detail');
  if(entry.total){const p=add(body,'progress');p.max=entry.total;p.value=entry.done;p.setAttribute('aria-label',entry.title+'进度');}
  const arrow=add(item,'span',null,'notification-arrow');arrow.innerHTML=icon(paths.arrow);item.onclick=()=>void go(entry,target);
 }
 function paintUpcoming(upcoming){
  const available=upcoming.length>0&&!showingSettings;
  upcomingDock.hidden=!available;
  upcomingDock.toggleAttribute('data-upcoming-tucked',showingUpcoming);
  upcomingDock.inert=!available||showingUpcoming;
  if(!available)return;
  upcomingMore.hidden=upcoming.length===1;
  upcomingMore.setAttribute('aria-label','查看全部 '+upcoming.length+' 项计划');
  const stamp=JSON.stringify(upcoming[0]);
  if(stamp!==upcomingStamp){
   upcomingStamp=stamp;upcomingPreview.replaceChildren();showItem(upcomingPreview,upcoming[0],{compact:true});
  }
 }
 function showUpcoming(open){
  if(open)notificationScroll=content.scrollTop;
  const opacity=Number(getComputedStyle(feed).opacity)||1;
  upcomingViewMotion?.cancel();showingUpcoming=open;paint();
  content.scrollTop=open?0:notificationScroll;
  if(!reducedSurfaceMotion())upcomingViewMotion=feed.animate([
   {opacity:Math.min(opacity,.68),translate:open?'0 4px':'0 -3px'},{opacity:1,translate:'0 0'}
  ],{duration:155,easing:'cubic-bezier(.2,.65,.3,1)'});
  const target=open?feed.querySelector('.notification-upcoming-back'):(upcomingMore.hidden?upcomingPreview.querySelector('button'):upcomingMore);
  (target??tabs[Number(unreadOnly)]).focus({preventScroll:true});
 }
 upcomingMore.onclick=()=>showUpcoming(true);
 function returnToNotifications(){showUpcoming(false);}
 function paint(){
  useViewed();
  const {active,recent,upcoming,unread}=currentRows();
  if(loaded&&!suspended&&owner===profile())confirmNotificationBadge(toggle,owner,unread.length,server.motionReadAt);
  if(!panel.open)return;
  const removedPlanView=showingUpcoming&&!upcoming.length&&feed.contains(document.activeElement);
  if(!upcoming.length)showingUpcoming=false;
  content.setAttribute('aria-label',showingUpcoming?'计划列表':'通知列表');
  preferences.hidden=!showingSettings;feed.hidden=showingSettings;settingsButton.setAttribute('aria-pressed',String(showingSettings));
  settingsButton.setAttribute('aria-expanded',String(showingSettings));
  for(const checkbox of switches){checkbox.checked=pendingSetting?.kind===checkbox.dataset.kind?pendingSetting.enabled:server.settings?.[checkbox.dataset.kind]!==false;checkbox.disabled=!!pendingSetting||!loaded;}
  tabs.forEach((tab,index)=>tab.setAttribute('aria-pressed',String(!showingUpcoming&&Number(unreadOnly)===index)));
  actions.hidden=showingSettings||showingUpcoming;
  mark.disabled=!loaded||!unread.length||!!dispositionWrite;
  clearRead.hidden=unreadOnly;
  clearRead.disabled=!loaded||recent.length===unread.length||!!dispositionWrite;
  clearUnread.disabled=mark.disabled;
  more.disabled=clearUnread.disabled&&(clearRead.hidden||clearRead.disabled);
  if(actions.hidden||more.disabled)optionsSurface.hide();
  paintUpcoming(upcoming);
  if(showingSettings)return;
  const chosen=unreadOnly?unread:recent,visible=chosen.slice(0,limit);
  const state=JSON.stringify([unreadOnly,showingUpcoming,loaded,error,unread.map(r=>r.id),
   showingUpcoming?upcoming:visible,chosen.length,unreadOnly?[]:active]);
  if(painted===state)return;painted=state;
  const prevFocus=document.activeElement,oldRows=[...feed.querySelectorAll('.notification-item')],focusIdx=oldRows.indexOf(prevFocus),focusedId=prevFocus?.dataset.notificationId;
  const scroll=content.scrollTop;feed.replaceChildren();
  const section=(name,items,total=items.length)=>{
   if(!items.length)return;
   const area=add(feed,'section',null,'notification-group');const heading=add(area,'h3',name);add(heading,'span',String(total));
   for(const entry of items)showItem(area,entry);
  };
  if(error){const retry=button(feed,'通知未能刷新，点击重试','notification-retry secondary');retry.onclick=()=>void refresh();}
  if(showingUpcoming){
   const back=button(feed,'返回通知','notification-upcoming-back secondary');back.onclick=returnToNotifications;
   section('接下来',upcoming);
   const heading=feed.querySelector('.notification-group h3');
   if(heading){
    const row=document.createElement('div');row.className='return-title-row';
    heading.before(row);row.append(back,heading);
   }
  }else{
   if(!unreadOnly)section('正在进行',active);
   section(unreadOnly?'未读通知':'最近动态',visible,chosen.length);
   if(chosen.length>visible.length){
    const next=button(feed,'查看更多通知','notification-load-more secondary');
    next.onclick=()=>{
     const id=chosen[visible.length].id;
     limit+=pageSize;paint();
     feed.querySelector('[data-notification-id="'+CSS.escape(id)+'"]')?.focus();
    };
   }
   if(!(visible.length||!unreadOnly&&active.length)&&!error){
    const empty=add(feed,'div',null,'notification-empty');const i=add(empty,'span',null,'notification-empty-icon');
    i.innerHTML=icon(paths.bell);add(empty,'p',!loaded?'正在读取通知':unreadOnly?'没有未读通知':'暂无通知');
   }
  }
  content.scrollTop=scroll;
  if(removedPlanView){tabs[Number(unreadOnly)].focus({preventScroll:true});}
  else if(focusIdx>=0){
   const next=[...feed.querySelectorAll('.notification-item')];
   (next.find(n=>n.dataset.notificationId===focusedId)??next[Math.min(focusIdx,next.length-1)]??tabs[Number(unreadOnly)]).focus({preventScroll:true});
  }
 }
 function schedule(){clearTimeout(timer);if(panel.open||!document.hidden)timer=setTimeout(refresh,panel.open?1800:18000);}
 function motionSettings(){return pendingSetting?.enabled===false?{...server.settings,[pendingSetting.kind]:false}:server.settings??{};}
 function resetSnapshot(){
  request?.abort();request=null;server={};loaded=false;error=false;signalEpoch=-1;
  seen=new Set();cleared=new Set();legacySeen=readLegacyReceipts(owner);
  dispositionWrite=null;legacyWrite=null;confirmation?.abort();limit=pageSize;
  restoreNotificationBadge(toggle);
 }
 async function refresh(){
  if(suspended)return;
  const key=profile();
  if(key!==owner){owner=key;pendingSetting=null;++settingsEpoch;resetSnapshot();}
  if(request||pendingSetting)return;
  const controller=new AbortController(),epoch=settingsEpoch;
  request=controller;
  try{
   const signalTimeout=AbortSignal.any([controller.signal,AbortSignal.timeout(7000)]);
   const result=await fetch('/api/profile/workbench/notifications',{headers:{'x-profile-key':key},signal:signalTimeout,cache:'no-store'});
   if(!result.ok)throw Error('notifications');
   const snapshot=await result.json();
   if(request!==controller||key!==profile()||epoch!==settingsEpoch||pendingSetting)return;
   const time=snapshot.motionReadAt,previousAt=readNotificationBadge(key)?.observedAt;
   if(!Number.isFinite(time)||!Number.isFinite(snapshot.motionObservedAt)||!snapshot.settings||
      !Array.isArray(snapshot.replies)||!Array.isArray(snapshot.runs)||!Array.isArray(snapshot.accounts))throw Error('incomplete notifications');
   if(time<(previousAt??-Infinity)||time<(server.motionReadAt??-Infinity))return;
   server=snapshot;
   mergeDisposition(snapshot.disposition);
   useViewed(key);
   for(const id of snapshot.inView??[]){viewed.add(id);pendingViewed.delete(id);}
   const rows=notificationRows(server,localSources(),{cleared,recentLimit:Infinity}).recent;
   const alert=signal.snapshot({key,time:snapshot.motionObservedAt,readAt:time,rows,settings:motionSettings(),
    isRead:notificationRead,consume:consumeInView,consumeSince:foregroundSince,quiet:signalEpoch!==epoch});
   commitViewed();
   if(alert)motion?.alert();
   signalEpoch=epoch;loaded=true;error=false;migrateLegacy();
  }catch{if(request===controller&&key===profile())error=true;}
  finally{if(request===controller){request=null;paint();schedule();}}
 }
 const topbar=toggle.closest('#workspace-topbar')??toggle;
 const positionPanel=()=>panel.style.setProperty('--notification-panel-top',
   Math.ceil(topbar.getBoundingClientRect().bottom+6)+'px');
 const watchTopbar=motion?new ResizeObserver(positionPanel):null;
 let restorePanelFocus=true;
 function open(trigger){
  if(panel.open)return;
  opener=trigger;painted='';showingSettings=false;showingUpcoming=false;restorePanelFocus=true;
  // The acceptance panel leaves the toolbar in view and available for input.
  if(motion){positionPanel();panel.show();watchTopbar.observe(topbar);}
  else panel.showModal();
  toggle.setAttribute('aria-expanded','true');
  close.focus({preventScroll:true});motion?.panelChanged();paint();void refresh();
 }
 function dismiss(restore=true){
  if(!panel.open)return;
  restorePanelFocus=restore;
  panel.close();
  motion?.panelChanged();
 }
 toggle.onclick=()=>{if(motion&&panel.open)dismiss();else open(toggle);};
 close.onclick=()=>dismiss();
 panel.addEventListener('click',e=>{
  if(motion||e.target!==panel)return;
  const r=panel.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dismiss();
 });
 function escape(e){
  if(e.key!=='Escape'||e.defaultPrevented||(confirmation&&e.target.closest?.('dialog[open]')!==panel))return;
  if(options.matches(':popover-open')){e.preventDefault();e.stopPropagation();optionsSurface.hide();more.focus({preventScroll:true});return;}
  e.preventDefault();e.stopPropagation();
  if(showingSettings){showingSettings=false;paint();settingsButton.focus();}
  else if(showingUpcoming)returnToNotifications();
  else dismiss();

 }
 panel.addEventListener('keydown',escape);
 if(motion){
  document.addEventListener('pointerdown',e=>{
   if(panel.open&&!panel.contains(e.target)&&!toggle.contains(e.target))dismiss(false);
  },{capture:true});
  document.addEventListener('keydown',e=>{
   if(panel.open&&!panel.contains(e.target))escape(e);
  });
 }
 panel.addEventListener('close',()=>{
  if(panel.open)return;
  optionsSurface.hide();confirmation?.abort();watchTopbar?.disconnect();motion?.panelChanged();
  toggle.setAttribute('aria-expanded','false');
  if(restorePanelFocus)opener?.focus({preventScroll:true});
  schedule();
 });
 settingsButton.onclick=()=>{showingSettings=!showingSettings;showingUpcoming=false;content.scrollTop=0;paint();};
 tabs.forEach((b,i)=>b.onclick=()=>{showingSettings=false;showingUpcoming=false;unreadOnly=!!i;limit=pageSize;content.scrollTop=0;paint();});

 document.addEventListener('mail-events-updated',()=>void refresh());
 document.addEventListener('workbench-assistant-reply-rendered',event=>{
  const {id,sessionId,time}=event.detail;
  useViewed();
  const row={id:'reply:'+id,type:'assistant',view:'assistant:'+sessionId,eventTime:time};
  if(!loaded||motionSettings().assistant===false||notificationRead(row.id)||
     server.replies?.some(reply=>reply.id===id))return;
  if(consumeInView(row,true)){commitViewed(true);paint();}
 });
 document.addEventListener('workbench-notifications-changed',event=>{
  const item=event.detail;
  if(item?.finishedAt&&!running.has(item.status)){
    const key=profile(),id=(item.mode==='sync'?'local-sync:':'search:')+item.id;
    useViewed(key);
    const row=notificationRows(server,localSources(),{cleared,recentLimit:Infinity}).recent.find(r=>r.id===id);
    const alert=signal.local({key,row,settings:motionSettings(),isRead:notificationRead,consume:consumeInView});
    commitViewed();
    if(alert)motion?.alert();
  }
  paint();
 });
 addEventListener('storage',e=>{if(e.key===notificationProfileKey||e.key===null){if(owner!==profile())void refresh();}else if(e.key===sourceKey())paint();else if(e.key===legacyReadKey(owner)){legacySeen=readLegacyReceipts(owner);migrateLegacy();paint();}else if(e.key===viewedKey(profile())){useViewed();for(const id of readViewed(viewedProfile))viewed.add(id);paint();}});
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&!panel.open)clearTimeout(timer);else void refresh();});
 addEventListener('pagehide',()=>{suspended=true;request?.abort();request=null;clearTimeout(timer);persistViewed();});
 addEventListener('pageshow',e=>{if(e.persisted){suspended=false;resetSnapshot();void refresh();}});
 afterPrimaryRead(()=>{if(!loaded&&!request&&!suspended)void refresh();});
}