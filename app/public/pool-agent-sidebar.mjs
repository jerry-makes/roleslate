import {compareSessionHistory} from './agent-scenes.mjs';
import {overflowTitle} from './text-overflow-title.mjs';
// Presentation and focus only. agent-client owns all context, sessions and requests.
import {anchoredPopover,dropdownChevron,installHistoryScroll} from './ui-surfaces.mjs';
const companionPresentations={
 '/':{title:'从当前任务继续',intro:'围绕真实岗位、通知和安排。',placeholder:'围绕首页提问…',questions:['安排今天的优先级','查看待确认的通知','总结当前岗位进展']},
 '/profile':{title:'把经历整理清楚',intro:'从已确认事实继续。',placeholder:'询问这段经历…',questions:['核对这段经历的信息缺口','哪些事实可以用于简历？','梳理需要补充的依据']},
 '/resume':{title:'一起打磨这份简历',intro:'依据真实经历，提出表达建议。',placeholder:'询问当前简历…',questions:['核对简历的事实依据','哪些表达可以更清楚？','查看当前保存的版本']},
 '/resumes':{title:'查看简历与版本',intro:'依据已保存内容继续。',placeholder:'询问简历或版本…',questions:['查看已保存的简历','核对当前简历的事实依据','查看岗位关联与投递记录']},
 '/preparation':{title:'准备这份岗位简历',intro:'保留版本与真实依据。',placeholder:'询问当前岗位简历…',questions:['检查岗位与简历的对应关系','查看已保存版本','梳理准备要点']},
 '/personal-profile':{title:'整理我的个人资料',intro:'只使用已保存的资料。',placeholder:'询问个人资料…',questions:['查看已保存的个人资料','核对教育经历','还有哪些资料未填写？']},
 '/mailbox':{title:'跟进招聘通知',intro:'核对归属，再衔接岗位与日程。',placeholder:'询问已同步的招聘邮件…',questions:['查看待确认的招聘通知','哪些邮件需要跟进？','查询相关岗位的日程']},
 '/organizer':{title:'安排下一步',intro:'从已有日程与待办继续。',placeholder:'询问日程与安排…',questions:['查看近期安排','有哪些未定日期的事项？','整理本周准备顺序']},
 '/automations':{title:'查看任务与执行',intro:'核对计划和实际执行结果。',placeholder:'询问自动化任务…',questions:['查看任务执行记录','解释最近的失败原因','核对已有任务的范围']},
 '/workspace':{title:'核对岗位与真实经历',intro:'从已保存的判断和依据继续。',placeholder:'询问当前岗位分析…',questions:['查看当前岗位的信息缺口','核对岗位要求的支持依据','梳理准备顺序']}
};
const brand='<svg aria-hidden="true" viewBox="0 0 32 32"><path d="M4 24C12 24 9 8 17 8s6 14 12 14" fill="none" stroke="#b8deec" stroke-width="2.5"/><circle cx="17" cy="8" r="3" fill="#99ddc8"/></svg>';
const icon='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>';
export function poolAgentSidebar({panel,header,close,contextLabel,sessionBar,sessions,fresh,rename,remove,deletionBlocked,historyActions,editor,notice,form,input,feed,scene={name:'岗位助手'},pool=true}){
 panel.className='pool-agent-sidebar';panel.setAttribute('role','complementary');panel.setAttribute('aria-hidden','true');panel.inert=true;
 close.innerHTML=icon;close.className='secondary pool-agent-close';close.setAttribute('aria-label','收起'+scene.name);close.title='收起'+scene.name;
 header.className='pool-agent-heading';header.prepend(close);notice.hidden=true;form.classList.add('pool-agent-composer');form.querySelector('label').classList.add('visually-hidden');const presentation=location.pathname==='/my-jobs'?{title:'围绕这个岗位，准备下一步',intro:'核对要求与经历，梳理准备和投递。',placeholder:'询问当前岗位或准备安排…',questions:['解读当前岗位的要求','核对我的经历与岗位差距','如何准备这个岗位？','梳理投递前的下一步']}:location.pathname==='/roles'?{title:'从经历出发，找到方向',intro:'讨论可能性，用真实岗位验证。',placeholder:'聊聊方向、经历或下一步…',questions:['根据已有经历讨论求职方向','我还需要补充哪些方向信息？','哪些真实岗位可以验证方向？','整理下一步验证计划']}:location.pathname==='/applications'?{title:'一起推进每次申请',intro:'梳理投递进展，安排下一步。',placeholder:'询问申请进展或跟进安排…',questions:['总结当前投递进展','有哪些申请需要跟进？','查看近期笔试和面试日程','帮我梳理下一步跟进计划']}:{title:'一起看清岗位机会',intro:'解读要求，比较机会，梳理下一步。',placeholder:'询问岗位、要求或求职安排…'};Object.assign(presentation,companionPresentations[location.pathname]??{});input.placeholder=presentation.placeholder;input.rows=1;
 const resize=()=>{input.style.height='auto';input.style.height=Math.min(128,Math.max(44,input.scrollHeight))+'px';};input.addEventListener('input',resize);
 const continuation=document.createElement('a');continuation.href='/assistant';continuation.className='ui-action-link agent-center-link';continuation.textContent='前往会话中心';header.append(continuation);
 const send=form.querySelector('[type=submit]');send.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 20V4m-6 6 6-6 6 6"/></svg>';send.setAttribute('aria-label','发送');
 const tools=document.createElement('div');tools.className='pool-agent-tools';contextLabel.after(tools);sessionBar.hidden=historyActions.hidden=true;editor.hidden=true;
 const directionPage=location.pathname==='/roles';
 if(directionPage)tools.hidden=true;
 const picker=document.createElement('button');picker.type='button';picker.id='pool-session-picker';picker.className='secondary';picker.setAttribute('aria-haspopup','dialog');picker.setAttribute('aria-label','选择会话');const caption=document.createElement('span');caption.className='pool-session-caption';picker.append(caption,dropdownChevron());tools.append(picker);
 const menu=document.createElement('section');menu.id='pool-session-menu';menu.className='pool-session-menu';menu.setAttribute('role','dialog');menu.setAttribute('aria-label','会话');panel.append(menu);
 const rows=document.createElement('div');rows.className='pool-session-rows';menu.append(rows);installHistoryScroll(rows);const menuFooter=document.createElement('footer');menuFooter.append(fresh);menu.append(menuFooter);
 const popup=anchoredPopover(picker,menu,{width:360,above:false});
 // A native invoker is excluded from light-dismiss. A manual onclick can reopen
 // a popover that the browser just dismissed on pointerdown of this same button.
 picker.popoverTargetElement=menu;picker.popoverTargetAction='toggle';
 menu.addEventListener('toggle',e=>{if(e.newState==='open'){popup.position();(rows.querySelector('[aria-current=true]')??fresh).focus();}});
 const focusables=()=>[...menu.querySelectorAll('button:not(:disabled)')];
 menu.addEventListener('keydown',e=>{const items=focusables(),i=items.indexOf(document.activeElement);if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();items[e.key==='Home'?0:e.key==='End'?items.length-1:(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length]?.focus();}else if(e.key==='Tab'&&((e.shiftKey&&i===0)||(!e.shiftKey&&i===items.length-1))){e.preventDefault();items[e.shiftKey?items.length-1:0]?.focus();}});
 fresh.addEventListener('click',()=>popup.hide());
 let menuSignature='';
 function update(data,active){
  if(directionPage)tools.hidden=!data.sessions.some(session=>session.messageTotal>0||session.messages?.length||session.operations?.length);
  const current=data.sessions.find(s=>s.id===active);continuation.href='/assistant'+(current?'?session='+encodeURIComponent(current.id):'');caption.textContent=current?(Array.from(sessions.options).find(o=>o.value===active)?.textContent??current.title):'新会话';overflowTitle(picker,caption,caption.textContent,!current);
  const labels=new Map(Array.from(sessions.options,o=>[o.value,o]));
  const items=data.sessions.filter(s=>labels.has(s.id)).sort(compareSessionHistory);
  const signature=JSON.stringify([items.map(s=>[s.id,labels.get(s.id).textContent,deletionBlocked(s.id)]),active,!!data.running]);
  if(signature===menuSignature)return;menuSignature=signature;
  const top=rows.scrollTop,focus=document.activeElement,focusId=focus?.closest('.pool-session-row')?.dataset.sessionId;
  const section=document.createElement('section');
  for(const session of items){const option=labels.get(session.id);const row=document.createElement('div');row.className='pool-session-row conversation-list-row';row.dataset.sessionId=option.value;row.dataset.current=String(option.value===active);section.append(row);
    const choose=document.createElement('button');choose.type='button';choose.className='pool-session-choose conversation-list-select';const name=document.createElement('span');name.className='conversation-list-title';name.textContent=option.textContent;choose.append(name);overflowTitle(choose,name,option.textContent);choose.setAttribute('aria-current',String(option.value===active));choose.onclick=()=>{sessions.value=option.value;sessions.onchange();popup.hide();};row.append(choose);
    for(const [name,action,path]of [['重命名',rename,'M4 16v4h4L20 8l-4-4ZM13 7l4 4'],['删除对话',remove,'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5m4-5v5']]){const b=document.createElement('button');b.type='button';b.className='pool-session-manage conversation-list-action';b.dataset.action=action===remove?'delete':'rename';b.setAttribute('aria-label',name);b.title=name;b.disabled=action===remove?deletionBlocked(option.value):!!data.running;b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+path+'"/></svg>';b.onclick=()=>{popup.hide();if(action===remove){void remove(option.value,picker);return}action.sessionTarget=option.value;action.uiOpener=picker;action.click();};row.append(b);}
  }
  rows.replaceChildren(section);rows.scrollTop=top;
  if(focusId){const row=section.querySelector('[data-session-id="'+CSS.escape(focusId)+'"]');(row?.querySelector(focus.matches('.pool-session-choose')?'.pool-session-choose':'[aria-label="'+CSS.escape(focus.getAttribute('aria-label'))+'"]')??fresh).focus({preventScroll:true});}
 }
 input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();form.requestSubmit();}});
 const preference='career-companion-open:'+location.pathname;let opened=false;try{opened=localStorage.getItem(preference)==='true';}catch{}let host=null,opener=null;const remember=()=>{try{localStorage.setItem(preference,String(opened));}catch{}};
 const suspended=new Map();
 const detail=pool?document.getElementById('opportunity-dialog'):null;
 const main=document.querySelector('.page')??document.querySelector('main');
 document.body.classList.add('docked-agent-page');
 const modalStates=new Map(),businessDocks=new WeakMap();
 const coordinated=node=>['career-management-dialog','profile-a-detail'].includes(node?.id);
 function businessDock(node){if(!coordinated(node))return node;let dock=businessDocks.get(node);if(!dock){dock=document.createElement('div');dock.className='pool-agent-viewport';node.append(dock);businessDocks.set(node,dock);node.classList.add('career-coordinated-dialog');}return dock;}
 // Keep the same detail nodes and scrolling viewport while its surface changes width.
 const surface=document.createElement('div');surface.className='pool-detail-surface';
 if(detail){for(const child of [...detail.children])if(!child.matches('dialog'))surface.append(child);detail.prepend(surface);detail.classList.add('pool-coordinated-dialog');}
 const detailDock=document.createElement('div');detailDock.className='pool-agent-viewport';detail?.append(detailDock);
 const narrow=matchMedia('(max-width:900px)'),detailNarrow=matchMedia('(max-width:1111px)');
 const isOverlay=()=>host===detail||host?.id==='profile-a-detail'?detailNarrow.matches:narrow.matches||host!==document.body&&!coordinated(host);
 function layout(){
  const business=pool?null:document.querySelector('#application-dialog[open],#career-management-dialog[open]:not([data-agent-disabled=true]),#profile-a-detail[open]');
  const next=detail?.open?detail:business??document.body;
  if(next!==host){if(host&&host!==document.body){opened=false;host.classList.remove('pool-detail-agent-open');}host=next;(host===detail?detailDock:businessDock(host)).append(panel);}
  panel.classList.toggle('in-pool-detail',host===detail);
  detail?.classList.toggle('pool-detail-agent-open',opened&&host===detail);
  panel.classList.toggle('in-business-dialog',host!==document.body&&host!==detail);
  if(coordinated(host)){host.classList.toggle('pool-detail-agent-open',opened);const dock=businessDocks.get(host);dock.inert=!opened;dock.style.pointerEvents=opened?'auto':'none';}
  detailDock.inert=!opened;detailDock.style.pointerEvents=opened?'auto':'none';
  document.body.classList.toggle('pool-agent-open',opened);
  document.body.classList.toggle('pool-agent-in-detail',opened&&host!==document.body);
  panel.dataset.open=String(opened);panel.inert=!opened;panel.setAttribute('aria-hidden',String(!opened));
  const overlay=opened&&isOverlay();document.body.classList.toggle('pool-agent-overlay',overlay);panel.setAttribute('role',overlay?'dialog':'complementary');if(overlay)panel.setAttribute('aria-modal','true');else panel.removeAttribute('aria-modal');
  surface.inert=overlay&&host===detail;
  main.inert=main.dataset.pageRead==='loading'||overlay&&host===document.body;
  for(const [node,value]of modalStates)node.inert=value;modalStates.clear();
  if(overlay&&host!==document.body&&host!==detail)for(const node of host.children)if(node!==panel&&!node.classList.contains('pool-agent-viewport')){modalStates.set(node,node.inert);node.inert=true;}
  if(overlay&&host===document.body){for(const node of [document.getElementById('app-sidebar'),document.getElementById('shell-menu-open')].filter(Boolean)){if(!suspended.has(node))suspended.set(node,node.inert);node.inert=true;}}
  else{for(const [node,value]of suspended)node.inert=node.id==='app-sidebar'&&document.body.dataset.navMode==='hidden'?true:value;suspended.clear();}
  for(const button of document.querySelectorAll('#context-rail-toggle,#agent-open')){button.setAttribute('aria-controls',panel.id);button.setAttribute('aria-expanded',String(opened));}
  const r=panel.getBoundingClientRect();const width=Math.max(160,Math.min(360,r.width-16,innerWidth-16));panel.style.setProperty('--agent-confirm-width',width+'px');panel.style.setProperty('--agent-confirm-center',Math.max(width/2+8,Math.min(innerWidth-width/2-8,r.left+r.width/2))+'px');
  document.dispatchEvent(new Event('pool-agent-layout'));
 }
 function hide({restore=true}={}){opened=false;remember();layout();if(restore&&opener?.isConnected&&!opener.closest('[inert]'))opener.focus({preventScroll:true});}
 function show(from=document.activeElement){if(!opened)opener=from;opened=true;remember();layout();close.focus({preventScroll:true});}
 panel.close=()=>hide();Object.defineProperty(panel,'open',{get:()=>opened});panel.showModal=()=>show();
 close.onclick=()=>hide();
 // Let the draft search handle composition and clearing before closing the viewer.
 const draftSearchUsesEscape=e=>e.key==='Escape'&&panel.contains(e.target)&&e.target.matches?.('.document-qa-find input')&&(e.target.value||e.isComposing||e.keyCode===229);
 document.addEventListener('keydown',e=>{if(draftSearchUsesEscape(e))return;if(e.key==='Escape'&&[...document.querySelectorAll('.note-composer')].some(n=>n.checkVisibility()))return;if(!opened||panel.querySelector('dialog[open]')||document.querySelector('#ui-confirm-dialog[open],#main-ai-settings-dialog[open]'))return;if(e.key==='Escape'&&panel.classList.contains('document-open')&&!document.querySelector('dialog[open]:not(#opportunity-dialog):not(.career-coordinated-dialog)')){e.preventDefault();e.stopImmediatePropagation();panel.dispatchEvent(new Event('close-document-editor'));return;}if(menu.matches(':popover-open')){if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();popup.hide();picker.focus();}return;}if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();hide();}else if(e.key==='Tab'&&isOverlay()){const nodes=[...panel.querySelectorAll('button,a[href],textarea,select,input,summary,[contenteditable="plaintext-only"]')].filter(n=>!n.disabled&&n.checkVisibility()&&!n.closest('[inert]'));const first=nodes[0],last=nodes.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}}},true);
 if(detail)new MutationObserver(layout).observe(detail,{attributes:true,attributeFilter:['open']});
 else new MutationObserver(records=>{if(records.some(r=>r.target.matches('#application-dialog,#career-management-dialog,#profile-a-detail')))layout();}).observe(document.body,{subtree:true,attributes:true,attributeFilter:['open']});
 document.addEventListener('page-read-settled',layout);
 addEventListener('resize',layout);narrow.addEventListener('change',layout);detailNarrow.addEventListener('change',layout);panel.addEventListener('transitionend',()=>{if(opened)layout();});
 layout();
 return {layout,hide,picker,update,resize,clear:()=>popup.hide(),toggle(open){if(opened)hide();else open();},empty(){const missing=location.pathname==='/my-jobs'&&!JSON.parse(contextLabel.dataset.context??'{}').jobOpportunityId&&!JSON.parse(contextLabel.dataset.context??'{}').workspaceId;const box=document.createElement('section');box.className='agent-welcome pool-agent-welcome';const mark=document.createElement('div');mark.className='agent-welcome-mark';mark.innerHTML=brand;const title=document.createElement('h3');title.textContent=missing?'先选择一个岗位':presentation.title;const intro=document.createElement('p');intro.textContent=missing?'从左侧选择岗位，继续专属对话。':presentation.intro;const suggestions=document.createElement('div');suggestions.className='agent-suggestions';for(const text of missing?[]:presentation.questions??(contextLabel.dataset.context&&JSON.parse(contextLabel.dataset.context).jobOpportunityId?['解读这个岗位的职责','有哪些要求需要核实？','比较类似岗位','如何准备这个岗位？']:['查询最近新增的岗位','比较值得关注的机会','查找需要核实的岗位','根据求职偏好查询岗位'])){const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=text;b.onclick=()=>{input.value=text;input.dispatchEvent(new Event('input'));input.focus();};suggestions.append(b);}box.append(mark,title,intro,suggestions);feed.append(box);}};
}
