import {settingsButton,settingsRow,settingsSwitchRow} from './settings-layout.mjs';
import {revealPanelContent} from './panel-motion.mjs';
import {publishedReleaseNotes} from './release-notes.mjs';

const activePhases = new Set(['checking','downloading','installing']);
const availablePhases = new Set(['available','downloading','ready','installing','simulated']);
const actions = {
  loading:'检查更新', checking:'正在检查', downloading:'正在下载', installing:'正在安装',
  available:'更新新版本', ready:'安装并重启', offline:'重试检查', untrusted:'重试检查', download_failed:'重试检查',
};
const messages = {
  current:'当前已是最新版本。',
  installing:'正在关闭工作台并安装更新…',
  offline:'更新服务暂不可用，请重试。',
  untrusted:'更新校验失败，未安装。',
  download_failed:'更新未下载完成，请检查连接及 D 盘空间后重试。',
};

function add(parent,tag,text,className){
  const element=document.createElement(tag);
  if(text)element.textContent=text;
  if(className)element.className=className;
  parent.append(element);
  return element;
}

function releaseList(state={},currentVersion){
  const checked=state.releaseNote??(state.version?{version:state.version,notes:state.notes,publishedAt:state.publishedAt}:null);
  const available=availablePhases.has(state.phase)?state.version:null;
  const items=publishedReleaseNotes.filter(entry=>entry.version!==checked?.version||state.simulated);
  if(checked){
    const base=!state.simulated&&publishedReleaseNotes.find(entry=>entry.version===checked.version);
    items.unshift({...checked,changes:base&&(!checked.notes||checked.notes===base.notes)?base.changes:undefined,notes:checked.notes||base?.notes,publishedAt:checked.publishedAt||base?.publishedAt,simulated:state.simulated});
  }
  return items.sort((a,b)=>Number(b.version===available)-Number(a.version===available)||
    (b.publishedAt??'').localeCompare(a.publishedAt??'')).map(item=>({
      ...item,
      current:item.version===currentVersion&&!item.simulated,
      available:item.version===available&&!!item.simulated===!!state.simulated,
    }));
}

// Signed notes are plain text, never markup. Keep complete bullets in the
// reader, and use the same text for a short, bounded overview.
function releaseText(parent,notes,summary=false){
  const lines=notes.trim().split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
  const bullets=lines.length>1&&lines.every(line=>/^[•·*-]\s+/.test(line));
  const text=add(parent,bullets?'ul':'p',null,summary?'update-summary-notes':'release-notes-text');
  if(bullets){
    // Keep old menu instructions in the original record, not in today's shortcuts.
    const changes=summary?lines.filter(line=>!line.includes(' → ')):lines;
    for(const line of (changes.length?changes:lines).slice(0,summary?2:lines.length)){
      const item=add(text,'li');
      add(item,'span',line.replace(/^[•·*-]\s+/,''));
    }
  }else text.textContent=summary?lines[0]:notes;
}

// The short signed text remains unchanged. Only use the bundled expansion
// when it matches this release. Unknown/older channels may send plain text.
function changesFor(item){
  if(item.changes?.length)return item.changes;
  const lines=(item.notes||'').split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  const parsed=lines.map(line=>/^【(新增|改进|修复)】(.+)$/.exec(line));
  if(parsed.length&&parsed.every(Boolean))return parsed.map(([,type,text])=>({type,text}));
}

