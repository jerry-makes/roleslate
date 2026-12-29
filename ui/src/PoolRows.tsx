import {titleText} from './TitleFlow';
import type {KeyboardEvent, MouseEvent} from 'react';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import type {poolCardFacts} from '../../app/public/pool-summary.mjs';

interface Job {
  id: string;
  title: string;
  company: string;
  mark: string;
  salary: string;
  education: string;
  facts: ReturnType<typeof poolCardFacts>;
  deadlineTitle: string;
  source: string;
  indexSource: string | null;
  indexNote?: string;
  ai: boolean;
  preview: boolean;
  historical: boolean;
  checked: boolean;
  hasBadges: boolean;
  compare: (input: HTMLInputElement) => void;
  open: (trigger: HTMLElement) => void;
  decorate: (row: HTMLElement, table: boolean) => void;
}

function interaction(job: Job, table: boolean) {
  return {
    'data-search-preview': job.preview ? job.id : undefined,
    'data-opportunity-id': job.preview ? undefined : job.id,
    tabIndex: 0,
    ref(node: HTMLElement | null) { if (node) job.decorate(node, table); },
    onClick(event: MouseEvent<HTMLElement>) {
      if (!(event.target as Element).closest('button,a,input,label,select,summary,details')) {
        job.open(event.currentTarget);
      }
    },
    onKeyDown(event: KeyboardEvent<HTMLElement>) {
      if (event.target !== event.currentTarget) return;
      if (event.key === 'Enter' || (!table && event.key === ' ')) {
        event.preventDefault();
        job.open(event.currentTarget);
      }
    }
  };
}

function Comparison({job}: {job: Job}) {
  return <label><input type="checkbox" disabled={job.historical} aria-label={'选择' + job.title}
    ref={input => {
      if (input) {
        input.checked = job.checked;
        input.onchange = () => job.compare(input);
      }
    }} />选择比较 </label>;
}

function Deadline({job}: {job: Job}) {
  const {deadline, deadlineISO} = job.facts;
  if (!deadline || !deadlineISO) {
    return <span className="pool-card-deadline pool-unknown-deadline">截止未说明</span>;
  }
  const year = new Date(deadlineISO).getFullYear();
  const prefix = year !== new Date().getFullYear() ? year + '-' : '';
  return <time className="pool-card-deadline" dateTime={deadlineISO} title={job.deadlineTitle}>
    {prefix + deadline + ' 截止'}
  </time>;
}

function JobCard({job}: {job: Job}) {
  const origin = <div className="pool-card-origin">
    <span>{job.source}</span>
    {job.indexNote && <span>{job.indexNote}</span>}
  </div>;
  return <article {...interaction(job, false)} className="workspace-section pool-job-card pool-vacancy-card"
    aria-roledescription="可打开详情的岗位卡片" aria-keyshortcuts="Enter Space" aria-label={job.company + ' · ' + job.title}>
    {!job.preview && <Comparison job={job} />}
    <div className="pool-card-inner">
      <div className="pool-card-company">
        <span className="v3-company-mark">{job.mark}</span>
        <div className="pool-card-company-copy">
          <p title={job.company}>{job.company}</p>
          {job.hasBadges ? <div className="pool-card-source-row">{origin}</div> : origin}
        </div>
      </div>
      <div className="pool-card-title-box">
        <h3 className="pool-card-title">{titleText(job.title)}</h3>
        <div className="pool-card-meta">
          {(['location','nature','experience'] as const).map(kind =>
            <span key={kind} data-fact={kind} title={job.facts[kind]}>{job.facts[kind]}</span>)}
        </div>
      </div>
      <div className="pool-card-terms">
        <strong className="pool-salary">{job.salary}</strong>
        <Deadline job={job} />
      </div>
    </div>
    {(job.preview || !job.historical) && <div className="pool-card-actions" />}
  </article>;
}

function CellText({value}: {value: string}) {
  return <span className="pool-table-cell-text" title={value}>{value}</span>;
}

function TableRow({job}: {job: Job}) {
  const open = (event: MouseEvent<HTMLButtonElement>) => job.open(event.currentTarget);
  return <tr {...interaction(job, true)} className="pool-table-row">
    {job.preview ? <td /> : <td className="pool-table-choice"><Comparison job={job} /></td>}
    <td className="pool-table-identity">
      <button type="button" className="pool-table-title pool-job-title pool-detail-open"
        aria-label={'查看详情：' + job.title} onClick={open}>{job.title}</button>
      <span className="pool-table-company" title={job.company}>{job.company}</span>
      {job.indexSource && <span className="pool-source-tag">{job.indexSource}</span>}
      {job.ai && <span className="pool-source-tag">AI 检索</span>}
    </td>
    <td className="pool-table-location"><CellText value={job.facts.location} /></td>
    <td className="pool-table-conditions">
      <CellText value={job.education} />
      <CellText value={job.facts.experience} />
    </td>
    <td className="pool-table-pay"><strong className="pool-salary" title={job.salary}>{job.salary}</strong></td>
    <td className="pool-table-actions">
      <button type="button" className="pool-table-open" aria-label={'查看岗位详情：' + job.title} onClick={open}>查看详情</button>
    </td>
  </tr>;
}

// Keep the exact local elements mounted while search-only results arrive or
// disappear. Rebuilding the list loses focus and the native action buttons.
export function mountJobRows(host: HTMLElement, rows: Job[], table: boolean) {
  const root = createRoot(host);
  const Row = table ? TableRow : JobCard;
  const local = rows.filter(job => !job.preview).map((job, i) => <Row key={i} job={job} />);
  const previews = rows.filter(job => job.preview).map((job, i) => <Row key={i} job={job} />);
  function paint() {
    flushSync(() => root.render([local, [...previews]]));
  }
  paint();
  return {
    append(next: Job[]) {
      for (const job of next) previews.push(<Row key={previews.length} job={job} />);
      paint();
    },
    clearPreviews() {
      if (!previews.length) return;
      previews.length = 0;
      paint();
    },
    dispose() { root.unmount(); }
  };
}
