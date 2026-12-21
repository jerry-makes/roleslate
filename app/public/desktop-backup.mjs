import {watchActionFeedback} from './action-feedback.mjs';
import {processingFeedback} from './processing-feedback.mjs';
import {settingsRow,settingsButton} from './settings-layout.mjs';
import {dialogCopy} from './dialog-copy.mjs';
import {createDrawer} from './workbench-drawer.mjs';
const add = (parent, tag, text, className) => { const node = document.createElement(tag); node.textContent = text ?? ''; if (className) node.className = className; parent.append(node); return node; };
const currentUI = () => {
  let ui = {}; try { ui = JSON.parse(localStorage.getItem('career-shell-ui') ?? '{}'); } catch {}
  return Object.fromEntries(Object.entries(ui ?? {}).filter(([key,value]) => ['collapsed','开始','求职准备','岗位','配置','系统'].includes(key) && typeof value === 'boolean'));
};
export async function renderDesktopBackup(root, api = window.desktopAPI.backup) {
  const section = add(root, 'section', '', 'workspace-section backup-settings');
  if(root.id!=='settings-backup'){
    const header=add(section,'header','','settings-panel-head');add(header,'h2','备份与恢复');
  }
  const body=add(section,'div','','settings-panel-body');
  const exportControl=settingsRow(body,'导出完整备份');
  const exportButton=settingsButton(exportControl,'导出备份');exportButton.id='desktop-backup-export';
  const restoreControl=settingsRow(body,'从备份恢复','先校验文件，再核对替换范围。');
  const importButton=settingsButton(restoreControl,'选择备份');importButton.id='desktop-backup-import';
  add(body,'p','备份含个人资料、岗位、简历、申请、日程和便签，未加密。API Key 不会导出，请妥善保存。','notice');
  const last=add(body,'p','','hint settings-backup-date');
  const state=add(body,'p','','status');state.setAttribute('role','status');
  const preview = add(section, 'section', '', 'notice backup-preview'); preview.hidden = true;
  let busy = null, token = null, lastTrigger = null, visit = 0;
  let nativeQueue = Promise.resolve();
  // The desktop bridge admits one backup operation at a time, including cancellation.
  function enqueue(action) {
    const next = nativeQueue.then(action);
    nativeQueue = next.catch(() => {});
    return next;
  }
  const detail = root.closest('.settings-detail');
  const visibleHere = () => section.isConnected && !root.hidden &&
    (!detail || new URL(location.href).searchParams.get('section') === 'backup');
  const feedback = watchActionFeedback(state,{retry:()=>{if(lastTrigger?.isConnected&&!lastTrigger.disabled&&lastTrigger.getClientRects().length)lastTrigger.click();},canRetry:()=>!!(lastTrigger?.isConnected&&!lastTrigger.disabled&&lastTrigger.getClientRects().length)});
  function discardPreview(report = false) {
    const previous = token, previousVisit = visit;
    token = null;
    preview.hidden = true;
    if (!previous) return;
    void enqueue(() => api.cancel(previous)).then(result => {
      if (report && visit === previousVisit && visibleHere() && !busy && !token)
        state.textContent = result?.ok === false ? result.error : '已取消恢复，原有资料未改变';
    }, () => {
      if (report && visit === previousVisit && visibleHere() && !busy && !token)
        state.textContent = '取消校验未完成，请重新选择备份；未执行恢复。';
    });
  }
  const drawer=createDrawer(dialogCopy('P132').title,()=>discardPreview(true),state,{centered:true,saveOnClose:false,preserveScroll:true,canClose:()=>!busy,restoreFocus:()=>visibleHere()?importButton:null});
  drawer.dialog.id='backup-preview-dialog';drawer.dialog.classList.add('suite-dialog','confirmation-surface','settings-backup-dialog');
  function leave() {
    visit++;
    if (busy?.inspecting) busy.finish(false);
    discardPreview();
    if (drawer.dialog.open && !busy) drawer.close();
    feedback.clear();
  }
  detail?.addEventListener('settings-leave', () => { if (!root.hidden) leave(); });
  window.addEventListener('pagehide', leave);
  const refresh = async () => { const info = await api.status(); last.textContent = info.last_backup_at ? `上次成功备份：${new Date(info.last_backup_at).toLocaleString()}` : '尚未导出完整备份'; };
  const run = async (label, action, inspecting = false) => {
    if (busy || !visibleHere()) return;
    const candidate = document.activeElement;
    if (candidate?.tagName === 'BUTTON' && (section.contains(candidate) || drawer.dialog.contains(candidate)) && !candidate.closest('.shared-result-toast')) lastTrigger = candidate;
    const done = processingFeedback(section, state, label, {trigger:lastTrigger});
    const buttons = () => [...section.querySelectorAll('button'), ...drawer.dialog.querySelectorAll('button')];
    const operation = {inspecting, finish};
    const active = () => busy === operation && visibleHere();
    function finish(restoreFocus) {
      if (busy !== operation) return;
      busy = null;
      done({restoreFocus});
      section.removeAttribute('aria-busy');
      for (const button of buttons()) button.disabled = false;
      const confirm = drawer.footer.querySelector('#desktop-backup-confirm');
      if (confirm) confirm.disabled = !token;
    }
    busy = operation;
    section.setAttribute('aria-busy','true');
    state.textContent = label;
    for (const button of buttons()) button.disabled = true;
    try { await enqueue(() => active() ? action(active) : undefined); }
    catch { if (active()) state.textContent = '本机操作失败，请重试。原有资料不会删除。'; }
    finally { finish(active()); }
  };
  exportButton.onclick = () => run('正在导出备份…', async () => {
    const result = await api.export({ ui: currentUI() });
    state.textContent = result.canceled ? '已取消导出' : result.ok ? result.warning ?? '完整备份已导出' : result.error;
    if (result.ok) await refresh();
  });
  importButton.onclick = () => run('正在校验备份…', async active => {
    token = null; preview.hidden = true; preview.replaceChildren();
    const result = await api.inspect();
    if (!active()) {
      if (result.token) await api.cancel(result.token);
      return;
    }
    if (!result.token) { state.textContent = result.canceled ? '已取消选择' : result.error; return; }
    token = result.token;
    add(preview, 'p', `备份时间：${new Date(result.manifest.created_at).toLocaleString()}，应用版本 ${result.manifest.app_version}，数据版本 ${result.manifest.data_schema_version}`);
    const counts = add(preview, 'dl', '', 'config-facts');
    const fields = [
      ['experiences','经历'], ['evidence','事实'], ['opportunities','岗位记录'], ['jobs','岗位工作区'],
      ['libraryItems','简历库条目'], ['libraryVersions','已存版本'],
    ];
    if (result.counts.variants) fields.push(['variants','旧版岗位简历']);
    if (result.counts.savedResumes) fields.push(['savedResumes','旧版存档简历']);
    fields.push(['applications','申请记录'], ['todos','日程与待办'], ['notes','随心贴']);
    for (const [key, label] of fields) {
      const row = add(counts, 'div'); add(row, 'dt', label); add(row, 'dd', String(result.counts[key]??0));
    }
    if (result.migrations.length) add(preview, 'p', `将升级本机数据格式：${result.migrations.join('，')}`);
    add(preview, 'p', dialogCopy('P132').message).style.whiteSpace='pre-line';
    const buttons = document.createElement('div');buttons.className='actions';drawer.footer.replaceChildren(buttons);
    const confirm = add(buttons, 'button', dialogCopy('P132').buttons.at(-1), 'danger'); confirm.id = 'desktop-backup-confirm'; confirm.type = 'button';
    const cancel = add(buttons, 'button', dialogCopy('P132').buttons[0], 'secondary'); cancel.type = 'button';
    confirm.onclick = () => {
      if (!drawer.dialog.open || token !== result.token) return;
      void run('正在恢复，请勿关闭应用…', async () => {
        const confirmedToken = token;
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
    cancel.onclick = () => {
      if (!drawer.dialog.open || token !== result.token) return;
      void run('正在取消…', async () => {
        token = null;
        try {
          const canceled = await api.cancel(result.token);
          state.textContent = canceled?.ok === false ? canceled.error : '已取消恢复，原有资料未改变';
        } finally { drawer.close(); preview.hidden = true; }
      });
    };
    state.textContent = '备份校验通过，请确认是否替换本机资料';
    drawer.open(preview);
  }, true);
  try { await refresh(); } catch { last.textContent='暂时无法读取上次备份时间。';const retry=settingsButton(body,'重新读取备份状态',()=>run('正在读取…',async()=>{await refresh();state.textContent='';retry.remove();})); }
}
