import {activePhases,availablePhases,mountUpdatePanel} from './SoftwareUpdates';
import type {Change,Release} from './ReleaseReader';
import type {UpdateBridge,UpdateReply,UpdateState,UpdateNote} from '../update-contract';

type LogEntry = UpdateNote & {changes?: Change[]; simulated?: boolean};
interface HistorySnapshot {state: UpdateState; currentVersion: string}
interface UpdateHost {
  published: LogEntry[];
  highlights: Record<string,Change[]>;
  bindSwitch(button: HTMLButtonElement): void;
  openLog(snapshot: HistorySnapshot): void;

}

// Direct history links can receive a failed status reply with no version
// fields. Published entries remain available in that case.
type HistoryStatus = Partial<UpdateState> & Pick<Partial<UpdateReply>, 'ok'>;
export function releaseList(published: LogEntry[], state: HistoryStatus = {}, currentVersion?: string): Release[] {
  const checked = state.releaseNote ?? (state.version ?
    {version:state.version, notes:state.notes, publishedAt:state.publishedAt} : null);
  const available = state.phase && availablePhases.has(state.phase) ? state.version : null;
  const items = published.filter(entry => entry.version !== checked?.version || state.simulated);
  if (checked) {
    const base = state.simulated ? undefined : published.find(entry => entry.version === checked.version);
    items.unshift({
      ...checked,
      changes: base && (!checked.notes || checked.notes === base.notes) ? base.changes : undefined,
      notes: checked.notes || base?.notes,
      publishedAt: checked.publishedAt || base?.publishedAt,
      simulated: state.simulated,
    });
  }
  return items.sort((a,b) => Number(b.version === available) - Number(a.version === available) ||
    (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '')).map(item => ({
      ...item,
      current: item.version === currentVersion && !item.simulated,
      available: item.version === available && !!item.simulated === !!state.simulated,
    }));
}

export function mountUpdates(section: HTMLElement, api: UpdateBridge | undefined, host: UpdateHost) {
  let state: UpdateState = {phase: api ? 'loading' : 'idle', available: false};
  let currentVersion = '', failure = '';
  let pending: 'apply' | 'check' | null = null;
  let disposed = false, saving = false, preferenceError = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let sequence = 0;
  const panel = mountUpdatePanel(section, {
    desktop: !!api, preference: !!api?.setAutoDownload,
    run: () => void run(), toggle: () => void toggleDownload(),
    log: () => host.openLog({state,currentVersion}),
  }, snapshot());
  const {version,versionInfo,button,toggle} = panel;
  if (toggle) host.bindSwitch(toggle);

  function snapshot() {
    const item = releaseList(host.published,state,currentVersion)[0];
    const bundled = item?.current && !item.simulated &&
      host.published.some(entry => entry.version === item.version && entry.changes === item.changes);
    return {state,item,saving,pending,failure,preferenceError,
      highlights: bundled ? host.highlights[item.version] : undefined};
  }

  function paint() {
    panel.render(snapshot());
  }

  function schedule() {
    if (disposed || timer || (!pending && !activePhases.has(state.phase))) return;
    timer = setTimeout(() => {timer = undefined; void refresh();}, 500);
  }

  function receive(value: UpdateReply | null) {
    if (!value || value.ok === false || typeof value.phase !== 'string') {
      failure = (value && 'error' in value && value.error) || '更新操作未完成，请重试。';
      if (state.phase === 'loading') state = {phase:'idle',available:false};
      return;
    }
    state = value;
    failure = '';
  }

  // A stale status read must not undo a newer preference, check.
  async function refresh() {
    if (!api) return;
    const before = sequence;
    try {
      const next = await api.status();
      if (!disposed && before === sequence) receive(next);
    } catch {
      if (!disposed && before === sequence && !pending) receive(null);
    } finally {
      if (!disposed) {paint(); schedule();}
    }
  }

  function finish() {
    sequence++;
    if (!disposed) {paint(); schedule();}
  }

  async function toggleDownload() {
    if (!api || !toggle || saving || toggle.disabled) return;
    saving = true;
    preferenceError = false;
    sequence++;
    paint();
    try {
      const next = await api.setAutoDownload(!state.autoDownload);
      if (!next || next.ok === false || typeof next.autoDownload !== 'boolean') throw Error('save_failed');
      receive(next);
    } catch {
      preferenceError = true;
    } finally {
      saving = false;
      finish();
    }
  }

  async function run() {
    if (!api || !button || pending || saving ) return;
    const action = ['available','ready'].includes(state.phase) ? 'apply' : 'check';
    const previous = state;
    pending = action;
    failure = '';
    sequence++;
    paint();
    schedule();
    try {
      receive(await api[action]());
    } catch {
      receive(null);
    } finally {
      if (failure && activePhases.has(state.phase)) state = previous;
      pending = null;
      finish();
    }
  }

  paint();
  const unsubscribe = api?.onChange?.(() => {if (!pending && !saving) void refresh();});
  if (api) void refresh();
  return {
    version,versionInfo,
    setCurrentVersion(version: string) {
      if (disposed) return;
      currentVersion = version;
      paint();
    },
    dispose() {
      disposed = true;
      unsubscribe?.();
      clearTimeout(timer);
      panel.dispose();
    },
  };
}
