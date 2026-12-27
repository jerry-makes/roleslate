import {mountView} from './mount-rows';

interface Opportunity {
  id: string;
  title: string;
  company: string;
  employmentType?: string;
  location?: string;
  status: string;
  discoveredAt: string;
}

type Description = string | null | undefined;
interface Comparison {
  jobs: {opportunity: Opportunity; tags: string[]}[];
  salaryLabel(job: Opportunity): Description;
  published(job: Opportunity): Description;
  discovered(at: string): Description;
  source(job: Opportunity): Description;
  statuses: Record<string, string>;
  content(job: Opportunity): Description;
  show(trigger: HTMLButtonElement, job: Opportunity): void;
}

function JobComparison({view}: {view: Comparison}) {
  const fields: [string, (job: Opportunity, tags: string[]) => Description][] = [
    ['岗位名称', job => job.title],
    ['公司', job => job.company],
    ['地点', job => job.location],
    ['工作类型', job => job.employmentType],
    ['薪资', view.salaryLabel],
    ['发布时间', job => view.published(job) ?? '未说明'],
    ['发现时间', job => Number.isFinite(Date.parse(job.discoveredAt)) ? view.discovered(job.discoveredAt) : null],
    ['来源', view.source],
    ['状态', job => view.statuses[job.status]],
    ['我的标签', (_, tags) => tags.join('、')],
    ['岗位内容', job => view.content(job)],
  ];
  return <>
    <thead><tr><th>字段</th>
      {view.jobs.map(({opportunity: job}) => <th key={job.id} scope="col">{job.title}</th>)}
    </tr></thead>
    <tbody>
      {fields.map(([label, value]) => <tr key={label}>
        <th scope="row">{label}</th>
        {view.jobs.map(({opportunity: job, tags}) =>
          <td key={job.id}><div className="pool-comparison-text">{value(job, tags) || '未提供'}</div></td>)}
      </tr>)}
      <tr className="pool-comparison-actions">
        <th>查看岗位</th>
        {view.jobs.map(({opportunity: job}) =>
          <td key={job.id}><button type="button" className="secondary"
            onClick={event => view.show(event.currentTarget, job)}>查看完整岗位</button></td>)}
      </tr>
    </tbody>
  </>;
}

export function mountJobComparison(table: HTMLTableElement, view: Comparison) {
  table.style.minWidth = (90 + view.jobs.length * 220) + 'px';
  return mountView(table, <JobComparison view={view}/>);
}
