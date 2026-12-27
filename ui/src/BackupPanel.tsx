import {createRef} from 'react';
import {createPortal, flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import {Row, mountPanel} from './SettingsControls';
import type {BackupCounts} from './backup-contract';

interface Preview {
  manifest: {created_at: string; app_version: string; data_schema_version: number};
  counts: Partial<BackupCounts>;
  migrations: string[];
}

interface ReviewActions {
  message: string;
  buttons: string[];
  cancel(): void;
  confirm(): void;
}

function BackupFacts({manifest, counts, migrations}: Preview) {
  const fields: [keyof BackupCounts, string][] = [
    ['experiences','经历'], ['evidence','事实'], ['opportunities','岗位记录'], ['jobs','岗位工作区'],
    ['libraryItems','简历库条目'], ['libraryVersions','已存版本'],
  ];
  if (counts.variants) fields.push(['variants','旧版岗位简历']);
  if (counts.savedResumes) fields.push(['savedResumes','旧版存档简历']);
  fields.push(['applications','申请记录'], ['todos','日程与待办'], ['notes','随心贴']);
  return <>
    <p>{`备份时间：${new Date(manifest.created_at).toLocaleString()}，应用版本 ${manifest.app_version}，数据版本 ${manifest.data_schema_version}`}</p>
    <dl className="config-facts">{fields.map(([key,label]) =>
      <div key={key}><dt>{label}</dt><dd>{String(counts[key] ?? 0)}</dd></div>)}</dl>
    {migrations.length > 0 && <p>将升级本机数据格式：{migrations.join('，')}</p>}
  </>;
}

// The drawer moves the preview between its original anchor and the modal body.
// Bind events to the movable element and portal the actions to the fixed footer.
export function createBackupReview(preview: HTMLElement, footer: HTMLElement) {
  let root: ReturnType<typeof createRoot> | undefined;
  function clear() {
    root?.unmount();
    root = undefined;
  }
  function show(data: Preview, {message, buttons, confirm, cancel}: ReviewActions) {
    clear();
    footer.replaceChildren();
    const view = createRoot(preview);
    root = view;
    flushSync(() => view.render(<>
      <BackupFacts manifest={data.manifest} counts={data.counts} migrations={data.migrations}/>
      <p style={{whiteSpace:'pre-line'}}>{message}</p>
      {createPortal(<div className="actions">
        <button type="button" id="desktop-backup-confirm" className="danger" onClick={confirm}>{buttons.at(-1)}</button>
        <button type="button" className="secondary" onClick={cancel}>{buttons[0]}</button>
      </div>, footer)}
    </>));
  }
  return {clear, show};
}

interface BackupActions {
  exportFile(): void;
  inspectFile(): void;
  retryStatus(): void;
}

export function renderWebBackup(target: HTMLElement) {
  mountPanel(target, <p className="settings-web-notice">请在桌面应用中导出或恢复完整备份。</p>);
}

export function mountBackup(target: HTMLElement, actions: BackupActions) {
  const section = createRef<HTMLElement>();
  const status = createRef<HTMLParagraphElement>();
  const review = createRef<HTMLElement>();
  const picker = createRef<HTMLButtonElement>();
  const root = createRoot(target);
  let retry = false;
  let disposed = false;
  let last = '';

  // The host owns the live region, button locking and drawer visibility during a native operation.
  function paint() {
    if (disposed) return;
    flushSync(() => root.render(
      <section ref={section} className="workspace-section backup-settings">
        {target.id !== 'settings-backup' && <header className="settings-panel-head"><h2>备份与恢复</h2></header>}
        <div className="settings-panel-body">
          <Row title="导出完整备份">
            <button type="button" className="secondary" id="desktop-backup-export" onClick={actions.exportFile}>导出备份</button>
          </Row>
          <Row title="从备份恢复" description={<p className="hint">先校验文件，再核对替换范围。</p>}>
            <button type="button" className="secondary" id="desktop-backup-import" ref={picker} onClick={actions.inspectFile}>选择备份</button>
          </Row>
          <p className="notice">备份含个人资料、岗位、简历、申请、日程和便签，未加密。API Key 不会导出，请妥善保存。</p>
          <p className="hint settings-backup-date">{last}</p>
          <p className="status" role="status" ref={status}/>
          {retry && <button type="button" className="secondary" onClick={actions.retryStatus}>重新读取备份状态</button>}
        </div>
        <section ref={review} className="notice backup-preview" hidden/>
      </section>
    ));
  }
  paint();
  return {
    section:section.current!, state:status.current!, preview:review.current!, importButton:picker.current!,
    showStatus(info: {last_backup_at?: string | null}, retried: boolean) {
      last = info.last_backup_at ? '上次成功备份：' + new Date(info.last_backup_at).toLocaleString() : '尚未导出完整备份';
      if (retried) retry = false;
      paint();
    },
    showReadError() {
      last = '暂时无法读取上次备份时间。';
      retry = true;
      paint();
    },
    dispose() { disposed = true; root.unmount(); },
  };
}
