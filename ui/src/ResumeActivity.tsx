import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';

interface Versions {
  kind: 'history';
  rows: readonly {id: string; name: string; date: string}[];
  open: (id: string, trigger: HTMLButtonElement) => void;
}

interface Change {
  kind: string;
  title: string;
  sourceTitle?: string;
  before: string;
  after: string;
}

interface Optimization {
  title: string;
  source: number | null;
  target: number | null;
  verified: boolean;
  changes: readonly Change[];
}

type Activity = Versions | {kind: 'records'; rows: readonly Optimization[]};

function VersionsList({rows, open}: Versions) {
  if (!rows.length) return <p className="rm-empty-message">还没有保存版本。</p>;
  return rows.map((row, index) => (
    <article key={index}>
      <div><strong>{row.name}</strong><small>{row.date}</small></div>
      <button className="secondary" type="button" onClick={event => open(row.id, event.currentTarget)}>查看版本</button>
    </article>
  ));
}

function Comparison({change}: {change: Change}) {
  const {kind, title, before, after} = change;
  const [heading, label] = kind === 'replacement' ? [title + '（已替换）', '来自我的经历 · ' + change.sourceTitle]
    : kind === 'correction' ? [title + '（事实更正）', '我的经历 · 已确认事实']
    : kind === 'manual' ? [title + '：手动调整', '手动调整后的内容']
    : [title + '：已采用', 'AI 优化后的内容'];
  return (
    <section className="rm-suggestion" data-change={kind}>
      <h3>{heading}</h3>
      <div className="rm-comparison">
        <div><strong>原文</strong><p>{before || '（已移除）'}</p></div>
        <div><strong>{label}</strong><p>{after || '（已移除）'}</p></div>
      </div>
    </section>
  );
}

function OptimizationList({rows}: {rows: readonly Optimization[]}) {
  if (!rows.length) return <div className="rm-empty-message"><h3>还没有已保存的优化记录</h3></div>;
  return rows.map(({title, source, target, changes, verified}, index) => {
    const version = [source && '来源版本：' + source, target && '保存版本：' + target].filter(Boolean).join(' · ');
    return (
      <article key={index} className="rm-applied-optimization">
        <h3>{title}</h3>
        {version && <p className="rm-optimization-versions">{version}</p>}
        {changes.length ? changes.map((change, i) => <Comparison key={i} change={change}/>)
          : <p className="rm-muted">{verified ? '本次保存没有修改简历正文。' : '未保留可核对的保存前后版本。'}</p>}
      </article>
    );
  });
}

// Only the selected list is mounted. Its host moves into the existing detail
// pane on tab changes, keeping the document preview and its scroll position.
export function mountResumeActivity(host: HTMLElement, activity: Activity) {
  const root = createRoot(host);
  host.classList.toggle('is-empty', !activity.rows.length);
  flushSync(() => root.render(activity.kind === 'history'
    ? <VersionsList {...activity}/> : <OptimizationList rows={activity.rows}/>));
  return () => root.unmount();
}
