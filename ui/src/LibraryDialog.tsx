import {createPortal, flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import type {ReactNode} from 'react';

export interface LibraryDialog {
  d: HTMLDialogElement;
  body: HTMLElement;
  footer: HTMLElement;
  result: HTMLElement;
  afterExit(dispose: () => void): void;
}

interface LibraryServices {
  watchActionFeedback: typeof import('../../app/public/action-feedback.mjs').watchActionFeedback;
  removeSurface: typeof import('../../app/public/surface-motion.mjs').removeSurface;
}

export interface PreviewDialog extends LibraryDialog {
  showHistory(): void;
}

interface WindowTitle {
  preview: boolean;
  title: string;
  headingId: string;
  introduction?: ReactNode;
}

function LibraryFrame({title, headingId, preview, introduction}: WindowTitle) {
  return <>
    {preview ? <h2 id={headingId} title={title} className="visually-hidden">{title}</h2> : <header>
      <h2 id={headingId} title={title}>{title}</h2>
      <button type="button" className="drawer-close secondary" aria-label={'关闭' + title}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="m6 6 12 12M18 6 6 18" fill="none" stroke="currentColor" strokeWidth="1.7" />
        </svg>
      </button>
    </header>}
    <section className="resume-versions-body">{introduction}{!preview && <p role="status" />}</section>
    <footer><button type="button" className="secondary">{preview ? '关闭' : '取消'}</button></footer>
  </>;
}

// Native dialog handles modal focus, Escape and the top layer. Each mounted
// form can replace the two close handlers while a write is pending.
export function openLibraryDialog(title: string, services: LibraryServices, introduction?: ReactNode): PreviewDialog {
  const opener = document.activeElement;
  const d = document.createElement('dialog');
  document.body.append(d);
  d.className = 'round2-shared-dialog resume-versions-dialog resume-library-dialog';
  const headingId = 'resume-dialog-' + crypto.randomUUID();
  d.setAttribute('aria-labelledby', headingId);
  const root = createRoot(d);
  const render = (preview: boolean) => flushSync(() => {
    root.render(<LibraryFrame title={title} headingId={headingId} preview={preview} introduction={introduction} />);
  });
  render(false);

  const body = d.querySelector('section')!;
  const result = body.querySelector<HTMLElement>('p[role=status]')!;
  const footer = d.querySelector('footer')!;
  const close = d.querySelector('header button') as HTMLButtonElement;
  close.onclick = footer.querySelector('button')!.onclick = () => d.close();
  services.watchActionFeedback(result);

  let dispose: (() => void) | undefined;
  d.addEventListener('close', () => {
    const removed = services.removeSurface(d);
    if (dispose) void removed.then(dispose);
    void removed.then(done => { if (done) root.unmount(); });
    if (opener?.isConnected && 'focus' in opener && typeof opener.focus === 'function') {
      opener.focus({preventScroll:true});
    }
  }, {once:true});
  d.showModal();
  return {
    d, body, footer, result,
    afterExit: fn => {dispose = fn;},
    // Keep the original modal focus sequence, but let React retire its own
    // header and live region before the read-only preview fills the slots.
    showHistory: () => render(true),
  };
}

type Control = HTMLButtonElement | HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
// The fieldset and both close controls can have different prior states.
// Lock synchronously, before awaiting a document or dispatching the write.
export function lockControls(dialog: HTMLDialogElement, includeText = true) {
  const controls = Array.from(dialog.querySelectorAll<Control>(includeText ? 'button,input,select,textarea' : 'button,input,select'),
    control => ({control, disabled: control.disabled}));
  for (const {control} of controls) control.disabled = true;
  return () => {
    for (const {control, disabled} of controls) control.disabled = disabled;
  };
}

// The native shell owns Escape, the live region, return focus and exit motion.
// Keep both slots alive for the entire animation, including nested dialogs.
export function mountDialogParts(host: LibraryDialog, content: ReactNode, action: ReactNode, dispose?: () => void) {
  const root = createRoot(document.createDocumentFragment());
  flushSync(() => root.render(<>
    {createPortal(content, host.body)}
    {createPortal(action, host.footer)}
  </>));
  host.afterExit(() => { dispose?.(); root.unmount(); });
}
