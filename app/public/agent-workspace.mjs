import {highlightSearch} from './search-highlight.mjs';
import {overflowTitle} from './text-overflow-title.mjs';
import {afterSurfaceExit} from './surface-motion.mjs';
import {tutorialPreview} from './product-tour-topics.mjs';
import {beginRegionRead} from './read-state.mjs';
// Global presentation only; agent-client owns sessions, authorization and requests.
import {AGENT_SCENES,sessionContext,sessionDisplayNames,orderedSessionHistory,moveSessionInHistory,sessionHistoryGroup} from './agent-scenes.mjs';
import {installAgentHistoryOrder,replaceAgentHistory} from './agent-history-motion.mjs';
import {anchoredPopover,closeIcon,installHistoryScroll} from './ui-surfaces.mjs';
const names={'/assistant':'全局对话','/roles':'探索方向','/profile':'我的经历','/preparation':'简历','/my-jobs':'我的岗位','/opportunities':'岗位池','/mailbox':'招聘邮箱','/organizer':'日程','/automations':'自动化','/settings':'设置','/ai-models':'AI 配置'};
const sceneLabel=ctx=>ctx?.resumeName??ctx?.title??names[ctx?.page]??AGENT_SCENES[ctx?.page]?.scope??'原会话';
const node=(tag,text,parent)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;parent?.append(n);return n;};
const glyph=path=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>';
const sparkle='m12 3 2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z';
export function agentConfiguration(config,onChange,isVisible=()=>true){
 const label=config.querySelector(':scope > span')??(()=>{const value=config.textContent;config.textContent='';return node('span',value,config);})();
 label.classList.add('agent-config-label');config.classList.add('agent-config-entry');config.setAttribute('aria-label','AI 配置');
 let version=0;
 const state={available:null,service:'当前 AI 服务',async refresh(){
  const request=++version;
  if(!isVisible())return;
  try{
   const response=await fetch('/api/app-configuration');if(!response.ok)return;
   const settings=await response.json();let available=settings.configured,service=[settings.provider,settings.model].filter(Boolean).join(' / ');
   if(settings.modelExecution){
    const response=await fetch('/api/profile/ai-models',{headers:{'x-profile-key':localStorage.getItem('career-profile-local-key')??''}});
    if(!response.ok)return;
    const catalog=await response.json(),model=catalog.models.find(m=>m.id===catalog.defaultId);
    available=!!model;
    if(model){
     const label=model.name||model.modelId;
     const details=[model.provider,model.modelId!==label?model.modelId:null].filter(Boolean).join(' / ');
     service=label&&details?label+'（'+details+'）':label||details;
    }
   }
   if(request!==version)return;
   state.available=available;state.service=service||'当前 AI 服务';
   const missing=available===false;
    label.textContent=missing?'AI 未配置':available===true?'AI 已配置':'AI 配置';
    config.setAttribute('aria-label',label.textContent);
    config.toggleAttribute('data-needs-ai-config',missing);
    config.title=missing?'打开 AI 配置':state.service;
   onChange();
  }catch{}
 }};
 document.addEventListener('ai-configuration-changed',()=>void state.refresh());return state;
}
export function conversationViewport(feed,host,composer){
 const jump=node('button','',host);jump.id='agent-scroll-bottom';jump.type='button';jump.hidden=true;
 jump.innerHTML=glyph('M12 5v14m-6-6 6 6 6-6');jump.setAttribute('aria-label','回到最新');jump.title='回到最新';
 const positions=new Map();let viewing=null,older=false,follow=true,jumping=false,onLatest,previousAnchor;
 const isWelcome=()=>Boolean(feed.querySelector(':scope > .agent-welcome'));
 const atBottom=()=>feed.scrollHeight-feed.clientHeight-feed.scrollTop<=2;
 function snapshot(){
  const state={follow:!older&&(jumping||atBottom()),top:feed.scrollTop};
  if(!state.follow){
   const edge=feed.getBoundingClientRect().top+feed.clientTop;
   for(const row of feed.querySelectorAll('article[data-message]')){
    const r=row.getBoundingClientRect();
    if(r.bottom>edge){state.id=row.dataset.message;state.offset=r.top-edge;break}
   }
  }
  return state;
 }
 function sync(){
  const visible=feed.clientHeight>0&&!isWelcome()&&(older||!atBottom());
  if(!visible&&document.activeElement===jump)feed.focus({preventScroll:true});
  jump.hidden=!visible;
  if(visible)jump.style.bottom=Math.max(8,host.getBoundingClientRect().bottom-feed.getBoundingClientRect().bottom+8)+'px';
 }
 function goLatest(animate=false){
  older=false;follow=true;previousAnchor=null;
  jumping=animate&&!atBottom()&&!matchMedia('(prefers-reduced-motion:reduce)').matches&&document.documentElement.dataset.reduceMotion!=='true';
  feed.scrollTo({top:feed.scrollHeight,behavior:jumping?'smooth':'instant'});sync();
 }
 jump.onclick=()=>{if(older&&onLatest)onLatest();else goLatest(true)};
 for(const event of ['wheel','touchstart','pointerdown','keydown'])feed.addEventListener(event,()=>{
  if(jumping){jumping=false;feed.scrollTo({top:feed.scrollTop,behavior:'instant'});follow=atBottom()}
 },{passive:true});
 feed.addEventListener('scroll',()=>{if(feed.clientHeight){if(atBottom())jumping=false;follow=!older&&(jumping||atBottom());if(!follow)previousAnchor=snapshot();sync()}},{passive:true});
 const resize=new ResizeObserver(()=>{if(feed.clientHeight&&follow&&!older&&!isWelcome())feed.scrollTop=feed.scrollHeight;sync()});
 resize.observe(feed);resize.observe(composer);
 return {
  capture(id){
   if(viewing!==id){if(viewing!==null&&feed.clientHeight)positions.set(viewing,snapshot());viewing=id;jumping=false;previousAnchor=null;return positions.get(id)??{follow:true,top:0}}
   return feed.clientHeight?snapshot():previousAnchor??{follow,top:feed.scrollTop};
  },
  restore(state,hasLater,latest){
   older=hasLater;onLatest=latest;follow=state.follow&&!older;
   if(isWelcome())feed.scrollTop=0;
   else if(follow){if(!jumping)feed.scrollTop=feed.scrollHeight}
   else{
    const row=state.id&&feed.querySelector('article[data-message="'+CSS.escape(state.id)+'"]');
    feed.scrollTop=row?feed.scrollTop+row.getBoundingClientRect().top-feed.getBoundingClientRect().top-feed.clientTop-state.offset:state.top;
   }
   previousAnchor=state;sync();
  },
  goLatest
 };
}

