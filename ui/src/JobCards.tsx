import {titleMatches} from './TitleFlow';
import type {Action, ManagedJob} from './managed-route';
import {mountRows} from './mount-rows';

type Highlight = typeof import('../../app/public/search-highlight.mjs').searchTextParts;
type Overflow = typeof import('../../app/public/text-overflow-title.mjs').overflowTitle;
interface RowActions {
  search:string;
  split:Highlight;
  overflowTitle:Overflow;
  open(job:ManagedJob):void;
  badge(job:ManagedJob):{label:string; status:string; outcome:string; pending:boolean};
  progress(job:ManagedJob):Partial<Action>|undefined;
  actionTime(value:string):string;
}
interface Stage {
  value:string;
  label:string;
  count:number;
}

export function mountJobStages(host:HTMLElement, options:Stage[], current:string,
                               choose:(value:string,control:HTMLButtonElement)=>void) {
  return mountRows(host,options,({value,label,count})=>
    <button type="button" key={value} className="secondary" data-job-status={value}
      aria-pressed={current===value} onClick={event=>choose(value,event.currentTarget)}>
      {label+' '+count}
    </button>);
}

export function mountJobCards(host:HTMLElement,jobs:ManagedJob[],actions:RowActions) {
  const {search,split,overflowTitle,open,badge,progress,actionTime}=actions;
  function highlighted(text:string,query:string) {
    return split(text,query).map(({text,match},i)=>
      match?<mark className="workbench-search-match" key={i}>{text}</mark>:text);
  }

  return mountRows(host,jobs,job=>{
    const title=job.title||'未命名岗位';
    const status=badge(job);
    const action=progress(job);
    const next=action?.ended?'最后进展 · '+action.title:
      action&&!action.unplanned?action.title:job.application?.next_action||'尚未设置下一步';
    return <article key={job.key} className="career-job time-all-row"
      data-job-key={job.key} tabIndex={-1} role="button" aria-label={'打开'+title}
      ref={node=>{if(node)overflowTitle(node,node.querySelector('h3')!);}}
      onClick={event=>{
        if(!(event.target as Element).closest('a,button,input,select,textarea'))open(job);
      }}
      onKeyDown={event=>{
        if(event.target===event.currentTarget&&['Enter',' '].includes(event.key)){
          event.preventDefault();
          open(job);
        }
      }}>
      <span className="time-company-mark">{(job.company||job.title||'岗').slice(0,1)}</span>
      <div className="time-job-copy">
        <h3>{titleMatches(split(title,job.title?search:''))}</h3>
        <p className="time-job-meta">{highlighted([job.company,job.location].filter(Boolean).join(' · '),search)}</p>
        <span className="time-status" data-status={status.status}
          data-outcome={status.outcome} data-pending={String(status.pending)}>{status.label}</span>
        <div className="mj-card-next">
          <p>{next}</p>
          {action?.dueAt?<small>{actionTime(action.dueAt)}</small>:null}
        </div>
      </div>
    </article>;
  });
}
