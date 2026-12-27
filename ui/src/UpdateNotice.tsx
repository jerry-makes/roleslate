import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import type {UpdateBridge, UpdateReply, UpdateState} from '../update-contract';

type Action = 'defer' | 'installReady';
type Choose = (action: Action, version: string) => Promise<void>;
interface NoticeHost {
  inReader(): boolean;
  dock(target: HTMLElement): () => void;
  simulation(message?: string): void;
  rejected(): void;
}

function createPrompt(host: NoticeHost, version: string, state: UpdateState, choose: Choose) {
  const card = document.createElement('aside');
  card.className = 'update-ready-card';
  card.setAttribute('aria-label','软件更新');
  const root = createRoot(card);
  const detail = state.simulated ? '仅模拟安装，不会重启工作台。' : '安装前请保存正在编辑的内容。';
  const title = (state.simulated ? '模拟更新 ' : '新版本 ') + version + ' 已就绪';

  function paint(busy?: Action, reason?: string) {
    card.setAttribute('aria-busy',String(!!busy));
    flushSync(() => root.render(<>
      <div role="status" aria-live="polite">
        <strong><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3v12m-5-5 5 5 5-5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>
        </svg><span>{title}</span></strong>
        <p>{reason || detail}</p>
      </div>
      <div className="update-ready-actions">
        <button type="button" className="secondary" disabled={!!busy}
          onClick={() => void choose('defer',version)}>稍后</button>
        <button type="button" className="primary" disabled={!!busy}
          onClick={() => void choose('installReady',version)}>
          {busy === 'installReady' ? '正在准备…' : '安装并重启'}
        </button>
      </div>
    </>));
  }
  paint(undefined,state.message);
  (document.querySelector('.workspace') ?? document.body).append(card);
  const release = host.dock(card);
  return {version,paint,remove() {release(); root.unmount(); card.remove();}};
}

export function listenForUpdates(api: UpdateBridge, host: NoticeHost) {
  let prompt: ReturnType<typeof createPrompt> | undefined;
  let sequence = 0, paused = false;
  let unsubscribe: (() => void) | undefined;
  let busy: Action | undefined;

  function dismiss() {
    prompt?.remove();
    prompt = undefined;
  }

  function show(state: UpdateReply) {
    if (paused || host.inReader() || !state || state.ok === false || !state.autoDownload ||
        !state.available || state.phase !== 'ready' || !state.version || state.promptDeferred) {
      dismiss();
      return;
    }
    if (prompt?.version !== state.version) {
      dismiss();
      prompt = createPrompt(host,state.version,state,choose);
    }
    prompt.paint(busy,state.message);
  }

  async function refresh() {
    const request = ++sequence;
    try {
      const snapshot = await api.status();
      if (request === sequence) show(snapshot);
    } catch {
      // The view may already be unloading.
    }
  }

  async function choose(action: Action, version: string) {
    if (busy || paused || prompt?.version !== version) return;
    busy = action;
    prompt.paint(action);
    let next;
    try {next = await api[action](version);} catch { /* Leave the decision open for retry. */ }
    busy = undefined;
    if (paused) return;
    if (!next || next.ok === false) {
      await refresh();
      if (prompt?.version === version) {
        prompt.paint(undefined,action === 'defer' ? '未能记住选择，请重试。' : '安装未开始，请重试。');
      }
      return;
    }
    // The host can still veto quitting after the apply call returns.
    await refresh();
    if (action !== 'installReady') return;
    if (next.phase === 'simulated') host.simulation(next.message);
    if (next.phase === 'untrusted' || next.phase === 'download_failed') host.rejected();
  }

  function subscribe() {
    paused = false;
    unsubscribe = api.onChange(refresh);
    void refresh();
  }
  subscribe();
  document.addEventListener('settings-update-view', () => {
    if (host.inReader()) dismiss();
    else void refresh();
  });
  window.addEventListener('pagehide', () => {paused = true; sequence++; unsubscribe?.(); dismiss();});
  window.addEventListener('pageshow', event => {if (event.persisted) subscribe();});
}
