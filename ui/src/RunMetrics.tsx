import type {Run} from './workbench-contract';
import type {ApplicationLink, MailLink, ScheduleLink} from './local-results';

export interface Job {
  id: string;
  title: string;
  company?: string;
  location?: string;
  href?: string;
}

export interface Observation {
  text?: string;
  quote?: string;
  jobId?: string;
}

export interface Insight {
  observations?: (Observation | string | null)[] | string;
  summary?: string;
  skipped?: string;
  text?: string;
}

type Historical<T> = Omit<T, 'href'> & {href?:string};
export interface Result {
  counts?: Record<string, number>;
  status?: string;
  added?: number;
  updated?: number;
  recruitment?: number;
  active?: number;
  checked?: number;
  processed?: number;
  duplicates?: number;
  searchLimit?: number;
  recentDays?: number;
  query?: string;
  city?: string;
  incomplete?: boolean;
  rateLimitedBoard?: string;
  sourceCount?: number;
  unexecutedSources?: string[];
  failedSources?: string[];
  jobs?: Job[];
  conditions?: Record<string, unknown>;
  displayLimit?: number;
  mail?: Historical<MailLink>[];
  dueSoon?: Historical<ScheduleLink>[];
  staleApplications?: Historical<ApplicationLink>[];
  ai?: Insight | string;
}

export interface HistoryItem extends Run {
  type: string;
  result?: Result;
  error?: string;
}

export interface Display {
  summary: (run: HistoryItem) => string;
  count: (value: number, unit: string) => string;
  date: (value: string) => string;
  mailLabels: Record<string, string>;
}

function Metric({primary, secondary}: {primary: string; secondary?: string}) {
  if (!primary && !secondary) return null;
  return <>
    <p className="automation-run-lead">{primary || secondary}</p>
    {primary && secondary ? <p className="automation-run-note">{secondary}</p> : null}
  </>;
}

function has(value?: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

const labels: Record<string, string> = {
  newJobs:'新增岗位', newMail:'新增招聘通知', mail:'待处理招聘邮件', dueSoon:'近期或逾期日程',
  overdue:'其中已逾期', staleApplications:'长期未跟进的申请'
};

function Counts({run, value}: {run: HistoryItem; value: Result}) {
  const counts = value.counts ?? {};
  const hasJobs = run.type === 'summarize_jobs' && value.jobs?.length;
  const rows = Object.entries(counts).filter(([key, n]) =>
    Object.hasOwn(labels, key) && has(n) && !(hasJobs && key === 'newJobs'));
  if (!rows.length) return null;
  const empty = run.status === 'completed' && !run.error && Object.values(counts).every(n => n === 0)
    && ![value.jobs, value.dueSoon, value.mail, value.staleApplications].some(items => items?.length);
  if (empty) {
    const nothingDue = counts.mail === 0 && counts.dueSoon === 0 && counts.staleApplications === 0;
    const zero: Record<string, string | false> = {
      summarize_jobs: counts.newJobs === 0 && '新增岗位 0 个',
      check_mail: counts.mail === 0 && '没有待处理的招聘邮件',
      check_calendar: counts.dueSoon === 0 && '没有临近或逾期的日程',
      check_applications: counts.staleApplications === 0 && '没有长期未跟进的申请',
      check_followups: nothingDue && '没有待处理的求职事项',
      daily_overview: counts.newJobs === 0 && counts.newMail === 0 && nothingDue && '没有新增岗位、招聘通知或待处理事项'
    };
    const message = Object.hasOwn(zero, run.type) && zero[run.type];
    if (message) return <Metric primary={message}/>;
  }
  return <ul className="automation-run-counts">
    {rows.map(([key, value]) => <li key={key}>{labels[key] + ' '}<strong>{String(value)}</strong></li>)}
  </ul>;
}

type Stat = [string, number | undefined, string];
export function RunMetrics({run, display}: {run: HistoryItem; display: Display}) {
  const v = run.result;
  if (!v) return null;
  const stats = (...items: Stat[]) => items.flatMap(([label, n, unit]) =>
    has(n) ? [label + ' ' + display.count(n, unit)] : []).join(' · ');
  if (run.type === 'update_jobs') {
    if (v.status === 'disabled') return <Metric primary={display.summary(run)}/>;
    return <Metric primary={stats(['新增',v.added,'个岗位'],['更新',v.updated,'个岗位'])}
      secondary={stats(['处理',v.sourceCount,'个来源'],['未执行',v.unexecutedSources?.length || undefined,'个来源'])}/>;
  }
  if (run.type === 'search_public_jobs') {
    const matches = stats(['新增',v.added,'个'],['更新',v.updated,'个'],['重复',v.duplicates,'个'],['已核验',v.checked,'个链接']);
    const terms = [v.query, v.city, v.recentDays === 1 ? '近 24 小时发布' : v.recentDays ? '近 ' + v.recentDays + ' 天发布' : ''].filter(Boolean);
    return <>
      {Array.isArray(v.jobs) ? <section className="automation-search-summary">
        <div>匹配岗位<strong>{String(v.jobs.length)}</strong>{has(v.searchLimit) && <span>{'/ ' + v.searchLimit}</span>}</div>
        {matches && <p>{matches}</p>}
        {terms.length > 0 && <p className="automation-run-note">{'筛选条件　' + terms.join(' · ')}</p>}
        {v.incomplete && !v.rateLimitedBoard && !v.failedSources?.length && <p className="automation-run-warning">部分来源未能读取。</p>}
        {!v.jobs.length && !v.incomplete && <p>未找到符合条件的岗位。</p>}
      </section> : <>
        <Metric primary={stats(['新增',v.added,'条岗位'],['确认在招',v.active,'条'])}
          secondary={stats(['已核验',v.checked,'个链接'],['重复',v.duplicates,'条'])}/>
        {(has(v.searchLimit) || !!v.recentDays) && <p>{[
          v.recentDays ? '最近 ' + v.recentDays + ' 天发布' : '不限发布时间',
          has(v.searchLimit) ? '入库上限 ' + display.count(v.searchLimit,'条') : ''
        ].filter(Boolean).join(' · ')}</p>}
      </>}
      {v.rateLimitedBoard && <p>{'SmartRecruiters / ' + v.rateLimitedBoard + ' 限制了读取频率，仍可使用本轮已核验的结果。可稍后重试。'}</p>}
    </>;
  }
  if (run.type === 'sync_mail' || (v.processed !== undefined && !v.counts)) {
    return <Metric primary={stats(['新增',v.added,'封邮件'],['招聘通知',v.recruitment,'封'])}
      secondary={stats(['已检查',v.processed,'封'],['跳过重复邮件',v.duplicates,'封'])}/>;
  }
  return <Counts run={run} value={v}/>;
}
