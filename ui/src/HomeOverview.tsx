import {Wayfinding} from './Wayfinding';
import {createContext, useContext, type ReactNode} from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';

type ReadKey='profile'|'resumes'|'career'|'workbench';
type Group='resumes'|'experiences'|'mail'|'jobs'|'events';
export type Snapshot=ReturnType<typeof import('../../app/public/home-data.mjs').projectHome>;
interface Overview {
  data:Snapshot;
  firstSteps:boolean;
  needsExperience:boolean;
  filter:string;
  limits:Record<Group,number>;
  stages:[string,string][];
  icons:Record<'compass'|'resume'|'arrow'|'job',string>;
  state:Record<ReadKey,'loading'|'ready'|'error'>;
  loading:(node:HTMLParagraphElement,label:string)=>void;
  read:(source:ReadKey)=>void;
  choose:(key:string)=>void;
  open:(key:string,trigger:HTMLButtonElement)=>void;
}
const Home=createContext<Overview|null>(null);
const useHome=()=>useContext(Home)!;
const jobStart='/opportunities#new';
const resumeStart='/resume#new-resume';

function Icon({name}:{name:keyof Overview['icons']}){
  const {icons}=useHome();
  return <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={icons[name]}/></svg>;
}

function Open({target,children,item,label,className}:{
  target:string;children:ReactNode;item?:string;label?:string;className?:string;
}){
  const {open}=useHome();
  return <button type="button" data-home-open={target} data-item={item} aria-label={label} className={className}
    onClick={event=>open(target,event.currentTarget)}>{children}</button>;
}

function Unavailable({source}:{source:ReadKey}){
  const {state,loading,read}=useHome();
  if(state[source]==='loading'){
    return <p className="home-loading" ref={el=>{if(el)loading(el,'正在读取…');}}/>;
  }
  return <div className="home-read-error">
    <p className="status" role="status">暂时无法读取</p>
    <button type="button" onClick={()=>read(source)}>重新读取</button>
  </div>;
}

function Empty({title,children}:{title:string;children?:ReactNode}){
  return <div className="empty compact-empty">
    <span className="empty-icon"><Icon name="compass"/></span>
    <h3>{title}</h3>{children}
  </div>;
}

function Welcome(){
  const {needsExperience,firstSteps}=useHome();
  if(!firstSteps&&!needsExperience)return null;
  const steps: [string,string,'compass'|'resume'|'job',string][]=needsExperience
    ?[['去填写经历','/profile','compass','primary'],['浏览岗位池','/opportunities','job','secondary']]
    :[['添加岗位',jobStart,'job','primary'],['新建简历',resumeStart,'resume','secondary']];
  return <section className="surface home-first-steps">
    <div className="home-first-steps-copy">
      <h3>{needsExperience?'先填写一段经历':'从这里开始'}</h3>
      <p>{needsExperience?'先到「我的经历」保存一段实习、项目或工作经历，探索方向和 AI 智能匹配才有依据。':'先记录一个感兴趣的岗位，或创建一份简历。'}</p>
    </div>
    <div className="home-first-steps-actions">
      {steps.map(([label,href,name,style])=><a key={href} className={'home-action '+style} href={href}>
        <Icon name={name}/><span>{label}</span>
      </a>)}
    </div>
  </section>;
}

function Metrics(){
  const {data}=useHome();
  const offline=data.mail!==null&&!data.mailConnected&&!data.mail.length;
  const metrics:[string,number|undefined,string][]=[
    ['jobs',data.jobs?.length,'跟进岗位'],['events',data.events?.length,'近期安排'],
    ['mail',offline?undefined:data.mail?.length,offline?'邮箱未连接':'待处理邮件']
  ];
  return <div className="overview-stats">
    {metrics.map(([key,value,label])=><div key={key} className="overview-stat">
      <strong data-metric={key}>{value===undefined?'—':String(value)}</strong><span>{label}</span>
    </div>)}
  </div>;
}

