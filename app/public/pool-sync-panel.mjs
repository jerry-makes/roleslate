import {poolElapsedText,poolProgressMetricLabels,poolProgressMetricText,poolProgressStage,poolProgressValues} from './pool-progress.mjs';
// The original stop button and result channel retain their existing handlers.
export function createPoolSyncPanel({progressRow,feedback,stop,onRetry,onRestart}){
 const make=(tag,text,parent,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;parent?.append(n);return n;};
 const panel=make('section',undefined,document.body,'task-progress-floating task-progress-card pool-sync-floating');panel.id='pool-sync-panel';panel.hidden=true;panel.tabIndex=-1;panel.setAttribute('aria-label','岗位池更新详情');
 const header=make('header',undefined,panel),title=make('strong','岗位池更新',header),toggle=make('button','收起',header,'secondary');toggle.type='button';toggle.setAttribute('aria-controls','pool-live-progress');
 installProgressPanelDrag(panel,header);
 const holder=make('div',undefined,panel,'task-card-content');holder.id='pool-live-progress';
 const body=make('div',undefined,holder,'task-card-body'),statusLine=make('div',undefined,body,'task-card-status-line'),stage=make('p','',statusLine,'task-progress-stage');
 const stageCopy=make('span','',stage,'pool-progress-stage-label');
 const clockGroup=make('div',undefined,statusLine,'task-card-clocks');
 const clockStorage='career-pool-update-clock',clockVersion=2;
 const scopes=['full','failed'];
 const clocks=Object.fromEntries(scopes.map(scope=>{
  const label=scope==='failed'?'重试用时':'获取用时';
  const node=make('span',undefined,clockGroup,'task-card-clock');node.hidden=true;node.dataset.clock=scope;node.setAttribute('role','timer');node.setAttribute('aria-label',label);
  const labelNode=make('span',label,node);const value=make('time','00:00:00',node);value.dateTime='PT0S';
  return [scope,{node,value,label,labelNode,start:null,elapsed:null,run:null,finishedAt:null,activeRun:null,segments:0}];
 }));
 const stats=make('dl',undefined,body,'task-progress-stats'),values=new Map(),metricLabels=new Map();
 for(const [key,label,description]of [['found','本轮读取','本轮从来源读取的条数，不是岗位池总数'],['failed','失败来源','含部分读取失败的来源'],['added','新增'],['updated','更新']]){const item=make('div',undefined,stats);if(description)item.title=description;item.dataset.progressMetric=key;metricLabels.set(key,{node:make('dt',label,item),item,description});values.set(key,make('dd','—',item));}
 const resumeNote=make('p','',body,'task-progress-note');resumeNote.dataset.poolResumeNote='';resumeNote.hidden=true;
 progressRow.hidden=false;body.append(progressRow,feedback);feedback.classList.add('task-progress-note');
 const summary=make('div',undefined,body,'pool-result-summary');
 let namesKey='';
 const cacheNote=make('p','最近一次实际检查：',summary,'task-progress-note');
 cacheNote.hidden=true;cacheNote.dataset.poolCacheNote='';
 const cacheTime=make('time','',cacheNote);
 const incompleteNote=make('p','',summary,'task-progress-note');incompleteNote.hidden=true;incompleteNote.dataset.poolCacheCoverage='';
 const cacheDateFormat=new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
 summary.append(resumeNote,feedback);
 const showNames=make('button','查看名单',summary,'pool-resume-names-toggle');showNames.type='button';showNames.hidden=true;
 const namesList=make('ul',undefined,summary,'pool-resume-names');namesList.id='pool-resumed-source-names';namesList.hidden=true;
  showNames.setAttribute('aria-controls',namesList.id);showNames.setAttribute('aria-expanded','false');
  showNames.onclick=()=>{namesList.hidden=!namesList.hidden;showNames.setAttribute('aria-expanded',String(!namesList.hidden));showNames.textContent=namesList.hidden?'查看名单':'收起名单';};
 const actions=make('footer',undefined,holder,'task-progress-actions');
 const sourceActions=make('div',undefined,actions,'pool-progress-source-controls');
 const sources=make('a','查看来源',sourceActions,'ui-action-link secondary');sources.href='/crawler';
 const controls=make('div',undefined,actions,'pool-progress-footer-controls');
 const retryFailed=make('button','重试失败来源',sourceActions,'secondary');retryFailed.id='pool-retry-failed';retryFailed.type='button';retryFailed.hidden=true;retryFailed.disabled=true;
 let runs=[],batch;
 retryFailed.onclick=()=>onRetry('failed',batch?.runId);
 const restart=onRestart?make('button','从头获取',controls,'secondary'):null;
 if(restart){restart.id='pool-restart-fetch';restart.type='button';restart.hidden=true;restart.title='重新读取启用的来源，保留已保存岗位';restart.onclick=onRestart;}
 controls.append(stop);const retry=make('button','继续更新',controls,'secondary');retry.type='button';retry.onclick=()=>onRetry();
 // Keep the live summary out of the toolbar's hit area in short/narrow windows.
 // Explicitly opening details still exposes progress, errors and stop controls.
 const compactViewport=matchMedia('(max-height: 800px), (max-width: 760px)');
 let current=null,expanded=true,dismissed=true,preserveExpansion=false,opener;const active=()=>['starting','running','stopping'].includes(current?.status);
 let timer,runtimeId;
 const timestamp=value=>{const time=Date.parse(value);return Number.isFinite(time)?time:null;};
 const clockFor=scope=>clocks[scope==='failed'?'failed':'full'];
 function setRuntime(id){
  if(runtimeId===id)return;
  runtimeId=id;
  let saved;
  try{saved=JSON.parse(sessionStorage.getItem(clockStorage)??'null');}catch{/* Storage is optional. */}
  for(const scope of scopes){
   const row=id&&saved?.version===clockVersion&&saved?.runtimeId===id?saved?.[scope]:null,clock=clocks[scope];
   clock.elapsed=Number.isSafeInteger(row?.elapsed)&&row.elapsed>=0?row.elapsed:null;
   clock.run=typeof row?.run==='string'?row.run:null;
   clock.activeRun=typeof row?.activeRun==='string'?row.activeRun:null;
   clock.finishedAt=Number.isFinite(row?.finishedAt)?row.finishedAt:null;
   clock.segments=Number.isSafeInteger(row?.segments)&&row.segments>=0?row.segments:0;
   clock.start=null;
  }
  rememberClocks();
 }
 function rememberClocks(){
  try{sessionStorage.setItem(clockStorage,JSON.stringify({runtimeId,version:clockVersion,...Object.fromEntries(scopes.map(scope=>{
   const {elapsed,run,finishedAt,activeRun,segments}=clocks[scope];return [scope,{elapsed,run,finishedAt,activeRun,segments}];
  }))}));}catch{/* Keep their values in this page. */}
 }
 function resetClocks(){for(const clock of Object.values(clocks)){if(clock.elapsed!==null||clock.start!==null)clock.elapsed=0;clock.start=null;clock.activeRun=null;clock.segments=0;}rememberClocks();}
 function paintClocks(){
  clearTimeout(timer);let remaining=Infinity;
  const visible=clockFor(current?.scope);
  for(const clock of Object.values(clocks)){
   const {node,value,start,elapsed:completed}=clock;
   node.hidden=clock!==visible||current?.status!=='idle'&&start===null&&completed===null;
   if(node.hidden)continue;
   const label=(clock.segments+(start!==null?1:0)>1?'累计':'')+clock.label;
   if(clock.labelNode.textContent!==label){clock.labelNode.textContent=label;node.setAttribute('aria-label',label); }
   const elapsed=(completed??0)+(start===null?0:Math.max(0,Date.now()-start)),text=poolElapsedText(elapsed);
   if(value.textContent!==text){value.textContent=text;value.dateTime='PT'+Math.floor(elapsed/1000)+'S';}
   if(start!==null)remaining=Math.min(remaining,Math.max(16,1000-elapsed%1000));
  }
  if(Number.isFinite(remaining)&&!panel.hidden&&expanded)timer=setTimeout(paintClocks,remaining);
 }
 const stageLabel=value=>poolProgressStage(value)+(typeof value.source==='string'&&value.source.trim()?'：'+value.source.trim():'');
 function paint(){
  panel.hidden=!current||dismissed;panel.dataset.active=String(active());panel.dataset.expanded=String(expanded);
  holder.inert=!expanded;toggle.textContent=expanded?(active()?'收起':'关闭'):'查看进度';
  toggle.setAttribute('aria-expanded',String(expanded));
  toggle.setAttribute('aria-label',expanded?(active()?'收起岗位更新详情':'关闭岗位更新详情'):'展开岗位更新详情');
  // This receipt only describes a collection run. Search-only sources can
  // still be enabled and returning matches beside it.
  title.textContent=expanded?'岗位池更新':current?.status==='disabled'?'本轮同步无可用来源':stageLabel(current??{});
  stop.hidden=!active();retry.hidden=active();
  const status=current?.resultStatus??current?.status;
  const stopped=status==='stopped'&&current?.stopReason==='stop_requested';
  const own=runs.find(x=>x.runId===current?.runId);
  batch=own??(stopped?runs[0]:null);
  // Use the existing count for the current receipt. The footer can then
  // retain access to the preceding failure even across a partial stop.
  const count=values.get('failed');
  const earlier=own&&!active()&&poolProgressValues(current).failed>0?runs[runs.indexOf(own)+1]:null;
  if(earlier){
   const link=count.querySelector('a')??make('a',count.textContent);
   link.href='/crawler?failureRun='+encodeURIComponent(own.runId);
   link.title='查看本轮失败来源';
   link.setAttribute('aria-label',link.title+'（'+link.textContent+'）');
   if(!link.isConnected)count.replaceChildren(link);
  }else if(count.firstElementChild)count.textContent=count.textContent;
  retryFailed.textContent=earlier?'重试本轮失败':'重试失败来源';
  const linked=earlier??batch??(!active()?runs[0]:null);
  const prior=linked&&linked.runId!==current?.runId;
  sources.textContent=linked?(prior?'查看上次失败来源（'+linked.failures.length+'）':'查看失败来源'):'查看来源';
  sources.href=linked?'/crawler?failureRun='+encodeURIComponent(linked.runId):'/crawler';
  retryFailed.hidden=active()||(!batch&&!(poolProgressValues(current??{}).failed>0));
  retry.textContent=status==='idle'?'获取岗位':status==='completed'&&!current?.remainingSources&&!current?.stopReason?'再次更新':'继续更新';
  const stoppedByUser=status==='stopped'&&current?.stopReason==='stop_requested';
  if(restart)restart.hidden=active()||current?.scope==='failed'||status!=='stopped'&&status!=='interrupted';
  const resumed=current?.resumedSourceCount;
  resumeNote.hidden=stoppedByUser||!(Number.isSafeInteger(resumed)&&resumed>0);
  resumeNote.textContent=resumeNote.hidden?'':'跳过 '+resumed+' 个此前已读完的招聘来源';
   const names=Array.isArray(current?.resumedSourceNames)?current.resumedSourceNames.filter(name=>typeof name==='string'&&name.trim()):[];
   const key=JSON.stringify(names);
   showNames.hidden=!(resumed>0&&names.length===resumed);
   if(key!==namesKey){
    namesKey=key;namesList.hidden=true;showNames.setAttribute('aria-expanded','false');showNames.textContent='查看名单';
    namesList.replaceChildren(...names.map(name=>make('li',name)));
   }
  paintClocks();
 }
 function open(focus=false){if(!panel.contains(document.activeElement))opener=document.activeElement;dismissed=false;expanded=true;paint();if(focus)panel.focus({preventScroll:true});}
 toggle.onclick=()=>{if(!expanded)expanded=true;else if(active())expanded=false;else{dismissed=true;resetClocks();}paint();if(dismissed)(opener?.isConnected&&!opener.disabled?opener:document.getElementById('discovery-refresh'))?.focus({preventScroll:true});};
 compactViewport.addEventListener('change',()=>{if(compactViewport.matches&&active()&&!dismissed&&expanded&&!preserveExpansion){expanded=false;paint();}});
 panel.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();toggle.click();if(!panel.hidden)toggle.focus();}});
 return {element:panel,open,setRuntime,setRuns(value){runs=value??[];paint();},setRetryDisabled(disabled){retry.disabled=retryFailed.disabled=disabled;if(restart)restart.disabled=disabled;},begin(startedAt,scope,{reattach=false,expandOnStart=false}={}){
  preserveExpansion=expandOnStart;
  const keepExpanded=scope==='failed'&&!panel.hidden&&expanded;
  const clock=clockFor(scope);if(!reattach&&clock.activeRun){clock.activeRun=null;rememberClocks();}
  clock.start=timestamp(startedAt)??Date.now();current={status:'starting',scope};open();if(compactViewport.matches&&!keepExpanded&&!expandOnStart){expanded=false;paint();}
 },setProgress(value,{historical=false}={}){
  const wasActive=active(),previous=current;
  current=value;
  const clock=clockFor(value.scope),started=timestamp(value.startedAt),finished=timestamp(value.finishedAt);
  const sameScope=clockFor(previous?.scope)===clock;
  const run=value.runId??(started!==null&&finished!==null?started+':'+finished:null);
  if(active()){
   if(!wasActive||clock.start===null||started!==null)clock.start=started??Date.now();
   if(value.runId&&clock.activeRun!==value.runId){clock.activeRun=value.runId;rememberClocks();}
  }else{
   // A history replay must never donate its duration to another run or runtime.
   const belongs=Boolean(run&&clock.activeRun===run)||(!historical&&wasActive&&sameScope&&(!run||!clock.activeRun));
   if(belongs&&!value.cacheReused&&started!==null&&finished!==null&&run!==clock.run&&
      (clock.finishedAt===null||finished>clock.finishedAt)){
    clock.elapsed=(clock.elapsed??0)+Math.max(0,finished-started);
    clock.run=run;clock.finishedAt=finished;clock.segments++;
   }else if(belongs&&!value.cacheReused&&!historical&&wasActive&&sameScope&&clock.start!==null&&finished===null){
    clock.elapsed=(clock.elapsed??0)+Math.max(0,Date.now()-clock.start);
    if(run)clock.run=run;
    clock.finishedAt=Date.now();clock.segments++;
   }
   if(belongs){clock.activeRun=null;rememberClocks();}
   clock.start=null;
  }
  stageCopy.textContent=stageCopy.title=value.stopReason==='stop_requested'&&Number.isSafeInteger(value.executedSources)?'已取消 · 已执行 '+value.executedSources+' 个来源':stageLabel(value);panel.dataset.status=value.status;
  const counts=poolProgressValues(value),labels=poolProgressMetricLabels(value);
  for(const [key,node]of values){
   node.textContent=poolProgressMetricText(value,key,counts[key]);
   const label=metricLabels.get(key);
   label.node.textContent=labels[key];
   if(label.description)label.item.title=value.cacheReused?(key==='found'?'沿用上次从来源读取的条数，不是本轮结果':label.description):label.description;
  }
  const coverage=value.cacheCoverage;
  incompleteNote.hidden=!(coverage?.missing>0);
  incompleteNote.textContent=incompleteNote.hidden?'':coverage.total+' 个来源中有 '+coverage.missing+' 个缺少统计。';
  const checked=timestamp(value.cacheCheckedAt);
  cacheNote.hidden=!value.cacheReused||checked===null;
  cacheTime.textContent=cacheNote.hidden?'':cacheDateFormat.format(checked);
  if(cacheNote.hidden)cacheTime.removeAttribute('datetime');else cacheTime.dateTime=value.cacheCheckedAt;
  paint();}};
}

