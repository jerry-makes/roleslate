import {createRef} from 'react';
import {mountView} from './mount-rows';
import type {PastedMail} from '../mail-contract';
import {MAIL_BODY_CHARS} from '../../app/mail-content-status.mjs';

type Drawer = typeof import('../../app/public/workbench-drawer.mjs').createDrawer;
type Remove = typeof import('../../app/public/surface-motion.mjs').removeSurface;
type Submission = PastedMail & {confirmed:true;sender:string};
interface Actions {
  createDrawer: Drawer;
  removeSurface: Remove;
  submit(input: Submission): Promise<{duplicate:boolean}>;
  reload(): Promise<unknown>;
  feedback: HTMLElement;
  refreshFailure(): void;
}

export function openPasteDialog(actions: Actions) {
  const panel = document.createElement('section');
  const form = createRef<HTMLFormElement>();
  const subject = createRef<HTMLInputElement>();
  const sender = createRef<HTMLInputElement>();
  const body = createRef<HTMLTextAreaElement>();
  const received = createRef<HTMLInputElement>();
  const release = mountView(panel, <form ref={form}>
    <label>邮件主题<input aria-label="邮件主题" ref={subject} type="text" required maxLength={500}/></label>
    <label>发件人<input aria-label="发件人" ref={sender} type="text"/></label>
    <label>邮件正文<textarea aria-label="邮件正文" ref={body} required maxLength={MAIL_BODY_CHARS}/></label>
    <label>收件时间<input aria-label="收件时间" ref={received} type="datetime-local"/></label>
  </form>);
  const fields = form.current!;
  // The drawer physically moves this status above the panel on open.
  const result = document.createElement('p');
  result.role = 'status';
  fields.append(result);
  let saving = false;
  const drawer = actions.createDrawer('粘贴招聘邮件', () => {}, result, {
    unsavedCopyId:'P126', centered:true, saveOnClose:false, canClose:()=>!saving
  });
  const save = document.createElement('button');
  save.type = 'button';
  save.textContent = '保存邮件';
  save.onclick = () => fields.requestSubmit();
  drawer.footer.append(save);
  save.className = 'primary';
  drawer.dialog.classList.add('mail-action-dialog');
  drawer.dialog.id = 'mail-paste-dialog';
  drawer.open(panel);
  drawer.dialog.addEventListener('close', () => {
    void actions.removeSurface(drawer.dialog).then(removed => { if (removed) release(); });
  }, {once:true});

  fields.onsubmit = async event => {
    event.preventDefault();
    if (saving || !fields.reportValidity()) return;
    saving = true;
    save.disabled = true;
    let written = false;
    try {
      const response = await actions.submit({
        subject: subject.current!.value, sender: sender.current!.value, body: body.current!.value,
        ...(received.current!.value ? {receivedAt:new Date(received.current!.value).toISOString()} : {}),
        confirmed:true
      });
      written = true;
      drawer.close();
      await actions.reload();
      actions.feedback.textContent = response.duplicate ? '这封邮件已存在。' : '邮件已保存，关联岗位和时间前请核对。';
    } catch (error) {
      if (written) {
        actions.feedback.textContent = '邮件已保存，但列表暂时无法刷新。请重新读取，不必重复保存。';
        actions.refreshFailure();
      } else {
        result.textContent = (error as Error).message;
      }
    } finally {
      saving = false;
      save.disabled = false;
    }
  };
}
