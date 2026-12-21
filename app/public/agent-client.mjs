import {afterSurfaceExit} from './surface-motion.mjs';
import {mountProcessDisclosure,pendingText,reduceMotion,revealAgentContent,sendFlight} from './assistant-turn-motion.mjs';
import {pageState} from './session-navigation.mjs';
import {setNotificationView} from './notification-center.mjs';
import {updateTourInventory} from './product-tour-examples.mjs';
import {node as element,showResultToast} from './ui-surfaces.mjs';
import {settlePageRead} from './read-state.mjs';
import {agentDrafts} from './agent-drafts.mjs';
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
const queryLabels={search_jobs:'查询本地岗位',read_job:'读取岗位详情',compare_jobs:'比较岗位',read_profile:'查询经历与技能',query_progress:'查询求职进度',query_calendar:'查询日程'};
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
  const fresh=element('button','新会话',sessionBar);fresh.className='secondary';fresh.type='button';
  const historyActions=element('div',undefined,panel);historyActions.className='agent-history-actions';
  const rename=element('button','重命名',historyActions),remove=element('button','删除对话',historyActions);rename.type=remove.type='button';rename.className=remove.className='secondary';
  const editor=element('form',undefined,panel);editor.hidden=true;editor.id='agent-rename';element('label','对话名称',editor).htmlFor='agent-title';const titleInput=element('input',undefined,editor);titleInput.id='agent-title';titleInput.maxLength=100;titleInput.required=true;const saveTitle=element('button','保存名称',editor);saveTitle.type='submit';const cancelTitle=element('button','取消改名',editor);cancelTitle.type='button';cancelTitle.onclick=()=>{editor.hidden=true;rename.focus();};
  const deleteBox={hidden:true};
  const historyNotice=element('p','',panel);historyNotice.id='agent-history-notice';historyNotice.hidden=true;
  const feed=element('div',undefined,panel);feed.id='agent-feed';feed.className='agent-messages';feed.setAttribute('aria-label','聊天记录');
  const status=element('p','',panel);status.role='status';status.id='agent-status';
  const notice=element('p','助理可以查资料、分析和在聊天里起草内容。使用 AI 时，问题和获准读取的资料会发送给当前服务商，可能收费。请求暂时失败时最多自动重试两次。',panel);notice.className='agent-privacy';
  const form=element('form',undefined,panel);form.id='agent-form';const label=element('label','你的问题',form);label.htmlFor='agent-input';
  const input=element('textarea',undefined,form);input.id='agent-input';input.rows=3;input.required=true;input.disabled=true;
  const actions=element('div',undefined,form);const send=element('button','发送',actions);send.type='submit';
  let lastSession=null,cancelFlight;const conversationStarted=new Set();
  const config=element(global?'button':'a','AI 配置',actions);if(global)config.type='button';else config.href='/api-config';config.className='ui-action-link';
  let centerContext=null,choosingSession=false;
  let liveReply=null;
  let active=null,data,selected=null,resolved=null,lastCount=-1,polling=false,opener,contextVersion=0,creating=false,openingFresh=false;
  const profileKey=localStorage.getItem('career-profile-local-key');
  const recoveredTurns=new Set();
  const drafts=agentDrafts(profileKey??''),sentDrafts=new Map(),historyEnds=new Map();let readGeneration=0;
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
  function context(bound=sessionContext(data?.sessions.find(s=>s.id===active))){
    if(global)return {...Object.fromEntries(['page','experienceId','jobOpportunityId','workspaceId','resumeId','applicationId','mailId'].filter(k=>centerContext?.[k]).map(k=>[k,centerContext[k]])),page:centerContext?.page??'/assistant',timeZone:centerContext?.timeZone??Intl.DateTimeFormat().resolvedOptions().timeZone};
    const q=new URLSearchParams(location.search),d=document.querySelector('#opportunity-dialog[open]');
    const mailId=location.pathname==='/mailbox'&&document.querySelector('[data-mail-id][aria-pressed=true]')?.dataset.mailId;
    const ids=mailId?{mailId}:selected??(d?{jobOpportunityId:d.dataset.noteObject}:null)??{};
    const ctx={page:['/resume','/personal-profile'].includes(location.pathname)?'/preparation':location.pathname,timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone,...ids};
    if(location.pathname==='/resumes'){const id=ctx.resumeId??document.querySelector('.resume-management')?.dataset.resumeId??q.get('selected');if(id){ctx.resumeId=id;ctx.page='/preparation';}}
    if(!ctx.workspaceId&&['/preparation','/workspace'].includes(location.pathname)&&q.get('scope')!=='general')ctx.workspaceId=q.get('job');
    const desired=Object.fromEntries(Object.entries(ctx).filter(([,v])=>v));
    const same=bound&&(desired.mailId||bound.mailId?bound.mailId===desired.mailId:desired.resumeId?bound.resumeId===desired.resumeId:desired.experienceId?bound.experienceId===desired.experienceId:desired.applicationId?bound.applicationId===desired.applicationId:[desired.jobOpportunityId,desired.workspaceId].filter(Boolean).some(id=>[bound.jobOpportunityId,bound.workspaceId].includes(id)));
    if(same)return Object.fromEntries(['page','experienceId','jobOpportunityId','workspaceId','resumeId','applicationId','mailId','timeZone'].filter(k=>bound[k]).map(k=>[k,bound[k]]));
    return desired;
  }
  function describe(c){
    const statusNames={preparing:'准备投递',applied:'已投递',assessment:'笔试',interview:'面试',offer:'Offer',closed:'已结束'};
    if(c.page==='/preparation'&&c.resumeName)return `当前简历：${c.resumeName}\n版本：${c.variantRevision??'未知'}`;
    if(c.applicationId)return `当前申请：${c.title??'名称未记录'}${c.company?'（'+c.company+'）':''}\n当前状态：${statusNames[c.applicationStatus]??c.applicationStatus??'未知'}`;
    if(c.title)return `${c.page==='/profile'?'当前经历':c.page==='/my-jobs'?'当前分析岗位':'当前岗位'}：${c.title}${c.company?'\n所属公司：'+c.company:''}`;
    return c.page==='/assistant'?'全局会话（按需查询资料）':(AGENT_SCENES[c.page]?.scope??'旧页面')+(pool?'（未选岗位）':location.pathname==='/roles'?'':jobRequired?'（未选岗位）':'（未选对象）');
  }
  const memoryKey=()=> 'career-agent-session:'+(resolved?.objectKey??agentScope(resolved));
  function chooseRelated(index=data){const related=index?.sessions.filter(s=>!global&&resolved?.objectKey?sessionContext(s)?.objectKey===resolved.objectKey:agentScope(sessionContext(s))===agentScope(resolved))??[];const saved=localStorage.getItem(memoryKey());active=related.find(s=>s.id===saved)?.id??related.sort((a,b)=>(b.updatedAt??b.createdAt).localeCompare(a.updatedAt??a.createdAt))[0]?.id??null;lastCount=-1;}
  async function setContext(bound){
    const version=++contextVersion,c=context(bound),previousScope=agentScope(resolved),changedInput=previousScope!==agentScope(c);
    const choosing=choosingSession;choosingSession=false;
    if(jobHistory&&changedInput&&!choosing){
      active=null;
      // Show only this object's cached draft while its session is verified; sending stays disabled.
      const targetScope=agentScope(c),remembered=localStorage.getItem('career-agent-session:'+targetScope);
      input.value=drafts.get(targetScope+':'+(remembered??'new'))??'';lastCount=-1;data=data?{...data,sessions:[],running:null}:undefined;
      feed.replaceChildren();sessions.replaceChildren();sidebar?.clear();sidebar?.update(data??{sessions:[]},null);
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
  if(global||docked){
    const dialog=element('dialog',undefined,docked?panel:document.body);dialog.id='agent-rename-dialog';dialog.className='ui-confirm agent-rename-dialog'+(docked?' agent-local-confirm':'');dialog.setAttribute('aria-modal','true');
    const head=element('header',undefined,dialog),title=element('h2','重命名会话',head);title.id='agent-rename-heading';dialog.setAttribute('aria-labelledby',title.id);
    const dismiss=element('button','×',head);dismiss.type='button';dismiss.className='secondary ui-surface-close';closeIcon(dismiss,'关闭重命名');
    dialog.append(editor);const footer=element('footer',undefined,dialog);footer.append(cancelTitle,saveTitle);cancelTitle.textContent='取消';cancelTitle.className='secondary';saveTitle.textContent='保存';saveTitle.setAttribute('form',editor.id);
    const error=element('p','',editor);error.id='agent-rename-error';error.role='alert';error.hidden=true;titleInput.setAttribute('aria-describedby',error.id);titleInput.autocomplete='off';
    let renameId=null,renaming=false;
    const sync=()=>{saveTitle.disabled=renaming||!titleInput.value.trim();cancelTitle.disabled=dismiss.disabled=renaming;titleInput.disabled=renaming;editor.setAttribute('aria-busy',String(renaming));};
    const closeRename=()=>{if(!renaming)dialog.close();};dismiss.onclick=cancelTitle.onclick=closeRename;
    dialog.addEventListener('cancel',e=>{e.preventDefault();closeRename();});
    dialog.addEventListener('close',()=>{
     if(dialog.open)return;
     afterSurfaceExit(dialog,()=>{if(!dialog.open)editor.hidden=true;});
     const candidate=rename.uiOpener,row=renameId&&document.querySelector('[data-session="'+CSS.escape(renameId)+'"] summary'),toggle=docked?sidebar.picker:header.querySelector('[aria-controls="agent-sessions"]');const target=[candidate,row,toggle,input].find(n=>n?.isConnected&&n.getClientRects().length&&!n.disabled&&!n.closest('[inert]'));target?.focus({preventScroll:true});});
    titleInput.addEventListener('input',()=>{error.hidden=true;titleInput.removeAttribute('aria-invalid');sync();});
    rename.onclick=()=>{const target=rename.sessionTarget??active;rename.sessionTarget=null;const session=data.sessions.find(s=>s.id===target);if(!session||deletionBlocked(target)||renaming)return;renameId=session.id;titleInput.value=session.title;error.hidden=true;titleInput.removeAttribute('aria-invalid');editor.hidden=false;deleteBox.hidden=true;sync();dialog.showModal();titleInput.focus({preventScroll:true});titleInput.select();};
    editor.onsubmit=async e=>{e.preventDefault();if(renaming||!dialog.open)return;const value=titleInput.value.trim();if(!value){error.textContent='请输入会话名称。';error.hidden=false;titleInput.setAttribute('aria-invalid','true');titleInput.focus();return;}renaming=true;error.hidden=true;sync();try{await api('/session/manage',{sessionId:renameId,action:'rename',title:value,...(jobHistory?{context:context()}:{} )});await refresh();dialog.close();}catch(e){error.textContent=e.message;error.hidden=false;}finally{renaming=false;sync();if(dialog.open)titleInput.focus({preventScroll:true});}};
  }else{
    rename.onclick=()=>{titleInput.value=data.sessions.find(s=>s.id===active)?.title??'';editor.hidden=false;deleteBox.hidden=true;titleInput.focus();};
    editor.onsubmit=async e=>{e.preventDefault();try{await api('/session/manage',{sessionId:active,action:'rename',title:titleInput.value,...(jobHistory?{context:context()}:{} )});editor.hidden=true;await refresh();}catch(e){showResultToast(e.message,{error:true,persistent:true});}};
  }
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
      drafts.delete(key);for(const stored of drafts.keys())if(stored.startsWith('failed:'+key+':'))drafts.delete(stored);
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
    const route=workbenchAgentRoute(value?.href);
    if(!route)return;
    const href=new URL(route,location.origin).href;
    if(shown?.has(href))return;
    shown?.add(href);
    const link=element('a',value.label??'查看记录',parent);
    link.className='workbench-text-link';link.dataset.linkKind='internal';link.href=assistantDestination(route);
  }
  function updateSendButton(){
    const local=pendingTurns.get(active),running=data?.running?.sessionId===active?data.running:null;
    const canStop=!!(active&&(local||running?.sessionId===active));
    const action=canStop?'stop':'send';
    if(send.dataset.action!==action){send.dataset.action=action;send.innerHTML=canStop?stopGlyph:sendGlyph;send.setAttribute('aria-label',canStop?'停止响应':'发送')}
    send.disabled=canStop?!!(local?.stopRequested||stopping.has(running?.id??local?.runId)):
      processing(active)||creating||!resolved||input.disabled||!!((global||docked)&&!input.value.trim())||
      (!assistantPolicy(input.value,resolved?.page,data?.sessions?.find(s=>s.id===active)?.messages).local&&!duplicateCleanupIntent(resolved,input.value.trim())&&(dockConnection?.available===false||!!(global&&!workspace.canSend())));
  }
  function beginTurn(id,text,fromInput,recoveryKey){
    if(active!==id||fromInput&&input.value!==text)throw Error('当前对话或输入已变化。');
    const session=data.sessions.find(s=>s.id===id),key=draftKey();
    const turn={id:crypto.randomUUID(),role:'user',text,count:session?.messageTotal??session?.messages.length??0,key,fromInput,recoveryKey};
    const origin=fromInput?input.getBoundingClientRect():null,following=!historyEnds.has(id)&&feed.scrollHeight-feed.scrollTop-feed.clientHeight<=2;
    cancelFlight?.();conversationStarted.add(id);input.placeholder='';if(following)historyEnds.delete(id);
    liveReply={session:id,start:turn.count,node:null};pendingTurns.set(id,turn);
    if(fromInput){input.value='';input.dispatchEvent(new Event('input'));}
    render();
    if(following){feed.scrollTop=feed.scrollHeight;cancelFlight=sendFlight(turn.row,origin,feed)}
    return turn;
  }
  function restoreTurn(turn){
    if(!turn?.fromInput)return;
    if(!drafts.get(turn.key)){drafts.set(turn.key,turn.text);if(draftKey()===turn.key&&!input.value)restoreDraft();}
    else drafts.set('failed:'+turn.key+':'+turn.id,turn.text);
  }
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
    const selection=active;sessions.replaceChildren();if(!docked)sessions.append(new Option('选择历史对话',''));const groups=[['当前对象',s=>agentScope(sessionContext(s))===agentScope(resolved)],['本页其他对话',s=>sessionContext(s)?.page===location.pathname&&agentScope(sessionContext(s))!==agentScope(resolved)],['其他历史',s=>sessionContext(s)?.page!==location.pathname]];
    const names=sessionDisplayNames(data.sessions);
    for(const [name,match]of groups){const rows=data.sessions.filter(match).sort(compareSessionHistory);if(!rows.length)continue;const group=element('optgroup',undefined,sessions);group.label=name;for(const s of rows)group.append(new Option(names.get(s.id),s.id));}sessions.value=selection??'';if(docked)sidebar.update(data,active);
    const failedPrefix='failed:'+draftKey()+':';
    const recoveries=[...drafts].filter(([key])=>key.startsWith(failedPrefix)&&key!==pending?.recoveryKey);
    const messages=session?.messages??[],localMessages=pending&&!messages.slice(Math.max(0,pending.count-(session?.messageStart??0))).some(m=>m.role==='user')?[...messages,pending]:messages;
    const stage=data.running?.sessionId===active?data.running.stage:null;
    const signature=JSON.stringify([pending?.id,recoveries,data.running?.sessionId===active,stage,data.running?.transfer?.id,session?.id,session?.messageStart,session?.messageTotal,session?.messages]);if(signature===lastCount)return;lastCount=signature;
    const nearBottom=feed.scrollHeight-feed.scrollTop-feed.clientHeight<=2,viewport=reader?.captureViewport(active);
    const onThisTurn=liveReply?.session===active&&liveReply.start>=(session?.messageStart??0);
    const since=onThisTurn?messages.slice(liveReply.start-(session?.messageStart??0)):[];
    const reply=since.find(m=>m.role==='assistant');
    const waiting=!reply&&(!!pending||running&&data.running.sessionId===active);
    const oldMessages=new Map([...feed.querySelectorAll('article[data-message]')].map(row=>[row.dataset.message,row]));
    const disclosure=new Map([...feed.querySelectorAll('details[data-turn]')].map(d=>[d.dataset.turn,{node:d,live:d.dataset.live==='true'}]));
    const surface=document.createDocumentFragment();
    if(session?.messageStart>0||session?.messageEnd<session?.messageTotal){
      const nav=element('div',undefined,surface);
      const page=(label,end)=>{const b=element('button',label,nav);b.type='button';b.className='secondary';b.onclick=()=>{if(end>=session.messageTotal)historyEnds.delete(active);else historyEnds.set(active,end);void refresh();};};
      if(session.messageStart>0)page('上一页',session.messageStart);
      if(session.messageEnd<session.messageTotal)page('下一页',Math.min(session.messageEnd+100,session.messageTotal));
    }
    if(!localMessages.length){feed.replaceChildren();if(global)workspace.empty();else if(docked)sidebar.empty();else element('p',({'/my-jobs':'可以比较已保存岗位，分析能力差距和准备顺序。','/preparation':'可以查看简历、讨论修改建议或准备新草稿。'})[location.pathname],feed);}
    const content=global&&localMessages.length?element('div',undefined,surface):surface;if(content!==surface)content.className='agent-a-messages';
    const visibleEvents=new Set(localMessages.filter(m=>m.role==='event'&&m.tool).map(m=>m.id));
    for(const d of disclosure.values())for(const child of [...(d.node.processBody??d.node).children])if(child.dataset.event&&!visibleEvents.has(child.dataset.event))child.remove();
    let details=null,turnId=localMessages[0]?.id;
    const currentTurn=localMessages.findLast(m=>m.role==='user')?.id;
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
            const marker=element('span',undefined,content);marker.messageRow=details;
          }
          const steps=details.processBody??details;
          const previousStep=Array.from(steps.children).find(step=>step.dataset.event===m.id);
          if(previousStep)continue;
          const step=element('div',undefined,steps);step.dataset.event=m.id;
          if(docked&&details.dataset.live==='true')revealAgentContent([step]);
          const label=m.text.startsWith('已查询：')?queryLabels[m.tool]??m.text.slice(4).split(/[。；]/u)[0]:m.text;
          element('span',label,step);for(const v of m.links??[])link(step,v);
        }else{
          const notice=element('p',m.text,content);notice.className='agent-turn-outcome';for(const v of m.links??[])link(notice,v);
        }
        continue;
      }
      if(m.role==='user'){details=null;turnId=m.id;}
      const outgoing=pending&&m.role==='user'&&m.text===pending.text&&(m===pending||m===since.find(x=>x.role==='user'));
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
        const body=row.querySelector('.agent-markdown')??element('div',undefined,row);body.className='agent-markdown';body.replaceChildren();body.removeAttribute('role');body.removeAttribute('aria-label');
        if(m.role==='assistant'){
          if(m.scheduleId)body.replaceChildren();
          else if(m.scheduleReceipt||m.jobList)element('p',m.text,body).style.whiteSpace='pre-line';
          else if(m.guide)renderAgentGuide(body,guideBody(m));
          else renderAgentMarkdown(body,m.text);
        }else element('p',m.text,body).style.whiteSpace='pre-wrap';
        row.scheduleId=m.scheduleId;
        if(m.role==='assistant'&&m.scheduleId){
          if(m.readPrefix)renderAgentGuide(body,m.readPrefix);
          const card=element('div',undefined,body);card.className='agent-confirm';
          for(const line of m.text.slice(m.readPrefix?.length??0).split(/\n\n/))element('p',line,card);
          const controls=element('div',undefined,card);controls.className='actions';
          const cancel=element('button','取消',controls),save=element('button','添加日程',controls);
          cancel.className='secondary';save.className='primary';cancel.type=save.type='button';
          async function decide(accept){
            if(active!==session.id||cancel.disabled||save.disabled||processing(session.id))return;
            submitting.add(session.id);updateSendButton();
            cancel.disabled=save.disabled=true;
            try{await api('/schedule-decision',{sessionId:session.id,id:m.scheduleId,accept});}
            catch{if(active===session.id)showResultToast('这条日程未能确认，请核对最新记录。',{error:true});}
            finally{submitting.delete(session.id);await refresh();}
          }
          cancel.onclick=()=>decide(false);save.onclick=()=>decide(true);
        }
        if(m.role==='assistant'&&m.documentId)documents.attach(body,m);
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
      const marker=element('span',undefined,content);marker.messageRow=row;
    }
    if(waiting){
      if(!onThisTurn)liveReply={session:active,start:(session?.messageStart??0)+Math.max(0,messages.findLastIndex(m=>m.role==='user')),node:null};
      const row=liveReply.node??element('article');liveReply.node=row;
      if(!row.hasAttribute('data-pending')){
        row.className='agent-message agent-assistant';row.dataset.pending='';row.setAttribute('aria-busy','true');
        element('small',scene.name,row);
        const body=element('div',undefined,row);body.className='agent-markdown';pendingText(body,stage??'正在处理');
        if(docked)revealAgentContent([body]);
      }else{
        if(stage)pendingText(row.querySelector('.agent-markdown'),stage);
      }
      element('span',undefined,content).messageRow=row;
    }
    for(const [key,text] of recoveries){
      const row=element('article',undefined,content);row.className='agent-message agent-user';
      element('p',text,row);
      const retry=element('button','重试',row);retry.className='secondary';retry.type='button';
      retry.onclick=()=>void submitText(text,key);
    }
    // Reconcile in place so a reply keeps its article, focus and scroll anchor across polling.
    function reconcile(parent,children){
      let cursor=parent.firstChild;
      for(const child of children){
        const item=child.messageRow??child;
        if(item===cursor)cursor=cursor.nextSibling;else parent.insertBefore(item,cursor);
      }
      while(cursor){const next=cursor.nextSibling;if(!cursor.hasAttribute?.('data-send-flight'))cursor.remove();cursor=next}
    }
    if(localMessages.length){
      if(content!==surface){
        const container=feed.querySelector(':scope > .agent-a-messages')??element('div');
        container.className='agent-a-messages';reconcile(container,[...content.childNodes]);content.messageRow=container;
      }
      reconcile(feed,[...surface.childNodes]);
    }else if(surface.childNodes.length)feed.append(surface);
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
  async function refresh(){
    if(global)updateTourInventory('assistant',undefined);
    const version=contextVersion,requested=resolved,generation=++readGeneration;
    if(!global&&!requested)return;
    try{
      const scopeQuery=global?'':'&context='+encodeURIComponent(JSON.stringify(context()));const path='?index'+scopeQuery;
      const next=await api(path);if(generation!==readGeneration||version!==contextVersion)return;
      // Publish a complete selection atomically. A background response cannot
      // replace this thread with an index-only row while its detail is pending.
      if(!global)next.sessions=next.sessions.filter(s=>sessionContext(s)?.page!=='/assistant');
      if(!next.sessions.some(s=>s.id===active)){chooseRelated(next);restoreDraft();}
      const current=sessionContext(next.sessions.find(s=>s.id===active));
      if(docked&&active&&agentScope(current)!==agentScope(resolved)&&current?.page!==resolved?.page&&current?.objectKey===resolved?.objectKey){
        choosingSession=true;await setContext(current);return;
      }
      const busyIds=new Set(next.busySessionIds??(next.running?[next.running.sessionId]:[]));
      next.running=null;
      if(active){
        const id=active,end=historyEnds.get(id);
        const detail=await api('?session='+encodeURIComponent(id)+scopeQuery+(end==null?'':'&before='+end));
        if(id!==active||generation!==readGeneration||version!==contextVersion)return;
        const original=detail.sessions.find(s=>s.id===id);
        if(original)next.sessions=next.sessions.map(s=>s.id===id?original:s);
        next.running=detail.running?.sessionId===id?detail.running:null;
        if(next.running||detail.busySessionIds?.includes(id))busyIds.add(id);
        else busyIds.delete(id);
      }
      next.busySessionIds=[...busyIds];
      data=next;
      if(data.running?.transfer&&!stopping.has(data.running.id)){
        const previous=data.sessions.find(s=>s.id===active)?.messages.findLast(m=>m.role==='user');
        if(previous)sentDrafts.set(active,{text:previous.text,count:data.sessions.find(s=>s.id===active).messageTotal});
        await stopRun(active,data.running.id);return;
      }
      render();
      if(docked&&panel.open&&!active&&!creating&&resolved&&(!jobRequired||resolved.jobOpportunityId||resolved.workspaceId))await newSession();
      if(data.busySessionIds.length&&!polling){polling=true;setTimeout(async()=>{polling=false;await refresh();},500);}
    }catch(e){if(generation===readGeneration&&version===contextVersion){if(global)workspace.readError(e.message,async()=>{await setContext();if(resolved)await refresh();});else status.textContent=e.message;}}
  }
  form.onsubmit=e=>{e.preventDefault();if(!send.disabled&&send.dataset.action!=='stop')void submitText(input.value);};
  async function submitText(text,recoveryKey){
    if(processing(active)||creating||!resolved||input.disabled||!text.trim())return;
    const version=contextVersion,ctx=context();
    let id=active,slot=active,turn;
    submitting.add(slot);updateSendButton();
    try{
      const guide=assistantPolicy(text,ctx.page,data?.sessions?.find(s=>s.id===active)?.messages).local;
      const localReview=duplicateCleanupIntent(ctx,text.trim());
      id=active??await newSession();
      if(!id||version!==contextVersion||active!==id)return;
      if(slot!==id){
        if(processing(id))return;
        submitting.delete(slot);slot=id;submitting.add(slot);
      }
      localStorage.setItem(memoryKey(),id);
      const accepted=await api(guide?'/guide':localReview?'/experience-review':'/message',{sessionId:id,text,context:ctx},()=>{
        if(contextVersion!==version)throw Error('当前对话已变化。');
        turn=beginTurn(id,text,!recoveryKey,recoveryKey);
      });
      turn.runId=accepted.runId;
      if(recoveryKey)drafts.delete(recoveryKey);
      sentDrafts.set(id,{text,count:turn.count});
      if(turn.stopRequested&&turn.runId)await stopRun(id,turn.runId);
      else await refresh();
    }catch(e){
      if(!turn?.runId)restoreTurn(turn);
      if(active===id)showResultToast(e.message,{error:true,persistent:true});
    }finally{
      if(turn&&pendingTurns.get(id)===turn)pendingTurns.delete(id);
      submitting.delete(slot);if(data&&resolved)render();else updateSendButton();
    }
  }
  async function stopRun(sessionId,runId){
    if(!runId||stopping.has(runId))return;
    stopping.add(runId);updateSendButton();
    try{await api('/stop',{sessionId,runId});await refresh();}
    catch(error){
      const turn=pendingTurns.get(sessionId);
      if(turn&&turn.runId===runId)turn.stopRequested=false;
      if(active===sessionId)throw error;
    }finally{stopping.delete(runId);updateSendButton();}
  }
  send.onclick=e=>{
    if(send.dataset.action!=='stop')return;
    e.preventDefault();
    const turn=pendingTurns.get(active);if(turn)turn.stopRequested=true;
    // A pending POST owns its own eventual run ID. A poll can still
    // describe an older run from this session while that POST is in flight.
    const owner=active,id=turn?turn.runId:data?.running?.sessionId===owner?data.running.id:null;
    updateSendButton();if(id)void safely(()=>stopRun(owner,id))();
  };
  placeEntry();
  if(docked&&panel.open)void (async()=>{void dockConnection.refresh();await setContext();if(!jobHistory)await refresh();})();
  if(global)feed.addEventListener('workbench-notification-in-view',()=>{if(!polling)void refresh();});
  const previousChat=global?pageState('chat',()=>({id:active})):{};
  if(global)void (async()=>{await setContext();if(!resolved)return;await refresh();const requested=new URLSearchParams(location.search).get('session')??previousChat.id;if(requested&&requested!==active&&data?.sessions.some(s=>s.id===requested)){sessions.value=requested;await sessions.onchange();}const id=new URLSearchParams(location.search).get('mail');if(id){input.value='请读取并分析这封招聘通知（邮件ID：'+id+'），先核实内容，不要自动修改申请或创建日程。';input.dispatchEvent(new Event('input'));}})().finally(()=>settlePageRead(['/assistant']));
}
