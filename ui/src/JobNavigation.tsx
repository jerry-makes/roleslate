import {titleText} from './TitleFlow';
import {Wayfinding} from './Wayfinding';
import {mountView} from './mount-rows';

const tabs = [
  ['概览','岗位进度','/organizer'],
  ['简历','简历','/resume'],
  ['岗位判断','岗位分析','/analysis'],
  ['投递记录','投递记录','/applications'],
  ['招聘邮箱','邮件','/mailbox']
] as const;
type Tab = typeof tabs[number][0];

interface Identity {title?:string; company?:string; location?:string}
interface Controls {
  back():void;
  manage():void;
  remove?():void;
}

function heading(job:Identity,actions:Controls) {
  return <>
    <button type="button" className="secondary managed-back"
      title="返回岗位列表" aria-label="返回岗位列表" onClick={actions.back}>‹</button>
    <span className="time-company-mark">{(job.company||job.title||'岗').slice(0,1)}</span>
    <div className="mj-identity">
      <h2>{titleText(job.title||'未命名岗位')}</h2>
      <p className="density-company">{[job.company,job.location].filter(Boolean).join(' · ')}</p>
    </div>
    <div className="mj-heading-actions">
      <button type="button" className="secondary mj-text-button" data-management-tab="岗位信息"
        onClick={actions.manage}>岗位信息</button>
      {actions.remove&&<button type="button" className="secondary mj-text-button"
        onClick={actions.remove}>移出我的岗位</button>}
    </div>
  </>;
}

type Icons=Readonly<Record<string,string>>;
type Choose=(tab:Tab)=>void;

const tabMarks={
  '/organizer':'events', '/resume':'pencil', '/analysis':'analysis', '/mailbox':'mail'
} as const;

function tabButtons(selected:string,choose:Choose,icons:Icons) {
  return tabs.map(([key,label,route])=>
    <button key={key} type="button" className="secondary" data-management-tab={key}
      aria-pressed={selected===key} onClick={()=>choose(key)}>
      {route!=='/applications' ? <Wayfinding name={tabMarks[route]} tab/> :
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor"
        strokeWidth="1.7" aria-hidden="true" className="mj-icon" data-tone="blue" data-mark="record">
        <path d={icons[route]??icons['/my-jobs']}/>
      </svg>}{label}
    </button>
  );
}

// Tutorial panes can use the same buttons without mounting a managed job.
export function mountJobTabs(host:HTMLElement,selected:string,choose:Choose,icons:Icons) {
  return mountView(host,tabButtons(selected,choose,icons));
}

export function mountJobDetail(host:HTMLElement,job:Identity,actions:Controls,
                               selected:string,choose:Choose,icons:Icons,enter:boolean) {
  let panel!:HTMLElement;
  const release=mountView(host,
    <div className="density-detail-content">
      <header className="mj-heading">{heading(job,actions)}</header>
      <nav className="mj-tabs" aria-label="岗位内容" role="group">
        {tabButtons(selected,choose,icons)}
      </nav>
      <section className="mj-panel" data-management-tab={selected}
        data-job-tab-enter={enter?'':undefined} ref={node=>{if(node)panel=node;}}/>
    </div>);
  return {panel,release};
}