function StageButton({value,label,tile}:{value:string;label:string;tile?:boolean}){
  const {filter,data,choose}=useHome();
  return <button type="button" data-home-filter={value} className={tile?'stage-tile':undefined}
    aria-pressed={filter===value} disabled={data.jobs===null} onClick={()=>choose(value)}>
    {tile?<><span>{label}</span><strong>{data.jobs===null?'—':data.jobs.filter(j=>j.type===value).length}</strong></>:label}
  </button>;
}
function Stages(){
  const {data,stages}=useHome();
  return <section className="surface stage-panel">
    <div className="section-head">
      <h3><Wayfinding name="distribution"/>岗位进展分布</h3>
      <div className="row">
        {data.closed.length>0&&<StageButton value="closed" label={'已结束 '+data.closed.length}/>}
        <StageButton value="all" label="全部岗位"/>
      </div>
    </div>
    <nav className="stage-grid" aria-label="按阶段查看岗位">
      {stages.map(([key,label])=><StageButton key={key} value={key} label={label} tile/>)}
    </nav>
  </section>;
}

function Block({name,styleName,heading,link,href,children,id}:{
  name:'jobs'|'materials'|'events'|'mail';styleName:string;heading:string;link:string;href:string;children:ReactNode;id?:string;
}){
  return <section className={'surface '+styleName} id={id} data-block={name}>
    <div className="section-head">
      <h3><Wayfinding name={name}/>{heading}</h3><div className="row"><a className="home-action" href={href}>{link}</a></div>
    </div>
    {children}
  </section>;
}

function More({group,count,unit,target=group}:{group:Group;count:number;unit:string;target?:string}){
  const {limits}=useHome();
  if(count<=limits[group])return null;
  return <div className="collection-more"><Open target={target}>{'查看全部 '+count+' '+unit}</Open></div>;
}

function Jobs(){
  const {data,filter,choose,firstSteps,limits}=useHome();
  if(!data.jobs)return <Unavailable source="career"/>;
  const jobs=filter==='all'?data.jobs:data.jobs.filter(job=>job.type===filter);
  if(!jobs.length){
    if(data.jobs.length)return <Empty title="这个阶段还没有岗位">
      <button className="secondary" onClick={()=>choose('all')}>查看全部</button>
    </Empty>;
    return <Empty title="还没有跟进岗位">
      <a className="home-action secondary" href={firstSteps?'/opportunities':jobStart}>{firstSteps?'查看岗位池':'添加岗位'}</a>
    </Empty>;
  }
  return <>
    <div className="snapshot-head">{['岗位 / 公司','当前阶段','最近进展','操作'].map(label=><span key={label}>{label}</span>)}</div>
    {jobs.slice(0,limits.jobs).map(job=><article key={job.id} className="snapshot-row" data-item="job">
      <div className="job-identity">
        <h4 className="clamp-two">{job.title||'未命名岗位'}</h4>
        <p className="truncate">{(job.company||'公司未提供')+' · '+job.city}</p>
      </div>
      <span className="tag" data-status={job.type}>{job.stage}</span>
      <span className={job.blocked?'next clamp-two home-blocked':'next clamp-two'}>{job.next}</span>
      <Open target={'job:'+job.id} label={'查看岗位 '+job.title}>查看</Open>
    </article>)}
    <More group="jobs" count={jobs.length} unit="个岗位" target={filter==='all'?'jobs':'filtered-jobs'}/>
  </>;
}

function Materials({group}:{group:'resumes'|'experiences'}){
  const {data,firstSteps,limits}=useHome();
  const resume=group==='resumes',label=resume?'简历':'经历',kind=resume?'resume':'experience';
  const items=data[group],limit=limits[group];
  const count=items===null?'—':resume?data.resumes?.filter(r=>r.savedAt).length:items.length;
  const empty=resume&&!firstSteps?<a className="home-action secondary" href={resumeStart}>新建简历</a>
    :<span className="inline-empty">{'还没有'+label}</span>;
  return <div className="material-group" data-block={group}>
    <span className="material-label">{label+' '}<b>{count}</b></span>
    <div className="material-items">
      {items===null?<Unavailable source={resume?'resumes':'profile'}/>:!items.length?empty:<>
        {items.slice(0,limit).map(item=>{
          const text=item.name||item.title;
          return <Open key={item.id} item={kind} label={'查看'+label+' '+text} target={kind+':'+item.id}>
            <Icon name={resume?'resume':'job'}/><span className="truncate">{text+(item.version?' · '+item.version:'')}</span>
          </Open>;
        })}
        {items.length>limit&&<Open target={group} className="material-more">{resume?'查看全部':'全部 '+items.length+' 段'}</Open>}
      </>}
    </div>
  </div>;
}

