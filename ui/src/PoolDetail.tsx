import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import {Fragment, type ReactNode} from 'react';

type Paragraph = {prefix: string; lead: string | null; text: string};
type Section = {title: string; blocks: Paragraph[]};
type Check = {status: string; reason?: string; checkedAt?: string; lastActiveAt?: string};
type Application = {applied?: boolean; canMark?: boolean; appliedAt?: string; undoRevision?: string | number};

function JobInformation({sections}: {sections: Section[]}) {
  return sections.map(({title, blocks}) =>
    <section className="job-information-block" key={title}>
      <h3>{title}</h3>
      <div className="job-information-text">
        {blocks.map(({prefix, lead, text}, index) =>
          <p className="job-information-item" key={index}>
            {lead ? <><strong className="job-information-lead">{prefix + lead + '：'}</strong>{text}</> : prefix + text}
          </p>)}
      </div>
    </section>);
}

type Verification = {
  check?: Check;
  pending: boolean;
  recheck?: () => void;
  dateLabel: (value: string) => string;
};

function verificationLine({check, pending, recheck, dateLabel}: Verification) {
  if (!check) return null;
  const reason = check.status !== 'active' ? check.reason : '';
  const lastActive = ['unknown', 'paused'].includes(check.status) ? check.lastActiveAt : undefined;
  const dates = [check.checkedAt, lastActive];
  const summary = reason || dates.some(Boolean);
  if (!summary && !recheck) return null;
  return <div className="pool-recruitment-line">
    {summary && <div className="pool-recruitment-summary">
      {reason && <p className="pool-recruitment-explanation">{reason}</p>}
      {dates.some(Boolean) && <dl className="pool-recruitment-dates">
        {dates.map((value, i) => value && <div key={i}>
          <dt>{i === 0 ? '最近核验' : '上次确认在招'}</dt>
          <dd><time dateTime={value}>{dateLabel(value)}</time></dd>
        </div>)}
      </dl>}
    </div>}
    {recheck && <button type="button" className="secondary pool-recheck" disabled={pending}
      aria-busy={pending} onClick={recheck}>
      {pending ? '核验中…' : check.checkedAt ? '重新核验' : '核验是否在招'}
    </button>}
  </div>;
}

interface FollowUp {
  id: string;
  application?: Application;
  status?: string;
  opened: boolean;
  saving: boolean;
  onUndo: (revision: NonNullable<Application['undoRevision']>) => void;
  onRecord: () => void;
  onDecline: () => void;
  dateLabel: Verification['dateLabel'];
}

function followUp({id, application, status, opened, saving, onUndo, onRecord, onDecline, dateLabel}: FollowUp) {
  if (!application) return null;
  if (application.applied) {
    const {appliedAt, undoRevision} = application;
    return <>
      <strong className="pool-applied-indicator" title={appliedAt ? dateLabel(appliedAt) : undefined}>已投</strong>
      <a className="workbench-text-link" href={'/my-jobs?opportunity=' + encodeURIComponent(id)}>查看我的岗位</a>
      {Boolean(undoRevision) && <button type="button" className="secondary" disabled={saving}
        onClick={() => undoRevision && onUndo(undoRevision)}>{saving ? '撤销中…' : '撤销已投'}</button>}
    </>;
  }
  if (!application.canMark || !opened || ['closed', 'expired', 'paused'].includes(status ?? '')) return null;
  return <>
    <strong>已经在原站投递了吗？</strong>
    <button type="button" className="secondary primary pool-mark-applied" disabled={saving}
      onClick={onRecord}>{saving ? '记录中…' : '标记已投'}</button>
    <button type="button" className="secondary" disabled={saving} onClick={onDecline}>还没投</button>
  </>;
}

// Replace just the affected region. A pending write used to release focus
// before the controller restored it to the next available action.
function region(host: HTMLElement, manageVisibility=true) {
  const root = createRoot(host);
  let revision = 0;
  return (content: ReactNode) => {
    if(manageVisibility)host.hidden = content === null;
    revision++;
    flushSync(() => root.render(<Fragment key={revision}>{content}</Fragment>));
  };
}

export function createPoolDetail(body: HTMLElement, verification: HTMLElement, actions: HTMLElement) {
  const showSections = region(body);
  const showVerification = region(verification);
  const showActions = region(actions);
  return {
    information(sections: Section[]) {
      showSections(sections.length ? <JobInformation sections={sections}/> : null);
      return sections.length > 0;
    },
    verification(props: Verification) { showVerification(verificationLine(props)); },
    application(props: FollowUp) { showActions(followUp(props)); },
  };
}

type JobProjection = typeof import('../../app/public/job-presentation.mjs');
type Facts = ReturnType<JobProjection['jobFactRows']>;
type Source = ReturnType<JobProjection['jobSourceSummary']>;

function FactsView({facts,deadline}:Facts) {
  return <>
    {facts.map(([label,value])=>
      <div key={label}><dt>{label}</dt><dd>{value||'未说明'}</dd></div>)}
    {deadline&&<div><dt>招聘截止</dt><dd><time dateTime={deadline.iso}>{deadline.label}</time></dd></div>}
  </>;
}

function SourceView({caption,original,firstSeen,links,pending}:Source) {
  return <>
    <span className="job-source-meta">
      <span>{caption}</span>
      {original&&<a className="pool-detail-source-link workbench-text-link" href={original.href}
        target="_blank" rel="noopener noreferrer">{original.label}</a>}
      {firstSeen&&<span>{firstSeen}</span>}
    </span>
    {links&&<details className="index-links">
      <summary className="">查看网址</summary>
      {links.map(([label,href],index)=>
        <div className="index-url" key={index}>{label+'　'}{href?<span className="">{href}</span>:'未提供可核对的网址'}</div>)}
    </details>}
    {pending&&<span className="job-source-note">显示已保存的岗位内容</span>}
  </>;
}

// A live drawer can refresh a source link several times. Retain the host,
// but renew the descendants and their controller-owned click listeners.
const readers=new WeakMap<HTMLElement,ReturnType<typeof region>>();
function paint(host:HTMLElement,content:ReactNode){
  let render=readers.get(host);
  if(!render){
    render=region(host,false);
    readers.set(host,render);
  }
  render(content);
}

export function renderJobInformation(host:HTMLElement,sections:Section[]){
  paint(host,sections.length?<JobInformation sections={sections}/>:null);
  host.hidden=!host.childElementCount;
  return host.childElementCount;
}

export function renderJobFacts(host:HTMLElement,projection:Facts){
  paint(host,<FactsView {...projection}/>);
}

export function renderJobSource(host:HTMLElement,projection:Source){
  paint(host,<SourceView {...projection}/>);
}
