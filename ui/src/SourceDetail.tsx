import {Fragment} from 'react';
import {mountView} from './mount-rows';

type Facts=ReadonlyArray<readonly [string,string]>;

interface Sample {
  title:string;
  company?:string;
  location?:string;
  url?:string;
}

function FactPairs({entries}:{entries:Facts}){
  return <>{entries.map(([label,value],i)=><Fragment key={i}><dt>{label}</dt><dd>{value}</dd></Fragment>)}</>;
}

export function mountSourceSamples(
  host:HTMLUListElement,
  rows:readonly Sample[],
  open:(sample:Sample,trigger:HTMLButtonElement)=>void
){
  return mountView(host, rows.map((sample,index)=>
    <li key={index}>
      <button type="button" className="source-sample-link" aria-label={'查看样本岗位 '+sample.title}
        onClick={event=>open(sample,event.currentTarget)}>{sample.title}</button>
    </li>
  ));
}

export function mountSampleFacts(host:HTMLDListElement,sample:Sample){
  const facts:[string,string][]=[];
  if(sample.company)facts.push(['公司',sample.company]);
  if(sample.location)facts.push(['工作地点',sample.location]);
  return mountView(host,<FactPairs entries={facts}/>);
}
