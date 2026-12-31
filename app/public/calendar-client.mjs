// @ts-check
/** @import {Action,Agenda,CalendarData,CalendarHost,CalendarOptions,Drawer,EditItem,Form,FormOptions,State} from '../../ui/src/calendar-contract.ts' */
/** @import {CalendarRow} from '../../ui/src/career-contract.ts' */
/** @import {View} from '../../ui/src/calendar-workspace.ts' */
import {revealPanelContent} from './panel-motion.mjs';
import {checkedProfileKey,requestJson} from './request-json.mjs';
import {setNotificationView} from './notification-center.mjs';
import {reducedSurfaceMotion} from './surface-motion.mjs';
import {overflowTitle} from './text-overflow-title.mjs';
import {readViewState,writeViewState} from './view-state.mjs';
import {rowAction} from './workspace-surfaces.mjs';
import {chooseAction,confirmAction,showResultToast} from './ui-surfaces.mjs';
import {emptyState} from './ui-surfaces.mjs';
import {dayKey,scheduleDueAt} from './stage-time.mjs';
export {dayKey};
/** @type {Record<string,string>} */
const types={todo:'普通待办',resume:'简历准备',followup:'投递跟进',assessment:'笔试',interview:'面试',other:'其他求职事项'};
/** @template {keyof HTMLElementTagNameMap} K @param {HTMLElement|null} parent @param {K} tag @param {string} [text] */
const n=(parent,tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;parent?.append(e);return e;};
/** @param {HTMLElement|null} parent @param {string} text @param {()=>void} run */
const button=(parent,text,run)=>{const b=n(parent,'button',text);b.type='button';b.className='secondary';b.onclick=run;return b;};
/** @param {HTMLElement} parent @param {string} label @param {string[][]} options @param {string} value */
const choose=(parent,label,options,value)=>{const l=n(parent,'label',label),s=n(l,'select');s.setAttribute('aria-label',label);for(const [key,text]of options)s.append(new Option(text,key));s.value=value;return s;};
/** @param {string|null|undefined} value */
export const scheduleTime=value=>!value?'未定日期':/^\d{4}-\d{2}-\d{2}$/.test(value)?value+' · 全天':new Date(value).toLocaleString('zh-CN');
/** @param {CalendarRow} item @param {Agenda['row']} row */
const belongs=(item,row)=>!row||item.jobOpportunityId&&(item.jobOpportunityId===row.opportunity?.id||item.jobOpportunityId===row.workspace?.origin_opportunity_id)||item.workspaceId&&item.workspaceId===row.workspace?.id;
/** @param {HTMLElement} root @param {CalendarData} data @param {Action} action @param {FormOptions} options */
export function scheduleForm(root,data,action,{item=null,jobKey='',date='',type='todo',resumeId=null,stageId=null,mountSchedule}=/** @type {FormOptions} */({})){
  const form=/** @type {Form} */(n(root,'form'));form.className='schedule-form';form.dataset.careerForm='todos';
  const {title,category,job,search,dateInput,time,note}=mountSchedule(form,{
    item,choices:data.noteJobs??data.jobs,jobKey,date:item?(dayKey(item.dueAt)??date):date,type,stageId,types,scoped:!!data.noteJobsScoped
  });
  /** @type {HTMLInputElement & {calendarCanClear?:()=>boolean}} */(dateInput).calendarCanClear=()=>!time.value;
  if(search){
    const profileKey=data.profileKey??localStorage.getItem('career-profile-local-key');
    /** @type {ReturnType<typeof setTimeout>|undefined} */
    let timer;
    let version=0;
    search.oninput=()=>{clearTimeout(timer);const current=++version;timer=setTimeout(async()=>{if(!form.isConnected)return;search.setAttribute('aria-busy','true');try{const response=await fetch('/api/profile/career/job-options?q='+encodeURIComponent(search.value.trim()),{headers:{'x-profile-key':checkedProfileKey(profileKey)}});const result=await response.json();if(!response.ok)throw Error(result.error);if(current!==version||!form.isConnected)return;const selected=job.selectedOptions[0],value=job.value;job.replaceChildren(new Option('不关联岗位',''));if(value)job.append(new Option(selected?.textContent??value,value));for(const row of result.items)if(row.key!==value)job.append(new Option([row.company,row.title].filter(Boolean).join(' · '),row.key));job.value=value;}catch{if(current===version&&form.isConnected)showResultToast('岗位暂时无法读取，请重试。',{error:true});}finally{if(current===version)search.removeAttribute('aria-busy');}},300);};
  }
  let completed=item?.completed??false;
    form.readValues=()=>({title:title.value,note:note.value,date:dateInput.value,time:time.value,type:category.value,completed,jobKey:job.value});
    form.restoreValues=value=>{title.value=value.title;note.value=value.note;dateInput.value=value.date;time.value=value.time;category.value=value.type;job.value=value.jobKey;completed=value.completed??item?.completed??false;};
    form.validate=()=>{
      title.setCustomValidity(title.value.trim()?'':'请填写安排标题');
      time.setCustomValidity(time.value&&!dateInput.value?'请先选择日期':'');
      try{scheduleDueAt(dateInput.value,time.value,item?.dueAt);}catch(error){time.setCustomValidity(/** @type {Error} */(error).message);}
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
/** @param {HTMLElement} root @param {CalendarData} data @param {Action} action @param {Agenda} options */
export function renderAgenda(root,data,action,{row=null,items=data.calendar??[],editItem=null,mountSchedule}=/** @type {Agenda} */({})){
  const rows=items.filter(item=>belongs(item,row)).toSorted((a,b)=>Number(a.completed)-Number(b.completed)||(a.dueAt??'9999').localeCompare(b.dueAt??'9999'));
  if(!rows.length){if(editItem)emptyState(root,{title:'暂无日程安排',description:'可以记录面试、笔试或下一步行动，未定时间的事项也能保存。',icon:'calendar',primary:{label:'添加安排',onClick:()=>editItem(null)}});else n(root,'p','暂无安排').className='hint';}
  for(const item of rows){const card=n(root,'article');card.className='career-item schedule-item';card.dataset.scheduleId=item.id;if(editItem)rowAction(card,()=>editItem(item),'安排：'+item.title);
    if(editItem)n(card,'h3',item.title);else{const label=n(card,'label',item.title),check=document.createElement('input');check.type='checkbox';check.checked=/** @type {boolean} */(item.completed);label.prepend(check);
    check.onchange=()=>action(async()=>{try{await data.save({kind:'calendar',operation:'save',id:item.id,sourceVersion:item.sourceVersion,title:item.title,note:item.note,dueAt:item.dueAt,type:item.type,completed:check.checked});}catch(error){check.checked=/** @type {boolean} */(item.completed);throw error;}});}
    n(card,'p',types[item.type]+'：'+scheduleTime(item.dueAt)+(item.completed?'（已完成）':item.dueAt&&dayKey(item.dueAt)<dayKey(new Date().toISOString())?'（已到期）':''));
    if(item.note&&item.note!==item.title)n(card,'p',item.note);if(item.jobTitle&&!row)n(card,'small',item.jobTitle);
    if(item.sourceMailId){const a=n(card,'a','查看来源邮件');a.className='workbench-text-link';a.href='/mailbox?mail='+encodeURIComponent(item.sourceMailId);}
    if(editItem){button(card,'编辑',()=>editItem(item));continue;}
    const edit=n(card,'details');n(edit,'summary','编辑');scheduleForm(edit,data,action,{item,mountSchedule});
    button(edit,'删除',async()=>{if(await confirmAction('删除这项日程？不会删除岗位、申请历史或随心贴。',{copyId:"P012"}))action(()=>data.save({kind:'calendar',operation:'delete',id:item.id,sourceVersion:item.sourceVersion}));});
  }
}
/** @param {CalendarRow} latest @param {ReturnType<Form['readValues']>} original */
function scheduleValues(latest,original){
  const when=latest.dueAt?.includes('T')?new Date(latest.dueAt):null;
  return {title:latest.title,note:latest.note??'',type:latest.type,completed:!!latest.completed,
    date:dayKey(latest.dueAt)??'',time:when?[when.getHours(),when.getMinutes()].map(v=>String(v).padStart(2,'0')).join(':'):'',
    jobKey:original.jobKey};
}
/** @type {WeakMap<CalendarHost,()=>void>} */
const calendarSessions=new WeakMap();
/** @param {CalendarHost} root @param {CalendarData} data @param {Action} action @param {State|null|undefined} state @param {CalendarOptions} options @returns {State} */
export function renderCalendar(root,data,action,state,{workspace=false,mountCalendarWorkspace,mountSchedule,createDrawer}=/** @type {CalendarOptions} */({})){
  // Read the selected view before the React toolbar unmounts its buttons.
  const oldView=workspace&&/** @type {HTMLElement|null} */(root.querySelector('.calendar-a-view-tools button[aria-pressed=true]'))?.dataset.calendarView;
  calendarSessions.get(root)?.();
  calendarSessions.delete(root);
  if(!state){const id=new URLSearchParams(location.search).get('calendar'),item=(data.calendar??[]).find(t=>t.id===id||t.recordId===id),date=dayKey(item?.dueAt)||dayKey(new Date().toISOString());state={month:date.slice(0,7),date,view:item&&!item.dueAt?'list':'month',filter:item?'all':'pending',selectedDay:!!item};const saved=/** @type {Pick<View,'month'|'date'|'view'|'filter'|'category'>} */ (workspace&&!id?readViewState('calendar'):{});if(/^\d{4}-(0[1-9]|1[0-2])$/.test(saved.month)&&['month','list','undated'].includes(saved.view)){state.month=saved.month;state.view=saved.view;state.date=/^\d{4}-\d{2}-\d{2}$/.test(saved.date)&&Number.isFinite(Date.parse(saved.date))?saved.date:saved.month+'-01';state.filter=['all','pending','completed','soon'].includes(saved.filter)?saved.filter:'all';state.selectedDay=true;state.category=['interview','assessment','todo'].includes(saved.category)?saved.category:'all';state.aInitialized=true;}}
  root.replaceChildren();root.classList.add('career-calendar');root.classList.toggle('suite-calendar',workspace);
  // Keep one existing native drawer per calendar, not one per render or record.
  /** @type {EditItem|null} */
  const editItem=workspace?((item,date=state.date)=>{
    let editor=/** @type {Drawer} */(root.calendarEditor);
    if(!editor){
      const feedback=n(null,'p','');feedback.role='status';
      let saving=false;
      editor=/** @type {Drawer} */(createDrawer('日程安排',()=>{},feedback,{unsavedCopyId:"P102",centered:true,saveOnClose:false,preserveScroll:true,canClose:()=>!saving}));
      editor.dialog.id='schedule-edit-dialog';
      editor.dialog.addEventListener('close',()=>{if(editor.returnDay)/** @type {HTMLElement|null} */(root.querySelector('.calendar-a-day[data-date="'+CSS.escape(editor.returnDay)+'"]'))?.focus({preventScroll:true});});editor.dialog.classList.add('suite-schedule-editor');
      /** @type {HTMLButtonElement} */(editor.footer.querySelector('button')).textContent='取消';
      const save=button(editor.footer,'保存安排',()=>editor.body.querySelector('form')?.requestSubmit());save.className='suite-primary';
      editor.feedback=feedback;editor.setSaving=value=>{saving=value;save.disabled=value;editor.dialog.setAttribute('aria-busy',String(value));};
      root.calendarEditor=editor;
    }
    editor.footer.querySelector('.suite-delete')?.remove();editor.itemId=item?.id??null;
    editor.feedback.textContent='';
    const panel=n(null,'section');panel.dataset.noteObject=item?.id??'new';
    const form=scheduleForm(panel,data,work=>action(async()=>{
      editor.setSaving(true);const controls=[.../** @type {NodeListOf<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement|HTMLButtonElement>} */(form.querySelectorAll('input,select,textarea,button'))],disabled=controls.map(c=>c.disabled);controls.forEach(c=>c.disabled=true);
      try{await work();editor.focusAfterRefresh=true;editor.close();}
      catch(error){
        const failure=/** @type {Error} */(error);
        if(failure.message==='career_revision_conflict'&&item){
          editor.feedback.textContent='正在读取已更新的日程。';
          try{await reviewSchedule();}catch{editor.feedback.textContent='无法读取最新日程。未保存的修改仍在，请重试。';}
          throw Object.assign(failure,{reviewed:true});
        }
        editor.feedback.textContent='未保存，输入仍保留，请重试。';throw failure;
      }
      finally{controls.forEach((c,i)=>c.disabled=disabled[i]);editor.setSaving(false);}
    }),{item,date:item?undefined:date,mountSchedule});
    let original=form.readValues(),base=item;
    const owner=data.profileKey??localStorage.getItem('career-profile-local-key');
    async function reviewSchedule(){
      if(!base)return;
      const current=/** @type {CalendarData} */(await requestJson('/api/profile/career',{headers:{'x-profile-key':checkedProfileKey(owner)}}));
      if(!form.isConnected||!editor.dialog.open)return;
      checkedProfileKey(owner);
      const latest=current.calendar?.find(row=>row.id===base?.id);
      if(!latest){editor.feedback.textContent='这项日程已移除。未保存的修改仍在编辑框中。';return;}
      if(!latest.sourceVersion||latest.origin!==base.origin||latest.recordId!==base.recordId||
         latest.jobOpportunityId!==base.jobOpportunityId||latest.workspaceId!==base.workspaceId||
         latest.applicationId!==base.applicationId||latest.stageId!==base.stageId||latest.eventId!==base.eventId){
        editor.feedback.textContent='日程关联已变，请先保留输入并核对原岗位。';return;
      }
      const mine=form.readValues(),saved=scheduleValues(latest,original);
      const choice=await chooseAction({parent:editor.dialog,title:'核对日程的更改',
        revision:{name:base.title,fields:[
          ['标题',mine.title,saved.title],
          ['时间',[mine.date,mine.time].filter(Boolean).join(' '),[saved.date,saved.time].filter(Boolean).join(' ')],
          ['类型',types[mine.type]??mine.type,types[saved.type]??saved.type],
          ['进度',mine.completed?'已完成':'待处理',saved.completed?'已完成':'待处理'],
          ['备注',mine.note,saved.note],
        ]},
        message:'这项日程已更新。保留你的修改，其余按已保存的日程填写。',
        actions:[{label:'暂不处理',value:false},{label:'保留修改并核对',value:true,primary:true}]});
      if(!form.isConnected||!editor.dialog.open)return;
      checkedProfileKey(owner);
      if(!choice){editor.feedback.textContent='日程未保存。你的修改仍在编辑框中。';return;}
      const draft=form.readValues(),next=scheduleValues(latest,original);
      const keepTime=draft.date!==original.date||draft.time!==original.time;
      form.acceptSaved(latest);
      form.restoreValues({...next,
        title:draft.title===original.title?next.title:draft.title,
        type:draft.type===original.type?next.type:draft.type,
        note:draft.note===original.note?next.note:draft.note,
        date:keepTime?draft.date:next.date,time:keepTime?draft.time:next.time,jobKey:draft.jobKey});
      base=latest;original=next;
      editor.feedback.textContent='修改已保留，请核对后保存。';
    }
    /** @type {HTMLButtonElement} */(form.querySelector('button[type=submit]')).hidden=true;
    if(item)button(editor.footer,'删除安排',async()=>{if(await confirmAction('删除这项日程？不会删除岗位、申请历史或随心贴。',{copyId:'P013'}))action(async()=>{
      editor.setSaving(true);try{await data.save({kind:'calendar',operation:'delete',id:item.id,sourceVersion:item.sourceVersion});editor.focusAfterRefresh=true;editor.close();}
      catch(error){editor.feedback.textContent='未删除，请重试。';throw error;}finally{editor.setSaving(false);}
    });}).className='suite-delete';
    setNotificationView(panel,item?'calendar:'+item.id:null);
   editor.returnDay=state.view==='month'?state.date:null;
   editor.open(panel,item?'编辑安排':'新建安排');
  }):null;
  const remember=()=>{if(workspace)writeViewState('calendar',{month:state.month,date:state.date,view:state.view,filter:state.filter,category:state.category});};
  const redraw=()=>{remember();return renderCalendar(root,data,action,state,{workspace,mountCalendarWorkspace,mountSchedule,createDrawer});};
  if(workspace){
    calendarSessions.set(root,mountCalendarWorkspace(root,{
      data,action,state:/** @type {View} */(state),editItem:/** @type {EditItem} */(editItem),redraw,remember,types,dayKey,n,button,
      revealPanelContent,reducedSurfaceMotion,overflowTitle,setNotificationView,rowAction
    }));
    if(oldView&&oldView!==state.view)revealPanelContent(root.querySelector('.calendar-a-layout'));
    return state;
  }
  const pageHead=workspace?n(root,'div'):null;if(pageHead){pageHead.className='page-head';const copy=n(pageHead,'div');n(copy,'h2','日程，把安排与下一步放在一起');n(copy,'p','具体时间进入日历，未定事项保留为待办。');}const pageTools=pageHead?n(pageHead,'div'):null;if(pageTools)pageTools.className='page-tools';
  const tools=n(root,'div');tools.className='actions calendar-view-tools';
  for(const [value,text]of /** @type {const} */([['month','月历'],['list','待办列表']])){const b=button(tools,text,()=>{state.view=value;redraw();});b.setAttribute('aria-pressed',String(state.view===value));}
  const filter=choose(tools,'查看范围',[['pending','最近待办'],['soon','即将到期（7天）'],['completed','已完成'],['all','全部事项']],state.filter);filter.onchange=()=>{state.filter=/** @type {State['filter']} */(filter.value);redraw();};
  const today=dayKey(new Date().toISOString()),end=new Date();end.setDate(end.getDate()+7);const until=dayKey(end.toISOString());
  const filtered=(data.calendar??[]).filter(item=>state.filter==='all'||state.filter==='completed'?state.filter==='all'||item.completed:!item.completed&&(state.filter!=='soon'||item.dueAt&&dayKey(item.dueAt)>=today&&dayKey(item.dueAt)<=until));
  if(workspace)button(pageTools,'＋ 添加日程 / 行动',()=>/** @type {EditItem} */(editItem)(null)).className='secondary small';
  else{const add=n(root,'details');n(add,'summary','新建日程');scheduleForm(add,data,action,{date:state.date,mountSchedule});}
  const layout=workspace?n(root,'div'):root;if(workspace)layout.className='suite-calendar-layout calendar-layout workspace-fill';
  if(state.view==='month'){
    const monthRoot=workspace?n(layout,'section'):root;if(workspace)monthRoot.className='suite-month-panel panel workspace-region';
    const bar=n(monthRoot,'div');bar.className='calendar-month-bar panel-head row';
    /** @param {number} offset */
    const shift=offset=>{const [y,m]=state.month.split('-').map(Number),d=new Date(y,m-1+offset,1);state.month=dayKey(d.toISOString()).slice(0,7);redraw();};
    button(bar,'上月',()=>shift(-1));n(bar,'h2',state.month.replace('-',' 年 ')+' 月');button(bar,'下月',()=>shift(1));button(bar,'今天',()=>{state.month=today.slice(0,7);state.date=today;state.selectedDay=true;redraw();});
    if(workspace)bar.append(tools);const scroller=workspace?n(monthRoot,'div'):monthRoot;if(workspace){scroller.className='suite-month-scroll';scroller.tabIndex=0;scroller.setAttribute('aria-label','月历，可横向滚动');}
    const grid=n(scroller,'div');grid.className='calendar-grid';grid.setAttribute('aria-label','求职月历');
    for(const text of ['一','二','三','四','五','六','日'])n(grid,'strong',text).className='cal-weekday';
    const [year,month]=state.month.split('-').map(Number),first=new Date(year,month-1,1),offset=(first.getDay()+6)%7;/** @type {CSSStyleDeclaration & {setProperty(name:'--calendar-weeks',value:number):void}} */(grid.style).setProperty('--calendar-weeks',6);
    for(let index=0;index<42;index++){
      const calendarDate=new Date(year,month-1,index-offset+1),date=dayKey(calendarDate.toISOString()),items=filtered.filter(item=>dayKey(item.dueAt)===date),adjacent=date.slice(0,7)!==state.month;
      const b=button(grid,'',()=>{state.date=date;state.month=date.slice(0,7);state.selectedDay=true;redraw();document.getElementById('calendar-day-heading')?.focus({preventScroll:true});});b.className='secondary calendar-day';b.dataset.date=date;b.dataset.adjacent=String(adjacent);b.setAttribute('aria-label',date+'，'+items.length+' 项安排');b.setAttribute('aria-pressed',String(state.date===date));if(date===today)b.setAttribute('aria-current','date');n(b,'strong',String(calendarDate.getDate()));
      for(const item of items.slice(0,2))n(b,'span',item.title);if(items.length>2)n(b,'small','还有 '+(items.length-2)+' 项');
    }
    const dayRoot=workspace?n(layout,'section'):root;if(workspace)dayRoot.className='suite-day-panel stack';
    const dayItems=state.selectedDay?filtered.filter(item=>dayKey(item.dueAt)===state.date):filtered.filter(item=>!!item.dueAt);const dated=workspace?n(dayRoot,'section'):dayRoot;if(workspace)dated.className='calendar-agenda-group';const heading=n(dated,'h3',state.selectedDay?state.date+' 的安排':'已定日期（'+dayItems.length+' 项）');heading.id='calendar-day-heading';heading.tabIndex=-1;
    renderAgenda(dated,data,action,{items:dayItems,editItem,mountSchedule});
    if(workspace||filtered.some(item=>!item.dueAt)){const undated=n(dayRoot,workspace?'section':'details');if(workspace)undated.className='calendar-agenda-group';n(undated,workspace?'h3':'summary',workspace?'时间未定（'+filtered.filter(item=>!item.dueAt).length+'）':'未定日期的待办');renderAgenda(undated,data,action,{items:filtered.filter(item=>!item.dueAt),editItem,mountSchedule});}
  }else{const agenda=n(layout,'section');if(workspace)agenda.className='suite-agenda-panel';n(agenda,'h2','日程与待办');renderAgenda(agenda,data,action,{items:filtered,editItem,mountSchedule});}
  const editor=root.calendarEditor;
  if(workspace&&editor?.focusAfterRefresh){editor.focusAfterRefresh=false;const card=[.../** @type {NodeListOf<HTMLElement>} */(root.querySelectorAll('[data-schedule-id]'))].find(n=>n.dataset.scheduleId===editor.itemId);(card?.querySelector('button')??/** @type {HTMLElement|null} */(root.querySelector('.suite-primary')))?.focus({preventScroll:true});}
  return state;
}
