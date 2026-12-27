import {useRef} from 'react';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import type {CompanySummary,CompanyDestination} from './company-contract';
import type {companyJob} from '../../app/job-company-view.mjs';

type Role=ReturnType<typeof companyJob>;
type Action=(event: MouseEvent & {currentTarget:HTMLButtonElement})=>void;
type AddFavorite=(host: HTMLElement, job: CompanySummary['favoriteJob'], choose?: Action)=>HTMLButtonElement;

export interface CompanyActions {
  open: (company: CompanySummary, opener: HTMLElement, favoriteOpening?: boolean)=>void;
  summaryTitle: (title: string, name: string)=>string;
  urlLink: (host: HTMLElement, destination: CompanyDestination)=>HTMLAnchorElement|null;
  addFavorite: AddFavorite;
}
interface RoleActions {
  inspect: (job: Role, opener: HTMLButtonElement)=>void;
  addFavorite: AddFavorite;
}

const kinds: Record<string,string>={campus:'校招',social:'社招',internship:'实习'};
const dateFormat=new Intl.DateTimeFormat('zh-CN',{month:'numeric',day:'numeric',timeZone:'Asia/Shanghai'});
const columns=[
  ['公司 / 岗位',''],['行业','pool-company-industry-cell'],['地点','pool-company-location'],
  ['时间','pool-company-time'],['要求','pool-company-tags-cell'],['操作','']
];

function date(value: string|null, prefix: string, suffix: string, className: string) {
  const stamp=Date.parse(String(value));
  if(!Number.isFinite(stamp))return null;
  return <time className={className} dateTime={new Date(stamp).toISOString()}>{prefix+dateFormat.format(stamp)+suffix}</time>;
}

function CompanyTime({company,fallback=false}: {company:CompanySummary;fallback?:boolean}){
  return date(company.deadline,'',' 截止','pool-company-deadline')
    ??date(company.publishedAt,'',' 发布','pool-company-published')
    ??(fallback?<span>—</span>:null);
}

function Tag({type}: {type:string}){
  if(!Object.hasOwn(kinds,type))return null;
  return <span className="pool-company-tag" data-kind={type}>{kinds[type]}</span>;
}

function Tags({types}: {types:string[]}){
  const known=types.filter(type=>Object.hasOwn(kinds,type));
  return <div className="pool-company-tags">
    {known.length?known.map((type,i)=><Tag key={i} type={type}/>):<span>—</span>}
  </div>;
}

function CompanyRow({company,actions}: {company:CompanySummary;actions:CompanyActions}){
  const opener=useRef<HTMLButtonElement>(null);
  const titles=company.titles.slice(0,2).map(title=>actions.summaryTitle(title,company.name));
  const locations=company.locations.join('、')+(company.locationCount>company.locations.length?' 等 '+company.locationCount+' 项':'');
  // The pool owns the live pending/confirmed favorite button. Keep the same
  // element for both its native listener and the focus return path.
  function connect(host: HTMLDivElement|null){
    if(!host)return;
    if(company.link){
      const link=actions.urlLink(host,company.link);
      if(link)host.prepend(link);
    }
    const favorite=actions.addFavorite(host,company.favoriteJob,event=>actions.open(company,event.currentTarget,true));
    if(!company.favoriteJob){
      favorite.title='先选岗位';
      favorite.setAttribute('aria-haspopup','dialog');
      favorite.setAttribute('aria-label','选岗收藏：'+company.name);
    }
  }
  return <tr data-company-key={company.key} data-opportunity-id={company.favoriteJob?.id}
    onClick={event=>{
      if(opener.current&&!(event.target as Element).closest('a,button,input,select,label')&&!window.getSelection()?.toString())
        actions.open(company,opener.current);
    }}>
    <th scope="row">
      <div className="pool-company-identity">
        <div className="pool-company-name">
          <strong>{company.name}</strong>{date(company.updatedAt,'本地更新 ','','pool-company-update')}
        </div>
        <p className="pool-company-summary">
          <span className="pool-company-summary-titles">{titles.join('、')}</span>
          {company.count>titles.length&&<span className="pool-company-more-count">{' 等 '+company.count+' 项'}</span>}
        </p>
      </div>
      <div className="pool-company-mobile">
        {locations&&<p>{locations}</p>}
        <CompanyTime company={company}/><Tags types={company.types}/>
      </div>
    </th>
    <td className="pool-company-industry-cell">—</td>
    <td className="pool-company-location">{locations||'—'}</td>
    <td className="pool-company-time"><CompanyTime company={company} fallback/></td>
    <td className="pool-company-tags-cell"><Tags types={company.types}/></td>
    <td>
      <div ref={connect} className="pool-company-actions pool-table-actions">
        <button type="button" ref={opener} className="pool-company-main pool-table-open"
          aria-label={'查看详细：'+company.name} onClick={event=>actions.open(company,event.currentTarget)}>查看详细</button>
      </div>
    </td>
  </tr>;
}

function RoleRow({job,actions}: {job:Role;actions:RoleActions}){
  return <tr data-company-job-id={job.id}>
    <th className="pool-company-job-identity" scope="row"><strong>{job.title}</strong></th>
    <td><div className="pool-company-job-meta">
      <span>{job.provinces.join('、')||'—'}</span><Tag type={job.type}/>
    </div></td>
    <td><div className="pool-company-conditions">
      {!job.education&&!job.experience?<span>条件未说明</span>:<>
        <span>{job.education?'学历：'+job.education:'学历未说明'}</span>
        <span>{job.experience?'经验：'+job.experience:'经验未说明'}</span>
      </>}
    </div></td>
    <td>
      <div className="pool-company-job-actions" ref={host=>{
        if(host)host.prepend(actions.addFavorite(host,job));
      }}>
        <button type="button" className="secondary pool-company-job-open" aria-label={'查看详情：'+job.title}
          onClick={event=>actions.inspect(job,event.currentTarget)}>查看详情<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M4 12h15m-6-6 6 6-6 6"/>
          </svg></button>
      </div>
    </td>
  </tr>;
}

export function mountCompanyTable(host: HTMLElement,companies: CompanySummary[],actions: CompanyActions){
  const root=createRoot(host);
  flushSync(()=>root.render(<table className="pool-company-table" aria-label="公司列表">
    <thead><tr>{columns.map(([label,cls])=>
      <th key={label} className={cls||undefined} scope="col"
        title={label==='时间'?'优先显示截止日期，无截止日期时显示发布日期':undefined}>{label}</th>)}</tr></thead>
    <tbody>{companies.map(company=><CompanyRow key={company.key} company={company} actions={actions}/>)}</tbody>
  </table>));
  return ()=>root.unmount();
}

export function mountCompanyJobs(host: HTMLElement,jobs:Role[],actions:RoleActions){
  const root=createRoot(host);
  flushSync(()=>root.render(<table className="pool-company-jobs" aria-label="公司岗位">
    <thead><tr>{['岗位','地点 / 类型','学历 / 经验','操作'].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
    <tbody>{jobs.map(job=><RoleRow key={job.id} job={job} actions={actions}/>)}</tbody>
  </table>));
  return ()=>root.unmount();
}
