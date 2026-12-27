import type {agentHistoryMotion} from './AgentHistoryMotion';
import {mountView} from './mount-rows';
import {agentConfiguration,bindComposer,bindSendHints,renderConfigButton} from './AgentComposer';
import {mountSessionHistory} from './SessionHistory';
import {bindHistoryLayout,conversationViewport,mountHistoryFrame} from './ConversationViewport';
import type {
  Context,Move,Order,Session,sessionContext,sessionDisplayNames,orderedSessionHistory,
  sessionHistoryView,sessionHistoryGroup
} from '../../app/public/agent-scenes.mjs';

type History = Parameters<typeof mountSessionHistory>[1];
type Chat = Omit<Session,'messages'> & {
  messages:Array<Session['messages'][number] & {text:string}>;
};
type Snapshot = {sessions:Chat[];historyOrder?:Order;running?:{sessionId:string}|null};
type Ordering = ReturnType<ReturnType<typeof agentHistoryMotion>['installAgentHistoryOrder']>;
type Surface = {
  panel:HTMLElement; header:HTMLElement; heading:HTMLElement; contextLabel:HTMLElement;
  sessionBar:HTMLElement; fresh:HTMLButtonElement; historyActions:HTMLElement; editor:HTMLFormElement;
  historyNotice:HTMLElement; feed:HTMLElement; status:HTMLElement; notice:HTMLElement;
  form:HTMLFormElement; input:HTMLTextAreaElement; actions:HTMLElement; config:HTMLButtonElement;
  rename:HTMLButtonElement & {sessionTarget?:string|null;uiOpener?:HTMLElement|null};
  remove:History['remove']; deletionBlocked:History['blocked']; setPinned:History['setPinned'];
  select:History['select']; reorder(move:Move):Promise<{historyOrder:Order}>;
};
type Services = ReturnType<typeof agentHistoryMotion> & {
  installHistoryScroll(list:HTMLElement):void;
  closeIcon(button:HTMLButtonElement,name:string):void;
  tutorial():boolean;
  beginRegionRead(feed:HTMLElement,options:{label:string}):()=>void;
  sceneLabel(context:Context):string;
  overflowTitle(heading:HTMLElement):void;
  label(target:HTMLElement,text:string,query:string):void;
  anchor:History['anchor']; afterExit:History['afterExit'];
  sessionContext:typeof sessionContext; sessionDisplayNames:typeof sessionDisplayNames;
  sessionHistoryView:typeof sessionHistoryView; orderedSessionHistory:typeof orderedSessionHistory;
  sessionHistoryGroup:typeof sessionHistoryGroup;
};

function node<K extends keyof HTMLElementTagNameMap>(tag:K,text?:string,parent?:HTMLElement) {
  const element=document.createElement(tag);
  if (text!==undefined) element.textContent=text;
  parent?.append(element);
  return element;
}

function showReadError(feed:HTMLElement,message:string) {
  feed.dataset.readState='error';
  feed.replaceChildren();
  const error=node('div',undefined,feed);
  error.className='agent-read-state';
  error.setAttribute('role','alert');
  mountView(error,<><h2>会话暂时无法读取</h2><p>{message}</p></>);
}

