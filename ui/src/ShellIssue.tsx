import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import type {FormEvent} from 'react';

export type ShellIssue = {message: string; status?: number};
type SubmitAccess = (code: string) => Promise<void>;

function AccessForm({submit}: {submit: SubmitAccess}) {
  async function enter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button')!;
    const input = form.querySelector('input')!;
    const status = form.querySelector<HTMLElement>('[role=status]')!;
    button.disabled = true;
    try {
      await submit(input.value);
    } catch (error) {
      status.textContent = (error as Error).message;
    } finally {
      button.disabled = false;
    }
  }
  return <form onSubmit={enter}>
    <label>测试访问码<input type="password" required autoComplete="off" /></label>
    <button>进入工作台</button>
    <p role="status" />
  </form>;
}

// The route owns the container. Release the error UI before its controller mounts again.
export function mountShellIssue(host: HTMLElement, error: ShellIssue, submit: SubmitAccess, reload: () => void) {
  host.replaceChildren();
  const root = createRoot(host);
  flushSync(() => root.render(<>
    <p>{error.message || ''}</p>
    {error.status === 401 ? <AccessForm submit={submit} /> : <button onClick={reload}>重新读取</button>}
  </>));
  return () => root.unmount();
}
