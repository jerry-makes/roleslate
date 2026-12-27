import {afterSurfaceExit} from '../../app/public/surface-motion.mjs';
import {mountView} from './mount-rows';

type RenameButton = HTMLButtonElement & {sessionTarget?:string|null; uiOpener?:HTMLElement|null};
type Options = {
  rename: RenameButton;
  host: HTMLElement;
  input: HTMLElement;
  fallback(): HTMLElement | null;
  session(id?:string|null): {id:string;title:string} | undefined;
  blocked(id:string): boolean;
  beforeShow(): void;
  save(id:string,title:string): Promise<void>;
};

function RenameContents() {
  return <>
    <header>
      <h2 id="agent-rename-heading">重命名会话</h2>
      <button type="button" className="secondary ui-surface-close">×</button>
    </header>
    <form hidden id="agent-rename">
      <label htmlFor="agent-title">对话名称</label>
      <input id="agent-title" maxLength={100} required aria-describedby="agent-rename-error" autoComplete="off"/>
      <p id="agent-rename-error" role="alert" hidden/>
    </form>
    <footer>
      <button type="button" className="secondary">取消</button>
      <button type="submit" className="primary" form="agent-rename">保存</button>
    </footer>
  </>;
}

// Keep a single native modal, including its uncontrolled input and the external
// submit button. The two history layouts supply their own target and focus fallback.
export function sessionEditor(docked:boolean, closeIcon:(button:HTMLButtonElement,label:string)=>void) {
  const dialog = document.createElement('dialog');
  dialog.id = 'agent-rename-dialog';
  dialog.className = 'ui-confirm agent-rename-dialog' + (docked ? ' agent-local-confirm' : '');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'agent-rename-heading');
  mountView(dialog, <RenameContents/>);
  const editor = dialog.querySelector('form')!;
  const field = editor.querySelector('input')!;
  const error = editor.querySelector('p')!;
  const dismiss = dialog.querySelector<HTMLButtonElement>('header button')!;
  const cancel = dialog.querySelector<HTMLButtonElement>('footer button[type=button]')!;
  const submit = dialog.querySelector<HTMLButtonElement>('footer button[type=submit]')!;
  closeIcon(dismiss, '关闭重命名');

  function install({rename, host, input, fallback, session, blocked, beforeShow, save}:Options) {
    host.append(dialog);
    let id = '';
    let saving = false;
    function sync() {
      submit.disabled = saving || !field.value.trim();
      cancel.disabled = dismiss.disabled = field.disabled = saving;
      editor.setAttribute('aria-busy', String(saving));
    }
    function clearError() {
      error.hidden = true;
      field.removeAttribute('aria-invalid');
      sync();
    }
    function close() {
      if (!saving) dialog.close();
    }
    dismiss.onclick = cancel.onclick = close;
    dialog.addEventListener('cancel', event => {
      event.preventDefault();
      close();
    });
    dialog.addEventListener('close', () => {
      if (dialog.open) return;
      afterSurfaceExit(dialog, () => { if (!dialog.open) editor.hidden = true; });
      const row = id ? document.querySelector<HTMLElement>('[data-session="' + CSS.escape(id) + '"] summary') : null;
      const target = [rename.uiOpener, row, fallback(), input].find(node =>
        node?.isConnected && node.getClientRects().length && !('disabled' in node && node.disabled) && !node.closest('[inert]'));
      target?.focus({preventScroll:true});
    });
    field.addEventListener('input', clearError);
    rename.onclick = () => {
      const item = session(rename.sessionTarget);
      rename.sessionTarget = null;
      if (!item || blocked(item.id) || saving) return;
      id = item.id;
      field.value = item.title;
      editor.hidden = false;
      beforeShow();
      clearError();
      dialog.showModal();
      field.focus({preventScroll:true});
      field.select();
    };
    editor.onsubmit = async event => {
      event.preventDefault();
      if (saving || !dialog.open) return;
      const value = field.value.trim();
      if (!value) {
        error.textContent = '请输入会话名称。';
        error.hidden = false;
        field.setAttribute('aria-invalid', 'true');
        field.focus();
        return;
      }
      saving = true;
      error.hidden = true;
      sync();
      try {
        await save(id, value);
        dialog.close();
      } catch (cause) {
        error.textContent = (cause as Error).message;
        error.hidden = false;
      } finally {
        saving = false;
        sync();
        if (dialog.open) field.focus({preventScroll:true});
      }
    };
  }
  return {editor, install};
}
