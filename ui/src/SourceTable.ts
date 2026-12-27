import {moveElement as insert} from './move-element';
import type {Activity, Source, sourceActionState, orderSourceLedger} from '../../app/public/source-priority.mjs';

export type SourceRow = HTMLTableRowElement & {source: Source};
type List = HTMLTableSectionElement | DocumentFragment;
type Position = {row: SourceRow; top: number; height: number; visible: boolean};
type Positions = Map<string, Position> & {scrollTop?: number};

interface Host {
  reducedSurfaceMotion(): boolean;
  sourceActionState: typeof sourceActionState;
  orderSourceLedger: typeof orderSourceLedger;
  activity(source: Source): Activity;
  pinned(source: Source): boolean;
  rank(source: Source): number;
  matches(row: SourceRow): boolean;
  query(): string;
}

function rowsOf(list: List) {
  return Array.from(list.children) as SourceRow[];
}

function revealForMeasurement(row: SourceRow) {
  // Avoid using the estimated offscreen height during the first layout read.
  row.style.contentVisibility = 'visible';
  requestAnimationFrame(() => { row.style.contentVisibility = ''; });
}

// The table also holds native controls. Preserve their focus, selection and
// measured offscreen heights rather than replacing all nodes on each refresh.
function publishSourceRows(list: HTMLTableSectionElement, fragment: DocumentFragment, visible: Positions) {
  if (!list.childElementCount) {
    list.append(fragment);
    return;
  }
  const current = new Map(rowsOf(list).map(row => [row.dataset.sourceId, row]));
  let next = list.firstElementChild;
  for (const fresh of rowsOf(fragment)) {
    const id = fresh.dataset.sourceId!;
    const old = current.get(id);
    current.delete(id);
    const reuse = old && old.dataset.automatic === fresh.dataset.automatic &&
      old.dataset.pending === fresh.dataset.pending && JSON.stringify(old.source) === JSON.stringify(fresh.source);
    const row = reuse ? old : fresh;
    if (old && !reuse) {
      if (next === old) next = fresh;
      if (visible.has(id)) revealForMeasurement(fresh);
      old.replaceWith(fresh);
    }
    if (row !== next) {
      if (row.isConnected) insert(list, row, next);
      else list.insertBefore(row, next);
    }
    next = row.nextElementSibling;
  }
  for (const row of current.values()) row.remove();
}

