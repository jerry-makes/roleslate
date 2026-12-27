import {mountView} from './mount-rows';

export interface Report {
  at?: string | number;
  company?: string;
  team?: string;
  id: string;
  title: string;
  scope: string;
}

interface Actions<T extends Report> {
  affiliation: (report: T) => string;
  timeOf: (report: T) => string;
  open: (report: T, trigger: HTMLButtonElement) => void;
}

function ReportEntry<T extends Report>({report, actions}: {report: T; actions: Actions<T>}) {
  const secondary = actions.affiliation(report);
  const time = actions.timeOf(report);
  return <article className="resume-history-item">
    <button className="secondary" type="button" data-history-id={report.id}
      onClick={event => actions.open(report, event.currentTarget)}>
      <span className="resume-library-info">
        <strong>{report.title}</strong>
        {secondary && <small>{secondary}</small>}
        {time && <small>{time}</small>}
      </span>
      <span className="analysis-history-action">查看</span>
    </button>
  </article>;
}

// Keep the order within each group. The controller restores focus using
// the visible row index after a report is removed in another window.
export function mountReportRows<T extends Report>(list: HTMLElement, items: T[], actions: Actions<T>) {
  const linked: T[] = [];
  const standalone: T[] = [];
  for (const item of items) {
    (item.scope.startsWith('s:') ? standalone : linked).push(item);
  }
  const entry = (report: T) => <ReportEntry key={report.id} report={report} actions={actions} />;
  return mountView(list, <>
    {linked.map(entry)}
    {standalone.length > 0 && <h3 className="analysis-history-group">未绑定岗位的单次分析</h3>}
    {standalone.map(entry)}
  </>);
}
