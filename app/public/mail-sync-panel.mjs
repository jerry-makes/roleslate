import {installProgressPanelDrag} from './pool-sync-panel.mjs';
import {poolElapsedText} from './pool-progress.mjs';
import {setNotificationView} from './notification-center.mjs';
import {showResultToast} from './ui-surfaces.mjs';
import {reducedSurfaceMotion} from './surface-motion.mjs';
// One persistent non-modal surface. No mail content, credentials or fake timers
// are used here; counters and terminal results come from the existing service.
export function createMailSyncPanel({stages,identity,stop,retry,refresh}){
 const make=(tag,text,parent,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;parent?.append(n);return n;};
 const panel=make('section',undefined,document.body,'task-progress-floating task-progress-card');panel.hidden=true;panel.id='mail-sync-panel';panel.setAttribute('aria-label','邮箱同步详情');panel.tabIndex=-1;
 const header=make('header',undefined,panel),title=make('strong','同步详情',header),toggle=make('button','收起',header,'secondary');toggle.type='button';toggle.setAttribute('aria-controls','mail-live-progress');installProgressPanelDrag(panel,header);
 const holder=make('div',undefined,panel,'task-card-content');holder.id='mail-live-progress';const body=make('div',undefined,holder,'task-card-body');let expanded=true,dismissed=false,pollError=false,timer,opener,view={accounts:[],syncs:[],connections:[]};const rows=new Map();
 const filters=make('div',undefined,holder,'mail-sync-filters');holder.prepend(filters);
 body.tabIndex=0;body.setAttribute('aria-label','各邮箱同步结果');
 const all=make('button','全部',filters,'secondary'),issues=make('button','需处理',filters,'secondary');
 const empty=make('p','暂无需要处理的账户',body,'mail-sync-empty');empty.hidden=true;
 const clear=make('button','清除已结束',filters,'secondary mail-sync-clear');
 clear.title='仅清除已结束的显示记录，保留邮箱和邮件';
 all.type=issues.type=clear.type='button';let issuesOnly=false;
 function forget(id){
  const entry=rows.get(id);if(!entry||pending(entry))return;
  if(entry.element){setNotificationView(entry.element,null);entry.element.remove();}
  rows.delete(id);
 }
 clear.onclick=()=>{
  for(const [id,entry] of rows)if(!issuesOnly||problem(entry))forget(id);
  issuesOnly=false;paint();
  (rows.size?all:document.querySelector('[data-mail-sync]'))?.focus({preventScroll:true});
 };
 const problem=entry=>entry.status==='failed'||entry.status==='partial';
 all.onclick=()=>{issuesOnly=false;paint();};issues.onclick=()=>{issuesOnly=true;paint();};
 const signature=a=>JSON.stringify([a?.lastSync,a?.lastSyncedAt,a?.lastFailure]);
 const pending=entry=>['starting','accepted','running','unknown'].includes(entry.status);
 const set=(n,value)=>{if(n.textContent!==String(value))n.textContent=String(value);};
 function show(focus=false){if(!panel.contains(document.activeElement))opener=document.activeElement;dismissed=false;expanded=true;paint();if(focus)panel.focus({preventScroll:true});}
 function paint(){
  clearTimeout(timer);const active=[...rows.values()].filter(pending).length;panel.hidden=!rows.size||dismissed;panel.dataset.expanded=String(expanded);panel.dataset.active=String(!!active);holder.inert=!expanded;
  set(title,expanded?'同步邮件':active?active+' 项邮箱同步进行中':'同步结果');set(toggle,expanded?(active?'收起':'关闭'):'查看详情');toggle.setAttribute('aria-label',expanded?(active?'收起同步详情':'关闭同步详情'):'展开同步详情');toggle.setAttribute('aria-expanded',String(expanded));
  const count=[...rows.values()].filter(problem).length;
  clear.disabled=issuesOnly?!count:rows.size===active;set(clear,issuesOnly?'清除需处理记录':'清除已结束');
  empty.hidden=!issuesOnly||count>0;
  set(all,'全部 '+rows.size);set(issues,'需处理 '+count);
  all.setAttribute('aria-pressed',String(!issuesOnly));issues.setAttribute('aria-pressed',String(issuesOnly));
  for(const [id,entry]of rows){
   let box=entry.element;
   if(!box){box=make('article',undefined,body,'mail-sync-operation');entry.element=box;box.dataset.accountProgress=id;
    const name=make('strong','',box),line=make('div',undefined,box,'task-card-status-line'),status=make('p','',line,'task-progress-stage mail-sync-stage');status.role='status';const time=make('span',undefined,line,'task-card-clock');time.setAttribute('role','timer');time.setAttribute('aria-label','同步用时');make('span','同步用时',time);const elapsed=make('time','',time);const meter=make('progress',undefined,box);meter.setAttribute('aria-label','已处理邮件');
    const stats=make('dl',undefined,box,'task-progress-stats'),values={};for(const [key,label]of [['processed','已处理'],['added','新增邮件'],['duplicates','重复邮件'],['recruitment','招聘通知']]){const item=make('div',undefined,stats);make('dt',label,item);values[key]=make('dd','',item);}
    const note=make('p','',box,'mail-sync-note task-progress-note'),failure=make('p','',box,'mail-sync-error'),actions=make('footer',undefined,box,'mail-sync-actions task-progress-actions');
    const halt=make('button','停止同步',actions,'secondary mail-sync-stop'),again=make('button','重新同步',actions,'secondary'),check=make('button','刷新进度',actions,'secondary');for(const button of [halt,again,check])button.type='button';
    halt.onclick=async()=>{halt.disabled=true;entry.error=null;entry.stopping=true;paint();try{await stop(id);await refresh();}catch(e){entry.error=e.message;}finally{entry.stopping=false;paint();}};
    const remove=make('button','移除记录',actions,'secondary mail-sync-remove');remove.type='button';remove.title='只移除本次显示记录';
    remove.onclick=()=>{forget(id);paint();(rows.size?(issuesOnly?issues:all):document.querySelector('[data-mail-sync]'))?.focus({preventScroll:true});};
    again.onclick=()=>retry(id);check.onclick=async()=>{try{await refresh();}catch(e){entry.error=e.message;paint();}};entry.fields={name,status,meter,stats,values,note,time,elapsed,failure,halt,again,check,remove};
   }
   const f=entry.fields,a=view.accounts.find(a=>a.id===id),live=entry.live,result=entry.result,isPending=pending(entry),counts=live??result;
   const hide=issuesOnly&&!problem(entry);
   if(hide&&box.contains(document.activeElement))issues.focus({preventScroll:true});
   const prior=box.dataset.status,stage=f.status.textContent;
   box.hidden=hide;set(f.name,identity(a,id));box.dataset.status=entry.status;
   f.remove.hidden=isPending;
   const kind=live?.kind??entry.kind,verb=kind==='connection'?'连接测试':kind==='body'?'读取正文':'同步邮件';
   const began=live?.startedAt??result?.startedAt??entry.startedAt;
   setNotificationView(box,kind==='sync'&&began&&expanded&&!hide&&!panel.hidden?'mail:'+id+':'+began:null);
   set(f.status,pollError&&isPending?'暂时无法更新进度，正在重试。':entry.stopping||live?.stopping?'正在停止，等待已开始的保存完成…':live?(stages[live.stage]??verb+'进行中…'):entry.status==='starting'?'正在请求同步…':entry.status==='accepted'?'已开始，正在读取同步进度…':entry.status==='unknown'?'请求结果尚未确认，正在核对进度…':entry.status==='finished'?verb+'已结束，请查看处理结果。':entry.status==='completed'?(a?.hasMore&&entry.kind!=='body'&&entry.kind!=='connection'?'还有邮件未同步':'同步完成'):entry.status==='cancelled'?'同步已停止':entry.status==='partial'?'同步部分完成':'同步未完成');
   if(!hide&&expanded&&!panel.hidden&&prior&&(prior!==entry.status||stage!==f.status.textContent)){
    entry.motion?.cancel();
    if(!reducedSurfaceMotion())entry.motion=f.status.animate([{opacity:.5,translate:'0 2px'},{opacity:1,translate:'0 0'}],{duration:150,easing:'ease-out'});
   }
   const sync=(!live||live.kind==='sync')&&counts;f.stats.hidden=!sync;
   for(const key of Object.keys(f.values))set(f.values[key],Number.isSafeInteger(counts?.[key])?counts[key]+' 封':'—');
   const total=live?.total;f.meter.hidden=!live||live.kind!=='sync'||!Number.isSafeInteger(total)||total<=0;if(!f.meter.hidden){f.meter.max=total;f.meter.value=Math.min(total,live.processed??0);}
   set(f.note,live?.kind==='sync'?(Number.isSafeInteger(total)?'本次待处理 '+total+' 封':'本次总数尚待服务器返回')+(live.source?'（'+live.source+'）':''):entry.status==='cancelled'?'已读取的邮件保留。':'');f.note.hidden=!f.note.textContent;
   const started=Date.parse(live?.startedAt??result?.startedAt??entry.startedAt),finished=Date.parse(result?.finishedAt??entry.finishedAt);const duration=(isPending?Date.now():finished)-started;f.time.hidden=!Number.isFinite(duration);if(!f.time.hidden){set(f.elapsed,poolElapsedText(duration));f.elapsed.dateTime='PT'+Math.floor(Math.max(0,duration)/1000)+'S';}
   set(f.failure,entry.error??'');f.failure.hidden=!entry.error;f.halt.hidden=!live;set(f.halt,live?.kind==='body'?'停止读取':live?.kind==='connection'?'停止连接测试':'停止同步');f.halt.disabled=entry.stopping||!!live?.stopping;
   f.again.hidden=isPending||!a?.authorized||a.lastStatus==='reauthorize'||live?.kind==='body'||entry.kind==='body'||entry.kind==='connection';set(f.again,entry.status==='partial'||entry.status==='cancelled'||a?.hasMore?'继续同步':'重新同步');f.check.hidden=entry.status!=='unknown'&&!pollError;
  }
  if(active&&expanded&&!panel.hidden)timer=setTimeout(paint,1000);
 }
 toggle.onclick=()=>{if(!expanded)expanded=true;else if([...rows.values()].some(pending))expanded=false;else dismissed=true;paint();if(dismissed)(opener?.isConnected&&!opener.disabled?opener:document.querySelector('[data-mail-sync]'))?.focus({preventScroll:true});};
 panel.addEventListener('keydown',event=>{if(event.key==='Escape'&&expanded){event.preventDefault();event.stopPropagation();toggle.click();if(!panel.hidden)toggle.focus();}});
 return {
  open:show,
  pending:id=>id?pending(rows.get(id)??{}):[...rows.values()].some(pending),
  begin(id){const a=view.accounts.find(a=>a.id===id),old=rows.get(id);if(old?.element?.contains(document.activeElement)) (issuesOnly?issues:all).focus({preventScroll:true});
    // Keep the same card and handlers in place on retry. The token distinguishes
    // this request from a delayed response to an older operation on that card.
    const attempt=Symbol(),entry=old??{};
    Object.assign(entry,{attempt,status:'starting',baseline:signature(a),previousStart:a?.lastSync?.startedAt,
      kind:'sync',notified:false,result:null,live:null,startedAt:null,finishedAt:null,error:null,stopping:false});
    rows.set(id,entry);pollError=false;issuesOnly=false;show();return attempt;},
  accepted(id,attempt){const e=rows.get(id);if(e?.attempt!==attempt||e?.status!=='starting')return;e.status='accepted';paint();},
  rejected(id,error,attempt){const e=rows.get(id);if(e?.attempt!==attempt||!e||!pending(e))return;e.status=error.uncertain?'unknown':'failed';e.error=[error.message,error.failure?.nextAction].filter(Boolean).join(' ');show();},
  unavailable(){pollError=true;paint();},
  update(value){
   // Binding tests live in the wizard. A new connection has no account ID;
   // it must not become a permanent, anonymous sync result.
   view=value;pollError=false;const flights=[...(value.syncs??[]),...(value.connections??[]).filter(f=>f.accountId)],seen=new Set();
   for(const live of flights){const id=live.accountId;let entry=rows.get(id);
    if(live.kind==='sync'&&live.startedAt&&(entry?.previousStart===live.startedAt||entry?.result?.startedAt===live.startedAt&&!pending(entry)))continue;
    seen.add(id);if(!entry){entry={};rows.set(id,entry);if(panel.hidden){dismissed=false;expanded=false;}}if(entry.status!=='running'){entry.error=null;entry.result=null;entry.notified=false;}entry.status='running';entry.live=live;entry.kind=live.kind;entry.startedAt=live.startedAt;}
   for(const [id,e]of rows){if(seen.has(id))continue;const a=value.accounts.find(a=>a.id===id);e.live=null;
    if(!pending(e)){if(!a)forget(id);continue;}
    if(e.kind!=='sync'){e.status='finished';forget(id);continue;}
    const result=a?.lastSync;
    if(result&&(!e.previousStart||result.startedAt!==e.previousStart)&&result.status!=='running'&&(e.startedAt?result.startedAt===e.startedAt:signature(a)!==e.baseline)){e.status=result.status;e.result=result;e.error=a.lastFailure?[a.lastFailure.message,a.lastFailure.nextAction].filter(Boolean).join(' '):(result.status==='failed'||result.status==='partial'?a.lastError:null);}
    else if(!a){e.status='failed';e.error='邮箱连接已移除，无法继续核对。';}
    else if(e.status==='running'){e.status='unknown';}
   }
   for(const [id,e] of rows){
    if(pending(e)||e.notified||e.kind!=='sync')continue;
    e.notified=true;
    // Expanded cards already present the complete result. A second persistent
    // error above them would cover the account controls at small widths.
    if(expanded&&!dismissed&&(!issuesOnly||problem(e)))continue;
    const more=view.accounts.find(a=>a.id===id)?.hasMore;
    const message=e.status==='completed'?(more?'还有邮件未同步':'邮件同步完成'):e.status==='cancelled'?'同步已停止':'同步未完成，请查看同步详情';
    showResultToast(message,{error:problem(e),persistent:false});
   }
   paint();
  }
 };
}
