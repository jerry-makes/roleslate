import type {Progress, poolElapsedText} from '../../app/pool-progress.mjs';

const key = 'career-pool-update-clock';
const version = 2;
const scopes = ['full','failed'] as const;
type Scope = typeof scopes[number];
type Receipt = Progress & {runId?:string, startedAt?:string, finishedAt?:string};
interface Saved {
  elapsed: number | null;
  run: string | null;
  finishedAt: number | null;
  activeRun: string | null;
  segments: number;
}

function duration(input: unknown) {
  return typeof input === 'number' && Number.isSafeInteger(input) && input >= 0 ? input : null;
}
function restore(input?: Partial<Record<keyof Saved,unknown>>): Saved {
  return {
    elapsed: duration(input?.elapsed),
    run: typeof input?.run === 'string' ? input.run : null,
    finishedAt: typeof input?.finishedAt === 'number' && Number.isFinite(input.finishedAt) ? input.finishedAt : null,
    activeRun: typeof input?.activeRun === 'string' ? input.activeRun : null,
    segments: duration(input?.segments) ?? 0
  };
}
export function poolTimestamp(value?:string) {
  if (value === undefined) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : null;
}

function makeClock(group: HTMLElement, scope: Scope) {
  const label = scope === 'failed' ? '重试用时' : '获取用时';
  const node = document.createElement('span');
  node.className = 'task-card-clock';
  node.hidden = true;
  node.dataset.clock = scope;
  node.setAttribute('role','timer');
  node.setAttribute('aria-label',label);
  const labelNode = document.createElement('span');
  labelNode.textContent = label;
  const value = document.createElement('time');
  value.textContent = '00:00:00';
  value.dateTime = 'PT0S';
  node.append(labelNode,value);
  group.append(node);
  return {label,node,labelNode,value,start:null as number|null,saved:restore()};
}

// Only completed segments survive navigation. The live segment reattaches by run ID.
export function createPoolClocks(group: HTMLElement, format: typeof poolElapsedText,
  read: () => {current?: Receipt|null, visible:boolean}) {
  const clocks = {full:makeClock(group,'full'),failed:makeClock(group,'failed')};
  const all = Object.values(clocks);
  const clockFor = (scope?:string) => clocks[scope === 'failed' ? 'failed' : 'full'];
  let runtimeId: string | undefined;
  let timer: number | undefined;
  function remember() {
    try {
      sessionStorage.setItem(key,JSON.stringify({runtimeId,version,full:clocks.full.saved,failed:clocks.failed.saved}));
    } catch { /* A restricted webview can still time the current visit. */ }
  }
  function setRuntime(id?: string) {
    if (runtimeId === id) return;
    runtimeId = id;
    let saved: Partial<Record<Scope,Partial<Saved>>> & {version?:number,runtimeId?:string} | undefined;
    try { saved = JSON.parse(sessionStorage.getItem(key) ?? 'null'); } catch { /* Reset incomplete data. */ }
    for (const scope of scopes) {
      clocks[scope].saved = restore(id && saved?.version === version && saved.runtimeId === id ? saved[scope] : undefined);
      clocks[scope].start = null;
    }
    remember();
  }
  function resetClocks() {
    for (const clock of all) {
      const {saved} = clock;
      if (saved.elapsed !== null || clock.start !== null) saved.elapsed = 0;
      clock.start = null;
      saved.activeRun = null;
      saved.segments = 0;
    }
    remember();
  }
  function paintClocks() {
    window.clearTimeout(timer);
    const {current,visible} = read();
    const selected = clockFor(current?.scope);
    let remaining = Infinity;
    for (const clock of all) {
      const {node,value,start,saved} = clock;
      node.hidden = clock !== selected || current?.status !== 'idle' && start === null && saved.elapsed === null;
      if (node.hidden) continue;
      const label = (saved.segments + Number(start !== null) > 1 ? '累计' : '') + clock.label;
      if (clock.labelNode.textContent !== label) {
        clock.labelNode.textContent = label;
        node.setAttribute('aria-label',label);
      }
      const elapsed = (saved.elapsed ?? 0) + (start === null ? 0 : Math.max(0,Date.now() - start));
      const text = format(elapsed);
      if (value.textContent !== text) {
        value.textContent = text;
        value.dateTime = 'PT' + Math.floor(elapsed/1000) + 'S';
      }
      if (start !== null) remaining = Math.min(remaining,Math.max(16,1000 - elapsed%1000));
    }
    if (Number.isFinite(remaining) && visible) timer = window.setTimeout(paintClocks,remaining);
  }
  function beginClock(startedAt:string|undefined, scope:string|undefined, reattach:boolean) {
    const clock = clockFor(scope);
    if (!reattach && clock.saved.activeRun) {
      clock.saved.activeRun = null;
      remember();
    }
    clock.start = poolTimestamp(startedAt) ?? Date.now();
  }
  function receiveClock(value:Receipt, previous:Receipt|null, active:boolean, wasActive:boolean, historical:boolean) {
    const clock = clockFor(value.scope);
    const {saved} = clock;
    const started = poolTimestamp(value.startedAt), finished = poolTimestamp(value.finishedAt);
    const sameScope = clockFor(previous?.scope) === clock;
    const run = value.runId ?? (started !== null && finished !== null ? started + ':' + finished : null);
    if (active) {
      if (!wasActive || clock.start === null || started !== null) clock.start = started ?? Date.now();
      if (value.runId && saved.activeRun !== value.runId) {
        saved.activeRun = value.runId;
        remember();
      }
      return;
    }
    // History cannot donate time to a different run or runtime.
    const live = !historical && wasActive && sameScope;
    const belongs = Boolean(run && saved.activeRun === run) || (live && (!run || !saved.activeRun));
    if (belongs && !value.cacheReused && started !== null && finished !== null &&
        run !== saved.run && (saved.finishedAt === null || finished > saved.finishedAt)) {
      saved.elapsed = (saved.elapsed ?? 0) + Math.max(0,finished - started);
      saved.run = run;
      saved.finishedAt = finished;
      saved.segments++;
    } else if (belongs && !value.cacheReused && live && clock.start !== null && finished === null) {
      saved.elapsed = (saved.elapsed ?? 0) + Math.max(0,Date.now() - clock.start);
      if (run) saved.run = run;
      saved.finishedAt = Date.now();
      saved.segments++;
    }
    if (belongs) {
      saved.activeRun = null;
      remember();
    }
    clock.start = null;
  }
  return {beginClock,receiveClock,paintClocks,resetClocks,setRuntime};
}