// Only summarize published versions. Keep the full log and provider-supplied update notes intact.
const recentHighlights={
  '0.4.5':[
    {type:'新增',text:'招聘邮箱能识别面试、笔试和测评邀请，首次同步也会提醒仍可跟进的事项。'},
    {type:'改进',text:'求职助理支持查重和合并经历。AI 配置可先保存连接，再选模型、测能力。'},
    {type:'修复',text:'切换页面更顺畅，修改投递安排和恢复旧备份更可靠。'},
  ],
};
function renderChanges(container,item,summary=false){
  const changes=changesFor(item);
  if(!changes){
    releaseText(container,item.notes||'此版本未提供更新说明。',summary);
    return;
  }
  const ul=add(container,'ul',null,'release-changes');
  const highlights=summary&&item.current&&!item.simulated&&
    publishedReleaseNotes.some(entry=>entry.version===item.version&&entry.changes===item.changes)&&recentHighlights[item.version];
  const entries=highlights||(summary?changes.filter((entry,i)=>i===changes.findIndex(other=>other.type===entry.type)).slice(0,3):changes);
  for(const {type,text} of entries){
    const row=add(ul,'li');
    const tag=add(row,'span',type,'change-type');
    tag.dataset.type=type;
    add(row,'span',text,'change-copy');
  }
}

function dateLabel(parent,item){
  if(!item.publishedAt)return;
  const time=add(parent,'time',item.publishedAt);
  time.dateTime=item.publishedAt;
  if(item.simulated)time.setAttribute('aria-label','模拟日期 '+item.publishedAt);
}

function releaseStatus(item){
  if(item.simulated)return item.available?'可更新 · 模拟':'模拟';
  return item.available?'可更新版本':item.current?'当前版本':'';
}

// One article owns the release text. Switching versions replaces only its contents.
export function renderReleaseHistory(panel,{state,currentVersion}){
  const items=releaseList(state,currentVersion);
  panel.classList.add('settings-reference-body','release-reader');
  if(!items.length){
    add(panel,'p','暂无更新日志。','settings-update-empty');
    return;
  }
  const nav=add(panel,'div',null,'release-nav');
  const list=add(nav,'div',null,'release-list');
  list.role='tablist';
  list.setAttribute('aria-label','选择版本');
  list.setAttribute('aria-orientation','vertical');
  const compact=add(nav,'div',null,'release-picker');
  const picker=add(compact,'select');
  picker.setAttribute('aria-label','选择版本');
  const body=add(panel,'article',null,'release-article');
  body.id='release-article';
  body.tabIndex=0;
  body.setAttribute('aria-labelledby','release-article-title');
  const tabs=[];
  if(items.length===1){
    nav.remove();
    panel.classList.add('single-release');
  }else{
    body.role='tabpanel';
    for(const [index,item] of items.entries()){
      const status=releaseStatus(item);
      const tab=add(list,'button',null,'release-tab');
      tab.type='button';
      tab.role='tab';
      tab.setAttribute('aria-controls',body.id);
      const line=add(tab,'span',null,'release-tab-label');
      add(line,'strong',item.version);
      if(status)add(line,'span',item.simulated?'模拟':item.current?'当前':'可更新');
      dateLabel(tab,item);
      tab.onclick=()=>select(index);
      tabs.push(tab);
      add(picker,'option',[item.version,status,item.publishedAt].filter(Boolean).join('　')).value=String(index);
    }
    picker.onchange=()=>select(picker.selectedIndex);
    list.onkeydown=event=>{
      const index=tabs.indexOf(event.target);
      if(index===-1)return;
      const next=({ArrowDown:index+1,ArrowUp:index-1,Home:0,End:items.length-1})[event.key];
      if(next===undefined)return;
      event.preventDefault();
      const target=(next+items.length)%items.length;
      select(target);
      tabs[target].focus({preventScroll:true});
      tabs[target].scrollIntoView({block:'nearest'});
    };
  }
  let currentIndex;
  function select(index){
    const item=items[index];
    if(!item)return;
    tabs.forEach((tab,i)=>{
      tab.tabIndex=i===index?0:-1;
      tab.setAttribute('aria-selected',String(i===index));
    });
    if(picker.selectedIndex!==index){
      picker.selectedIndex=index;
      picker.dispatchEvent(new Event('input',{bubbles:true}));
    }
    body.replaceChildren();
    const head=add(body,'header',null,'release-article-title');
    add(head,'h3',item.version).id='release-article-title';
    const status=releaseStatus(item);
    if(status)add(head,'span',status,'release-status');
    dateLabel(head,item);
    renderChanges(body,item);
    if(currentIndex!==undefined&&index!==currentIndex){
      const scroller=panel.closest('#main-scroll');
      if(scroller)scroller.scrollTop=0;
      revealPanelContent(body);
    }
    currentIndex=index;
  }
  select(0);
}

