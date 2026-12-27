// @ts-check
/** @import {Operation, SyncActions, SyncView, SyncFailure} from '../../ui/src/MailSyncState.ts' */
/** @typedef {ReturnType<typeof createMailOperation>} Card */
/** @typedef {Operation & {element?:HTMLElement, card?:Card, stage?:HTMLElement, motion?:Animation}} Row */
import {
 createMailOperation, beginSync, acceptSync, rejectSync,
 mailPending as pending, mailProblem as problem, reconcileSyncs
} from './appearance-page.mjs';
import {installProgressPanelDrag} from './pool-sync-panel.mjs';
import {poolElapsedText} from '/pool-progress.mjs';
import {setNotificationView} from './notification-center.mjs';
import {showResultToast} from './ui-surfaces.mjs';
import {reducedSurfaceMotion} from './surface-motion.mjs';
// One persistent non-modal surface. No mail content, credentials or fake timers
// are used here; counters and terminal results come from the existing service.
/** @param {SyncActions} options */
export function createMailSyncPanel({stages,identity,stop,retry,refresh}){
 /** @template {keyof HTMLElementTagNameMap} K @param {K} tag @param {string|undefined} text @param {HTMLElement} parent @param {string} [cls] */
 const make=(tag,text,parent,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;parent?.append(n);return n;};
 const panel=make('section',undefined,document.body,'task-progress-floating task-progress-card');panel.hidden=true;panel.id='mail-sync-panel';panel.setAttribute('aria-label','邮箱同步详情');panel.tabIndex=-1;
 const header=make('header',undefined,panel),title=make('strong','同步详情',header),toggle=make('button','收起',header,'secondary');toggle.type='button';toggle.setAttribute('aria-controls','mail-live-progress');installProgressPanelDrag(panel,header);
 const holder=make('div',undefined,panel,'task-card-content');holder.id='mail-live-progress';const body=make('div',undefined,holder,'task-card-body');
 let expanded=true,dismissed=false,pollError=false;
 /** @type {ReturnType<typeof setTimeout>|undefined} */
 let timer;
 /** @type {Element|null|undefined} */
 let opener;
 /** @type {SyncView} */
 let view={accounts:[],syncs:[],connections:[]};
 /** @type {Map<string,Row>} */
 const rows=new Map();
 const syncButton=()=>focusTarget(document.querySelector('[data-mail-sync]'));
 /** @param {Element|null} target */
 const focusTarget=target=>/** @type {HTMLElement|null} */(target);
 const filters=make('div',undefined,holder,'mail-sync-filters');holder.prepend(filters);
 body.tabIndex=0;body.setAttribute('aria-label','各邮箱同步结果');
 const all=make('button','全部',filters,'secondary'),issues=make('button','需处理',filters,'secondary');
 const empty=make('p','暂无需要处理的账户',body,'mail-sync-empty');empty.hidden=true;
 const clear=make('button','清除已结束',filters,'secondary mail-sync-clear');
 clear.title='仅清除已结束的显示记录，保留邮箱和邮件';
 all.type=issues.type=clear.type='button';let issuesOnly=false;
 /** @param {string} id */
 function forget(id){
  const entry=rows.get(id);if(!entry||pending(entry))return;
  if(entry.element&&entry.card){setNotificationView(entry.element,null);entry.card.dispose();entry.element.remove();}
  rows.delete(id);
 }
 clear.onclick=()=>{
  for(const [id,entry] of rows)if(!issuesOnly||problem(entry))forget(id);
  issuesOnly=false;paint();
  (rows.size?all:syncButton())?.focus({preventScroll:true});
 };
 all.onclick=()=>{issuesOnly=false;paint();};issues.onclick=()=>{issuesOnly=true;paint();};
 /** @param {Node} n @param {string|number} value */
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
    entry.card=createMailOperation(box,{
     async halt(button){
      button.disabled=true;entry.error=null;entry.stopping=true;paint();
      try{await stop(id);await refresh();}catch(e){entry.error=/** @type {Error} */(e).message;}finally{entry.stopping=false;paint();}
     },
     retry:()=>retry(id),
     async check(){try{await refresh();}catch(e){entry.error=/** @type {Error} */(e).message;paint();}},
     remove(){
      forget(id);paint();
      (rows.size?(issuesOnly?issues:all):syncButton())?.focus({preventScroll:true});
     }
    });
   }
   const a=view.accounts.find(a=>a.id===id),isPending=pending(entry),hide=issuesOnly&&!problem(entry);
   if(hide&&box.contains(document.activeElement))issues.focus({preventScroll:true});
   const prior=box.dataset.status,stage=entry.stage?.textContent;
   box.hidden=hide;box.dataset.status=entry.status;
   const kind=entry.live?.kind??entry.kind;
   const began=entry.live?.startedAt??entry.result?.startedAt??entry.startedAt;
   setNotificationView(box,kind==='sync'&&began&&expanded&&!hide&&!panel.hidden?'mail:'+id+':'+began:null);
   entry.stage=/** @type {Card} */(entry.card).render({entry,account:a,name:identity(a,id),isPending,stages,pollError,formatTime:poolElapsedText});
   if(!hide&&expanded&&!panel.hidden&&prior&&(prior!==entry.status||stage!==entry.stage.textContent)){
    entry.motion?.cancel();
    if(!reducedSurfaceMotion())entry.motion=entry.stage.animate([{opacity:.5,translate:'0 2px'},{opacity:1,translate:'0 0'}],{duration:150,easing:'ease-out'});
   }
  }
  if(active&&expanded&&!panel.hidden)timer=setTimeout(paint,1000);
 }
 toggle.onclick=()=>{if(!expanded)expanded=true;else if([...rows.values()].some(pending))expanded=false;else dismissed=true;paint();if(dismissed)(opener?.isConnected&&!('disabled' in opener&&opener.disabled)?focusTarget(opener):syncButton())?.focus({preventScroll:true});};
 panel.addEventListener('keydown',event=>{if(event.key==='Escape'&&expanded){event.preventDefault();event.stopPropagation();toggle.click();if(!panel.hidden)toggle.focus();}});
 return {
  open:show,
  /** @param {string} [id] */
  pending:id=>id?pending(rows.get(id)):[...rows.values()].some(pending),
  /** @param {string} id */
  begin(id){const a=view.accounts.find(a=>a.id===id),old=rows.get(id);if(old?.element?.contains(document.activeElement)) (issuesOnly?issues:all).focus({preventScroll:true});
    const {entry,attempt}=beginSync(old,a);
    rows.set(id,entry);pollError=false;issuesOnly=false;show();return attempt;},
  /** @param {string} id @param {symbol} attempt */
  accepted(id,attempt){if(acceptSync(rows.get(id),attempt))paint();},
  /** @param {string} id @param {SyncFailure} error @param {symbol} attempt */
  rejected(id,error,attempt){if(rejectSync(rows.get(id),error,attempt))show();},
  unavailable(){pollError=true;paint();},
  /** @param {SyncView} value */
  update(value){
   view=value;pollError=false;
   if(reconcileSyncs(rows,value,forget)&&panel.hidden){dismissed=false;expanded=false;}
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
