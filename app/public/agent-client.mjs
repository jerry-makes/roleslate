import {agentContext,conversationFeed,composeAgent,agentSubmission,sessionReader,sessionEditor,turnView,replyFrame,mountPending} from './appearance-page.mjs';
import {mountProcessDisclosure,reduceMotion,revealAgentContent,sendFlight} from './assistant-turn-motion.mjs';
import {pageState} from './session-navigation.mjs';
import {setNotificationView} from './notification-center.mjs';
import {updateTourInventory} from './product-tour-examples.mjs';
import {showResultToast} from './ui-surfaces.mjs';
import {settlePageRead} from './read-state.mjs';
import {agentDrafts,recoveryPrefix} from './agent-drafts.mjs';
import {openAISettings} from './ai-settings-surface.mjs';
// A single conversation surface shared by normal pages and business dialogs.
import {AGENT_SCENES,GLOBAL_AGENT_SCENE,agentScope,sessionContext,sessionDisplayNames,compareSessionHistory} from '/agent-scenes.mjs';
import {renderAgentMarkdown,renderAgentGuide} from '/agent-markdown.mjs';
import {assistantDestination,workbenchAgentRoute,assistantPolicy,appendManagementLink,guideBody} from './agent-navigation.mjs';
import {duplicateCleanupIntent} from '/assistant-request-intent.mjs';
import {assistantDocumentUI} from '/assistant-documents-ui.mjs';
import {agentWorkspace,agentConfiguration,conversationViewport} from '/agent-workspace.mjs';
import {poolAgentSidebar} from '/pool-agent-sidebar.mjs';
import {closeIcon,confirmAction,protectNavigation} from '/ui-surfaces.mjs';
import {requireDesktopAI,checkedProfileKey} from '/request-json.mjs';
const scenePolicy={agentScope,sessionContext,sessionDisplayNames,compareSessionHistory};
const turnNavigation={workbenchAgentRoute,assistantDestination};
const element=(tag,text,parent)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;parent?.append(n);return n;};
export function installJobAgent(){
  const global=location.pathname==='/assistant',pool=location.pathname==='/opportunities',docked=!global&&!!AGENT_SCENES[location.pathname],jobHistory=['/opportunities','/my-jobs','/workspace'].includes(location.pathname),jobRequired=location.pathname==='/my-jobs',scene=global?GLOBAL_AGENT_SCENE:AGENT_SCENES[location.pathname];if(!scene||scene.retired)return;
  if(document.getElementById('job-agent'))return;
  const entry=element('button',scene.name,global?null:document.body);entry.id='agent-open';entry.type='button';
  const panel=element(global?'section':docked?'aside':'dialog',undefined,global?document.getElementById('assistant-root'):document.body);panel.id='job-agent';panel.setAttribute('aria-labelledby','agent-heading');if(global)panel.className='agent-full-page';
  const header=element('header',undefined,panel);element(global?'h1':'h2',scene.name,header).id='agent-heading';
  const close=element('button','关闭',header);close.type='button';close.className='secondary';close.onclick=()=>panel.close();
  if(global)close.hidden=true;
  const contextLabel=element('p','',panel);contextLabel.id='agent-context';
  const sessionBar=element('div',undefined,panel);sessionBar.className='agent-session-bar';
  const sessions=element('select',undefined,sessionBar);sessions.setAttribute('aria-label','本地会话');
  sessions.title='当前对象的会话';
  let releaseChoices;
  const events=new Map();
  function releaseEvents(){
    for(const [node,dispose]of events)if(!feed.contains(node)){
      dispose();
      events.delete(node);
    }
  }
  const fresh=element('button','新会话',sessionBar);fresh.className='secondary';fresh.type='button';
  const historyActions=element('div',undefined,panel);historyActions.className='agent-history-actions';
  const rename=element('button','重命名',historyActions),remove=element('button','删除对话',historyActions);rename.type=remove.type='button';rename.className=remove.className='secondary';
  const {editor,install:installRename}=sessionEditor(docked,closeIcon);
  const deleteBox={hidden:true};
  const historyNotice=element('p','',panel);historyNotice.id='agent-history-notice';historyNotice.hidden=true;
  const feed=element('div',undefined,panel);feed.id='agent-feed';feed.className='agent-messages';feed.setAttribute('aria-label','聊天记录');
  const status=element('p','',panel);status.role='status';status.id='agent-status';
  const notice=element('p','助理可以查资料、分析和在聊天里起草内容。使用 AI 时，问题和获准读取的资料会发送给当前服务商，可能收费。请求暂时失败时最多自动重试两次。',panel);notice.className='agent-privacy';
  const form=element('form',undefined,panel);form.id='agent-form';const label=element('label','你的问题',form);label.htmlFor='agent-input';
  const input=element('textarea',undefined,form);input.id='agent-input';input.rows=3;input.required=true;input.disabled=true;
  const actions=element('div',undefined,form);const send=element('button','发送',actions);send.type='submit';
  let lastSession=null;const conversationStarted=new Set();
  const config=element(global?'button':'a','AI 配置',actions);if(global)config.type='button';else config.href='/api-config';config.className='ui-action-link';
  let centerContext=null,choosingSession=false;
  let liveReply=null;
  let active=null,data,selected=null,resolved=null,lastCount=-1,opener,contextVersion=0,creating=false,openingFresh=false;
  const profileKey=localStorage.getItem('career-profile-local-key');
  const recoveredTurns=new Set();
  const drafts=agentDrafts(profileKey??''),sentDrafts=new Map(),historyEnds=new Map();
  const pendingTurns=new Map(),deletingSessions=new Set();
  const submitting=new Set(),stopping=new Set();
  const processing=id=>submitting.has(id)||pendingTurns.has(id)||data?.running?.sessionId===id||!!data?.busySessionIds?.includes(id);
  const deletionBlocked=id=>deletingSessions.has(id)||processing(id);
  config.onclick=e=>{e.preventDefault();void openAISettings(config);};
  protectNavigation(()=>!drafts.storageSafe&&(!!input.value.trim()||[...drafts.values()].some(value=>!!value.trim())));
  const draftKey=()=>global?(active??'new'):docked?agentScope(resolved)+':'+(active??'new'):agentScope(resolved);
  input.oninput=()=>{drafts.set(draftKey(),input.value);if(global||docked)updateSendButton();};
  const workspace=global?agentWorkspace({panel,header,heading:document.getElementById('agent-heading'),contextLabel,sessionBar,sessions,fresh,historyActions,editor,deleteBox,historyNotice,feed,status,notice,form,input,actions,config,rename,remove:deleteSession,deletionBlocked,setPinned:async(id,pinned)=>{try{await api('/session/manage',{sessionId:id,action:pinned?'pin':'unpin'});await refresh();}catch(e){showResultToast(e.message,{error:true,persistent:true});}},reorder:async move=>{
    try{return await api('/session/reorder',move);}
    catch(error){showResultToast('未能保存对话顺序。'+error.message,{error:true,persistent:true});throw error;}
    finally{void refresh();}
  },select:id=>{sessions.value=id;sessions.onchange();}}):null;
  const sidebar=docked?poolAgentSidebar({panel,header,close,contextLabel,sessionBar,sessions,fresh,rename,remove:deleteSession,deletionBlocked,historyActions,editor,notice,form,input,feed,scene,pool}):null;
  const dockViewport=docked?conversationViewport(feed,panel,form):null;
  const reader=global?workspace:dockViewport&&{captureViewport:dockViewport.capture,restoreViewport:dockViewport.restore,goLatest:dockViewport.goLatest};
  if(docked)feed.tabIndex=0;
  const dockConnection=docked?agentConfiguration(config,()=>{if(data&&resolved)render();},()=>panel.open):null;
  const example=input.placeholder,sendGlyph=send.innerHTML;
  const stopGlyph='<svg aria-hidden="true" viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"/></svg>';
  function restoreDraft(){if(!global&&!docked)return;input.value=drafts.get(draftKey())??'';workspace?.resize();sidebar?.resize();}
  const api=async(path='',body,onDispatch,signal)=>{
    checkedProfileKey(profileKey);
    const granted=await requireDesktopAI('/api/profile/agent'+path,{signal,method:body===undefined?'GET':'POST'},{
      verifyLegacyRecipient:true
  });signal?.throwIfAborted();checkedProfileKey(profileKey);
    if(path==='/message'){
      const plan=await api('/history-plan',{sessionId:body.sessionId},undefined,signal);
      if(granted&&(granted.signature!==plan.signature||granted.generation!==plan.generation)||body.configurationSignature&&body.configurationSignature!==plan.signature)throw Error('模型已切换，请重新发送。');
      const needsHistory=plan.confirm;
      if(needsHistory&&!await confirmAction('继续会将本对话所需的历史内容和本次资料发送给新连接。可以取消并新建对话。',{signal,title:'将本次对话继续发送给新连接？',confirmLabel:'继续发送',cancelLabel:'取消',danger:false,parent:docked?panel:document.body}))throw Error('已取消发送。');
      body={...body,historyTicket:{revision:plan.revision,...(needsHistory?{choice:'carry'}:{})}};
      signal?.throwIfAborted();checkedProfileKey(profileKey);
    }
    onDispatch?.();
    let r=await fetch('/api/profile/agent'+path,{signal,method:body===undefined?'GET':'POST',headers:{'x-profile-key':profileKey,...(body===undefined?{}:{'content-type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
    const value=await r.json();if(!r.ok)throw Error(value.error??'读取失败，请重试。');return value;};
  const documents=assistantDocumentUI({panel,form,config,api,global,selectSource:async id=>{
    if(!global||active===id||!data?.sessions.some(s=>s.id===id))return;
    sessions.value=id;await sessions.onchange();
  },getSession:()=>data?.sessions.find(s=>s.id===active)});
  const {resolve, describe, related}=agentContext({global,pool,jobRequired,scenes:AGENT_SCENES,sessionContext,agentScope});
  function context(bound=sessionContext(data?.sessions.find(s=>s.id===active))){
    return resolve(centerContext,selected,bound);
  }
  const memoryKey=()=> 'career-agent-session:'+(resolved?.objectKey??agentScope(resolved));
  function chooseRelated(index=data){
    active=related(index,resolved,()=>localStorage.getItem(memoryKey()));
    lastCount=-1;
  }
  async function setContext(bound){
    const version=++contextVersion,c=context(bound),previousScope=agentScope(resolved),changedInput=previousScope!==agentScope(c);
    const choosing=choosingSession;choosingSession=false;
    if(jobHistory&&changedInput&&!choosing){
      active=null;
      // Show only this object's cached draft while its session is verified; sending stays disabled.
      const targetScope=agentScope(c),remembered=localStorage.getItem('career-agent-session:'+targetScope);
      input.value=drafts.get(targetScope+':'+(remembered??'new'))??'';lastCount=-1;data=data?{...data,sessions:[],running:null}:undefined;
      feed.replaceChildren();releaseEvents();releaseChoices?.();releaseChoices=undefined;sidebar?.clear();sidebar?.update(data??{sessions:[]},null);
    }
    contextLabel.dataset.context=JSON.stringify(c);send.disabled=true;input.disabled=true;
    document.dispatchEvent(new CustomEvent('workbench-agent-resolved',{detail:{label:'正在核对当前页面对象…'}}));
    try{
      // Tutorial copies are read-only, including context validation.
      const next=await (document.documentElement.hasAttribute('data-roadmap-practice')
        ?api('/context?'+new URLSearchParams({context:JSON.stringify(c)}))
        :api('/context',c));if(version!==contextVersion)return;const changed=previousScope!==agentScope(next);
      resolved=next;contextLabel.textContent=describe(next);
      document.dispatchEvent(new CustomEvent('workbench-agent-resolved',{detail:{label:describe(next),hasObject:!!(next.workspaceId||next.jobOpportunityId||next.resumeId||next.applicationId)}}));
      if(changed){if(!editor.closest('dialog[open]'))editor.hidden=true;deleteBox.hidden=true;if(!jobHistory){if(!data?.sessions.some(s=>s.id===active&&agentScope(sessionContext(s))===agentScope(next)))chooseRelated();input.value=drafts.get(global||docked?draftKey():agentScope(next))??'';}}
      if(global&&choosing&&active&&data?.sessions.some(s=>s.id===active&&agentScope(sessionContext(s))===agentScope(next))){
        localStorage.setItem(memoryKey(),active);
      }
      if(jobHistory)await refresh();else if(data&&!choosing)render();
    }catch(e){if(version!==contextVersion)return;resolved=null;contextLabel.textContent=e.message;document.dispatchEvent(new CustomEvent('workbench-agent-resolved',{detail:{label:e.message}}));send.disabled=true;if(global){if(choosing&&active){await refresh();if(version!==contextVersion)return;}workspace.readError(e.message,async()=>{await setContext();if(resolved)await refresh();});}}
  }
  document.addEventListener('career-job-selected',e=>{selected=e.detail?.jobOpportunityId||e.detail?.workspaceId?e.detail:null;void setContext();});
  document.addEventListener('workbench-agent-context',e=>{selected=e.detail;void setContext();});
  document.addEventListener('career-data-changed',()=>void setContext());
  function placeEntry(){
    if(global)return;
    if(docked){const top=[...document.querySelectorAll('dialog[open]')].at(-1),owner=pool?document.querySelector('#opportunity-dialog[open]'):document.querySelector('#application-dialog[open],#career-management-dialog[open]:not([data-agent-disabled=true]),#profile-a-detail[open]'),slot=owner?.querySelector('[data-agent-slot]');entry.hidden=!slot||top!==owner;if(slot&&entry.parentElement!==slot)slot.append(entry);entry.classList.add('workspace-entry');entry.setAttribute('aria-label',scene.name);const brand=document.getElementById('context-rail-toggle');if(pool)entry.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h16v12H9l-5 4V4Zm4 5h8M8 12h5"/></svg><span>岗位助手</span>';else if(brand)entry.innerHTML=brand.innerHTML;entry.setAttribute('aria-controls',panel.id);entry.setAttribute('aria-expanded',String(panel.open));return;}
    if(panel.open)return;
    const top=[...document.querySelectorAll('dialog[open]')].filter(d=>d!==panel).at(-1);
    // Native/safety dialogs never acquire a new interactive overlay.
    const allowed=!top||!!top.dataset.noteContext||top.id==='opportunity-dialog';
    const rail=document.getElementById('context-rail'),drawer=top?.id==='context-rail-dialog';
    const slot=document.getElementById('context-agent-entry');entry.hidden=(!allowed&&!drawer)||!slot;
    const host=allowed&&top?(top.querySelector('[data-agent-slot]')??top):slot;if(drawer&&slot){if(entry.parentElement!==slot)slot.append(entry);}else if(host&&entry.parentElement!==host)host.append(entry);
    entry.setAttribute('aria-label',scene.name);entry.textContent=entry.closest('#context-agent-entry')?'打开完整对话':scene.name;
    const poolBrand=entry.closest('#opportunity-dialog')&&document.getElementById('context-rail-toggle');entry.classList.toggle('workspace-entry',!!poolBrand);if(poolBrand)entry.innerHTML=poolBrand.innerHTML;
  }
  document.addEventListener('context-rail-layout',placeEntry);
  new MutationObserver(placeEntry).observe(document.body,{subtree:true,attributes:true,attributeFilter:['open']});
  panel.addEventListener('close',()=>{cancelFlight?.();placeEntry();if(opener?.isConnected)opener.focus({preventScroll:true});});
  panel.addEventListener('click',e=>{const a=e.target.closest('a[href]');if(!e.defaultPrevented&&!global&&a&&new URL(a.href).origin===location.origin)panel.close();});
  entry.onclick=async()=>{if(docked&&panel.open){panel.close();return;}opener=document.activeElement;const keyboardEntry=jobRequired&&opener?.matches(':focus-visible');document.dispatchEvent(new Event('context-rail-close'));panel.showModal();const openingFocus=document.activeElement;void dockConnection?.refresh();await setContext();if(!jobHistory)await refresh();if(panel.open&&!input.disabled&&!keyboardEntry&&document.activeElement===openingFocus)input.focus({preventScroll:true});};
  if(docked)document.addEventListener('pool-agent-toggle',()=>sidebar.toggle(()=>void entry.onclick()));
  document.addEventListener('workbench-agent-open',async e=>{if(global||typeof e.detail?.prompt!=='string')return;await entry.onclick();if(panel.open&&!processing(active)){input.value=e.detail.prompt;input.dispatchEvent(new Event('input'));input.focus({preventScroll:true});}});
  const safely=fn=>async()=>{try{await fn();}catch(e){showResultToast(e.message,{error:true,persistent:true});}};
  async function newSession(){
    if(!resolved)throw Error('请重新打开当前对象。');if(jobRequired&&!(resolved.jobOpportunityId||resolved.workspaceId))throw Error('请先选择一个岗位。');if(creating)return;creating=true;fresh.disabled=true;
    const startingSession=active,initial=(global||docked)&&!active?input.value:null,previousKey=draftKey(),creationScope=agentScope(resolved),creationContext=context();
    try{
      const occupiedIds=[...new Set([...drafts.occupiedIds(),...pendingTurns.keys(),...[...submitting].filter(Boolean)])];
      const id=(await api('/session',{context:creationContext,reuseEmpty:true,preferredId:startingSession,occupiedIds,...(creationContext.page==='/preparation'&&['/resume','/resumes'].includes(location.pathname)?{originPage:location.pathname}:{})})).sessionId;
      if(initial!==null){drafts.set(global?id:creationScope+':'+id,drafts.get(previousKey)??initial);drafts.delete(previousKey);}
      if(active===startingSession&&agentScope(resolved)===creationScope){active=id;restoreDraft();localStorage.setItem('career-agent-session:'+creationScope,id);}
      lastCount=-1;await refresh();return id;
    }finally{creating=false;updateSendButton();fresh.disabled=openingFresh||!resolved||jobRequired&&!(resolved.jobOpportunityId||resolved.workspaceId);if(docked&&panel.open&&agentScope(resolved)!==creationScope)void refresh();}
  }
  fresh.onclick=safely(async()=>{
    if(openingFresh||creating)return;
    openingFresh=true;input.disabled=fresh.disabled=true;updateSendButton();
    try{
      if(global&&resolved?.page!=='/assistant'){centerContext=null;active=null;input.value='';await setContext();restoreDraft();}
      // Give a first, unsent draft its own session before opening a blank conversation.
      if(!active&&input.value&&(global||docked))await newSession();
      await newSession();
    }
    finally{openingFresh=false;if(data)render()}
  });
  sessions.onchange=()=>{if(global){workspace.selecting();centerContext=sessionContext(data.sessions.find(s=>s.id===sessions.value));active=sessions.value;restoreDraft();lastCount=-1;resolved=null;choosingSession=true;status.textContent='';return setContext().then(()=>resolved?refresh():undefined);}active=sessions.value;restoreDraft();if(agentScope(sessionContext(data.sessions.find(s=>s.id===active)))===agentScope(resolved))localStorage.setItem(memoryKey(),active);editor.hidden=deleteBox.hidden=true;lastCount=-1;if(docked){choosingSession=true;void setContext().then(()=>refresh());}else render();};
  installRename({
    rename, input, host:docked?panel:document.body,
    fallback:()=>docked?sidebar.picker:header.querySelector('[aria-controls="agent-sessions"]'),
    session:id=>data.sessions.find(s=>s.id===(id??active)),
    blocked:deletionBlocked,
    beforeShow:()=>{deleteBox.hidden=true;},
    async save(sessionId,title){
      await api('/session/manage',{sessionId,action:'rename',title,...(jobHistory?{context:context()}:{} )});
      await refresh();
    }
  });
  async function deleteSession(id,opener){
    const target=data?.sessions.find(s=>s.id===id);
    if(!target||deletingSessions.has(id))return;
    if(processing(id)){showResultToast('当前会话仍在处理，请先停止或等待完成。',{error:true});return}
    deletingSessions.add(id);
    try{
      editor.hidden=true;
      const confirmed=await confirmAction('',{copyId:'P001',copyValues:{名称:sessionDisplayNames(data.sessions).get(id)},parent:docked?panel:document.body,opener:()=>opener?.isConnected?opener:docked?sidebar.picker:input});
      if(!confirmed)return;
      render();
      const scope=sessionContext(target),key=docked?agentScope(scope)+':'+id:id;
      await api('/session/manage',{sessionId:id,action:'delete',...(jobHistory?{context:context()}:{} )});
      drafts.removeSession(key);
      sentDrafts.delete(id);historyEnds.delete(id);conversationStarted.delete(id);
      data.sessions=data.sessions.filter(s=>s.id!==id);
      const removedActive=active===id;
      if(removedActive){active=null;input.value='';lastCount=-1;if(global&&centerContext){centerContext=null;await setContext()}}
      await refresh();
      if(global&&removedActive&&(document.activeElement===document.body||!document.activeElement?.checkVisibility()))(panel.querySelector('#agent-session-list summary')??fresh).focus({preventScroll:true});
    }catch(e){showResultToast(e.message,{error:true,persistent:true})}
    finally{deletingSessions.delete(id);if(data&&resolved)render()}
  }
  remove.onclick=()=>void deleteSession(active,remove);
  function link(parent,value,shown){
    const target=turnView.destination(value,turnNavigation,shown);
    if(!target)return;
    const link=element('a',target.label,parent);
    link.className='workbench-text-link';link.dataset.linkKind='internal';link.href=target.href;
  }
  const {identify,updateSendButton,beginTurn,restoreTurn,cancelFlight}=composeAgent({
    get active(){return active;},
    get running(){return data?.running;},
    get resolved(){return resolved;},
    get creating(){return creating;},
    pending:pendingTurns,stopping,processing,
    send,input,sendGlyph,stopGlyph,feed,drafts,draftKey,restoreDraft,recoveryPrefix,
    historyEnds,conversationStarted,render,sendFlight,
    guide:(text,page)=>assistantPolicy(text,page,data?.sessions?.find(s=>s.id===active)?.messages).local,
    localReview:duplicateCleanupIntent,
    offline:()=>dockConnection?.available===false||!!(global&&!workspace.canSend()),
    count(id){
      const session=data.sessions.find(s=>s.id===id);
      return session?.messageTotal??session?.messages.length??0;
    },
    start(session,start){liveReply={session,start,node:null};}
  });
  function render(){
    if(global)updateTourInventory('assistant',data?.sessions?.length);
    const session=data.sessions.find(s=>s.id===active),pending=pendingTurns.get(active);const running=!!active&&data.running?.sessionId===active;
    if(lastSession!==active){cancelFlight?.();lastSession=active}
    if(session?.messages.some(m=>m.role==='assistant'||m.role==='user'))conversationStarted.add(active);
    input.placeholder=conversationStarted.has(active)||session?.messageStart>0?'':example;
    const mismatch=!!session&&agentScope(sessionContext(session))!==agentScope(resolved);
    const missingJob=jobRequired&&!(resolved?.jobOpportunityId||resolved?.workspaceId);input.disabled=openingFresh||mismatch||!resolved||missingJob;fresh.disabled=openingFresh||creating||(!global&&!resolved)||missingJob;
    // In the history menus the rename button forwards a different session ID.
    rename.disabled=!(global||docked)&&(processing(active)||!session);
    remove.disabled=deletionBlocked(active)||!session;
    historyNotice.hidden=!mismatch;historyNotice.textContent=mismatch?'正在查看其他对象的历史：'+(sessionContext(session)?describe(sessionContext(session)):'旧会话（未记录对象）')+'。继续当前对象请新建会话。':'';
    if(!global)status.textContent='';
    {
      const submitted=sentDrafts.get(active),last=session?.messages.at(-1);
      // Old grant waits lived only in memory. Recover the unanswered question locally, never submit on startup.
      if(!processing(active)&&!mismatch&&last&&session.messageEnd===session.messageTotal&&
        (last.role==='user'||last.role==='event'&&(last.usage||last.tool))&&!recoveredTurns.has(last.id)){
        const previous=session.messages.findLast(m=>m.role==='user');
        recoveredTurns.add(last.id);
        if(previous&&!input.value&&!drafts.get(draftKey())){input.value=previous.text;workspace?.resize();sidebar?.resize();}
      }
      if(submitted&&data.running?.sessionId!==active){
        const since=session?.messages.slice(Math.max(0,submitted.count-(session.messageStart??0)))??[];
        if(!since.some(m=>m.role==='assistant')&&last?.role==='event'&&!input.value){input.value=submitted.text;drafts.set(draftKey(),input.value);workspace?.resize();}
        sentDrafts.delete(active);
      }
      updateSendButton();if(global)workspace.update(data,active);
    }
    documents.update(session,!!processing(active)||mismatch||!resolved||missingJob);
    releaseChoices?.();
    releaseChoices=turnView.sessionChoices(sessions,data.sessions,resolved,active,docked,scenePolicy);
    if(docked)sidebar.update(data,active);
    const recoveries=drafts.recoveries(draftKey(),pending?.recoveryKey);
    const {messages,localMessages,onThisTurn,reply,outgoingMessage,waiting,currentTurn}=
      replyFrame(session,pending,liveReply,active,running);
    const stage=data.running?.sessionId===active?data.running.stage:null;
    const signature=JSON.stringify([pending?.id,recoveries,data.running?.sessionId===active,stage,data.running?.transfer?.id,session?.id,session?.messageStart,session?.messageTotal,session?.messages]);if(signature===lastCount)return;lastCount=signature;
    const nearBottom=feed.scrollHeight-feed.scrollTop-feed.clientHeight<=2,viewport=reader?.captureViewport(active);
    const oldMessages=new Map([...feed.querySelectorAll('article[data-message]')].map(row=>[row.dataset.message,row]));
    const disclosure=new Map([...feed.querySelectorAll('details[data-turn]')].map(d=>[d.dataset.turn,{node:d,live:d.dataset.live==='true'}]));
    const frame=conversationFeed(feed,global,!!localMessages.length,session,end=>{
      if(end>=session.messageTotal)historyEnds.delete(active);
      else historyEnds.set(active,end);
      void refresh();
    });
    if(!localMessages.length){feed.replaceChildren();if(global)workspace.empty();else if(docked)sidebar.empty();else element('p',({'/my-jobs':'可以比较已保存岗位，分析能力差距和准备顺序。','/preparation':'可以查看简历、讨论修改建议或准备新草稿。'})[location.pathname],feed);}
    const {content}=frame;
    const visibleEvents=new Set(localMessages.filter(m=>m.role==='event'&&m.tool).map(m=>m.id));
    for(const d of disclosure.values())for(const child of [...(d.node.processBody??d.node).children])if(child.dataset.event&&!visibleEvents.has(child.dataset.event))child.remove();
    let details=null,turnId=localMessages[0]?.id;
    for(const m of localMessages){
      if(m.role==='event'){
        if(m.usage)continue;
        if(m.tool){
          if(!details){
            const live=running&&data.running.sessionId===active&&currentTurn===turnId;
            const prior=disclosure.get(turnId);
            details=prior?.node??element('details');details.className='agent-process';details.dataset.turn=turnId;details.dataset.live=String(live);
            if(!prior){
              element('summary','思考与查询',details);
              const body=element('div',undefined,details);body.className='agent-process-body';details.processBody=body;
              details.setProcessOpen=mountProcessDisclosure(details,body);
            }
            if(prior?.live!==live&&!details.hasAttribute('data-process-manual'))details.setProcessOpen(live);
            frame.place(details);
          }
          const steps=details.processBody??details;
          const previousStep=Array.from(steps.children).find(step=>step.dataset.event===m.id);
          if(previousStep)continue;
          const step=element('div',undefined,steps);step.dataset.event=m.id;
          if(docked&&details.dataset.live==='true')revealAgentContent([step]);
          events.set(step,turnView.eventBody(step,m,turnNavigation));
        }else{
          const notice=element('p',undefined,content);notice.className='agent-turn-outcome';
          events.set(notice,turnView.eventBody(notice,m,turnNavigation));
        }
        continue;
      }
      if(m.role==='user'){details=null;turnId=m.id;}
      const outgoing=pending&&m.role==='user'&&m.text===pending.text&&(m===pending||m===outgoingMessage);
      let row=oldMessages.get(m.id)??(outgoing?pending.row:null);
      if(row&&outgoing)row.dataset.message=m.id;
      const arrived=onThisTurn&&reply?.id===m.id&&!row&&!liveReply.presented;
      const changed=row&&(row.scheduleId!==m.scheduleId||row.lastText!==m.text||row.lastTitle!==m.documentTitle||row.lastKind!==m.documentKind||row.lastLinks!==JSON.stringify(m.links??[]));
      if(!row||changed){
        row??=(arrived?liveReply.node:null)??element('article');row.lastText=m.text;row.lastTitle=m.documentTitle;row.lastKind=m.documentKind;row.lastLinks=JSON.stringify(m.links??[]);row.className='agent-message agent-'+m.role;row.dataset.message=m.id;
        delete row.dataset.pending;row.removeAttribute('aria-busy');
        let label=row.querySelector('small');
        if(!label)label=element('small',undefined,row);
        label.textContent=m.role==='user'?'你':scene.name;
        row.disposeContent?.();row.disposeContent=undefined;
        const body=row.querySelector('.agent-markdown')??element('div',undefined,row);body.className='agent-markdown';body.replaceChildren();body.removeAttribute('role');body.removeAttribute('aria-label');
        if(m.role!=='assistant'||(!m.scheduleId&&(m.scheduleReceipt||m.jobList))){
          row.disposeContent=turnView.plain(body,m);
        }else if(!m.scheduleId){
          row.disposeContent=m.guide?renderAgentGuide(body,guideBody(m)):renderAgentMarkdown(body,m.text);
        }
        row.scheduleId=m.scheduleId;
        if(m.role==='assistant'&&m.scheduleId){
          const releasePrefix=m.readPrefix?renderAgentGuide(body,m.readPrefix):null;
          const card=element('div',undefined,body);card.className='agent-confirm';
          const dispose=turnView.approval(card,m,{
            get active(){return active;},sessionId:session.id,submitting,processing,
            sync:updateSendButton,refresh,
            submit:input=>api('/schedule-decision',input),
            failed:message=>showResultToast(message,{error:true})
          });
          row.disposeContent=()=>{dispose();releasePrefix?.();};
        }
        if(m.role==='assistant'&&m.documentId){
          const releaseBody=row.disposeContent;
          const releaseCard=documents.attach(body,m);
          row.disposeContent=()=>{releaseCard();releaseBody?.();};
        }
        for(const a of row.querySelectorAll(':scope > a'))a.remove();
        const shownLinks=new Set([...body.querySelectorAll('a[href]')].map(a=>a.href));
        if(m.role==='assistant'&&m.guide){
          if(m.guide.kind==='file')for(const v of m.links??[]){
            if(v.href?.startsWith('/opportunities#opportunity='))link(body,v,shownLinks);
          }
          const navigation=element('p',undefined,body);
          if(!appendManagementLink(navigation,m.guide))navigation.remove();
        }
        else for(const v of m.links??[])link(row,v,shownLinks);
        if(arrived)liveReply.presented=true;
        if(arrived&&docked)revealAgentContent([...body.children,...row.querySelectorAll(':scope > a')],{stagger:42,duration:270});
        else if(arrived&&!reduceMotion())body.animate([{opacity:.15,transform:'translateY(15px)'},{opacity:1,transform:'translateY(0)'}],{duration:230,easing:'cubic-bezier(.2,.75,.25,1)'});
      }
      if(outgoing)pending.row=row;
      frame.place(row);
    }
    if(waiting){
      if(!onThisTurn)liveReply={session:active,start:(session?.messageStart??0)+Math.max(0,messages.findLastIndex(m=>m.role==='user')),node:null};
      const row=liveReply.node??element('article');liveReply.node=row;
      if(!row.hasAttribute('data-pending')){
        row.className='agent-message agent-assistant';row.dataset.pending='';row.setAttribute('aria-busy','true');
        element('small',scene.name,row);
        const body=element('div',undefined,row);body.className='agent-markdown';
        const pendingView=mountPending(body,stage??'正在处理');
        row.updatePending=pendingView.update;
        row.disposeContent=()=>{pendingView.dispose();delete row.updatePending;};
        if(docked)revealAgentContent([body]);
      }else{
        const label=row.querySelector('.agent-pending-stage');
        if(stage&&stage!==label.textContent){
          row.updatePending(stage);
          revealAgentContent([label],{duration:180});
        }
      }
      frame.place(row);
    }
    for(const [key,text] of recoveries)frame.recovery(text,()=>void submitText(text,key));
    frame.commit();
    releaseEvents();
    if(global)setNotificationView(feed,session&&!historyEnds.has(active)?'assistant:'+session.id:null);
    if(reader)reader.restoreViewport(viewport,session?.messageEnd<session?.messageTotal,async()=>{
      const id=active;historyEnds.delete(id);await refresh();
      const latest=data?.sessions.find(s=>s.id===id);
      if(active===id&&!historyEnds.has(id)&&latest&&Number.isInteger(latest.messageEnd)&&latest.messageEnd===latest.messageTotal)reader.goLatest();
    });else if(nearBottom&&!feed.querySelector('.agent-welcome'))feed.scrollTop=feed.scrollHeight;
    if(global&&nearBottom&&!historyEnds.has(active)&&sessionContext(session)?.page==='/assistant'){
      const completedReply=messages.findLast(message=>message.role==='assistant'&&message.completionStatus!=='incomplete');
      if(completedReply?.id&&Date.parse(completedReply.at)>=Number(feed.dataset.notificationViewSince)){
        document.dispatchEvent(new CustomEvent('workbench-assistant-reply-rendered',{
          detail:{id:completedReply.id,sessionId:session.id,time:completedReply.at}
        }));
      }
    }
  }
  const {submitText,stopRun,requestStop}=agentSubmission({
    get active(){return active;},
    get version(){return contextVersion;},
    get running(){return data?.running;},
    pending:pendingTurns,stopping,submitting,processing,
    disabled:()=>creating||!resolved||input.disabled,
    sync:updateSendButton,context,
    identify,
    create:newSession,
    remember:id=>localStorage.setItem(memoryKey(),id),
    send:(action,payload,dispatch)=>api(action,payload,dispatch),
    begin:beginTurn,restore:restoreTurn,
    forget:key=>drafts.delete(key),
    sent:(id,text,count)=>sentDrafts.set(id,{text,count}),
    stop:(sessionId,runId)=>api('/stop',{sessionId,runId}),
    refresh:()=>refresh(),
    error:message=>showResultToast(message,{error:true,persistent:true}),
    finish(){if(data&&resolved)render();else updateSendButton();}
  });
  const historyReader=sessionReader({
    global,docked,scope:agentScope,sessionContext,context,
    invalidateInventory:()=>updateTourInventory('assistant',undefined),
    get version(){return contextVersion;},
    get resolved(){return resolved;},
    get active(){return active;},
    get data(){return data;},
    previousEnd:id=>historyEnds.get(id),
    read:path=>api(path),
    select(next){chooseRelated(next);restoreDraft();},
    switchContext(next){choosingSession=true;return setContext(next);},
    publish(next){data=next;},
    stopping:id=>stopping.has(id),
    remember:(id,text,count)=>sentDrafts.set(id,{text,count}),
    stop:stopRun,render,
    shouldCreate:()=>docked&&panel.open&&!active&&!creating&&resolved&&(!jobRequired||resolved.jobOpportunityId||resolved.workspaceId),
    create:newSession,
    readError(message,retry){
      if(global)workspace.readError(message,retry);
      else status.textContent=message;
    },
    resetContext:()=>setContext()
  });
  const {refresh}=historyReader;
  form.onsubmit=e=>{e.preventDefault();if(!send.disabled&&send.dataset.action!=='stop')void submitText(input.value);};
  send.onclick=e=>{
    if(send.dataset.action!=='stop')return;
    e.preventDefault();
    const stop=requestStop();
    if(stop)void safely(stop)();
  };
  placeEntry();
  if(docked&&panel.open)void (async()=>{void dockConnection.refresh();await setContext();if(!jobHistory)await refresh();})();
  if(global)feed.addEventListener('workbench-notification-in-view',()=>{if(!historyReader.polling)void refresh();});
  const previousChat=global?pageState('chat',()=>({id:active})):{};
  if(global)void (async()=>{await setContext();if(!resolved)return;await refresh();const requested=new URLSearchParams(location.search).get('session')??previousChat.id;if(requested&&requested!==active&&data?.sessions.some(s=>s.id===requested)){sessions.value=requested;await sessions.onchange();}const id=new URLSearchParams(location.search).get('mail');if(id){input.value='请读取并分析这封招聘通知（邮件ID：'+id+'），先核实内容，不要自动修改申请或创建日程。';input.dispatchEvent(new Event('input'));}})().finally(()=>settlePageRead(['/assistant']));
}