function Appointments(){
  const {data:{events},limits}=useHome();
  if(!events)return <Unavailable source="career"/>;
  if(!events.length)return <Empty title="暂时没有日程"/>;
  return <>
    {events.slice(0,limits.events).map(item=><Open key={item.id} target={'event:'+item.id} item="event" className="event-row">
      <span className="event-time">
        <strong>{item.time}</strong><small><time dateTime={item.fullDate||undefined}>{item.fullDate??item.date}</time></small>
      </span>
      <span className="grow">
        <strong className="clamp-two">{item.title}</strong>{item.company&&<small className="truncate">{item.company}</small>}
      </span>
      <Icon name="arrow"/>
    </Open>)}
    <More group="events" count={events.length} unit="项日程"/>
  </>;
}

function mailExcerpt(text:string,limit:number){
   const clean=String(text??'').split(/\r?\n/).filter(line=>!/^\s*(?:>|发件人[:：]|收件人[:：]|From:|To:|On .+ wrote:)/i.test(line)).join(' ')
    .replace(/(?:https?:\/\/|www\.)[^\s<>，。；！？]+/gi,'').replace(/<?[\w.!#$%&'*+/=?^_`{|}~-]+@[\w.-]+\.[a-z]{2,}>?/gi,'')
    .replace(/(?:^|\s)["'“”‘’]+(?=\s|$)/g,' ').replace(/\s+/g,' ').trim();
   const chars=Array.from(clean);return chars.length>limit?chars.slice(0,limit-1).join('').trimEnd()+'…':clean;
}
function Mail(){
  const {data:{mail,mailConnected},limits}=useHome();
  if(!mail)return <Unavailable source="workbench"/>;
  if(!mail.length)return <Empty title={mailConnected?'没有待处理邮件':'邮箱尚未连接'}/>;
  return <>
    {mail.slice(0,limits.mail).map(item=><Open key={item.id} target={'message:'+item.id} item="mail" className="mail-row">
      <span className="grow">
        <strong className="truncate">{mailExcerpt(item.title,48)||'无主题邮件'}</strong>
        <small className="clamp-two">{mailExcerpt(item.summary,80)}</small>
      </span>
      <span className="tag amber">{item.displayStatus}</span>
    </Open>)}
    <More group="mail" count={mail.length} unit="封邮件"/>
  </>;
}

function Dashboard(){
  const {filter,stages}=useHome();
  const name=stages.find(([key])=>key===filter)?.[1]??'已结束';
  return <>
    <header className="overview-intro"><h2>你的求职全景</h2><a className="home-action" href="/assistant">进入会话中心</a></header>
    <Welcome/><Metrics/><Stages/>
    <div className="b-content-columns">
      <div className="b-left-stack">
        <Block name="jobs" styleName="overview-jobs" heading={filter==='all'?'跟进快照':name+'的岗位'} link="我的岗位" href="/my-jobs">
          <Jobs/>
        </Block>
        <Block name="materials" styleName="materials-panel" heading="我的材料" link="查看材料" href="/profile">
          <Materials group="resumes"/><Materials group="experiences"/>
        </Block>
      </div>
      <aside className="b-right-stack">
        <Block name="events" id="career-home-upcoming" styleName="upcoming-panel" heading="近期日程" link="全部日程" href="/organizer">
          <Appointments/>
        </Block>
        <Block name="mail" styleName="mail-preview-panel" heading="招聘邮件" link="查看邮箱" href="/mailbox">
          <Mail/>
        </Block>
      </aside>
    </div>
  </>;
}

// The native drawer restores focus by opener key on replacement. Keep a
// single React root but recreate each snapshot before restoring scroll/focus.
export function createOverview(host:HTMLElement){
  const root=createRoot(host);
  let generation=0;
  return {
    draw(view:Overview){
      flushSync(()=>root.render(<Home.Provider key={++generation} value={view}><Dashboard/></Home.Provider>));
    },
    dispose(){root.unmount();}
  };
}
