import {createBackupReview, mountBackup} from './BackupPanel';
import type {PreloadAPI} from '../preload-contract';
import type {BackupPreferences} from '../backup-contract';

type Preview = Parameters<ReturnType<typeof createBackupReview>['show']>[0];
type Failed = {ok: false; error: string; canceled?: never};
type Canceled = {canceled: true; ok?: never; error?: never};
type ReadyPreview = Preview & {token: string};
type Selection = ReadyPreview | ((Failed | Canceled) & {token?: undefined});

function hasPreview(result: Selection): result is ReadyPreview {
  return !!result.token;
}

type Results = {
  status: {last_backup_at?: string | null};
  export: Canceled | Failed | {ok: true; canceled?: never; warning?: string};
  inspect: Selection;
  cancel: Failed | {ok?: true; canceled?: boolean};
  restore: Failed | {ok: true; reload_required: boolean; warning?: string};
};

type Native = PreloadAPI['backup'];
export type BackupBridge = {
  [K in keyof Native]: (...args: Parameters<Native[K]>) => Promise<Results[K]>
};

interface Shell {
  watchActionFeedback: typeof import('../../app/public/action-feedback.mjs').watchActionFeedback;
  processingFeedback: typeof import('../../app/public/processing-feedback.mjs').processingFeedback;
  dialogCopy(id: 'P132'): {title: string; message: string; buttons: string[]};
  createDrawer(title: string, cancel: () => void, state: HTMLElement, options: {
    centered: true; saveOnClose: false; preserveScroll: true;
    canClose(): boolean; restoreFocus(): HTMLButtonElement | null;
  }): {
    dialog: HTMLDialogElement; footer: HTMLElement;
    open(target: HTMLElement): void; close(): void;
  };
}

interface NativeOperation {
  inspecting: boolean;
  finish(restoreFocus: boolean): void;
}

type Cancellation = Results['cancel'] | undefined;
function cancelFeedback(result: Cancellation) {
  return result?.ok === false ? result.error : '已取消恢复，原有资料未改变';
}

// Preserve the legacy subset exported by the UI, distinct from the wider
// set of historical preferences accepted by the desktop archive reader.
const currentUI = (): BackupPreferences['ui'] => {
  let ui: unknown;
  try { ui = JSON.parse(localStorage.getItem('career-shell-ui') ?? '{}'); } catch { return {}; }
  const keys = ['collapsed', '开始', '求职准备', '岗位', '配置', '系统'];
  return Object.fromEntries(Object.entries(ui ?? {}).filter(([key, value]) =>
    keys.includes(key) && typeof value === 'boolean'));
};