export function renderSoftwareUpdates(parent,api,openLog){
  const section=add(parent,'section',null,'settings-software-updates');
  section.id='software-updates';
  section.setAttribute('aria-labelledby','software-updates-heading');
  const header=add(section,'header',null,'settings-update-header');
  const mark=add(header,'img',null,'settings-update-mark');
  mark.alt='';
  mark.src='/workbench-icon.png';
  const info=add(header,'div',null,'settings-update-info');
  const title=add(info,'div',null,'settings-update-title');
  const heading=add(title,'h3','RoleSlate 求职工作台');
  heading.id='software-updates-heading';
  heading.tabIndex=-1;
  const versionInfo=add(title,'div',null,'settings-update-meta');
  const facts=add(versionInfo,'dl',null,'settings-facts');
  add(facts,'dt','当前版本');
  const version=add(facts,'dd');
  add(info,'p','在一处找岗位、做简历、跟进投递。','support-tagline');
  const operations=add(header,'div',null,'update-actions');
  const badge=add(operations,'span','模拟','settings-update-simulation');
  badge.hidden=true;
  const status=add(section,'p',null,'update-status');
  const button=api&&settingsButton(operations,'检查更新',()=>void run());
  status.role='status';
  const progress=add(section,'progress');
  progress.max=100;
  progress.setAttribute('aria-label','更新下载进度');
  let toggle, preferenceError, saving=false;
  if(api?.setAutoDownload){
    const control=settingsRow(section,'自动下载更新','启动工作台或检查更新时下载新版本，安装前需要你确认。');
    control.parentElement.classList.add('auto-download-row');
    toggle=settingsButton(control,'',()=>void toggleDownload());
    toggle.className='switch';
    toggle.role='switch';
    toggle.style.visibility='hidden';
    toggle.setAttribute('aria-label','自动下载更新');
    settingsSwitchRow(toggle);
    preferenceError=add(section,'p',null,'update-preference-error');
    preferenceError.role='alert';
    preferenceError.hidden=true;
  }
  const log=add(section,'section',null,'settings-update-log');
  const summary=add(log,'header',null,'update-summary-heading');
  const synopsis=add(summary,'h3','近期更新');
  const label=add(summary,'span',null,'update-summary-version');
  const link=settingsButton(summary,'更新日志',()=>openLog({state,currentVersion}));
  link.className='update-history-link';
  link.id='update-log';
  link.setAttribute('aria-label','查看全部更新日志');
  const excerpt=add(log,'div',null,'update-excerpt');
  let state={phase:api?'loading':'idle',available:false}, currentVersion='', pending=null, failure='', disposed=false;
  let timer,sequence=0,shownHistory=null;
  function showSummary(){
    const item=releaseList(state,currentVersion)[0];
    const key=JSON.stringify(item);
    if(key===shownHistory)return;
    shownHistory=key;
    synopsis.textContent=item?.available?'新版本内容':'近期更新';
    label.textContent=item?[item.version,item.publishedAt].filter(Boolean).join(' · '):'';
    excerpt.replaceChildren();
    if(item)renderChanges(excerpt,item,true);else releaseText(excerpt,'暂无更新日志。',true);
  }

  function paint(){
    const {phase,available,version,received,size,simulated}=state;
    badge.hidden=!simulated||phase==='available'||phase==='simulated';
    if(toggle){
      toggle.style.visibility=phase==='loading'?'hidden':'';
      toggle.classList.toggle('on',!!state.autoDownload);
      toggle.setAttribute('aria-checked',String(!!state.autoDownload));
      toggle.disabled=saving||(!state.canAutoDownload&&!state.autoDownload)||phase==='installing'||pending==='apply';
    }
    if(button){
      button.className=availablePhases.has(phase)&&phase!=='simulated'?'primary':'secondary';
      button.disabled=saving||pending||activePhases.has(phase)||phase==='loading'||(!available&&!failure);
      button.textContent=phase==='available'&&simulated?'模拟更新':actions[phase]||'检查更新';
      if(simulated&&phase==='ready')button.textContent='模拟安装';
      if(simulated&&phase==='downloading')button.textContent='模拟下载中';
      if(pending==='check')button.textContent='正在检查';
      if(failure)button.textContent=availablePhases.has(phase)?'重试更新':'重试检查';
    }
    const found=simulated?'发现模拟新版本 '+version+'。':'发现新版本 '+version+'。更新完成后，工作台会自动重启。';
    const prepared=phase==='ready'&&(simulated?'模拟下载完成，等待确认。不会安装或重启。':(version||'新版本')+' 已下载并校验通过。确认安装后，工作台会重启。');
    const copy=failure||state.message||prepared||(phase==='available'?found:messages[phase])||
      (!api?'请在桌面应用中检查更新。':phase!=='loading'&&!available?'未配置更新源。':'');
    if(status.textContent!==copy)status.textContent=copy;
    status.hidden=!copy;
    status.dataset.tone=failure||['offline','untrusted','download_failed'].includes(phase)?'failed':phase;
    progress.hidden=phase!=='downloading';
    progress.value=size?Math.min(100,Math.floor((received||0)*100/size)):0;
    showSummary();
  }

  function schedule(){
    if(disposed||timer||(!pending&&!activePhases.has(state.phase)))return;
    timer=setTimeout(()=>{timer=undefined;void refresh();},500);
  }

  function receive(value){
    if(!value||value.ok===false||typeof value.phase!=='string'){
      failure=value?.error||'更新操作未完成，请重试。';
      if(state.phase==='loading')state={phase:'idle',available:false};
      return;
    }
    state=value;
    failure='';
  }

  async function refresh(){
    const before=sequence;
    try{
      const next=await api.status();
      if(!disposed&&before===sequence)receive(next);
    }catch{
      if(!disposed&&before===sequence&&!pending)receive(null);
    }finally{
      if(!disposed){paint();schedule();}
    }
  }

  async function toggleDownload(){
    if(saving||toggle.disabled)return;
    saving=true;
    preferenceError.hidden=true;
    sequence++;
    paint();
    try{
      const next=await api.setAutoDownload(!state.autoDownload);
      if(!next||next.ok===false||typeof next.autoDownload!=='boolean')throw Error('save_failed');
      receive(next);
    }catch{
      preferenceError.textContent='自动下载设置未保存，请重试。';
      preferenceError.hidden=false;
    }finally{
      saving=false;
      sequence++;
      if(!disposed){paint();schedule();}
    }
  }

  async function run(){
    if(pending||saving)return;
    const action=['available','ready'].includes(state.phase)?'apply':'check';
    const previous=state;
    pending=action;
    failure='';
    sequence++;
    paint();
    schedule();
    try{receive(await api[action]());}
    catch{receive(null);}
    finally{
      if(failure&&activePhases.has(state.phase))state=previous;
      pending=null;
      sequence++;
      if(!disposed){paint();schedule();}
    }
  }

  paint();
  const unsubscribe=api?.onChange?.(()=>{if(!pending&&!saving)void refresh();});
  if(api)void refresh();
  return {
    version,versionInfo,
    setCurrentVersion(version){currentVersion=version;showSummary();},
    dispose(){disposed=true;unsubscribe?.();clearTimeout(timer);},
  };
}