export function agentWorkspace({panel,header,heading,contextLabel,sessionBar,sessions,fresh,historyActions,editor,deleteBox,historyNotice,feed,status,notice,form,input,actions,config,rename,remove,deletionBlocked,setPinned,reorder,select}){
 const root=panel.closest('main');root.classList.add('assistant-a-page');panel.classList.add('agent-a-workspace');
 const sidebar=node('aside');sidebar.id='agent-sessions';sidebar.setAttribute('aria-label','会话记录');const inner=node('div',undefined,sidebar);inner.className='agent-sessions-content';
 const top=node('header',undefined,inner);top.className='agent-sidebar-heading';node('h2','会话记录',top);const count=node('span','',top);count.className='agent-session-count';
 const filters=node('div',undefined,inner);filters.className='agent-center-filters';const search=node('input',undefined,filters);search.type='search';search.placeholder='搜索对话';search.setAttribute('aria-label','搜索对话');
 const list=node('nav',undefined,inner);list.id='agent-session-list';installHistoryScroll(list);list.setAttribute('aria-label','历史对话');
 const orderHelp=node('span','按住拖动，或按 Alt 加上、下方向键，在当前分组内调整顺序。',inner);
 orderHelp.className='agent-history-assistive';orderHelp.id='agent-history-order-help';
 const orderStatus=node('span','',inner);orderStatus.className='agent-history-assistive';orderStatus.setAttribute('role','status');
 let ordering;
 const chat=node('section');chat.className='agent-chat';chat.setAttribute('aria-label','当前对话');panel.replaceChildren(sidebar,chat);
 const toggle=node('button');toggle.id='agent-history-toggle';toggle.type='button';toggle.className='secondary';toggle.innerHTML=glyph('M4 4h16v16H4zM9 4v16').replace('</svg>','<path class="agent-history-direction" d="m16 8-4 4 4 4"/></svg>');toggle.setAttribute('aria-controls',sidebar.id);header.prepend(toggle);header.className='agent-chat-header';
 const identity=node('div');identity.className='agent-current-session';identity.append(heading);const contextCopy=node('p','全局对话',identity);toggle.after(identity);
 fresh.id='agent-new';fresh.className='secondary agent-new-session';fresh.innerHTML=glyph('M12 5v14M5 12h14');node('span','新对话',fresh);fresh.setAttribute('aria-label','新对话');
 const newRow=node('div');newRow.className='agent-history-new';newRow.append(fresh);inner.insertBefore(newRow,filters);
 chat.append(header,historyNotice,feed);feed.tabIndex=0;feed.setAttribute('role','log');heading.textContent='新的求职对话';contextLabel.hidden=sessionBar.hidden=historyActions.hidden=editor.hidden=true;notice.hidden=true;
 const composer=node('div',undefined,chat);composer.className='agent-composer';status.setAttribute('aria-live','polite');composer.append(status);const retry=node('button','重新读取',composer);retry.type='button';retry.className='agent-read-retry';retry.hidden=true;composer.append(form);actions.classList.add('agent-compose-actions');
 config.innerHTML=glyph(sparkle)+'<span>AI 配置</span>';config.setAttribute('aria-label','AI 配置');config.setAttribute('aria-haspopup','dialog');actions.prepend(config);
 const connection=agentConfiguration(config,()=>input.dispatchEvent(new Event('input')));void connection.refresh();

 input.rows=1;input.placeholder='询问岗位 简历或求职安排';input.removeAttribute('title');input.removeAttribute('aria-describedby');const send=actions.querySelector('button[type=submit]');send.setAttribute('aria-label','发送');send.innerHTML=glyph('M12 20V4m-6 6 6-6 6 6');
 const shortcuts=node('span',undefined,actions);shortcuts.className='agent-send-shortcuts';shortcuts.id='agent-send-shortcuts';shortcuts.role='tooltip';shortcuts.hidden=true;
 for(const [key,label] of [['Enter','发送'],['Shift + Enter','换行']]){node('kbd',key,shortcuts);node('span',label,shortcuts);}
 function showShortcuts(){
  if(send.disabled||send.dataset.action==='stop')return;
  shortcuts.hidden=false;send.setAttribute('aria-describedby',shortcuts.id);document.addEventListener('keydown',dismissShortcuts,true);
 }
 function hideShortcuts(){shortcuts.hidden=true;send.removeAttribute('aria-describedby');document.removeEventListener('keydown',dismissShortcuts,true);}
 function dismissShortcuts(event){
  if(!send.isConnected||send.disabled||send.dataset.action==='stop'){hideShortcuts();return;}
  if(event.key==='Escape'&&!event.isComposing){hideShortcuts();event.stopPropagation();}
 }
 send.addEventListener('pointerenter',showShortcuts);send.addEventListener('pointerleave',()=>{if(!send.matches(':focus-visible'))hideShortcuts()});
 send.addEventListener('focus',()=>{if(send.matches(':focus-visible'))showShortcuts()});send.addEventListener('blur',hideShortcuts);

 send.addEventListener('click',hideShortcuts);
 const narrow=matchMedia('(max-width:760px)'),preference='career-agent-sessions-collapsed';let desktopCollapsed=null,mobileCollapsed=true;try{const saved=localStorage.getItem(preference);if(saved==='true'||saved==='false')desktopCollapsed=saved==='true';}catch{}
 const closeSidebar=node('button','',top);closeSidebar.type='button';closeSidebar.className='secondary agent-history-close';closeIcon(closeSidebar,'收起会话记录');
 function collapse(value){
  if(value)ordering?.cancel();
  const restoreFocus=value&&sidebar.contains(document.activeElement);
  chat.inert=narrow.matches&&!value;
  panel.classList.toggle('agent-sessions-collapsed',value);
  sidebar.inert=value;
  sidebar.setAttribute('aria-hidden',String(value));
  toggle.hidden=narrow.matches&&!value;
  closeSidebar.hidden=!narrow.matches||value;
  toggle.setAttribute('aria-expanded',String(!value));
  toggle.setAttribute('aria-label',value?'展开会话记录':'收起会话记录');
  toggle.title=toggle.getAttribute('aria-label');
  if(restoreFocus)toggle.focus({preventScroll:true});
  if(!narrow.matches){sidebar.removeAttribute('role');sidebar.removeAttribute('aria-modal');return;}
  sidebar.setAttribute('role','dialog');sidebar.setAttribute('aria-modal','true');
  if(value)return;
  closeSidebar.focus({preventScroll:true});
  if(!sidebar.contains(document.activeElement)){
   const animations=sidebar.getAnimations({subtree:true});
   Promise.allSettled(animations.map(animation=>animation.finished)).then(()=>{
    if(narrow.matches&&!sidebar.inert&&document.activeElement===document.body)closeSidebar.focus({preventScroll:true});
   });
  }
 }
 let restoreTutorialHistory;
 document.addEventListener('tour-leave-history',()=>{
   if(!restoreTutorialHistory)return;
   const restore=restoreTutorialHistory;restoreTutorialHistory=null;restore();
 });
 function setCollapsed(value){
  if(tutorialPreview){
    if(!restoreTutorialHistory){const before=panel.classList.contains('agent-sessions-collapsed');restoreTutorialHistory=()=>collapse(before);}
    collapse(value);return;
  }
  if(narrow.matches)mobileCollapsed=value;else{desktopCollapsed=value;document.documentElement.toggleAttribute('data-assistant-history-collapsed',value);try{localStorage.setItem(preference,String(value));}catch{}}collapse(value);}
 const isCollapsed=()=>panel.classList.contains('agent-sessions-collapsed');collapse(narrow.matches?mobileCollapsed:desktopCollapsed??false);toggle.onclick=()=>setCollapsed(!isCollapsed());closeSidebar.onclick=()=>{setCollapsed(true);toggle.focus({preventScroll:true});};requestAnimationFrame(()=>requestAnimationFrame(()=>panel.classList.add('agent-history-ready')));
 const backdrop=node('button','',panel);backdrop.type='button';backdrop.className='agent-history-backdrop';backdrop.tabIndex=-1;backdrop.setAttribute('aria-label','关闭会话记录');backdrop.onclick=closeSidebar.onclick;narrow.addEventListener('change',()=>collapse(narrow.matches?mobileCollapsed:desktopCollapsed??false));
 fresh.addEventListener('click',()=>{if(narrow.matches)setCollapsed(true);});
 panel.addEventListener('keydown',e=>{if(e.defaultPrevented||!narrow.matches||isCollapsed())return;if(e.key==='Escape'&&!document.querySelector(':popover-open,dialog[open]')){e.preventDefault();setCollapsed(true);toggle.focus();}else if(e.key==='Tab'){const controls=[...sidebar.querySelectorAll('button:not(:disabled),summary,input:not(:disabled),select:not(:disabled)')].filter(n=>n.checkVisibility());if(e.shiftKey&&document.activeElement===controls[0]){e.preventDefault();controls.at(-1)?.focus();}else if(!e.shiftKey&&document.activeElement===controls.at(-1)){e.preventDefault();controls[0]?.focus();}}});
 const resize=()=>{input.style.height='auto';input.style.height=Math.min(140,Math.max(47,input.scrollHeight))+'px';};input.addEventListener('input',resize);let composing=false;input.addEventListener('compositionstart',()=>{composing=true;});input.addEventListener('compositionend',()=>{composing=false;});input.addEventListener('blur',()=>{composing=false;});input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!composing&&!e.isComposing&&e.keyCode!==229){e.preventDefault();form.requestSubmit();}});
 const viewport=conversationViewport(feed,chat,composer);
 let finishRead=()=>{};
 let signature='',lastData,lastActive,lastQuery='',lastHasPins,pendingMove;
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
  captureViewport:id=>viewport.capture(id),
  restoreViewport(state,older,latest){finishRead();feed.removeAttribute('data-read-state');viewport.restore(state,older,latest);},
  goLatest:viewport.goLatest,
  selecting(){feed.removeAttribute('data-notification-view');},
  loading(){feed.removeAttribute('data-notification-view');if(feed.dataset.readState==='loading')return;feed.dataset.readState='loading';feed.replaceChildren();finishRead=beginRegionRead(feed,{label:'正在读取会话'});},
  readError(message,reload){feed.removeAttribute('data-notification-view');finishRead();status.textContent=feed.dataset.readState?'':message;status.dataset.state='failed';retry.hidden=false;retry.onclick=()=>{retry.disabled=true;void Promise.resolve(reload()).finally(()=>{retry.disabled=false;});};if(feed.dataset.readState){feed.dataset.readState='error';feed.replaceChildren();const n=node('div',undefined,feed);n.className='agent-read-state';n.setAttribute('role','alert');node('h2','会话暂时无法读取',n);node('p',message,n);}},
  empty(){finishRead();feed.removeAttribute('data-read-state');const welcome=node('section',undefined,feed);welcome.className='agent-welcome';const mark=node('div',undefined,welcome);mark.className='agent-welcome-mark';mark.innerHTML=glyph(sparkle);node('h2','解决你的求职难题',welcome);const suggestions=node('div',undefined,welcome);suggestions.className='agent-suggestions';for(const text of ['梳理本周求职安排','核对岗位与经历的差距','检查简历表达','讨论面试准备']){const b=node('button','',suggestions);b.type='button';b.className='secondary';b.innerHTML=glyph('m9 5 7 7-7 7');node('span',text,b);b.onmousedown=e=>{if(e.button===0)e.preventDefault();};b.onclick=()=>{
      if(composing)return;
      input.focus({preventScroll:true});
      // Chromium's editing command keeps suggestion insertion on the native undo stack.
      if(!document.execCommand('insertText',false,text)){
        input.setRangeText(text,input.selectionStart,input.selectionEnd,'end');
        input.dispatchEvent(new Event('input',{bubbles:true}));
      }
    };}},
  update(data,active){
   const names=sessionDisplayNames(data.sessions);lastData=data;lastActive=active;retry.hidden=true;
   const current=data.sessions.find(s=>s.id===active),ctx=sessionContext(current);
   heading.textContent=names.get(active)??'新的求职对话';overflowTitle(heading);contextCopy.textContent=sceneLabel(ctx??{page:'/assistant'});
   const running=data.running?.sessionId===active?data.running:null,pending=current?.operations.find(p=>p.status==='pending'),last=current?.messages.at(-1),failed=last?.role==='event'&&/失败|未完成|异常|请先|未执行|上限|未启用|尚未适配|拒绝/.test(last.text);status.textContent='';if(data.busyElsewhere||data.running&&!running)status.textContent='另一会话正在执行';status.dataset.state=running?'running':pending?'pending':failed?'failed':'idle';
   const query=search.value.trim().toLowerCase();
   const matches=s=>{const context=sessionContext(s);return [names.get(s.id),s.title,context?.title,context?.company].filter(Boolean).join(' ').toLowerCase().includes(query);};
   const visible=data.sessions.filter(matches),ordered=orderedSessionHistory(visible,data.historyOrder);
   const rows=(pendingMove&&moveSessionInHistory(ordered,pendingMove))||ordered;
   const pinned=rows.filter(s=>s.pinned),recent=rows.filter(s=>!s.pinned);
   const next=JSON.stringify([data.sessions.length,visible.map(s=>[s.id,names.get(s.id),!!s.pinned,deletionBlocked(s.id)]),!!data.running,search.value]);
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
   const entries=document.createDocumentFragment(),top=list.scrollTop,focus=document.activeElement;
   const focusedId=list.contains(focus)?focus.closest('[data-session]')?.dataset.session:null;
   const focusOnMenu=!!focusedId&&!!focus.closest('.agent-session-menu');
   function appendSession(s,target){
    const row=node('div',undefined,target);
    row.className='agent-session-item conversation-list-row';
    row.dataset.session=s.id;
    const choose=node('button','',row);
    choose.type='button';
    choose.className='agent-session-select conversation-list-select';
    choose.setAttribute('aria-current',String(s.id===active));
    choose.setAttribute('aria-label',names.get(s.id));
    if(!query&&(s.pinned?pinned:recent).length>1){
     choose.setAttribute('data-history-draggable','');
     choose.setAttribute('aria-keyshortcuts','Alt+ArrowUp Alt+ArrowDown');
     choose.setAttribute('aria-describedby',orderHelp.id);
    }
    const label=node('strong',undefined,choose);label.className='agent-session-title';
    overflowTitle(choose,highlightSearch(label,names.get(s.id),search.value,{trim:false}));
    choose.onclick=()=>{select(s.id);if(narrow.matches){mobileCollapsed=true;collapse(true);}};
    const menu=node('details',undefined,row);menu.className='agent-session-menu';const more=node('summary','',menu);more.setAttribute('aria-label',names.get(s.id)+'的更多操作');more.setAttribute('role','button');more.className='conversation-list-action';more.innerHTML=glyph('M5 12h.01M12 12h.01M19 12h.01');const options=node('div',undefined,menu),popup=anchoredPopover(more,options,{width:150,above:false,menu:true,sideMenu:true});
    let pressedWhileOpen=false;
    more.onpointerdown=e=>{pressedWhileOpen=e.button===0&&options.matches(':popover-open');};
    more.onpointercancel=()=>{pressedWhileOpen=false;};
    more.onclick=e=>{
      e.preventDefault();
      const closing=options.matches(':popover-open')||(e.detail>0&&pressedWhileOpen);
      pressedWhileOpen=false;
      if(closing)popup.hide();else{menu.open=true;popup.show();}
    };
    options.addEventListener('toggle',e=>{
      if(e.newState==='closed')afterSurfaceExit(options,()=>{
        if(!options.matches(':popover-open'))menu.open=false;
      });
    });
    const pin=node('button',s.pinned?'取消置顶':'置顶',options);
    pin.type='button';pin.disabled=!!data.running;
    pin.onclick=async()=>{
     pin.disabled=true;popup.hide();
     try{await setPinned(s.id,!s.pinned);}
     finally{
      pin.disabled=!!data.running;
      const trigger=list.querySelector('[data-session="'+CSS.escape(s.id)+'"] summary');
      trigger?.focus({preventScroll:true});
     }
    };
    for(const [text,action]of [['重命名',rename],['删除对话',remove]]){const b=node('button',text,options);b.type='button';b.disabled=action===remove?deletionBlocked(s.id):!!data.running;if(action===remove)b.className='danger';b.onclick=()=>{popup.hide();if(action===remove){void remove(s.id,more);return}action.sessionTarget=s.id;action.uiOpener=more;action.click();};}}

   if(pinned.length){
    const slot=node('div',undefined,entries);slot.className='agent-history-pin-slot';
    const group=node('section',undefined,slot);group.className='agent-history-section';
    const heading=node('h3','置顶',group);heading.className='agent-history-group';heading.id='agent-history-pinned-heading';
    group.setAttribute('aria-labelledby',heading.id);
    const items=node('div',undefined,group);items.id='agent-history-pinned';items.dataset.historyGroup='pinned';
    for(const session of pinned)appendSession(session,items);
   }
   if(recent.length){
    const group=node('section',undefined,entries);group.className='agent-history-section';group.dataset.historyGroup='recent';
    const heading=node('h3','最近',group);heading.className='agent-history-group';heading.id='agent-history-recent-heading';
    group.setAttribute('aria-labelledby',heading.id);
    for(const session of recent)appendSession(session,group);
   }
   if(!rows.length){const blank=node('div',undefined,entries);blank.className='agent-history-empty';node('p',data.sessions.length?'没有匹配的对话':'还没有历史对话',blank);if(data.sessions.length){const reset=node('button','清空搜索',blank);reset.className='secondary';reset.type='button';reset.onclick=()=>{search.value='';applyFilter();search.focus({preventScroll:true});};}}
   titleSizes.disconnect();replaceAgentHistory(list,entries,{animatePins,allowMotion});list.scrollTop=top;
   for(const label of list.querySelectorAll('.agent-session-title'))titleSizes.observe(label);
   if(focusedId){
    const row=list.querySelector('[data-session="'+CSS.escape(focusedId)+'"]');
    const target=row&&row.querySelector(focusOnMenu?'summary':'.agent-session-select');
    (target?.checkVisibility()?target:search).focus({preventScroll:true});
   }
  }
 };controller.loading();return controller;
}
