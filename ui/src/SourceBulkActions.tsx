import {useLayoutEffect, useRef} from 'react';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import type {SourceRow} from './SourceTable';

const actions = [['enable', '批量启用'], ['disable', '批量停用'], ['remove', '批量删除']] as const;
type Command = typeof actions[number][0];
interface Host {
  apply(operation: Command, rows: SourceRow[]): void;
  isBusy(): boolean;
  onChange?(): void;
}

function eligible(row: SourceRow, op: Command) {
  if (row.source.removed) return false;
  return op === 'remove' || (row.source.enabled !== (op === 'enable') &&
    !row.querySelector('[data-source-manage=toggle]')?.matches('[data-base-disabled=true]'));
}

interface Controls {
  state?: {total: number; count: number; busy: boolean; commands: Set<Command>};
  selectAll(value: boolean): void;
  apply(op: Command): void;
}

function SourceBulkActions({state, selectAll, apply}: Controls) {
  const all = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    const input = all.current!;
    if (state) {
      input.checked = state.total > 0 && state.total === state.count;
      input.indeterminate = state.count > 0 && !input.checked;
    }
    // The row checkboxes and this checkbox commit on native change, even
    // when an in-place list refresh takes place during the same event.
    input.onchange = () => selectAll(input.checked);
    return () => { input.onchange = null; };
  }, [state, selectAll]);
  return <>
    <label className="source-bulk-scope">
      <input type="checkbox" aria-label="全选当前列表" ref={all} disabled={state?.busy}/>
      <span>全选当前列表</span>
    </label>
    <span className="source-bulk-count" aria-live="polite">{state && '已选 ' + state.count + ' 项'}</span>
    <div className="source-bulk-actions">
      {actions.map(([op, label]) => <button key={op} type="button"
        className={op === 'remove' ? 'secondary danger small' : 'secondary small'}
        disabled={state && (state.busy || !state.commands.has(op))}
        onClick={() => apply(op)}>{label}</button>)}
    </div>
  </>;
}

// SourceTable owns row reuse, ordering and focus. Keep its existing buttons
// and checkbox nodes alive while React renders only the bulk action surface.
export function installBulkSources(root: HTMLElement, {apply, isBusy, onChange = () => {}}: Host) {
  const selected = new Set<string>();
  const table = root.querySelector<HTMLTableElement>('#source-ledger-table')!;
  const toolbar = document.createElement('div');
  toolbar.className = 'source-bulk-toolbar';
  toolbar.setAttribute('role', 'group');
  toolbar.setAttribute('aria-label', '批量管理来源');
  table.closest('.source-ledger-surface')!.before(toolbar);
  const renderer = createRoot(toolbar);

  const available = () => [...table.querySelectorAll<SourceRow>('tbody>tr[data-source-id]:not([hidden])')]
    .filter(row => !row.source.removed);

  function submit(op: Command) {
    const rows = available().filter(row => selected.has(row.source.id) && eligible(row, op));
    if (rows.length && !isBusy()) void apply(op, rows);
  }

  function selectAll(value: boolean) {
    selected.clear();
    if (value) for (const row of available()) selected.add(row.source.id);
    sync();
    onChange();
  }

  function render(state?: Controls['state']) {
    flushSync(() => renderer.render(<SourceBulkActions state={state} selectAll={selectAll} apply={submit}/>));
  }

  function sync() {
    const visible = available();
    const ids = new Set(visible.map(row => row.source.id));
    const busy = isBusy();
    for (const id of selected) if (!ids.has(id)) selected.delete(id);
    toolbar.hidden = !visible.length;
    for (const row of visible) {
      const check = row.querySelector<HTMLInputElement>('.source-row-check');
      if (check) {
        check.checked = selected.has(row.source.id);
        check.disabled = busy;
      }
    }
    const commands = new Set<Command>();
    if (!busy) for (const [op] of actions) {
      if (visible.some(row => selected.has(row.source.id) && eligible(row, op))) commands.add(op);
    }
    render({count: selected.size, total: visible.length, busy, commands});
  }

  function decorate(row: SourceRow) {
    const check = document.createElement('input');
    check.className = 'source-row-check';
    row.querySelector('.source-identity')!.append(check);
    check.type = 'checkbox';
    check.hidden = !!row.source.removed;
    check.setAttribute('aria-label', '选择 ' + row.source.name);
    check.onchange = () => {
      if (check.checked) selected.add(row.source.id);
      else selected.delete(row.source.id);
      sync();
      onChange();
    };
    const host = row.querySelector('.source-actions')!;
    const controls = [...host.children];
    const access = document.createElement('div');
    access.className = 'source-row-access';
    const manage = document.createElement('div');
    manage.className = 'source-row-maintenance';
    host.append(access, manage);
    for (const el of controls) {
      if (el.matches('[data-source-details],.source-jobs-link')) access.append(el);
      else manage.append(el);
    }
    const jobs = access.querySelector('.source-jobs-link');
    if (jobs) access.prepend(jobs);
  }

  render();
  return {selected, sync, decorate};
}
