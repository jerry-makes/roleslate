import {mountCalendarPanel, mountCalendarStats} from './CalendarPanel';
import {mountCalendarToolbar} from './CalendarToolbar';
import {mountMonthGrid} from './MonthGrid';
import type {CalendarRow} from './career-contract';

type Controls = Parameters<typeof mountCalendarToolbar>[2];
export interface View extends Pick<Controls,'month'|'view'|'category'|'filter'> {
  date:string;
  selectedDay:boolean;
  aInitialized?:boolean;
}

export type Host = HTMLElement & {
  calendarEditor?: {focusAfterRefresh?:boolean; itemId?:string|null; returnDay?:string|null};
};
type Ports = {
  data: {
    calendar?:CalendarRow[];
    save(change:Pick<CalendarRow, 'id'|'title'|'note'|'dueAt'|'type'|'sourceVersion'> &
      {kind:'calendar';operation:'save';completed:boolean}):Promise<unknown>;
  };
  action(work:()=>Promise<void>):void;
  state:View;
  editItem(item:CalendarRow|null, date?:string):void;
  redraw():void;
  remember():void;
  types:Record<string,string>;
  dayKey:typeof import('../../app/public/stage-time.mjs').dayKey;
  n<K extends keyof HTMLElementTagNameMap>(parent:HTMLElement,tag:K):HTMLElementTagNameMap[K];
  button(parent:HTMLElement,text:string,run:()=>void):HTMLButtonElement;
  revealPanelContent:typeof import('../../app/public/panel-motion.mjs').revealPanelContent;
  reducedSurfaceMotion():boolean;
  overflowTitle:Parameters<typeof mountMonthGrid>[1]['overflowTitle'];
  setNotificationView(card:HTMLElement,key:string):void;
  rowAction(card:HTMLElement,run:()=>void,label:string):void;
};

