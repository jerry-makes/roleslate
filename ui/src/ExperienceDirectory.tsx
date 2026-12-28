import {Wayfinding} from './Wayfinding';
import {Fragment} from 'react';
import {mountView} from './mount-rows';

type Part = {text:string; match:boolean};
type Item = {
  id:string; title:string; kind:string;
  resumeDetails?:Record<string,unknown>;
};
export type Support = {name:string; declaration?:string; issuer?:string; date?:string; description?:string};
type Search = {query:string; parts:(text:string,query:string,options:{trim:false})=>Part[]};

interface Index extends Search {
  screen:'home';
  kind:string;
  items:Item[];
  labels:Record<string,string>;
  facts:(item:Item)=>{text:string}[];
  describe:(item:Item)=>{period:string; identity:string};
  skills:Support[];
  certificates:Support[];
}
type Personal = {
  screen:'basics';
  photo?:string;
  groups:{title:string; fields:[string,string][]}[];
};
type Directory = Index | Personal | {screen:'archive'; count:number};

const filters = [['','全部'],['work','工作与实习'],['project','项目'],['education','教育'],['other','其他']];
const icons = {
  next:'m9 6 6 6-6 6',
  back:'m15 6-6 6 6 6',
  file:'M14 3H5v18h14V8zM14 3v5h5M8 12h8M8 16h6',
  user:'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a8 8 0 0 1 16 0v2',
};
export function DirectoryIcon({name='next'}:{name?:keyof typeof icons}){
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={icons[name]}/></svg>;
}

function Text({text,search}:{text:string;search:Search}){
  return search.parts(text,search.query,{trim:false}).map(({text,match},index)=>match
    ? <mark key={index} className="workbench-search-match">{text}</mark>
    : <Fragment key={index}>{text}</Fragment>);
}

function includes(text:unknown,term:string):text is string {
  return !!term && typeof text==='string' && text.toLowerCase().includes(term);
}

// The summary and the open dialog must highlight the same field.
export function supportMatch(row:Support,query:string){
  const term=query.toLowerCase();
  return [row.name,row.declaration,row.issuer,row.date,row.description].find(value=>includes(value,term));
}

function Supplement({type,index}:{type:'skills'|'certificates'; index:Index}){
  const title=type==='skills'?'技能与工具':'证书与荣誉';
  const {query}=index;
  const items=index[type].filter(row=>!query||supportMatch(row,query));
  const summary=(query?items:items.slice(0,3)).map(item=>{
    const hit=supportMatch(item,query);
    return query&&hit!==item.name?item.name+' · '+hit:item.name;
  }).join('、');
  return <button type="button" className="book-support-card" data-book-action="support" data-kind={type} aria-label={title}>
    <span className="book-support-heading"><strong><Wayfinding name={type}/>{title}</strong><span>{items.length+' 项'}</span></span>
    {items.length>0&&<span className="book-support-summary"><Text text={summary} search={index}/></span>}
    <DirectoryIcon/>
  </button>;
}

function inGroup(item:Item,kind:string){
  return !kind || item.kind===kind || (kind==='work' && item.kind==='internship') ||
    (kind==='other' && !['work','internship','project','education'].includes(item.kind));
}

function DocumentList({index}:{index:Index}){
  const {kind,query,items}=index;
  const term=query.toLowerCase();
  const rows=items.filter(item=>inGroup(item,kind)).map(item=>{
    // Filtering follows the original concatenation order. Excerpts prefer a matching fact.
    const details=term?Object.values(item.resumeDetails??{}):[];
    const facts=term?index.facts(item).map(f=>f.text):[];
    if(term&&![item.title,...details,...facts].join(' ').toLowerCase().includes(term))return null;
    const excerpt=[...facts,...details].find(text=>includes(text,term));
    const {identity,period}=index.describe(item);
    return <button key={item.id} type="button" className="book-document-row" data-book-action="open" data-id={item.id}>
      <time>{period}</time>
      <div className="book-document-identity">
        <span className="book-tag">{index.labels[item.kind]}</span>
        <strong><Text text={item.title} search={index}/></strong>
        <span><Text text={identity} search={index}/></span>
        {excerpt&&<span className="book-search-hit"><Text text={excerpt} search={index}/></span>}
      </div>
      <DirectoryIcon/>
    </button>;
  });
  return <div className="book-document-list">{rows.some(Boolean)?rows:<div className="book-empty">
    <DirectoryIcon name="file"/><h3>{items.length?'没有符合条件的经历':'从一段真实经历开始'}</h3>
    {items.length
      ? <button type="button" className="secondary" data-book-action="clear-filter">{query.trim()?'清空搜索':'清空筛选'}</button>
      : <button type="button" className="" data-book-action="first-experience">填写经历</button>}
  </div>}</div>;
}

function ExperienceIndex({index}:{index:Index}){
  return <div className="book-home-layout">
    <section className="book-home-list">
      <div className="book-list-controls">
        <label className="book-search"><input id="book-search" type="search" aria-label="搜索经历" placeholder="搜索经历、技能或证书" defaultValue={index.query}/></label>
        <div className="book-choices" role="group" aria-label="经历类型">
          {filters.map(([kind,label])=><button key={kind} type="button" className={index.kind===kind?'selected':''}
            data-book-action="filter" data-kind={kind} aria-pressed={index.kind===kind}>{label}</button>)}
        </div>
      </div>
      <DocumentList index={index}/>
    </section>
    <aside className="book-support-panel" aria-label="技能和证书">
      <Supplement type="skills" index={index}/><Supplement type="certificates" index={index}/>
    </aside>
  </div>;
}

function PersonalSheet({groups,photo}:Personal){
  return <article className="book-sheet book-personal-sheet">
    {groups.map(({title,fields},i)=><section className={'book-personal-section '+(!i?'book-personal-primary':'')} key={title}>
      <h3>{title}</h3>
      {!i&&<div className="book-personal-avatar">{photo
        ? <img className="book-avatar" src={photo} alt="个人头像"/>
        : <span className="book-avatar-placeholder" aria-label="未设置头像"><DirectoryIcon name="user"/></span>}
      </div>}
      <dl className="book-meta">{fields.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    </section>)}
  </article>;
}

function Archive({count}:{count:number}){
  return <article className="book-sheet book-archive-sheet">
    <section className="book-archive-row">
      <h3>经历数据</h3>
      <div className="book-row-actions"><button type="button" className="" data-book-action="archive-tools">经历档案备份与恢复</button></div>
    </section>
    <section className="book-archive-row">
      <div><h3>经历回收站</h3>{count>0&&<p className="book-caption">{count+' 段经历'}</p>}</div>
      <button type="button" className="" data-book-action="recycle">查看回收站</button>
    </section>
    <section className="book-archive-row"><h3>原始资料</h3><button type="button" className="" data-book-action="sources">查看原始资料</button></section>
    <section className="book-archive-row"><h3>整理记录</h3><button type="button" className="" data-book-action="organizations">查看整理记录</button></section>
  </article>;
}

export function mountExperienceDirectory(host:HTMLElement,view:Directory){
  return mountView(host,<>
    <nav className="book-nav" aria-label="我的经历页面">
      {[['home','经历'],['archive','档案']].map(([id,title])=>view.screen===id
        ? <span key={id} aria-current="page">{title}</span>
        : <button key={id} type="button" className="" data-book-action={id}>{title}</button>)}
    </nav>
    {view.screen==='home'?<ExperienceIndex index={view}/>:view.screen==='basics'?<PersonalSheet {...view}/>:<Archive count={view.count}/>}
  </>);
}
