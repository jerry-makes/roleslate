import {revealPanelContent} from './panel-motion.mjs';
import {checkedProfileKey} from './request-json.mjs';
import {setNotificationView} from './notification-center.mjs';
import {reducedSurfaceMotion} from './surface-motion.mjs';
import {overflowTitle} from './text-overflow-title.mjs';
import {readViewState,writeViewState} from './view-state.mjs';
import {rowAction} from './workspace-surfaces.mjs';
import {confirmAction,showResultToast} from './ui-surfaces.mjs';
import {createDrawer} from './workbench-drawer.mjs';
import {emptyState} from './ui-surfaces.mjs';
import {scheduleDueAt} from './stage-time.mjs';
const types={todo:'普通待办',resume:'简历准备',followup:'投递跟进',assessment:'笔试',interview:'面试',other:'其他求职事项'};
const n=(parent,tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;parent?.append(e);return e;};
const button=(parent,text,run)=>{const b=n(parent,'button',text);b.type='button';b.className='secondary';b.onclick=run;return b;};
const field=(parent,label,type,value='')=>{const l=n(parent,'label',label),e=n(l,type==='textarea'?'textarea':'input');if(type!=='textarea')e.type=type;e.value=value;return e;};
const choose=(parent,label,options,value)=>{const l=n(parent,'label',label),s=n(l,'select');s.setAttribute('aria-label',label);for(const [key,text]of options)s.append(new Option(text,key));s.value=value;return s;};
export function dayKey(value){if(!value)return '';if(/^\d{4}-\d{2}-\d{2}$/.test(value))return value;const d=new Date(value);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');}
export const scheduleTime=value=>!value?'未定日期':/^\d{4}-\d{2}-\d{2}$/.test(value)?value+' · 全天':new Date(value).toLocaleString('zh-CN');
const belongs=(item,row)=>!row||item.jobOpportunityId&&(item.jobOpportunityId===row.opportunity?.id||item.jobOpportunityId===row.workspace?.origin_opportunity_id)||item.workspaceId&&item.workspaceId===row.workspace?.id;
export function scheduleForm(root,data,action,{item=null,jobKey='',date='',type='todo',resumeId=null,stageId=null}={}){
  const form=n(root,'form');form.className='schedule-form';form.dataset.careerForm='todos';
  const title=field(form,'安排标题','text',item?.title??'');title.required=true;title.maxLength=200;
  const grid=n(form,'div');grid.className='career-fields';
  const category=choose(grid,'事项类型',Object.entries(types),item?.type??type),dateInput=field(grid,'日期','date',dayKey(item?.dueAt)??date);
  if(!item)dateInput.value=date;
  const d=item?.dueAt&&item.dueAt.includes('T')?new Date(item.dueAt):null;
  const time=field(grid,'时间','time',d?[d.getHours(),d.getMinutes()].map(v=>String(v).padStart(2,'0')).join(':'):'');
  dateInput.calendarCanClear=()=>!time.value;
  const choices=data.noteJobs??data.jobs;const current=choices.find(j=>j.key===jobKey)||choices.find(j=>j.key==='o:'+item?.jobOpportunityId||j.key==='w:'+item?.workspaceId);
  const historical=!!item&&!current&&!!(item.jobOpportunityId||item.workspaceId);
  const job=choose(form,'关联岗位',[['','不关联岗位'],...choices.map(j=>[j.key,[j.company,j.title].filter(Boolean).join(' · ')]),...(historical?[['__historical__',item.jobTitle+'（岗位已移除）']]:[])],current?.key??(historical?'__historical__':''));
  if(stageId){job.disabled=true;category.disabled=true;}
  grid.append(category.parentElement,job.parentElement,dateInput.parentElement,time.parentElement);if(item?.origin!=='todo'&&item){job.disabled=true;n(form,'p','日历调整不改写申请或岗位历史。').className='hint';}
  if(data.noteJobsScoped&&!job.disabled){
    const profileKey=data.profileKey??localStorage.getItem('career-profile-local-key');
    const search=document.createElement('input');search.type='search';search.maxLength=200;search.placeholder='搜索岗位或公司';search.setAttribute('aria-label','搜索关联岗位');job.before(search);let timer,version=0;
    search.oninput=()=>{clearTimeout(timer);const current=++version;timer=setTimeout(async()=>{if(!form.isConnected)return;search.setAttribute('aria-busy','true');try{const response=await fetch('/api/profile/career/job-options?q='+encodeURIComponent(search.value.trim()),{headers:{'x-profile-key':checkedProfileKey(profileKey)}});const result=await response.json();if(!response.ok)throw Error(result.error);if(current!==version||!form.isConnected)return;const selected=job.selectedOptions[0],value=job.value;job.replaceChildren(new Option('不关联岗位',''));if(value)job.append(new Option(selected?.textContent??value,value));for(const row of result.items)if(row.key!==value)job.append(new Option([row.company,row.title].filter(Boolean).join(' · '),row.key));job.value=value;}catch{if(current===version&&form.isConnected)showResultToast('岗位暂时无法读取，请重试。',{error:true});}finally{if(current===version)search.removeAttribute('aria-busy');}},300);};
  }
  const note=field(form,'备注','textarea',item?.note??'');note.maxLength=item?.sourceNoteId?10000:2000;
  note.parentElement.classList.add('schedule-note-field');
  let completed=item?.completed??false;
  const save=n(form,'button','保存安排');save.type='submit';
    form.readValues=()=>({title:title.value,note:note.value,date:dateInput.value,time:time.value,type:category.value,completed,jobKey:job.value});
    form.restoreValues=value=>{title.value=value.title;note.value=value.note;dateInput.value=value.date;time.value=value.time;category.value=value.type;job.value=value.jobKey;completed=value.completed??item?.completed??false;};
    form.validate=()=>{
      title.setCustomValidity(title.value.trim()?'':'请填写安排标题');
      time.setCustomValidity(time.value&&!dateInput.value?'请先选择日期':'');
      try{scheduleDueAt(dateInput.value,time.value,item?.dueAt);}catch(error){time.setCustomValidity(error.message);}
      return form.checkValidity();
    };
    form.matchesSaved=(next,value)=>{
      const request=form.buildRequest(value);
      return next.title===value.title.trim()&&(next.note??'')===value.note.trim()&&
       (next.dueAt??null)===(request.dueAt??null)&&next.type===value.type&&!!next.completed===!!value.completed&&
       (!request.jobKey||request.jobKey==='o:'+next.jobOpportunityId||request.jobKey==='w:'+next.workspaceId);
    };
    form.acceptSaved=next=>{item=next;completed=next.completed??completed;};
    form.buildRequest=value=>{
      const dueAt=scheduleDueAt(value.date,value.time,item?.dueAt);
      return {kind:item?'calendar':'todos',operation:'save',...(item?{id:item.id,sourceVersion:item.sourceVersion}:{}),title:value.title,note:value.note,dueAt,type:value.type,completed:value.completed,
        ...((!item||item.origin==='todo')&&value.jobKey!=='__historical__'?{jobKey:value.jobKey||null}:{}),...(resumeId?{sourceResumeId:resumeId}:{}),...(stageId?{stageId}:{})};
    };
    form.onsubmit=e=>{e.preventDefault();if(!form.validate()){form.reportValidity();return;}
      action(()=>data.save(form.buildRequest(form.readValues())));
  };
  title.oninput=()=>title.setCustomValidity('');time.oninput=()=>time.setCustomValidity('');dateInput.oninput=()=>time.setCustomValidity('');return form;
}
export function renderAgenda(root,data,action,{row=null,items=data.calendar??[],editItem=null}={}){
  const rows=items.filter(item=>belongs(item,row)).toSorted((a,b)=>Number(a.completed)-Number(b.completed)||(a.dueAt??'9999').localeCompare(b.dueAt??'9999'));
  if(!rows.length){if(editItem)emptyState(root,{title:'暂无日程安排',description:'可以记录面试、笔试或下一步行动，未定时间的事项也能保存。',icon:'calendar',primary:{label:'添加安排',onClick:()=>editItem(null)}});else n(root,'p','暂无安排').className='hint';}
  for(const item of rows){const card=n(root,'article');card.className='career-item schedule-item';card.dataset.scheduleId=item.id;if(editItem)rowAction(card,()=>editItem(item),'安排：'+item.title);
    if(editItem)n(card,'h3',item.title);else{const label=n(card,'label',item.title),check=document.createElement('input');check.type='checkbox';check.checked=item.completed;label.prepend(check);
    check.onchange=()=>action(async()=>{try{await data.save({kind:'calendar',operation:'save',id:item.id,sourceVersion:item.sourceVersion,title:item.title,note:item.note,dueAt:item.dueAt,type:item.type,completed:check.checked});}catch(error){check.checked=item.completed;throw error;}});}
    n(card,'p',types[item.type]+'：'+scheduleTime(item.dueAt)+(item.completed?'（已完成）':item.dueAt&&dayKey(item.dueAt)<dayKey(new Date().toISOString())?'（已到期）':''));
    if(item.note&&item.note!==item.title)n(card,'p',item.note);if(item.jobTitle&&!row)n(card,'small',item.jobTitle);
    if(item.sourceMailId){const a=n(card,'a','查看来源邮件');a.className='workbench-text-link';a.href='/mailbox?mail='+encodeURIComponent(item.sourceMailId);}
    if(editItem){button(card,'编辑',()=>editItem(item));continue;}
    const edit=n(card,'details');n(edit,'summary','编辑');scheduleForm(edit,data,action,{item});
    button(edit,'删除',async()=>{if(await confirmAction('删除这项日程？不会删除岗位、申请历史或随心贴。',{copyId:"P012"}))action(()=>data.save({kind:'calendar',operation:'delete',id:item.id,sourceVersion:item.sourceVersion}));});
  }
}
export function renderCalendar(root,data,action,state,{workspace=false}={}){
  if(!state){const id=new URLSearchParams(location.search).get('calendar'),item=(data.calendar??[]).find(t=>t.id===id||t.recordId===id),date=dayKey(item?.dueAt)||dayKey(new Date().toISOString());state={month:date.slice(0,7),date,view:item&&!item.dueAt?'list':'month',filter:item?'all':'pending',selectedDay:!!item};const saved=workspace&&!id?readViewState('calendar'):{};if(/^\d{4}-(0[1-9]|1[0-2])$/.test(saved.month)&&['month','list','undated'].includes(saved.view)){state.month=saved.month;state.view=saved.view;state.date=/^\d{4}-\d{2}-\d{2}$/.test(saved.date)&&Number.isFinite(Date.parse(saved.date))?saved.date:saved.month+'-01';state.filter=['all','pending','completed','soon'].includes(saved.filter)?saved.filter:'all';state.selectedDay=true;state.category=['interview','assessment','todo'].includes(saved.category)?saved.category:'all';state.aInitialized=true;}}
  const oldView=workspace&&root.querySelector('.calendar-a-view-tools button[aria-pressed=true]')?.dataset.calendarView;
  root.replaceChildren();root.classList.add('career-calendar');root.classList.toggle('suite-calendar',workspace);
  // Keep one existing native drawer per calendar, not one per render or record.
  const editItem=workspace?((item,date=state.date)=>{
    let editor=root.calendarEditor;
    if(!editor){
      const feedback=n(null,'p','');feedback.role='status';
      let saving=false;
      editor=createDrawer('日程安排',()=>{},feedback,{unsavedCopyId:"P102",centered:true,saveOnClose:false,preserveScroll:true,canClose:()=>!saving});
      editor.dialog.id='schedule-edit-dialog';
      editor.dialog.addEventListener('close',()=>{if(editor.returnDay)root.querySelector('.calendar-a-day[data-date="'+CSS.escape(editor.returnDay)+'"]')?.focus({preventScroll:true});});editor.dialog.classList.add('suite-schedule-editor');
      editor.footer.querySelector('button').textContent='取消';
      const save=button(editor.footer,'保存安排',()=>editor.body.querySelector('form')?.requestSubmit());save.className='suite-primary';
      editor.feedback=feedback;editor.setSaving=value=>{saving=value;save.disabled=value;editor.dialog.setAttribute('aria-busy',String(value));};
      root.calendarEditor=editor;
    }
    editor.footer.querySelector('.suite-delete')?.remove();editor.itemId=item?.id??null;
    editor.feedback.textContent='';
    const panel=n(null,'section');panel.dataset.noteObject=item?.id??'new';
    const form=scheduleForm(panel,data,work=>action(async()=>{
      editor.setSaving(true);const controls=[...form.querySelectorAll('input,select,textarea,button')],disabled=controls.map(c=>c.disabled);controls.forEach(c=>c.disabled=true);
      try{await work();editor.focusAfterRefresh=true;editor.close();}
      catch(error){editor.feedback.textContent=error.message==='career_revision_conflict'?'记录已在其他窗口更新。请保留输入，核对最新记录后重试。':'未保存，输入仍保留，请重试。';throw error;}
      finally{controls.forEach((c,i)=>c.disabled=disabled[i]);editor.setSaving(false);}
    }),{item,date:item?undefined:date});
    form.querySelector('button[type=submit]').hidden=true;
    if(item)button(editor.footer,'删除安排',async()=>{if(await confirmAction('删除这项日程？不会删除岗位、申请历史或随心贴。',{copyId:'P013'}))action(async()=>{
      editor.setSaving(true);try{await data.save({kind:'calendar',operation:'delete',id:item.id,sourceVersion:item.sourceVersion});editor.focusAfterRefresh=true;editor.close();}
      catch(error){editor.feedback.textContent='未删除，请重试。';throw error;}finally{editor.setSaving(false);}
    });}).className='suite-delete';
    setNotificationView(panel,item?'calendar:'+item.id:null);
   editor.returnDay=state.view==='month'?state.date:null;
   editor.open(panel,item?'编辑安排':'新建安排');
  }):null;
  const remember=()=>{if(workspace)writeViewState('calendar',{month:state.month,date:state.date,view:state.view,filter:state.filter,category:state.category});};
  const redraw=()=>{remember();return renderCalendar(root,data,action,state,{workspace});};
  if(workspace){
    renderCalendarA(root,data,action,state,editItem,redraw,remember);
    if(oldView&&oldView!==state.view)revealPanelContent(root.querySelector('.calendar-a-layout'));
    return state;
  }
  const pageHead=workspace?n(root,'div'):null;if(pageHead){pageHead.className='page-head';const copy=n(pageHead,'div');n(copy,'h2','日程，把安排与下一步放在一起');n(copy,'p','具体时间进入日历，未定事项保留为待办。');}const pageTools=pageHead?n(pageHead,'div'):null;if(pageTools)pageTools.className='page-tools';
  const tools=n(root,'div');tools.className='actions calendar-view-tools';
  for(const [value,text]of [['month','月历'],['list','待办列表']]){const b=button(tools,text,()=>{state.view=value;redraw();});b.setAttribute('aria-pressed',String(state.view===value));}
  const filter=choose(tools,'查看范围',[['pending','最近待办'],['soon','即将到期（7天）'],['completed','已完成'],['all','全部事项']],state.filter);filter.onchange=()=>{state.filter=filter.value;redraw();};
  const today=dayKey(new Date().toISOString()),end=new Date();end.setDate(end.getDate()+7);const until=dayKey(end.toISOString());
  const filtered=(data.calendar??[]).filter(item=>state.filter==='all'||state.filter==='completed'?state.filter==='all'||item.completed:!item.completed&&(state.filter!=='soon'||item.dueAt&&dayKey(item.dueAt)>=today&&dayKey(item.dueAt)<=until));
  if(workspace)button(pageTools,'＋ 添加日程 / 行动',()=>editItem(null)).className='secondary small';
  else{const add=n(root,'details');n(add,'summary','新建日程');scheduleForm(add,data,action,{date:state.date});}
  const layout=workspace?n(root,'div'):root;if(workspace)layout.className='suite-calendar-layout calendar-layout workspace-fill';
  if(state.view==='month'){
    const monthRoot=workspace?n(layout,'section'):root;if(workspace)monthRoot.className='suite-month-panel panel workspace-region';
    const bar=n(monthRoot,'div');bar.className='calendar-month-bar panel-head row';const shift=offset=>{const [y,m]=state.month.split('-').map(Number),d=new Date(y,m-1+offset,1);state.month=dayKey(d.toISOString()).slice(0,7);redraw();};
    button(bar,'上月',()=>shift(-1));n(bar,'h2',state.month.replace('-',' 年 ')+' 月');button(bar,'下月',()=>shift(1));button(bar,'今天',()=>{state.month=today.slice(0,7);state.date=today;state.selectedDay=true;redraw();});
    if(workspace)bar.append(tools);const scroller=workspace?n(monthRoot,'div'):monthRoot;if(workspace){scroller.className='suite-month-scroll';scroller.tabIndex=0;scroller.setAttribute('aria-label','月历，可横向滚动');}
    const grid=n(scroller,'div');grid.className='calendar-grid';grid.setAttribute('aria-label','求职月历');
    for(const text of ['一','二','三','四','五','六','日'])n(grid,'strong',text).className='cal-weekday';
    const [year,month]=state.month.split('-').map(Number),first=new Date(year,month-1,1),offset=(first.getDay()+6)%7;grid.style.setProperty('--calendar-weeks',6);
    for(let index=0;index<42;index++){
      const calendarDate=new Date(year,month-1,index-offset+1),date=dayKey(calendarDate.toISOString()),items=filtered.filter(item=>dayKey(item.dueAt)===date),adjacent=date.slice(0,7)!==state.month;
      const b=button(grid,'',()=>{state.date=date;state.month=date.slice(0,7);state.selectedDay=true;redraw();document.getElementById('calendar-day-heading')?.focus({preventScroll:true});});b.className='secondary calendar-day';b.dataset.date=date;b.dataset.adjacent=String(adjacent);b.setAttribute('aria-label',date+'，'+items.length+' 项安排');b.setAttribute('aria-pressed',String(state.date===date));if(date===today)b.setAttribute('aria-current','date');n(b,'strong',String(calendarDate.getDate()));
      for(const item of items.slice(0,2))n(b,'span',item.title);if(items.length>2)n(b,'small','还有 '+(items.length-2)+' 项');
    }
    const dayRoot=workspace?n(layout,'section'):root;if(workspace)dayRoot.className='suite-day-panel stack';
    const dayItems=state.selectedDay?filtered.filter(item=>dayKey(item.dueAt)===state.date):filtered.filter(item=>!!item.dueAt);const dated=workspace?n(dayRoot,'section'):dayRoot;if(workspace)dated.className='calendar-agenda-group';const heading=n(dated,'h3',state.selectedDay?state.date+' 的安排':'已定日期（'+dayItems.length+' 项）');heading.id='calendar-day-heading';heading.tabIndex=-1;
    renderAgenda(dated,data,action,{items:dayItems,editItem});
    if(workspace||filtered.some(item=>!item.dueAt)){const undated=n(dayRoot,workspace?'section':'details');if(workspace)undated.className='calendar-agenda-group';n(undated,workspace?'h3':'summary',workspace?'时间未定（'+filtered.filter(item=>!item.dueAt).length+'）':'未定日期的待办');renderAgenda(undated,data,action,{items:filtered.filter(item=>!item.dueAt),editItem});}
  }else{const agenda=n(layout,'section');if(workspace)agenda.className='suite-agenda-panel';n(agenda,'h2','日程与待办');renderAgenda(agenda,data,action,{items:filtered,editItem});}
  const editor=root.calendarEditor;
  if(workspace&&editor?.focusAfterRefresh){editor.focusAfterRefresh=false;const card=[...root.querySelectorAll('[data-schedule-id]')].find(n=>n.dataset.scheduleId===editor.itemId);(card?.querySelector('button')??root.querySelector('.suite-primary'))?.focus({preventScroll:true});}
  return state;
}
const agendaStatPaths={
  pending:'<path d="M9 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="m8 14 2.5 2.5L16 11"/>',
  today:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4m8-4v4M3 10h18"/><circle cx="12" cy="15.5" r="1.5" fill="currentColor" stroke="none"/>',
  soon:'<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5l3 2"/>',
  arrow:'<path d="m9 6 6 6-6 6"/>',
};
const agendaStatIcon=kind=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+agendaStatPaths[kind]+'</svg>';
function renderCalendarA(root,data,action,state,editItem,redraw,remember){
  root.classList.add('calendar-a');
  const today=dayKey(new Date()),rows=data.calendar??[],untilDate=new Date();untilDate.setDate(untilDate.getDate()+7);const until=dayKey(untilDate);
  if(!state.aInitialized){state.aInitialized=true;state.selectedDay=true;state.category='all';if(!new URLSearchParams(location.search).has('calendar'))state.filter='all';}
  const upcoming=item=>!item.completed&&item.dueAt&&dayKey(item.dueAt)>=today&&dayKey(item.dueAt)<=until;
  const category=item=>item.type==='interview'?'interview':item.type==='assessment'?'assessment':'todo';
  const categoryName={interview:'面试',assessment:'笔试',todo:'待办'};
  const filtered=rows.filter(item=>(state.filter==='all'||state.filter==='completed'?state.filter==='all'||item.completed:!item.completed&&(state.filter!=='soon'||upcoming(item)))&&(state.category==='all'||category(item)===state.category));
  const head=n(root,'header');head.className='calendar-a-heading';
  const create=button(head,'＋ 新建日程',()=>editItem(null,state.view==='undated'?'':state.date));create.className='secondary calendar-a-new';
  create.addEventListener('keydown',e=>{
    if(e.key!==' '&&e.key!=='Enter')return;
    if(e.key==='Enter')e.preventDefault();
    if(!e.repeat)create.dataset.keyPressed=e.key;
  });
  create.addEventListener('keyup',e=>{
    if(e.key!==create.dataset.keyPressed)return;
    delete create.dataset.keyPressed;
    if(e.key==='Enter'&&document.activeElement===create){e.preventDefault();create.click();}
  });
  create.addEventListener('blur',()=>{delete create.dataset.keyPressed;});
  const stats=n(head,'div');stats.className='calendar-a-stats';head.insertBefore(stats,create);
  const summaries=[['pending','待完成',rows.filter(item=>!item.completed)],['today','今日安排',rows.filter(item=>dayKey(item.dueAt)===today)],['soon','未来 7 天',rows.filter(item=>upcoming(item))]];
  const statIsActive=scope=>state.category==='all'&&(scope==='today'?state.view==='month'&&state.filter==='all'&&state.selectedDay&&state.date===today:state.view==='list'&&state.filter===scope);
  for(const [scope,label,items] of summaries){
    const cell=n(stats,'div'),control=button(cell,'',()=>{
      state.category='all';state.filter=scope==='today'?'all':scope;
      state.view=scope==='today'?'month':'list';
      if(scope==='today'){state.month=today.slice(0,7);state.date=today;state.selectedDay=true;}
      redraw();root.querySelector('[data-agenda-scope="'+scope+'"]')?.focus({preventScroll:true});
    });
    control.className='calendar-a-stat';control.dataset.agendaScope=scope;
    control.setAttribute('aria-pressed',String(statIsActive(scope)));control.setAttribute('aria-label',label+' '+items.length);
    const glyph=n(control,'span');glyph.className='calendar-a-stat-icon';glyph.innerHTML=agendaStatIcon(scope);
    const text=n(control,'span');text.className='calendar-a-stat-text';
    n(text,'span',label).className='calendar-a-stat-label';n(text,'strong',String(items.length));
    const arrow=n(control,'span');arrow.className='calendar-a-stat-arrow';arrow.innerHTML=agendaStatIcon('arrow');
  }
  const tools=n(root,'div');tools.className='calendar-a-toolbar';const dateTools=n(tools,'div');dateTools.className='calendar-a-month-tools';const monthHeading=n(dateTools,'h3',state.month.replace('-',' 年 ')+' 月');
  function displayMonth(date){
    const month=date.slice(0,7),direction=Math.sign(month.localeCompare(state.month)),wasMonth=state.view==='month',changed=date!==state.date;
    state.month=month;state.date=date;state.view='month';remember();
    monthHeading.textContent=month.replace('-',' 年 ')+' 月';
    for(const stat of stats.querySelectorAll('[data-agenda-scope]'))stat.setAttribute('aria-pressed',String(statIsActive(stat.dataset.agendaScope)));
    for(const [index,b] of [...views.querySelectorAll(':scope>button')].entries())b.setAttribute('aria-pressed',String(index===0));
    renderMonth();
    if(!wasMonth)revealPanelContent(layout);
    else if(!direction&&changed)revealPanelContent(layout.querySelector('.calendar-a-detail'));
    else if(direction&&!reducedSurfaceMotion()){
      for(const part of layout.querySelectorAll('.calendar-a-grid,.calendar-a-detail'))part.animate([{opacity:.56,transform:'translateX('+direction*9+'px)'},{opacity:1,transform:'none'}],{duration:170,easing:'ease-out'});
    }
  }
  const shift=offset=>{const [year,month]=state.month.split('-').map(Number),d=new Date(year,month-1+offset,1);displayMonth(dayKey(d));};
  const previous=button(dateTools,'‹',()=>shift(-1));previous.setAttribute('aria-label','上个月');const next=button(dateTools,'›',()=>shift(1));next.setAttribute('aria-label','下个月');button(dateTools,'今天',()=>displayMonth(today));
  function selectGroupOption(key,value,group,trigger){
    const restoreFocus=trigger===document.activeElement;
    state[key]=value;
    redraw();
    if(restoreFocus)root.querySelector(group+' button[aria-pressed="true"]')?.focus({preventScroll:true});
  }
  const filters=n(tools,'nav');filters.className='calendar-a-types';filters.setAttribute('aria-label','日程类型');for(const [value,label]of [['all','全部'],['interview','面试'],['assessment','笔试'],['todo','待办']]){const b=button(filters,label,e=>selectGroupOption('category',value,'.calendar-a-types',e.currentTarget));b.setAttribute('aria-pressed',String(state.category===value));}
  const views=n(root,'div');views.className='calendar-a-view-tools';for(const [value,label]of [['month','月历'],['list','全部安排'],['undated','时间未定（'+rows.filter(i=>!i.dueAt).length+'）']]){const b=button(views,label,e=>selectGroupOption('view',value,'.calendar-a-view-tools',e.currentTarget));b.dataset.calendarView=value;b.setAttribute('aria-pressed',String(state.view===value));}
  const status=choose(views,'完成状态',[['all','全部状态'],['pending','待完成'],['completed','已完成'],['soon','未来 7 天']],state.filter);status.onchange=()=>{
    const restoreFocus=document.activeElement===status||status.closest('.v3-select')?.querySelector('[aria-expanded="true"]');
    state.filter=status.value;
    redraw();
    if(restoreFocus)root.querySelector('.calendar-a-filter-bar select')?.focus({preventScroll:true});
  };
  tools.append(views);const filterBar=n(root,'div');filterBar.className='calendar-a-filter-bar';filterBar.append(filters,status.parentElement);
  const layout=n(root,'div');layout.className='calendar-a-layout';
  const sorted=items=>[...items].sort((a,b)=>(a.dueAt??'9999').localeCompare(b.dueAt??'9999')||Number(a.completed)-Number(b.completed));
  const cards=(parent,items)=>{for(const item of sorted(items)){
    const card=n(parent,'article');card.className='calendar-a-event';card.dataset.scheduleId=item.id;setNotificationView(card,'calendar:'+item.id);card.dataset.completed=String(!!item.completed);card.dataset.kind=category(item);rowAction(card,()=>editItem(item),'查看安排：'+item.title);
    const top=n(card,'div');top.className='calendar-a-event-meta';const badge=n(top,'span',types[item.type]??'待办');badge.className='calendar-a-badge';const time=n(top,'time',!item.dueAt?'时间未定':/^\d{4}-\d{2}-\d{2}$/.test(item.dueAt)?'全天':new Date(item.dueAt).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}));if(item.dueAt)time.dateTime=item.dueAt;
    n(card,'h3',item.title);if(state.view!=='month'&&item.dueAt)n(card,'small',dayKey(item.dueAt));if(item.jobTitle)n(card,'p',item.jobTitle).className='calendar-a-job';if(item.note&&item.note!==item.title)n(card,'p',item.note).className='calendar-a-note';
    const actions=n(card,'div');actions.className='calendar-a-event-actions';if(item.sourceMailId){const source=n(actions,'a','来源邮件');source.className='workbench-text-link';source.href='/mailbox?mail='+encodeURIComponent(item.sourceMailId);}
    const complete=button(actions,item.completed?'恢复待办':'标记完成',()=>action(async()=>{complete.disabled=true;try{await data.save({kind:'calendar',operation:'save',id:item.id,sourceVersion:item.sourceVersion,title:item.title,note:item.note,dueAt:item.dueAt,type:item.type,completed:!item.completed});}finally{if(complete.isConnected)complete.disabled=false;}}));complete.setAttribute('aria-label',(item.completed?'恢复待办：':'标记完成：')+item.title);
  }};
  function openCalendarDay(key,firstHiddenId){
    const changed=key!==state.date;
    state.date=key;state.month=key.slice(0,7);redraw();
    const heading=root.querySelector('#calendar-day-heading'),panel=heading?.closest('.calendar-a-detail');
    if(changed)revealPanelContent(panel);
    const target=firstHiddenId&&panel?.querySelector('[data-schedule-id="'+CSS.escape(firstHiddenId)+'"]');
    (target||heading)?.focus({preventScroll:true});
    if(target)target.scrollIntoView({block:'nearest'});
    else if(matchMedia('(max-width:760px)').matches)panel?.scrollIntoView({block:'start'});
  }
  function renderMonth(){
    layout.replaceChildren();layout.classList.remove('calendar-a-list-layout');
    const monthPanel=n(layout,'section');monthPanel.className='calendar-a-month';monthPanel.setAttribute('aria-label','求职月历');const grid=n(monthPanel,'div');grid.className='calendar-a-grid';
    grid.addEventListener('keydown',event=>{
      if(event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.isComposing||!event.target.matches('.calendar-a-day'))return;
      const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[event.key];
      if(!step)return;
      event.preventDefault();
      const date=new Date(event.target.dataset.date+'T12:00:00');
      date.setDate(date.getDate()+step);
      const target=dayKey(date);
      if(target.slice(0,7)!==state.month){state.month=target.slice(0,7);redraw();}
      root.querySelector('.calendar-a-day[data-date="'+target+'"]')?.focus({preventScroll:true});
    });
    for(const day of ['一','二','三','四','五','六','日'])n(grid,'span',day).className='calendar-a-weekday';
    const [year,month]=state.month.split('-').map(Number),offset=(new Date(year,month-1,1).getDay()+6)%7,count=new Date(year,month,0).getDate(),weeks=Math.ceil((count+offset)/7);grid.style.setProperty('--calendar-a-weeks',weeks);
    for(let index=0;index<weeks*7;index++){
      const date=new Date(year,month-1,index-offset+1),key=dayKey(date),items=sorted(filtered.filter(i=>dayKey(i.dueAt)===key)),adjacent=key.slice(0,7)!==state.month;
      const cell=items.length>2?n(grid,'div',undefined):grid;if(cell!==grid)cell.className='calendar-overflow-cell';
      const b=button(cell,'',()=>openCalendarDay(key));b.className='calendar-a-day';b.dataset.date=key;b.dataset.adjacent=String(adjacent);b.setAttribute('aria-label',key+'，'+items.length+' 项安排');b.setAttribute('aria-pressed',String(state.date===key));if(key===today)b.setAttribute('aria-current','date');n(b,'strong',String(date.getDate()));
      if(items.length)n(b,'span',items.length+' 项').className='calendar-day-count';
      for(const item of items.slice(0,2)){const chip=n(b,'span',categoryName[category(item)]+'：'+item.title);chip.className='calendar-a-chip';chip.dataset.kind=category(item);chip.dataset.completed=String(!!item.completed);overflowTitle(chip,chip,item.title);}if(items.length>2){const more=button(cell,'＋'+(items.length-2)+' 项',()=>openCalendarDay(key,items[2].id));more.className='calendar-more-events';more.setAttribute('aria-label',key+'，查看其余 '+(items.length-2)+' 项安排');}
    }
    const dayPanel=n(layout,'section');dayPanel.className='calendar-a-detail';const dayHead=n(dayPanel,'header');const heading=n(dayHead,'h3',Number(state.date.slice(5,7))+' 月 '+Number(state.date.slice(8))+' 日');heading.id='calendar-day-heading';heading.tabIndex=-1;const items=filtered.filter(i=>dayKey(i.dueAt)===state.date);n(dayHead,'small',items.length+' 项安排');
    if(items.length)cards(dayPanel,items);else n(dayPanel,'p',state.filter==='all'&&state.category==='all'?'这一天还没有安排':'没有符合筛选条件的安排').className='calendar-a-empty';button(dayPanel,'＋ 添加日程',()=>editItem(null)).className='secondary calendar-a-add';
  }
  if(state.view==='month')renderMonth();else{layout.classList.add('calendar-a-list-layout');const panel=n(layout,'section');panel.className='calendar-a-list';n(panel,'h3',state.view==='undated'?'时间未定':'全部安排');const items=state.view==='undated'?filtered.filter(i=>!i.dueAt):filtered;if(items.length)cards(panel,items);else n(panel,'p','暂无符合条件的安排').className='calendar-a-empty';}
  const editor=root.calendarEditor;if(editor?.focusAfterRefresh){editor.focusAfterRefresh=false;const card=[...root.querySelectorAll('[data-schedule-id]')].find(n=>n.dataset.scheduleId===editor.itemId);(root.querySelector('.calendar-a-day[data-date="'+editor.returnDay+'"]')??card??root.querySelector('.calendar-a-new'))?.focus({preventScroll:true});}
}
