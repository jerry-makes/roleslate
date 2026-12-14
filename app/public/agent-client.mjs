import {mountProcessDisclosure,pendingText,reduceMotion,revealAgentContent,sendFlight} from './assistant-turn-motion.mjs';
import {readProgressResponse} from './analysis-run-progress.mjs';
import {pageState} from './session-navigation.mjs';
import {setNotificationView} from './notification-center.mjs';
import {updateTourInventory} from './product-tour-examples.mjs';
import {showResultToast} from './ui-surfaces.mjs';
import {settlePageRead} from './read-state.mjs';
import {agentDrafts} from './agent-drafts.mjs';
import {openAISettings} from './ai-settings-surface.mjs';
// A single conversation surface shared by normal pages and business dialogs.
import {AGENT_SCENES,GLOBAL_AGENT_SCENE,agentScope,sessionContext,sessionDisplayNames,compareSessionHistory} from '/agent-scenes.mjs';
import {renderAgentMarkdown} from '/agent-markdown.mjs';
import {workbenchAgentRoute} from './agent-navigation.mjs';
import {duplicateCleanupIntent} from '/assistant-request-intent.mjs';
import {assistantDocumentUI,documentIntent} from '/assistant-documents-ui.mjs';
import {agentWorkspace,agentConfiguration,conversationViewport} from '/agent-workspace.mjs';
import {poolAgentSidebar} from '/pool-agent-sidebar.mjs';
import {closeIcon,confirmAction,protectNavigation} from '/ui-surfaces.mjs';
import {requireDesktopAI} from '/request-json.mjs';
const queryLabels={search_jobs:'查询本地岗位',read_job:'读取岗位详情',compare_jobs:'比较岗位',read_profile:'查询经历与技能',query_progress:'查询求职进度',query_calendar:'查询日程'};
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
  const fresh=element('button','新会话',sessionBar);fresh.className='secondary';fresh.type='button';
  const historyActions=element('div',undefined,panel);historyActions.className='agent-history-actions';
  const rename=element('button','重命名',historyActions),remove=element('button','删除对话',historyActions);rename.type=remove.type='button';rename.className=remove.className='secondary';
  const editor=element('form',undefined,panel);editor.hidden=true;editor.id='agent-rename';element('label','对话名称',editor).htmlFor='agent-title';const titleInput=element('input',undefined,editor);titleInput.id='agent-title';titleInput.maxLength=100;titleInput.required=true;const saveTitle=element('button','保存名称',editor);saveTitle.type='submit';const cancelTitle=element('button','取消改名',editor);cancelTitle.type='button';cancelTitle.onclick=()=>{editor.hidden=true;rename.focus();};
  const deleteBox={hidden:true};
  const historyNotice=element('p','',panel);historyNotice.id='agent-history-notice';historyNotice.hidden=true;
  const feed=element('div',undefined,panel);feed.id='agent-feed';feed.className='agent-messages';feed.setAttribute('aria-label','聊天记录');
  const status=element('p','',panel);status.role='status';status.id='agent-status';
  const notice=element('p','发送后使用当前 AI 服务，问题及工具读取的相关资料会发送给服务商并可能收费。瞬时请求失败最多自动重试2次。',panel);notice.className='agent-privacy';
  const form=element('form',undefined,panel);form.id='agent-form';const label=element('label','你的问题',form);label.htmlFor='agent-input';
  const input=element('textarea',undefined,form);input.id='agent-input';input.rows=3;input.required=true;input.disabled=true;
  const actions=element('div',undefined,form);const send=element('button','发送',actions);send.type='submit';
  let stoppingId=null,lastSession=null,cancelFlight;const conversationStarted=new Set();
  const config=element(global?'button':'a','AI 配置',actions);if(global)config.type='button';else config.href='/api-config';config.className='ui-action-link';
  let centerContext=null,choosingSession=false;
  let liveReply=null;
  let active=null,data,selected=null,resolved=null,lastCount=-1,working=false,submitting=false,polling=false,opener,contextVersion=0,creating=false,openingFresh=false;
  const drafts=agentDrafts(localStorage.getItem('career-profile-local-key')??''),sentDrafts=new Map(),historyEnds=new Map();let readGeneration=0;
  const pendingTurns=new Map(),deletingSessions=new Set();
  const deletionBlocked=id=>deletingSessions.has(id)||pendingTurns.has(id)||data?.runningSessionId===id;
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
  const api=async(path='',body,onDispatch,signal)=>{await requireDesktopAI('/api/profile/agent'+path,{method:body===undefined?'GET':'POST'},{
    confirmLegacySend:settings=>confirmAction('将本次指令和相关求职资料发送给 '+[settings.provider,settings.model].filter(Boolean).join(' / ')+'，可能产生费用。',{title:'允许发送给 AI？',confirmLabel:'确认发送',danger:false,parent:docked?panel:document.body})
  });signal?.throwIfAborted();onDispatch?.();
    const documentRequest=path==='/documents/generate';
    let r=await fetch('/api/profile/agent'+path,{signal,method:body===undefined?'GET':'POST',headers:{'x-profile-key':localStorage.getItem('career-profile-local-key')??'',...(documentRequest?{accept:'application/x-ndjson'}:{}),...(body===undefined?{}:{'content-type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
    if(documentRequest)r=await readProgressResponse(r,({accepted})=>{
      if(accepted?.sessionId!==body.sessionId||!accepted.at)return;
      const session=data?.sessions.find(s=>s.id===accepted.sessionId);
      if(session&&(!session.lastSubmittedAt||accepted.at>session.lastSubmittedAt)){session.lastSubmittedAt=accepted.at;render();}
    });
    const value=await r.json();if(!r.ok)throw Error(value.error??'读取失败，请重试。');return value;};
  const documents=assistantDocumentUI({panel,form,config,api,global,feed,refresh,newSession,onQuick:q=>submitText(q,undefined,true),getContext:()=>resolved??context(),selectSource:async id=>{
    if(!global||active===id||!data?.sessions.some(s=>s.id===id))return;
    sessions.value=id;await sessions.onchange();
  },getSession:()=>data?.sessions.find(s=>s.id===active)});
  function context(){
    if(global)return {...Object.fromEntries(['page','experienceId','jobOpportunityId','workspaceId','resumeId','applicationId'].filter(k=>centerContext?.[k]).map(k=>[k,centerContext[k]])),page:centerContext?.page??'/assistant',timeZone:centerContext?.timeZone??Intl.DateTimeFormat().resolvedOptions().timeZone};
    const q=new URLSearchParams(location.search),d=document.querySelector('#opportunity-dialog[open]');
    const ids=selected??(d?{jobOpportunityId:d.dataset.noteObject}:null)??{};
    const ctx={page:['/resume','/personal-profile'].includes(location.pathname)?'/preparation':location.pathname,timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone,...ids};
    if(location.pathname==='/resumes'){const id=ctx.resumeId??document.querySelector('.resume-management')?.dataset.resumeId??q.get('selected');if(id){ctx.resumeId=id;ctx.page='/preparation';}}
    if(!ctx.workspaceId&&['/preparation','/workspace'].includes(location.pathname)&&q.get('scope')!=='general')ctx.workspaceId=q.get('job');
    const desired=Object.fromEntries(Object.entries(ctx).filter(([,v])=>v)),bound=sessionContext(data?.sessions.find(s=>s.id===active));
    const same=bound&&(desired.resumeId?bound.resumeId===desired.resumeId:desired.experienceId?bound.experienceId===desired.experienceId:desired.applicationId?bound.applicationId===desired.applicationId:[desired.jobOpportunityId,desired.workspaceId].filter(Boolean).some(id=>[bound.jobOpportunityId,bound.workspaceId].includes(id)));
    if(same)return Object.fromEntries(['page','experienceId','jobOpportunityId','workspaceId','resumeId','applicationId','timeZone'].filter(k=>bound[k]).map(k=>[k,bound[k]]));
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
  function chooseRelated(){const related=data?.sessions.filter(s=>!global&&resolved?.objectKey?sessionContext(s)?.objectKey===resolved.objectKey:agentScope(sessionContext(s))===agentScope(resolved))??[];const saved=localStorage.getItem(memoryKey());active=related.find(s=>s.id===saved)?.id??related.sort((a,b)=>(b.updatedAt??b.createdAt).localeCompare(a.updatedAt??a.createdAt))[0]?.id??null;lastCount=-1;}
  async function setContext(){
    const version=++contextVersion,c=context(),previousScope=agentScope(resolved),changedInput=previousScope!==agentScope(c);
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
      if(jobHistory)await refresh();else if(data&&!(global&&choosing))render();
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
  document.addEventListener('workbench-agent-open',async e=>{if(global||typeof e.detail?.prompt!=='string')return;await entry.onclick();if(panel.open&&!working){input.value=e.detail.prompt;input.dispatchEvent(new Event('input'));input.focus({preventScroll:true});}});
  const safely=fn=>async()=>{try{await fn();}catch(e){showResultToast(e.message,{error:true,persistent:true});}};
  async function newSession(){
    if(!resolved)throw Error('请重新打开当前对象。');if(jobRequired&&!(resolved.jobOpportunityId||resolved.workspaceId))throw Error('请先选择一个岗位。');if(creating)return;creating=true;fresh.disabled=true;
    const startingSession=active,initial=(global||docked)&&!active?input.value:null,previousKey=draftKey(),creationScope=agentScope(resolved),creationContext=context();
    try{
      const occupiedIds=[...new Set([...drafts.occupiedIds(),...pendingTurns.keys()])];
      const id=(await api('/session',{context:creationContext,reuseEmpty:true,preferredId:startingSession,occupiedIds,...(creationContext.page==='/preparation'&&['/resume','/resumes'].includes(location.pathname)?{originPage:location.pathname}:{})})).sessionId;
      if(initial!==null){drafts.set(global?id:creationScope+':'+id,drafts.get(previousKey)??initial);drafts.delete(previousKey);}
      if(active===startingSession&&agentScope(resolved)===creationScope){active=id;restoreDraft();localStorage.setItem('career-agent-session:'+creationScope,id);}
      lastCount=-1;await refresh();return id;
    }finally{creating=false;updateSendButton();fresh.disabled=working||!resolved||jobRequired&&!(resolved.jobOpportunityId||resolved.workspaceId);if(docked&&panel.open&&agentScope(resolved)!==creationScope)void refresh();}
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
    dialog.addEventListener('close',()=>{editor.hidden=true;const candidate=rename.uiOpener,row=renameId&&document.querySelector('[data-session="'+CSS.escape(renameId)+'"] summary'),toggle=docked?sidebar.picker:header.querySelector('[aria-controls="agent-sessions"]');const target=[candidate,row,toggle,input].find(n=>n?.isConnected&&n.getClientRects().length&&!n.disabled&&!n.closest('[inert]'));target?.focus({preventScroll:true});});
    titleInput.addEventListener('input',()=>{error.hidden=true;titleInput.removeAttribute('aria-invalid');sync();});
    rename.onclick=()=>{const target=rename.sessionTarget??active;rename.sessionTarget=null;const session=data.sessions.find(s=>s.id===target);if(!session||working||renaming)return;renameId=session.id;titleInput.value=session.title;error.hidden=true;titleInput.removeAttribute('aria-invalid');editor.hidden=false;deleteBox.hidden=true;sync();dialog.showModal();titleInput.focus({preventScroll:true});titleInput.select();};
    editor.onsubmit=async e=>{e.preventDefault();if(renaming||!dialog.open)return;const value=titleInput.value.trim();if(!value){error.textContent='请输入会话名称。';error.hidden=false;titleInput.setAttribute('aria-invalid','true');titleInput.focus();return;}renaming=true;error.hidden=true;sync();try{await api('/session/manage',{sessionId:renameId,action:'rename',title:value,...(jobHistory?{context:context()}:{} )});await refresh();dialog.close();}catch(e){error.textContent=e.message;error.hidden=false;}finally{renaming=false;sync();if(dialog.open)titleInput.focus({preventScroll:true});}};
  }else{
    rename.onclick=()=>{titleInput.value=data.sessions.find(s=>s.id===active)?.title??'';editor.hidden=false;deleteBox.hidden=true;titleInput.focus();};
    editor.onsubmit=async e=>{e.preventDefault();try{await api('/session/manage',{sessionId:active,action:'rename',title:titleInput.value,...(jobHistory?{context:context()}:{} )});editor.hidden=true;await refresh();}catch(e){showResultToast(e.message,{error:true,persistent:true});}};
  }
  async function deleteSession(id,opener){
    const target=data?.sessions.find(s=>s.id===id);
    if(!target||deletingSessions.has(id))return;
    if(pendingTurns.has(id)||documents.generating(id)||data.running?.sessionId===id){showResultToast('当前会话仍在处理，请先停止或等待完成。',{error:true});return}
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
    link.className='workbench-text-link';link.dataset.linkKind='internal';link.href=route;
  }
  function updateSendButton(){
    const local=pendingTurns.get(active),running=data?.running;
    const canStop=!!(active&&(local||running?.sessionId===active));
    const action=canStop?'stop':'send';
    if(send.dataset.action!==action){send.dataset.action=action;send.innerHTML=canStop?stopGlyph:sendGlyph;send.setAttribute('aria-label',canStop?'停止响应':'发送')}
    send.disabled=canStop?!!(local?.stopRequested||running?.id&&stoppingId===running.id):
      submitting||creating||working||!resolved||input.disabled||!!data?.busyElsewhere||!!((global||docked)&&!input.value.trim())||
      (!duplicateCleanupIntent(resolved,input.value.trim())&&(dockConnection?.available===false||!!(global&&!workspace.canSend())));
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
    const session=data.sessions.find(s=>s.id===active),pending=pendingTurns.get(active);const running=!!data.running;working=running;
    if(lastSession!==active){cancelFlight?.();lastSession=active}
    if(session?.messages.some(m=>m.role==='assistant'||m.role==='user'))conversationStarted.add(active);
    input.placeholder=conversationStarted.has(active)||session?.messageStart>0?'':example;
    const mismatch=!!session&&agentScope(sessionContext(session))!==agentScope(resolved);
    const missingJob=jobRequired&&!(resolved?.jobOpportunityId||resolved?.workspaceId);input.disabled=openingFresh||mismatch||!resolved||missingJob;fresh.disabled=openingFresh||running||(!global&&!resolved)||missingJob;rename.disabled=remove.disabled=running||!session;
    historyNotice.hidden=!mismatch;historyNotice.textContent=mismatch?'正在查看其他对象的历史：'+(sessionContext(session)?describe(sessionContext(session)):'旧会话（未记录对象）')+'。继续当前对象请新建会话。':'';
    if(!global)status.textContent=data.busyElsewhere?'其他对话仍在响应，请等待或返回该对话停止。':'';
    {
      const submitted=sentDrafts.get(active),last=session?.messages.at(-1);
      if(submitted&&data.running?.sessionId!==active){
        const since=session?.messages.slice(Math.max(0,submitted.count-(session.messageStart??0)))??[];
        if(!since.some(m=>m.role==='assistant')&&!session?.operations.some(p=>p.status==='pending')&&last?.role==='event'&&!input.value){input.value=submitted.text;drafts.set(draftKey(),input.value);workspace?.resize();}
        sentDrafts.delete(active);
      }
      updateSendButton();if(global)workspace.update(data,active);
    }
    documents.update(session,!!pending||running||mismatch||!resolved||missingJob||!!data.busyElsewhere);
    const selection=active;sessions.replaceChildren();if(!docked)sessions.append(new Option('选择历史对话',''));const groups=[['当前对象',s=>agentScope(sessionContext(s))===agentScope(resolved)],['本页其他对话',s=>sessionContext(s)?.page===location.pathname&&agentScope(sessionContext(s))!==agentScope(resolved)],['其他历史',s=>sessionContext(s)?.page!==location.pathname]];
    const names=sessionDisplayNames(data.sessions);
    for(const [name,match]of groups){const rows=data.sessions.filter(match).sort(compareSessionHistory);if(!rows.length)continue;const group=element('optgroup',undefined,sessions);group.label=name;for(const s of rows)group.append(new Option(names.get(s.id),s.id));}sessions.value=selection??'';if(docked)sidebar.update(data,active);
    const failedPrefix='failed:'+draftKey()+':';
    const recoveries=[...drafts].filter(([key])=>key.startsWith(failedPrefix)&&key!==pending?.recoveryKey);
    const messages=session?.messages??[],localMessages=pending&&!messages.slice(Math.max(0,pending.count-(session?.messageStart??0))).some(m=>m.role==='user')?[...messages,pending]:messages;
    const stage=docked&&data.running?.sessionId===active?data.running.stage:null;
    const signature=JSON.stringify([pending?.id,recoveries,data.running?.sessionId===active,stage,session?.id,session?.messageStart,session?.messageTotal,session?.messages,session?.operations]);if(signature===lastCount)return;lastCount=signature;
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
      const changed=row&&(row.lastText!==m.text||row.lastTitle!==m.documentTitle||row.lastKind!==m.documentKind||row.lastLinks!==JSON.stringify(m.links??[]));
      if(!row||changed){
        row??=(arrived?liveReply.node:null)??element('article');row.lastText=m.text;row.lastTitle=m.documentTitle;row.lastKind=m.documentKind;row.lastLinks=JSON.stringify(m.links??[]);row.className='agent-message agent-'+m.role;row.dataset.message=m.id;
        delete row.dataset.pending;row.removeAttribute('aria-busy');
        let label=row.querySelector('small');
        if(!label)label=element('small',undefined,row);
        label.textContent=m.role==='user'?'你':scene.name;
        const body=row.querySelector('.agent-markdown')??element('div',undefined,row);body.className='agent-markdown';body.replaceChildren();body.removeAttribute('role');body.removeAttribute('aria-label');
        if(m.role==='assistant')renderAgentMarkdown(body,m.text);else element('p',m.text,body);
        if(m.role==='assistant'&&m.documentId)documents.attach(body,m);
        for(const a of row.querySelectorAll(':scope > a'))a.remove();
        const shownLinks=new Set([...body.querySelectorAll('a[href]')].map(a=>a.href));
        for(const v of m.links??[])link(row,v,shownLinks);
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
        const body=row.querySelector('.agent-markdown'),label=body?.querySelector('.agent-pending-stage');
        if(stage&&label&&stage!==label.textContent){label.textContent=stage;body.setAttribute('aria-label',stage);revealAgentContent([label],{duration:180});}
      }
      element('span',undefined,content).messageRow=row;
    }
    for(const [key,text] of recoveries){
      const row=element('article',undefined,content);row.className='agent-message agent-user';
      element('p',text,row);
      const retry=element('button','重试',row);retry.className='secondary';retry.type='button';
      retry.onclick=()=>void submitText(text,key);
    }
    for(const op of session?.operations??[]){
      if(!['pending','executing'].includes(op.status))continue;
      const box=element('section',undefined,content);box.className='agent-proposal';element('h3',op.status==='pending'?'待你确认':'正在保存或结果待核对',box);
      if(op.status==='pending')element('small','方案有效至 '+new Date(op.expiresAt).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}),box);
      const names={language:'语言',zh:'中文',en:'英文',basics:'基本信息',targetRole:'求职方向',experiences:'经历',title:'名称',kind:'类别',resumeDetails:'经历资料',bullets:'经历内容',skills:'技能',name:'名称',text:'内容',certificates:'证书',start:'开始',end:'结束',institution:'单位或学校',role:'角色',major:'专业',degree:'学历',location:'地点',courses:'课程'};
      const pretty=v=>Array.isArray(v)?v.map(pretty):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).filter(([k])=>k!=='id').map(([k,x])=>[names[k]??k,pretty(x)])):typeof v==='string'?(names[v]??v):v;
      const experienceAction=op.tool==='merge_experiences'||op.tool==='remove_duplicate_experience';
      const readableProposal=global||experienceAction;
      const shown=experienceAction?op.preview:pretty(op.preview);
      if(readableProposal){const readable=(parent,value)=>{if(Array.isArray(value)){const list=element('ul',undefined,parent);for(const item of value)readable(element('li',undefined,list),item);}else if(value&&typeof value==='object'){const fields=element('dl',undefined,parent);for(const [key,item]of Object.entries(value)){element('dt',key,fields);readable(element('dd',undefined,fields),item);}}else element('span',value===null?'未设置':String(value),parent);};readable(box,shown);}
      const raw=readableProposal?element('details',undefined,box):box;if(readableProposal)element('summary','查看完整操作内容',raw);
      const preview=element('pre',JSON.stringify(shown,null,2),raw);preview.tabIndex=0;
      if(op.status==='executing'){element('p','若应用在保存时中断，请先查看业务记录，避免重复操作。',box);continue;}
      const deletingExperience=op.tool==='remove_duplicate_experience';
      const yes=element('button',deletingExperience?'确认删除':op.tool==='merge_experiences'?'确认合并':'确认保存',box),no=element('button','取消',box);yes.type=no.type='button';no.className='secondary';if(deletingExperience)yes.className='danger';yes.disabled=mismatch||!resolved;
      for(const [button,approve]of [[yes,true],[no,false]])button.onclick=safely(async()=>{yes.disabled=no.disabled=true;try{const result=await api('/decision',{sessionId:session.id,operationId:op.id,approve,context:context()});if(result.error||!global)status.textContent=result.error??(result.saved?'已保存。':'已取消。');document.dispatchEvent(new Event('career-data-changed'));lastCount=-1;await refresh();}catch(e){await refresh();throw e;}finally{yes.disabled=no.disabled=false;}});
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
      data=next;data.runningSessionId=next.running?.sessionId; // The center indexes original sessions; companion lists keep the original object scope.
      if(!global)data.sessions=data.sessions.filter(s=>sessionContext(s)?.page!=='/assistant');
      if(!data.sessions.some(s=>s.id===active)){chooseRelated();restoreDraft();}
      if(docked&&active&&agentScope(sessionContext(data.sessions.find(s=>s.id===active)))!==agentScope(resolved)&&sessionContext(data.sessions.find(s=>s.id===active))?.page!==resolved?.page&&sessionContext(data.sessions.find(s=>s.id===active))?.objectKey===resolved?.objectKey){choosingSession=true;await setContext();return;}
      if(active){const id=active,end=historyEnds.get(id);const detail=await api('?session='+encodeURIComponent(id)+scopeQuery+(end==null?'':'&before='+end));if(id!==active||generation!==readGeneration||version!==contextVersion)return;const original=detail.sessions.find(s=>s.id===active);if(original)data.sessions=data.sessions.map(s=>s.id===active?original:s);data.busyElsewhere=detail.busyElsewhere;data.running=detail.running;}
      render();
      if(docked&&panel.open&&!active&&!working&&!creating&&resolved&&(!jobRequired||resolved.jobOpportunityId||resolved.workspaceId))await newSession();
      if((data.running||data.busyElsewhere)&&!polling){polling=true;setTimeout(async()=>{polling=false;await refresh();},500);}
    }catch(e){if(generation===readGeneration&&version===contextVersion){if(global)workspace.readError(e.message,async()=>{await setContext();if(resolved)await refresh();});else status.textContent=e.message;}}
  }
  form.onsubmit=e=>{e.preventDefault();if(!send.disabled&&send.dataset.action!=='stop')void submitText(input.value);};
  async function submitText(text,recoveryKey,quick=false){
    if(working||creating||submitting||!resolved||input.disabled||data?.busyElsewhere||!text.trim())return;
    const version=contextVersion,ctx=context();
    let id=active,turn;
    submitting=true;updateSendButton();
    try{
      const localReview=!quick&&duplicateCleanupIntent(ctx,text.trim());
      const isDocument=quick||!localReview&&documentIntent(text.trim(),documents.hasDocument());
      if(isDocument){
        const result=await documents.generate(text.trim(),sessionId=>{
          if(contextVersion!==version)throw Error('当前对话已变化。');
          id=sessionId;turn=beginTurn(id,text,!quick&&!recoveryKey,recoveryKey);
        },quick);
        if(!result)restoreTurn(turn);
        else if(recoveryKey)drafts.delete(recoveryKey);
        return;
      }
      id=active??await newSession();
      if(!id||version!==contextVersion||active!==id)return;
      localStorage.setItem(memoryKey(),id);
      const accepted=await api(localReview?'/experience-review':'/message',{sessionId:id,text,context:ctx},()=>{
        if(contextVersion!==version)throw Error('当前对话已变化。');
        turn=beginTurn(id,text,!recoveryKey,recoveryKey);
      });
      turn.runId=accepted.runId;
      if(turn.stopRequested&&turn.runId)await stopRun(id,turn.runId);
      if(recoveryKey)drafts.delete(recoveryKey);
      sentDrafts.set(id,{text,count:turn.count});await refresh();
    }catch(e){
      restoreTurn(turn);showResultToast(e.message,{error:true,persistent:true});
    }finally{
      if(turn&&pendingTurns.get(id)===turn)pendingTurns.delete(id);
      submitting=false;if(data&&resolved)render();else updateSendButton();
    }
  }
  async function stopRun(sessionId,runId){
    if(!runId||stoppingId===runId)return;
    stoppingId=runId;updateSendButton();
    try{await api('/stop',{sessionId,runId});await refresh()}catch(error){stoppingId=null;const turn=pendingTurns.get(sessionId);if(turn)turn.stopRequested=false;updateSendButton();throw error}
  }
  send.onclick=e=>{
    if(send.dataset.action!=='stop')return;
    e.preventDefault();
    const turn=pendingTurns.get(active);if(turn)turn.stopRequested=true;
    if(documents.generating(active)){documents.stop(active);updateSendButton();return}
    const id=data?.running?.sessionId===active?data.running.id:turn?.runId;
    updateSendButton();if(id)void safely(()=>stopRun(active,id))();
  };
  placeEntry();
  if(docked&&panel.open)void (async()=>{void dockConnection.refresh();await setContext();if(!jobHistory)await refresh();})();
  if(global)feed.addEventListener('workbench-notification-in-view',()=>{if(!polling)void refresh();});
  const previousChat=global?pageState('chat',()=>({id:active})):{};
  if(global)void (async()=>{await setContext();if(!resolved)return;await refresh();const requested=new URLSearchParams(location.search).get('session')??previousChat.id;if(requested&&requested!==active&&data?.sessions.some(s=>s.id===requested)){sessions.value=requested;await sessions.onchange();}const id=new URLSearchParams(location.search).get('mail');if(id){input.value='请读取并分析这封招聘通知（邮件ID：'+id+'），先核实内容，不要自动修改申请或创建日程。';input.dispatchEvent(new Event('input'));}})().finally(()=>settlePageRead(['/assistant']));
}