export function bindAgentWorkspace(surface:Surface,services:Services) {
  const {panel,header,heading,contextLabel,sessionBar,fresh,historyActions,editor,historyNotice,
    feed,status,notice,form,input,actions,config,rename,remove,deletionBlocked,setPinned,reorder,select}=surface;
  const {installHistoryScroll,closeIcon,tutorial,installAgentHistoryOrder,orderedSessionHistory,
    sessionHistoryGroup,sessionDisplayNames,beginRegionRead,sessionHistoryView,sessionContext,overflowTitle,
    sceneLabel,replaceAgentHistory,label:labelTitle,anchor,afterExit}=services;
 const root=panel.closest('main')!;root.classList.add('assistant-a-page');panel.classList.add('agent-a-workspace');
 const sidebar=node('aside');sidebar.id='agent-sessions';sidebar.setAttribute('aria-label','会话记录');
 const toggle=node('button');toggle.id='agent-history-toggle';toggle.type='button';toggle.className='secondary';
 const {top,count,filters,search,list,orderHelp,orderStatus}=mountHistoryFrame(sidebar,fresh,toggle);
 installHistoryScroll(list);
 let ordering:Ordering;
 const chat=node('section');chat.className='agent-chat';chat.setAttribute('aria-label','当前对话');panel.replaceChildren(sidebar,chat);
 toggle.setAttribute('aria-controls',sidebar.id);header.prepend(toggle);header.className='agent-chat-header';
 const identity=node('div');identity.className='agent-current-session';identity.append(heading);const contextCopy=node('p','全局对话',identity);toggle.after(identity);
 chat.append(header,historyNotice,feed);feed.tabIndex=0;feed.setAttribute('role','log');heading.textContent='新的求职对话';contextLabel.hidden=sessionBar.hidden=historyActions.hidden=editor.hidden=true;notice.hidden=true;
 const composer=node('div',undefined,chat);composer.className='agent-composer';status.setAttribute('aria-live','polite');composer.append(status);const retry=node('button','重新读取',composer);retry.type='button';retry.className='agent-read-retry';retry.hidden=true;composer.append(form);actions.classList.add('agent-compose-actions');
 renderConfigButton(config);actions.prepend(config);
 const connection=agentConfiguration(config,()=>input.dispatchEvent(new Event('input')));void connection.refresh();

 input.rows=1;input.placeholder='询问岗位 简历或求职安排';input.removeAttribute('title');input.removeAttribute('aria-describedby');const send=actions.querySelector<HTMLButtonElement>('button[type=submit]')!;send.setAttribute('aria-label','发送');
 send.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20V4m-6 6 6-6 6 6"/></svg>';
 bindSendHints(actions,send);
 const closeSidebar=node('button','',top);closeSidebar.type='button';closeSidebar.className='secondary agent-history-close';closeIcon(closeSidebar,'收起会话记录');
 const {isCollapsed,selected}=bindHistoryLayout({
   panel,sidebar,chat,toggle,fresh,closeSidebar,cancelOrder:()=>ordering?.cancel(),tutorial
 });
 const {resize,welcome}=bindComposer(input,form,feed);
 const viewport=conversationViewport(feed,chat,composer);
 let finishRead=()=>{};
 let disposeHistory:(()=>void)|undefined;
 let signature='',lastQuery='';
 let lastData:Snapshot|undefined, lastActive:string|null=null;
 let lastHasPins:boolean|undefined, pendingMove:Move|null=null;
 ordering=installAgentHistoryOrder(list,{
  canMove:()=>!search.value.trim()&&!pendingMove&&!isCollapsed(),
  async commit(move){
   pendingMove=move;
   let saved=false;
   try{
    const result=await reorder(move);
    if(lastData)lastData.historyOrder=result.historyOrder;
    saved=true;
   }catch{orderStatus.textContent='未能保存顺序，已恢复原位。';}
   finally{
    pendingMove=null;
    if(lastData)controller.update(lastData,lastActive);
   }
   if(saved&&lastData){
    const group=orderedSessionHistory(lastData.sessions,lastData.historyOrder).filter(session=>sessionHistoryGroup(session)===move.group);
    const index=group.findIndex(session=>session.id===move.sessionId);
    if(index>=0){
     const name=sessionDisplayNames(lastData.sessions).get(move.sessionId);
     orderStatus.textContent='已将「'+name+'」移到'+(move.group==='pinned'?'置顶':'最近')+'第 '+(index+1)+' 项。';
    }
   }
  }
 });
 const titleSizes=new ResizeObserver(entries=>{
  for(const {target:label} of entries)label.toggleAttribute('data-clipped',label.clientWidth>0&&label.scrollWidth>label.clientWidth);
 });
 const applyFilter=()=>{signature='';if(lastData)controller.update(lastData,lastActive);};search.oninput=applyFilter;
 const controller={resize,canSend:()=>connection.available!==false,
  captureViewport:(id:string|null)=>viewport.capture(id),
  restoreViewport(state:ReturnType<typeof viewport.capture>,older:boolean,latest?:()=>void){finishRead();feed.removeAttribute('data-read-state');viewport.restore(state,older,latest);},
  goLatest:viewport.goLatest,
  selecting(){feed.removeAttribute('data-notification-view');},
  loading(){feed.removeAttribute('data-notification-view');if(feed.dataset.readState==='loading')return;feed.dataset.readState='loading';feed.replaceChildren();finishRead=beginRegionRead(feed,{label:'正在读取会话'});},
  readError(message:string,reload:()=>Promise<void>){
   feed.removeAttribute('data-notification-view');
   finishRead();
   status.textContent=feed.dataset.readState?'':message;
   status.dataset.state='failed';
   retry.hidden=false;
   retry.onclick=()=>{
    retry.disabled=true;
    void Promise.resolve(reload()).finally(()=>{retry.disabled=false;});
   };
   if(feed.dataset.readState)showReadError(feed,message);
  },
  empty(){finishRead();feed.removeAttribute('data-read-state');welcome();},
  update(data:Snapshot,active:string|null){
   const {names,query,visible,pinned,recent}=sessionHistoryView(data.sessions,data.historyOrder,search.value,pendingMove);
   lastData=data;lastActive=active;retry.hidden=true;
   const current=data.sessions.find(s=>s.id===active),ctx=sessionContext(current);
   heading.textContent=(active===null?undefined:names.get(active))??'新的求职对话';overflowTitle(heading);contextCopy.textContent=sceneLabel(ctx??{page:'/assistant'});
   const running=data.running?.sessionId===active?data.running:null,last=current?.messages.at(-1),failed=last?.role==='event'&&/失败|未完成|异常|请先|未执行|上限|未启用|尚未适配|拒绝/.test(last.text);status.textContent='';status.dataset.state=running?'running':failed?'failed':'idle';
   const next=JSON.stringify([data.sessions.length,visible.map(s=>[s.id,names.get(s.id),!!s.pinned,deletionBlocked(s.id)]),search.value]);
   const hasPins=data.sessions.some(s=>s.pinned),allowMotion=!query&&!lastQuery&&!isCollapsed();
   const animatePins=lastHasPins!==undefined&&hasPins!==lastHasPins;
   lastHasPins=hasPins;lastQuery=query;
   count.textContent=data.sessions.length+' 条';filters.hidden=data.sessions.length===0;
   if(next===signature){
    ordering.synchronize('pinned',pinned);
    ordering.synchronize('recent',recent);
    const previous=list.querySelector('[aria-current=true]'),chosen=active?list.querySelector('[data-session="'+CSS.escape(active)+'"] .agent-session-select'):null;
    if(previous!==chosen){previous?.setAttribute('aria-current','false');chosen?.setAttribute('aria-current','true');}
    return;
   }
   ordering.cancel();
   signature=next;
   const top=list.scrollTop,focus=document.activeElement;
   const focusedId=list.contains(focus)?focus!.closest<HTMLElement>('[data-session]')?.dataset.session:null;
   const focusOnMenu=!!focusedId&&!!focus!.closest('.agent-session-menu');
   titleSizes.disconnect();
   replaceAgentHistory(list,()=>{
    disposeHistory?.();
    // A previous pin transition may have left an inert outgoing clone.
    list.replaceChildren();
    disposeHistory=mountSessionHistory(list,{
     active,names,pinned,recent,query,count:data.sessions.length,orderHelp:orderHelp.id,
     label(label,name){
      labelTitle(label,name,search.value);
     },
     blocked:deletionBlocked,
     select(id){
      select(id);
      selected();
     },
     setPinned,
     rename(id,opener){rename.sessionTarget=id;rename.uiOpener=opener;rename.click();},
     remove,
     reset(){search.value='';applyFilter();search.focus({preventScroll:true});},
     anchor,afterExit
    });
   },{hasPinned:pinned.length>0,animatePins,allowMotion});
   list.scrollTop=top;
   for(const label of list.querySelectorAll('.agent-session-title'))titleSizes.observe(label);
   if(focusedId){
    const row=list.querySelector('[data-session="'+CSS.escape(focusedId)+'"]');
    const target=row&&row.querySelector<HTMLElement>(focusOnMenu?'summary':'.agent-session-select');
    (target?.checkVisibility()?target:search).focus({preventScroll:true});
   }
  }
 };controller.loading();return controller;
}