// Keep a manually placed panel within reach as content or window size changes.
export function installProgressPanelDrag(panel,header){
 let origin,preferred;
 const constrain=(value,min,max)=>Math.min(Math.max(value,min),Math.max(min,max));
 const place=()=>{
  if(!preferred||panel.hidden)return;
  const {width,height}=panel.getBoundingClientRect(),gutter=8;
  const left=constrain(preferred.left,Math.min(gutter,Math.max(0,innerWidth-width)),innerWidth-width-gutter);
  const top=constrain(preferred.top,Math.min(gutter,Math.max(0,innerHeight-height)),innerHeight-height-gutter);
  panel.style.setProperty('--pool-panel-left',left+'px');
  panel.style.setProperty('--pool-panel-top',top+'px');
  panel.dataset.moved='true';
 };
 const move=(left,top)=>{preferred={left,top};place();};
 header.tabIndex=0;
 const hint='\u62d6\u52a8\u6807\u9898\u79fb\u52a8\u7a97\u53e3\uff1b\u4e5f\u53ef\u7528\u65b9\u5411\u952e\uff0cHome \u590d\u4f4d';
 header.title=hint;header.setAttribute('aria-description',hint);
 header.addEventListener('pointerdown',event=>{
  if(origin||!event.isPrimary||event.button!==0||event.target.closest('button,a,input,select,textarea'))return;
  const {left,top}=panel.getBoundingClientRect();
  origin={id:event.pointerId,x:event.clientX,y:event.clientY,left,top};
  header.setPointerCapture(event.pointerId);
 });
 header.addEventListener('pointermove',event=>{
  if(origin?.id!==event.pointerId)return;
  const dx=event.clientX-origin.x,dy=event.clientY-origin.y;
  if(!panel.hasAttribute('data-dragging')&&Math.hypot(dx,dy)<4)return;
  panel.dataset.dragging='true';
  move(origin.left+dx,origin.top+dy);
 });
 for(const type of ['pointerup','pointercancel','lostpointercapture']){
  header.addEventListener(type,event=>{
   if(origin?.id!==event.pointerId)return;
   origin=null;delete panel.dataset.dragging;
  });
 }
 header.addEventListener('keydown',event=>{
  if(event.target!==header||event.altKey||event.ctrlKey||event.metaKey)return;
  const direction={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
  if(!direction&&event.key!=='Home')return;
  event.preventDefault();
  if(event.key==='Home'){preferred=null;delete panel.dataset.moved;return;}
  const {left,top}=panel.getBoundingClientRect(),step=event.shiftKey?40:16;
  move(left+direction[0]*step,top+direction[1]*step);
 });
 new ResizeObserver(place).observe(panel);
 window.addEventListener('resize',place);
}
