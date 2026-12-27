import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';

interface Change {
  kind: string;
  source?: string;
  title?: string;
  url?: string;
}
type Totals = Partial<Record<'new'|'updated'|'duplicate'|'pending'|'failed', number>>;
const names: Record<string, string> = {
  added:'新增岗位', updated:'岗位更新', closed:'已停止招聘', expired:'已截止', reopened:'恢复招聘',
  unchanged:'无变化', duplicate:'重复发现', missing:'本轮未找到', pending:'待核实', failed:'检索失败'
};

function Summary({counts, unchanged}: {counts: Totals; unchanged: boolean}) {
  function metric(label: string, count: number | undefined, key: string) {
    return <div data-kind={key}><dt>{label}</dt><dd>{String(count ?? 0)}</dd></div>;
  }
  // The upstream totals may include failures without rows and combine two kinds.
  return <dl className="source-update-summary">
    {metric('新增岗位',counts.new,'added')}
    {metric('岗位更新',counts.updated,'updated')}
    {metric(unchanged ? '重复或无变化' : '重复发现',counts.duplicate,'duplicate')}
    {metric('待核实',counts.pending,'pending')}
    {counts.failed ? metric('检索失败',counts.failed,'failed') : null}
  </dl>;
}

function RecordRow({change}: {change: Change}) {
  const {kind, title, source, url} = change;
  return <li>
    <strong data-kind={kind}>{names[kind] ?? kind}</strong>
    <div>
      <span>{title || source || '—'}</span>
      {title && source && source !== title ? <span>{source}</span> : null}
    </div>
    {url ? <a href={url} target="_blank" rel="noopener noreferrer"
      aria-label={'查看原文：' + (title || source || url)}>原文</a> : null}
  </li>;
}

// The shared menu still observes and owns the native select in the dialog header.
export function mountSourceChanges(host: HTMLElement, select: HTMLSelectElement,
  counts: Totals, changes: Change[], shouldAnimate: () => boolean) {
  const frequencies = new Map<string, number>();
  for (const {kind} of changes) frequencies.set(kind, (frequencies.get(kind) ?? 0) + 1);
  select.replaceChildren(new Option('全部状态（' + changes.length + '）',''));
  for (const [kind,n] of frequencies) select.add(new Option((names[kind] ?? kind)+'（'+n+'）',kind));
  select.value = '';

  const root = createRoot(host);
  const summary = <Summary counts={counts} unchanged={frequencies.has('unchanged')}/>;
  let list: HTMLUListElement | null = null;
  let motion: Animation | undefined;
  const attach = (node: HTMLUListElement | null) => { list = node; };
  function render() {
    const kind = select.value;
    if (list) {
      if (kind && !list.style.blockSize) list.style.blockSize = list.offsetHeight + 'px';
      if (!kind) list.style.removeProperty('block-size');
    }
    flushSync(() => root.render(<>
      {summary}
      {changes.length
        ? <ul ref={attach} tabIndex={0} aria-label="本轮记录">
          {changes.map((change,i) => !kind || change.kind === kind
            ? <RecordRow key={i} change={change}/> : null)}
        </ul>
        : <p className="source-update-empty">{counts.failed ? '本轮没有可查看的岗位明细。' : '本轮没有岗位变化。'}</p>}
    </>));
    if (!list) return;
    list.scrollTop = 0;
    motion?.cancel();
    if (shouldAnimate()) {
      motion = list.animate([{opacity:.84,transform:'translateY(4px)'},{opacity:1,transform:'none'}],
        {duration:180,easing:'cubic-bezier(.2,.65,.3,1)'});
    }
  }
  select.onchange = changes.length ? render : null;
  render();
  return () => {
    select.onchange = null;
    motion?.cancel();
    root.unmount();
  };
}
