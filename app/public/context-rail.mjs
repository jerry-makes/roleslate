import {AGENT_SCENES} from './agent-scenes.mjs';
const node=(parent,tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;parent?.append(n);return n;};
const button=(parent,text,fn)=>{const b=node(parent,'button',text);b.type='button';b.className='secondary';b.onclick=fn;return b;};
const prompts={
  '/opportunities':['解读岗位职责','查看岗位风险依据','比较值得关注的岗位','根据求职偏好查询岗位'],
  '/my-jobs':['分析岗位与我的能力差距','提出岗位简历草稿方案','查看尚未投递的岗位','提出投递跟进提醒'],
  '/preparation':['检查简历与真实经历的依据','提出简历表达优化建议','提出新简历草稿方案','查询相关求职日程'],
  '/resume':['检查通用简历的真实依据','提出简历表达优化建议','查询已有简历版本','查看我的求职偏好'],
  '/applications':['总结当前投递进展','查询长期未跟进的申请','查看笔试和面试日程','提出后续跟进提醒']
};
prompts['/personal-profile']=prompts['/resume'];
Object.assign(prompts,{
 '/profile':['查看已确认的经历事实','核对经历中的信息缺口','查询已有简历版本','整理需要补充的经历证据'],
 '/roles':['根据已有经历讨论求职方向','查询值得验证的真实岗位','核对方向所需的经历证据','整理下一步验证问题'],
 '/organizer':['查看近期日程','查询未定日期的事项','查看待跟进申请','提出下一步安排建议'],
 '/mailbox':['查询待处理招聘通知','查看最近已同步邮件','查询关联申请进展','提出邮件通知的跟进建议'],
 '/automations':['查看已有自动化任务','查询最近执行记录','核对待跟进事项','解释任务执行前需要确认的范围'],
 '/crawler':['查询本地岗位的来源线索','核对岗位原文与来源','查询待核实的岗位信息','查看本地岗位记录'],
 '/workspace':['核对当前岗位与真实经历','查看岗位信息缺口','查询当前岗位的简历版本','提出投递前准备建议'],
 '/jobs':['查询已有岗位','比较值得关注的机会','核对岗位来源','整理待验证的岗位要求']
});
export function installContextRail(){
  if(location.pathname==='/assistant')return;
  const main=document.querySelector('.page')??document.querySelector('main');
  if(document.getElementById('context-rail')||!main||AGENT_SCENES[location.pathname]?.retired)return;
  main.classList.add('page');
  const path=location.pathname,scene=AGENT_SCENES[path],suite=['/','/organizer','/profile','/personal-profile','/roles'].includes(path)||main.classList.contains('suite-remaining'),polished=['/opportunities','/crawler'].includes(path),preserveIntent=['/my-jobs','/opportunities'].includes(path),wide=()=>innerWidth>=(suite?1600:(preserveIntent||polished)?1380:1500)&&!['/resume','/personal-profile','/preparation','/workspace','/assistant'].includes(path);
  const notesOnly=['/','/assistant','/analysis','/api-config','/settings'].includes(path);
  const page=main,launcher=node(null,'div');launcher.id='context-rail-launcher';page.prepend(launcher);
  if(polished||suite||page.classList.contains('suite-remaining'))page.querySelector(':scope>header>div.actions')?.append(launcher);
  const toggle=button(launcher,scene?'助手':'工作信息',()=>{if(visible())close();else open();});toggle.id='context-rail-toggle';toggle.setAttribute('aria-controls','context-rail');
  const quick=node(launcher,'div');quick.id='context-quick-actions';

  if(scene){
    const launchLabel=path==='/'?'打开侧栏助理':scene.name;
    toggle.classList.add('workspace-entry');toggle.setAttribute('aria-label',launchLabel);toggle.title=path==='/'?launchLabel:'打开'+launchLabel;toggle.setAttribute('aria-controls','job-agent');toggle.setAttribute('aria-expanded','false');
    toggle.innerHTML='<span class="entry-mark" aria-hidden="true"><svg viewBox="0 0 32 32"><path d="M4 24C12 24 9 8 17 8s6 14 12 14"/><circle cx="17" cy="8" r="3"/></svg></span><span>'+launchLabel+'</span>';
    toggle.onclick=()=>document.dispatchEvent(new Event('pool-agent-toggle'));
    // Keep note mounting points; the obsolete assistant gateway is not created.
    const noteHost=node(document.body,'aside');noteHost.id='context-rail';noteHost.hidden=true;const notes=node(noteHost,'section');notes.id='context-notes';node(notes,'div').id='context-note-actions';
    document.dispatchEvent(new Event('context-rail-layout'));return;
  }
  const dialog=node(document.body,'dialog');dialog.id='context-rail-dialog';dialog.setAttribute('aria-label','页面信息栏');
  const rail=node(document.body,'aside');rail.id='context-rail';rail.setAttribute('aria-label','页面信息栏');
  const heading=node(rail,'header');node(heading,'h2',notesOnly?'随心贴':preserveIntent||path==='/resume'?scene.name:scene?'求职助手':'工作信息');const railClose=button(heading,'收起',()=>close());if(polished){railClose.setAttribute('aria-label','收起');railClose.title='收起助手';railClose.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16m-6-6 6 6-6 6"/></svg>';}
  const content=node(rail,'div');content.id='context-rail-content';
  if(scene){
    const card=node(content,'section');card.className='context-card context-agent';if(preserveIntent){const mark=node(card,'div');mark.className='time-agent-mark';mark.innerHTML='<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M4 24C12 24 9 8 17 8s6 14 12 14" stroke="#315db8" stroke-width="2.5" fill="none"/><circle cx="17" cy="8" r="3" fill="#77bda6"/></svg>';}node(card,'h3',path==='/my-jobs'?'下一步，一起准备':path==='/opportunities'?'把机会，看清楚':scene.name);
    const info=node(card,'p','当前页面：'+scene.scope);info.id='context-agent-binding';
    const slot=node(card,'div');slot.id='context-agent-entry';
    const shortcuts=node(card,'div');shortcuts.className='context-shortcuts';
    const pagePrompts=path==='/opportunities'?['查询本地岗位','查找需要核实的岗位','比较值得关注的岗位','根据求职偏好查询岗位']:path==='/my-jobs'?['比较我的岗位与个人经历','查询已有简历版本','查看尚未投递的岗位','查询待跟进的日程']:prompts[path];
    const actions=pagePrompts.map(prompt=>{const b=button(shortcuts,prompt,()=>{closeDrawer();document.dispatchEvent(new CustomEvent('workbench-agent-open',{detail:{prompt:b.textContent}}));});return b;});
    node(card,'small','快捷操作先起草问题，由你发送；不会自动调用 AI。');
    document.addEventListener('workbench-agent-resolved',e=>{info.textContent=e.detail.label;for(const [i,b]of actions.entries())b.textContent=(e.detail.hasObject?prompts[path]:pagePrompts)[i];});
  }
  const summary=scene||notesOnly?null:node(content,'div');if(summary){summary.id='context-summary';node(summary,'p','展开后读取本页概览');}
  if(notesOnly)rail.dataset.notesOnly='true';
  const overviewNames={'/profile':'经历概览','/roles':'方向概览','/organizer':'日程概览','/mailbox':'邮箱概览','/automations':'任务概览','/crawler':'来源概览','/workspace':'岗位判断概览','/assistant':'会话资料','/jobs':'发现概览','/job-search':'候选概览'};
  const entryName=path==='/opportunities'?'岗位助手':scene?scene.name:overviewNames[path]??'页面概览';heading.querySelector('h2').textContent=entryName;
  toggle.classList.add('workspace-entry');toggle.setAttribute('aria-label',entryName);toggle.title='打开'+entryName;toggle.innerHTML='<span class="entry-mark" aria-hidden="true"><svg viewBox="0 0 32 32"><path d="M4 24C12 24 9 8 17 8s6 14 12 14"/><circle cx="17" cy="8" r="3"/></svg></span><span>'+entryName+'</span>';
  const notes=node(content,'section');notes.id='context-notes';notes.className='context-card context-note-card';if(!notesOnly)node(notes,'h3','随心贴');
  const noteActions=node(notes,'div');noteActions.id='context-note-actions';
  // User intent survives responsive suspension; compact opening is a separate surface.
  const preferenceKey='career-context-rail-expanded';
  const stored=()=>{try{return JSON.parse(localStorage.getItem(preferenceKey)??'null');}catch{return null;}};
  const remember=value=>{try{localStorage.setItem(preferenceKey,JSON.stringify(value));}catch{/* Current-window intent still works. */}};
  let expanded=stored()??false,compactOpen=false,loaded=false,busy=false,pending=false,timer,refreshTimer;
  // Desktop assistance owns a column; only compact windows use a drawer.
  const canDock=()=>!notesOnly&&innerWidth>=1280;
  // Native close events are queued; use actual modal state during rapid reopening.
  const visible=()=>canDock()?expanded:dialog.open;
  function layout(){
    document.body.classList.add('has-context-rail');document.body.classList.toggle('context-rail-wide',expanded&&canDock());
    if(canDock()){compactOpen=false;if(dialog.open)dialog.close();if(rail.parentElement!==document.body)document.body.append(rail);rail.hidden=false;rail.inert=!expanded;}
    else{document.body.classList.remove('context-rail-wide');if(rail.parentElement!==dialog)dialog.append(rail);rail.hidden=false;rail.inert=false;if(compactOpen&&!dialog.open)dialog.showModal();}
    rail.dataset.open=String(canDock()?expanded:dialog.open);toggle.hidden=notesOnly;toggle.setAttribute('aria-expanded',String(visible()));
    rail.dataset.preference=expanded?'expanded':'closed';rail.dataset.suspended=String(!canDock()&&expanded&&!compactOpen);toggle.setAttribute('aria-controls',canDock()?'context-rail':'context-rail-dialog');
    document.dispatchEvent(new Event('context-rail-layout'));if(visible()&&!loaded)void load();
  }
  function open(){expanded=true;remember(true);compactOpen=!canDock();layout();}
  function close(){expanded=false;remember(false);compactOpen=false;if(dialog.open)dialog.close();layout();toggle.focus({preventScroll:true});}
  function closeDrawer(){if(dialog.open){compactOpen=false;dialog.close();layout();}}
  dialog.addEventListener('close',()=>{
    // close is queued: an old close must not collapse a drawer that has reopened.
    if(dialog.open||canDock())return;
    // Internal transitions clear compactOpen before closing. Only an external
    // native close still owns an open surface and represents a user dismissal.
    if(compactOpen){compactOpen=false;expanded=false;remember(false);}
    layout();
  });
  dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
  document.addEventListener('context-rail-close',closeDrawer);
  async function load(){
    if(!summary||!visible())return;if(busy){pending=true;return;}busy=true;
    try{const r=await fetch('/api/profile/sidebar?page='+encodeURIComponent(path)+'&timeZone='+encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone),{headers:{'x-profile-key':localStorage.getItem('career-profile-local-key')??''},signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error();const data=await r.json();summary.replaceChildren();
      for(const row of data.cards){const card=node(summary,'section');card.className='context-card';const top=node(card,'div');top.className='context-card-title';node(top,'h3',row.title);const more=node(top,'a','查看');more.className='workbench-text-link';more.href=row.href;
        if(!row.items.length)node(card,'p','暂无记录').className='context-empty';
        for(const item of row.items){const a=node(card,'a');a.className='context-summary-row';a.href=item.href;node(a,'strong',item.label);node(a,'span',item.detail);}
      }loaded=true;
    }catch{summary.replaceChildren();node(summary,'p','概览暂时无法读取');button(summary,'重试',()=>load());}
    finally{busy=false;if(pending){pending=false;schedule();}}
  }
  function schedule(){loaded=false;clearTimeout(timer);timer=setTimeout(()=>{if(visible())void load();},180);}
  for(const event of ['career-data-changed','workspace-view-updated'])document.addEventListener(event,schedule);
  addEventListener('focus',schedule);addEventListener('resize',layout);
  function startPolling(){if(['/mailbox','/automations'].includes(path)){clearInterval(refreshTimer);refreshTimer=setInterval(()=>{if(!document.hidden&&visible())schedule();},30000);}}
  startPolling();
  addEventListener('pagehide',()=>{clearTimeout(timer);clearInterval(refreshTimer);});
  addEventListener('pageshow',event=>{if(event.persisted){layout();schedule();startPolling();}});
  addEventListener('storage',event=>{if(event.key===preferenceKey){expanded=stored()??false;compactOpen=false;layout();}});
  layout();
}
