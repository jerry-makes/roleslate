import {createRef, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref} from 'react';
import {mountDialogParts, type PreviewDialog} from './LibraryDialog';
import {restoreCopy} from './RestoreCopy';
import type {RestoreHost} from './RestoreCopy';
import type {HistoryRow} from './resume-restore';

interface PreviewHost extends RestoreHost {
  dialog(title:string): PreviewDialog;
  screen(frame: HTMLIFrameElement, options: {
    naturalHeight: boolean;
    onEscape(): void;
    onReady(): void;
    workspaceControls: true;
    hideIdentity: true;
    minPercent: number;
  }): {load(html: string): void; destroy(): void};
  read(url: string, signal: AbortSignal): Promise<string>;
}

function Canvas({dialog, row, host, start}: {
  start: Ref<() => void>;
  dialog: HTMLDialogElement; row: HistoryRow; host: PreviewHost;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const message = useRef<HTMLSpanElement>(null);

  const dispose = useRef<(() => void) | null>(null);
  useLayoutEffect(() => () => dispose.current?.(), []);

  // The zoom controls mount their own React root. Start it synchronously after
  // the dialog portals commit, never inside the parent root's layout effect.
  useImperativeHandle(start, () => () => {
    const request = new AbortController();
    const screen = host.screen(frame.current!, {
      naturalHeight:true, onEscape: () => dialog.close(), workspaceControls:true, hideIdentity:true, minPercent:10,
      onReady: () => setState('ready'),
    });
    const id = encodeURIComponent(row.id);
    const url = row.version
      ? '/api/profile/resumes?print=' + encodeURIComponent(host.source.id) + '&version=' + id
      : '/api/profile/career/print?id=' + id;
    const stop = () => {
      if (request.signal.aborted) return;
      request.abort();
      screen.destroy();
    };
    dialog.addEventListener('close', stop, {once:true});
    void host.read(url, request.signal).then(html => {
      if (dialog.open && !request.signal.aborted) screen.load(html);
    }).catch(error => {
      if (error.name === 'AbortError' || request.signal.aborted) return;
      setState('failed');
      if (message.current) host.failure(message.current, error);
    });
    dispose.current = () => {
      dialog.removeEventListener('close', stop);
      stop();
    };
  }, [dialog, host, row]);

  return <section className="resume-history-canvas" aria-busy={state === 'loading' || undefined}>
    {state !== 'ready' && <span ref={message} role="status"
      className={state === 'failed' ? 'status' : 'visually-hidden'}>正在读取版本…</span>}
    <iframe ref={frame} title="历史版本只读预览" className="resume-library-print"/>
  </section>;
}

export function mountVersionPreview(rows: HistoryRow[], selectedId: string | undefined, host: PreviewHost) {
  const shell = host.dialog('版本预览');
  const {d} = shell;
  d.classList.add('resume-history-dialog', 'resume-history-compact');
  shell.showHistory();
  const row = rows.find(candidate => candidate.id === selectedId) ?? rows[0];
  if (row) {
    d.dataset.versionId = row.id;
    d.setAttribute('aria-description', row.name);
  }
  const start = createRef<() => void>();
  mountDialogParts(shell, row
    ? <Canvas start={start} dialog={d} row={row} host={host}/>
    : <section className="resume-history-canvas"><p>还没有保存版本。</p></section>,
  <button className="secondary" type="button" disabled={!row}
    onClick={() => row && restoreCopy(d, row, host)}>恢复为新简历</button>);
  start.current?.();
}