export async function connectBackupPanel(root: HTMLElement, api: BackupBridge, shell: Shell) {
  const {watchActionFeedback, processingFeedback, dialogCopy, createDrawer} = shell;
  const view = mountBackup(root, {exportFile, inspectFile, retryStatus});
  const {section, state, preview, importButton} = view;
  let busy: NativeOperation | null = null;
  let token: string | null = null;
  let lastTrigger: HTMLButtonElement | null = null;
  let visit = 0;
  let nativeQueue: Promise<unknown> = Promise.resolve();
  // The desktop bridge admits one backup operation at a time, including cancellation.
  function enqueue<T>(action: () => Promise<T> | undefined) {
    const next = nativeQueue.then(action);
    nativeQueue = next.catch(() => {});
    return next;
  }

  const detail = root.closest('.settings-detail');
  const visibleHere = () => section.isConnected && !root.hidden &&
    (!detail || new URL(location.href).searchParams.get('section') === 'backup');
  const canRetry = () => !!(lastTrigger?.isConnected && !lastTrigger.disabled && lastTrigger.getClientRects().length);
  const feedback = watchActionFeedback(state, {
    retry: () => { if (canRetry()) lastTrigger?.click(); },
    canRetry,
  });
  function discardPreview(report = false) {
    const previous = token, previousVisit = visit;
    const reportHere = () => report && visit === previousVisit && visibleHere() && !busy && !token;
    token = null;
    preview.hidden = true;
    if (!previous) return;
    void enqueue(() => api.cancel(previous)).then(result => {
      if (reportHere())
        state.textContent = cancelFeedback(result);
    }, () => {
      if (reportHere())
        state.textContent = '取消校验未完成，请重新选择备份；未执行恢复。';
    });
  }
  const drawer = createDrawer(dialogCopy('P132').title, () => discardPreview(true), state, {
    centered: true, saveOnClose: false, preserveScroll: true,
    canClose: () => !busy,
    restoreFocus: () => visibleHere() ? importButton : null,
  });
  drawer.dialog.id='backup-preview-dialog';drawer.dialog.classList.add('suite-dialog','confirmation-surface','settings-backup-dialog');
  const review = createBackupReview(preview, drawer.footer);
  function leave() {
    visit++;
    if (busy?.inspecting) busy.finish(false);
    discardPreview();
    if (drawer.dialog.open && !busy) drawer.close();
    feedback.clear();
  }
  detail?.addEventListener('settings-leave', () => { if (!root.hidden) leave(); });
  window.addEventListener('pagehide', event => {
    leave();
    if (!event.persisted) {
      review.clear();
      view.dispose();
    }
  });
  const refresh = async (retried = false) => view.showStatus(await api.status(), retried);
  const run = async (label: string, action: (active: () => boolean) => Promise<void>, inspecting = false) => {
    if (busy || !visibleHere()) return;
    const candidate = document.activeElement;
    if (candidate?.tagName === 'BUTTON' && (section.contains(candidate) || drawer.dialog.contains(candidate)) && !candidate.closest('.shared-result-toast')) lastTrigger = candidate as HTMLButtonElement;
    const done = processingFeedback(section, state, label, {trigger:lastTrigger});
    const buttons = () => [...section.querySelectorAll('button'), ...drawer.dialog.querySelectorAll('button')];
    const operation = {inspecting, finish};
    const active = () => busy === operation && visibleHere();
    function finish(restoreFocus: boolean) {
      if (busy !== operation) return;
      busy = null;
      done({restoreFocus});
      section.removeAttribute('aria-busy');
      for (const button of buttons()) button.disabled = false;
      const confirm = drawer.footer.querySelector<HTMLButtonElement>('#desktop-backup-confirm');
      if (confirm) confirm.disabled = !token;
    }
    busy = operation;
    section.setAttribute('aria-busy', 'true');
    state.textContent = label;
    for (const button of buttons()) button.disabled = true;
    try { await enqueue(() => active() ? action(active) : undefined); }
    catch { if (active()) state.textContent = '本机操作失败，请重试。原有资料不会删除。'; }
    finally { finish(active()); }
  };

  function exportFile() {
    return run('正在导出备份…', async () => {
      const result = await api.export({ ui: currentUI() });
      state.textContent = result.canceled ? '已取消导出' :
        result.ok ? result.warning ?? '完整备份已导出' : result.error;
      if (result.ok) await refresh();
    });
  }

  function inspectFile() {
    return run('正在校验备份…', async active => {
      token = null;
      preview.hidden = true;
      review.clear();
      const result = await api.inspect();
      if (!active()) {
        if (result.token) await api.cancel(result.token);
        return;
      }
      if (!hasPreview(result)) {
        state.textContent = result.canceled ? '已取消选择' : result.error;
        return;
      }
      token = result.token;
      const confirm = () => {
        if (!drawer.dialog.open || token !== result.token) return;
        void run('正在恢复，请勿关闭应用…', async () => {
          // Only the still-open preview owns this serialized confirmation.
          const confirmedToken = token!;
          token = null;
          let restored;
          try {
            restored = await api.restore({token:confirmedToken, confirmed:true, ui:currentUI()});
          } finally {
            // Some failures consume the preview before writing. Retire it even when the write never began.
            if (!restored?.ok) await api.cancel(confirmedToken).catch(() => {});
            lastTrigger = importButton;
            feedback.setTrigger(importButton);
            drawer.close();
            preview.hidden = true;
          }
          state.textContent = restored.ok ? '恢复完成，应用将重新启动' : restored.error;
          if (restored.ok) { localStorage.removeItem('career-workspace-id'); sessionStorage.clear(); }
        });
      };
      const cancel = () => {
        if (!drawer.dialog.open || token !== result.token) return;
        void run('正在取消…', async () => {
          token = null;
          try {
            const canceled = await api.cancel(result.token);
            state.textContent = cancelFeedback(canceled);
          } finally { drawer.close(); preview.hidden = true; }
        });
      };
      const {message, buttons} = dialogCopy('P132');
      review.show(result, {message, buttons, confirm, cancel});
      state.textContent = '备份校验通过，请确认是否替换本机资料';
      drawer.open(preview);
    }, true);
  }
  function retryStatus() {
    return run('正在读取…', async () => {
      await refresh(true);
      state.textContent = '';
    });
  }
  try { await refresh(); } catch { view.showReadError(); }
}