export function createSourceTable(host: Host) {
  const transitions = new WeakMap<SourceRow, Animation>();
  const order = new Map<string, number>();

  function visibleSourcePositions(list: List): Positions {
    const positions: Positions = new Map();
    // Chromium may anchor to the focused button even when motion is reduced.
    const scroller = document.getElementById('main-scroll');
    if (scroller) positions.scrollTop = scroller.scrollTop;
    if (!list.childElementCount || host.reducedSurfaceMotion()) return positions;
    const frame = list instanceof Element ? list.closest('#source-ledger-scroll')?.getBoundingClientRect() : undefined;
    const scroll = scroller?.getBoundingClientRect();
    const top = Math.max(0, frame?.top ?? 0, scroll?.top ?? 0);
    const bottom = Math.min(innerHeight, frame?.bottom ?? innerHeight, scroll?.bottom ?? innerHeight);
    for (const row of list.querySelectorAll<SourceRow>(':scope>tr[data-source-id]:not([hidden])')) {
      const rect = row.getBoundingClientRect();
      if (rect.height && rect.bottom > top - rect.height && rect.top < bottom + rect.height) {
        positions.set(row.dataset.sourceId!, {
          row, top: rect.top, height: rect.height, visible: rect.bottom > top && rect.top < bottom,
        });
      }
    }
    return positions;
  }

  function moveVisibleSources(list: HTMLTableSectionElement, before?: Positions | null) {
    const scroller = document.getElementById('main-scroll');
    if (scroller && before?.scrollTop != null && scroller.scrollTop !== before.scrollTop) {
      scroller.scrollTop = before.scrollTop;
    }
    if (!before?.size) return;
    for (const {row} of before.values()) transitions.get(row)?.cancel();
    const after = visibleSourcePositions(list);
    const options = {duration: 200, easing: 'cubic-bezier(.2,.7,.25,1)'};
    const positions = new Map(rowsOf(list).map(row => [row.dataset.sourceId, row]));
    const leaving = [];
    let shortShift = false;
    for (const [id, old] of before) {
      if (after.has(id) || !old.visible) continue;
      const row = positions.get(id);
      if (!row || row.hidden) {
        shortShift = true;
        continue;
      }
      leaving.push({row, offset: old.top - row.getBoundingClientRect().top});
    }
    // Distant rows fade over the old slot without traversing the whole viewport.
    for (const {row, offset} of leaving) {
      transitions.set(row, row.animate([
        {transform: 'translateY(' + offset + 'px)', opacity: 1, pointerEvents: 'none'},
        {transform: 'translateY(' + (offset - Math.sign(offset) * 8) + 'px)', opacity: 0, pointerEvents: 'none'},
      ], options));
    }
    for (const [id, {row, top, height}] of after) {
      const old = before.get(id);
      const delta = old ? old.top - top : 8;
      if (Math.abs(delta) < 1) continue;
      const adjacent = old && !shortShift && Math.abs(delta) <= Math.max(height, old.height) + 4;
      const distance = adjacent ? delta : Math.sign(delta) * Math.min(8, Math.abs(delta));
      transitions.set(row, row.animate([
        {transform: 'translateY(' + distance + 'px)', opacity: adjacent ? 1 : .48},
        {transform: 'none', opacity: 1},
      ], options));
    }
  }

  function orderSourceRows(previous: Positions | null | undefined, list: List, onlyId?: string) {
    const rows = rowsOf(list).filter(row => row.dataset.sourceId);
    const byId = new Map(rows.map(row => [row.source.id, row]));
    const stateFor = (source: Source) => ({
      ...host.activity(source), pending: byId.get(source.id)?.dataset.pending === 'true',
    });
    for (const row of rows) {
      const {source} = row;
      if (onlyId && source.id !== onlyId) continue;
      if (!order.has(source.id)) order.set(source.id, order.size);
      const state = host.sourceActionState(source, stateFor(source));
      row.dataset.needsAction = String(state.needsAction);
      row.dataset.priorityGroup = state.group;
      const badge = row.querySelector<HTMLElement>('.source-state-label')!;
      if (state.label) {
        badge.textContent = state.label;
        badge.dataset.state = state.tone ?? badge.dataset.state;
      }
      const enabled = row.querySelector<HTMLElement>('.source-enabled-label');
      if (enabled) enabled.hidden = (!source.searchOnly && source.enabled) ||
        badge.textContent === enabled.textContent || !!source.removed;
    }
    const focus = document.activeElement;
    const focusedRow = focus?.closest('#discovery-list>tr[data-source-id]');
    const sorted = host.orderSourceLedger(rows.map(row => row.source), {
      order, stateFor, pinned: host.pinned, rank: host.rank,
    });
    const query = host.query();
    // Detached batches are filtered once after insertion.
    const changes = list.isConnected && !previous && (sorted.some((source, i) => source !== rows[i].source) ||
      rows.some(row => row.hidden === (host.matches(row) && row.dataset.search!.includes(query))));
    const positions = previous ?? (changes ? visibleSourcePositions(list) : null);
    if (onlyId && byId.has(onlyId)) {
      const index = sorted.findIndex(item => item.id === onlyId);
      const row = byId.get(onlyId)!;
      const next = byId.get(sorted[index + 1]?.id) ?? null;
      if (row.nextElementSibling !== next) insert(list, row, next);
    } else {
      let position = list.firstElementChild;
      for (const source of sorted) {
        const row = byId.get(source.id)!;
        if (row !== position) insert(list, row, position);
        position = row.nextElementSibling;
      }
    }
    if (focusedRow && (focus instanceof HTMLElement || focus instanceof SVGElement) && focus.isConnected && document.activeElement !== focus) {
      focus.focus({preventScroll: true});
    }
    return positions;
  }

  return {publishSourceRows, visibleSourcePositions, moveVisibleSources, orderSourceRows, revealForMeasurement};
}