// The month can change without unmounting the keyboard target in the toolbar.
// A full redraw releases all four attached roots before the host is reused.
export function mountCalendarWorkspace(root:Host, {
  data, action, state, editItem, redraw, remember, types, dayKey, n, button,
  revealPanelContent, reducedSurfaceMotion, overflowTitle, setNotificationView, rowAction,
}:Ports) {
  let releaseGrid:(()=>void)|undefined;
  let releasePanel:(()=>void)|undefined;
  function releaseMonth(){
    releaseGrid?.();
    releaseGrid=undefined;
    releasePanel?.();
    releasePanel=undefined;
  }
  root.classList.add('calendar-a');
  const today=dayKey(new Date()), rows=data.calendar??[], untilDate=new Date();
  untilDate.setDate(untilDate.getDate()+7);
  const until=dayKey(untilDate);
  if(!state.aInitialized){
    state.aInitialized=true;
    state.selectedDay=true;
    state.category='all';
    if(!new URLSearchParams(location.search).has('calendar'))state.filter='all';
  }
  const upcoming=(item:CalendarRow)=>!item.completed&&item.dueAt&&dayKey(item.dueAt)>=today&&dayKey(item.dueAt)<=until;
  const category=(item:CalendarRow)=>item.type==='interview'?'interview':item.type==='assessment'?'assessment':'todo';
  const categoryName={interview:'面试',assessment:'笔试',todo:'待办'};
  const filtered=rows.filter(item=>
    (state.filter==='all'||state.filter==='completed'
      ? state.filter==='all'||item.completed
      : !item.completed&&(state.filter!=='soon'||upcoming(item)))
    && (state.category==='all'||category(item)===state.category));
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
  const summaries:Parameters<typeof mountCalendarStats>[1]['summaries']=[['pending','待完成',rows.filter(item=>!item.completed)],['today','今日安排',rows.filter(item=>dayKey(item.dueAt)===today)],['soon','未来 7 天',rows.filter(item=>upcoming(item))]];
  const statIsActive=(scope:string|undefined)=>state.category==='all'&&(scope==='today'?state.view==='month'&&state.filter==='all'&&state.selectedDay&&state.date===today:state.view==='list'&&state.filter===scope);
  const releaseStats=mountCalendarStats(stats,{
    summaries,active:statIsActive,
    select(scope){
      state.category='all';state.filter=scope==='today'?'all':scope;
      state.view=scope==='today'?'month':'list';
      if(scope==='today'){state.month=today.slice(0,7);state.date=today;state.selectedDay=true;}
      redraw();root.querySelector<HTMLElement>('[data-agenda-scope="'+scope+'"]')?.focus({preventScroll:true});
    }
  });
  const tools=n(root,'div');tools.className='calendar-a-toolbar';
  const filterBar=n(root,'div');filterBar.className='calendar-a-filter-bar';
  function displayMonth(date:string){
    const month=date.slice(0,7),direction=Math.sign(month.localeCompare(state.month)),wasMonth=state.view==='month',changed=date!==state.date;
    state.month=month;state.date=date;state.view='month';remember();
    toolbar.showMonth(month);
    for(const stat of stats.querySelectorAll<HTMLElement>('[data-agenda-scope]'))stat.setAttribute('aria-pressed',String(statIsActive(stat.dataset.agendaScope)));
    renderMonth();
    if(!wasMonth)revealPanelContent(layout);
    else if(!direction&&changed)revealPanelContent(layout.querySelector('.calendar-a-detail'));
    else if(direction&&!reducedSurfaceMotion()){
      for(const part of layout.querySelectorAll('.calendar-a-grid,.calendar-a-detail'))part.animate([{opacity:.56,transform:'translateX('+direction*9+'px)'},{opacity:1,transform:'none'}],{duration:170,easing:'ease-out'});
    }
  }
  const shift=(offset:number)=>{const [year,month]=state.month.split('-').map(Number),d=new Date(year,month-1+offset,1);displayMonth(dayKey(d));};
  function selectGroupOption<K extends 'category'|'view'>(key:K,value:View[K],group:string,trigger:HTMLButtonElement){
    const restoreFocus=trigger===document.activeElement;
    state[key]=value;
    redraw();
    if(restoreFocus)root.querySelector<HTMLElement>(group+' button[aria-pressed="true"]')?.focus({preventScroll:true});
  }
  const toolbar=mountCalendarToolbar(tools,filterBar,{
    month:state.month,view:state.view,category:state.category,filter:state.filter,
    undated:rows.filter(item=>!item.dueAt).length,
    shift,today:()=>displayMonth(today),
    selectCategory:(value,trigger)=>selectGroupOption('category',value,'.calendar-a-types',trigger),
    selectView:(value,trigger)=>selectGroupOption('view',value,'.calendar-a-view-tools',trigger),
    changeStatus(status){
      const restoreFocus=document.activeElement===status||status.closest('.v3-select')?.querySelector('[aria-expanded="true"]');
      state.filter=status.value as View['filter'];
      redraw();
      if(restoreFocus)root.querySelector<HTMLElement>('.calendar-a-filter-bar select')?.focus({preventScroll:true});
    }
  });
  const layout=n(root,'div');layout.className='calendar-a-layout';
  const sorted=(items:CalendarRow[])=>[...items].sort((a,b)=>(a.dueAt??'9999').localeCompare(b.dueAt??'9999')||Number(a.completed)-Number(b.completed));
  function drawEvents(parent:HTMLElement,items:CalendarRow[]){
    releasePanel=mountCalendarPanel(parent,{
      view:state.view,date:state.date,items:sorted(items),labels:types,category,dayKey,
      unfiltered:state.filter==='all'&&state.category==='all',
      bind(card,item){
        setNotificationView(card,'calendar:'+item.id);
        rowAction(card,()=>editItem(item),'查看安排：'+item.title);
      },
      create:()=>editItem(null),
      toggle:(complete,item)=>action(async()=>{
        complete.disabled=true;
        try{
          await data.save({kind:'calendar',operation:'save',id:item.id,sourceVersion:item.sourceVersion,
            title:item.title,note:item.note,dueAt:item.dueAt,type:item.type,completed:!item.completed});
        }finally{
          if(complete.isConnected)complete.disabled=false;
        }
      })
    });
  }
  function openCalendarDay(key:string,firstHiddenId?:string){
    const changed=key!==state.date;
    state.date=key;state.month=key.slice(0,7);redraw();
    const heading=root.querySelector<HTMLElement>('#calendar-day-heading'),panel=heading?.closest('.calendar-a-detail');
    if(changed)revealPanelContent(panel);
    const target=firstHiddenId&&panel?.querySelector<HTMLElement>('[data-schedule-id="'+CSS.escape(firstHiddenId)+'"]');
    (target||heading)?.focus({preventScroll:true});
    if(target)target.scrollIntoView({block:'nearest'});
    else if(matchMedia('(max-width:760px)').matches)panel?.scrollIntoView({block:'start'});
  }
  function renderMonth(){
    releaseMonth();
    layout.replaceChildren();layout.classList.remove('calendar-a-list-layout');
    const monthPanel=n(layout,'section');monthPanel.className='calendar-a-month';monthPanel.setAttribute('aria-label','求职月历');const grid=n(monthPanel,'div');grid.className='calendar-a-grid';
    grid.addEventListener('keydown',event=>{
      if(event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.isComposing||!(event.target as HTMLElement).matches('.calendar-a-day'))return;
      const step=({ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7} as Record<string,number>)[event.key];
      if(!step)return;
      event.preventDefault();
      const date=new Date((event.target as HTMLElement).dataset.date+'T12:00:00');
      date.setDate(date.getDate()+step);
      const target=dayKey(date);
      if(target.slice(0,7)!==state.month){state.month=target.slice(0,7);redraw();}
      root.querySelector<HTMLElement>('.calendar-a-day[data-date="'+target+'"]')?.focus({preventScroll:true});
    });
    releaseGrid=mountMonthGrid(grid,{
      month:state.month,selected:state.date,today,items:filtered,dayKey,sorted,
      category,categoryName,open:openCalendarDay,overflowTitle
    });
    const dayPanel=n(layout,'section');dayPanel.className='calendar-a-detail';
    drawEvents(dayPanel,filtered.filter(i=>dayKey(i.dueAt)===state.date));
  }
  if(state.view==='month')renderMonth();
  else{
    layout.classList.add('calendar-a-list-layout');
    const panel=n(layout,'section');panel.className='calendar-a-list';
    drawEvents(panel,state.view==='undated'?filtered.filter(i=>!i.dueAt):filtered);
  }
  const editor=root.calendarEditor;
  if(editor?.focusAfterRefresh){
    editor.focusAfterRefresh=false;
    const card=[...root.querySelectorAll<HTMLElement>('[data-schedule-id]')].find(n=>n.dataset.scheduleId===editor.itemId);
    (root.querySelector<HTMLElement>('.calendar-a-day[data-date="'+editor.returnDay+'"]')      ?? card ?? root.querySelector<HTMLElement>('.calendar-a-new'))?.focus({preventScroll:true});
  }
  return () => {
    releaseMonth();
    releaseStats();
    toolbar.release();
  };
}
