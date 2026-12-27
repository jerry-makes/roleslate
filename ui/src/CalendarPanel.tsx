import type {CalendarRow} from './career-contract';
import {mountView} from './mount-rows';

type Scope='pending'|'today'|'soon';
type View='month'|'list'|'undated';
type EventItem=CalendarRow;
interface Stats {
  summaries:[Scope,string,EventItem[]][];
  active:(scope:Scope)=>boolean;
  select:(scope:Scope)=>void;
}

const shapes={
  pending:<><path d="M9 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="m8 14 2.5 2.5L16 11"/></>,
  today:<><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4m8-4v4M3 10h18"/><circle cx="12" cy="15.5" r="1.5" fill="currentColor" stroke="none"/></>,
  soon:<><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5l3 2"/></>,
  arrow:<path d="m9 6 6 6-6 6"/>
};

function Glyph({name}:{name:keyof typeof shapes}){
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{shapes[name]}</svg>;
}

export function mountCalendarStats(host:HTMLElement,stats:Stats){
  return mountView(host,stats.summaries.map(([scope,label,items])=>
    <div key={scope}>
      <button type="button" className="calendar-a-stat" data-agenda-scope={scope}
        aria-pressed={stats.active(scope)} aria-label={label+' '+items.length}
        ref={node=>{if(node)node.onclick=()=>stats.select(scope);}}>
        <span className="calendar-a-stat-icon"><Glyph name={scope}/></span>
        <span className="calendar-a-stat-text">
          <span className="calendar-a-stat-label">{label}</span><strong>{items.length}</strong>
        </span>
        <span className="calendar-a-stat-arrow"><Glyph name="arrow"/></span>
      </button>
    </div>
  ));
}

interface Panel {
  view:View;
  date:string;
  items:EventItem[];
  unfiltered:boolean;
  labels:Record<string,string>;
  category:(item:EventItem)=>'interview'|'assessment'|'todo';
  dayKey:(value:string)=>string;
  bind:(row:HTMLElement,item:EventItem)=>void;
  toggle:(button:HTMLButtonElement,item:EventItem)=>void;
  create:()=>void;
}

function displayTime(value?:string|null){
  if(!value)return '时间未定';
  if(/^\d{4}-\d{2}-\d{2}$/.test(value))return '全天';
  return new Date(value).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'});
}

function CalendarEvent({item,panel}:{item:EventItem;panel:Panel}){
  const action=item.completed?'恢复待办':'标记完成';
  return <article className="calendar-a-event" data-schedule-id={item.id}
    data-completed={String(!!item.completed)} data-kind={panel.category(item)}
    ref={node=>{if(node)panel.bind(node,item);}}>
    <div className="calendar-a-event-meta">
      <span className="calendar-a-badge">{panel.labels[item.type]??'待办'}</span>
      <time dateTime={item.dueAt||undefined}>{displayTime(item.dueAt)}</time>
    </div>
    <h3>{item.title}</h3>
    {panel.view!=='month'&&item.dueAt&&<small>{panel.dayKey(item.dueAt)}</small>}
    {item.jobTitle&&<p className="calendar-a-job">{item.jobTitle}</p>}
    {item.note&&item.note!==item.title&&<p className="calendar-a-note">{item.note}</p>}
    <div className="calendar-a-event-actions">
      {item.sourceMailId&&<a className="workbench-text-link"
        href={'/mailbox?mail='+encodeURIComponent(item.sourceMailId)}>来源邮件</a>}
      <button type="button" className="secondary" aria-label={action+'：'+item.title}
        ref={node=>{if(node)node.onclick=()=>panel.toggle(node,item);}}>{action}</button>
    </div>
  </article>;
}

function EventPanel({panel}:{panel:Panel}){
  const {date,items,view,unfiltered}=panel;
  const daily=view==='month';
  const empty=daily?(unfiltered?'这一天还没有安排':'没有符合筛选条件的安排'):'暂无符合条件的安排';
  return <>
    {daily?<header>
      <h3 id="calendar-day-heading" tabIndex={-1}>{Number(date.slice(5,7))+' 月 '+Number(date.slice(8))+' 日'}</h3>
      <small>{items.length+' 项安排'}</small>
    </header>:<h3>{view==='undated'?'时间未定':'全部安排'}</h3>}
    {items.length?items.map((item,index)=><CalendarEvent key={index} item={item} panel={panel}/>):
      <p className="calendar-a-empty">{empty}</p>}
    {daily&&<button type="button" className="secondary calendar-a-add"
      ref={node=>{if(node)node.onclick=panel.create;}}>＋ 添加日程</button>}
  </>;
}

export function mountCalendarPanel(host:HTMLElement,panel:Panel){
  return mountView(host,<EventPanel panel={panel}/>);
}
