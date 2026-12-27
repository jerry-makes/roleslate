import {createRef} from 'react';
import {mountDialogParts} from './LibraryDialog';
import type {LibraryDialog} from './LibraryDialog';
import {restoreRequest} from './resume-restore';
import type {HistoryRow, RestoreRequest, ResumeSource} from './resume-restore';

export interface RestoreHost {
  dialog(title: string): LibraryDialog;
  source: ResumeSource;
  items: readonly ResumeSource[];
  busy(): boolean;
  lock(value: boolean): void;
  isActive(): boolean;
  guard(): Promise<boolean>;
  refresh(): Promise<unknown>;
  current(): ResumeSource | undefined;
  send(request: RestoreRequest): Promise<{id: string}>;
  choose(id: string): Promise<void>;
  failure(target: HTMLElement, error: unknown): void;
}

export function restoreCopy(preview: HTMLDialogElement, row: HistoryRow, host: RestoreHost) {
  if (host.busy()) return;
  const form = host.dialog('恢复为新简历');
  form.d.classList.add('resume-name-dialog');
  const savedAt = new Date(row.date ?? '');
  const parts = [host.source.name, row.name];
  if (row.date && Number.isFinite(savedAt.getTime())) parts.push(savedAt.toLocaleString());
  const initial = row.version ? host.source.name + ' · ' + row.name + ' 副本'
    : host.items.find(item => item.archiveSourceId === row.id)?.name ?? row.name + ' · 编辑副本';
  const field = createRef<HTMLInputElement>();
  const selected = () => form.d.open && preview.open && host.isActive() && preview.dataset.versionId === row.id;
  let submitting = false;

  async function submit(button: HTMLButtonElement) {
    const input = field.current;
    if (!input || host.busy() || submitting || !selected()) return;
    if (!input.value.trim()) {
      form.result.textContent = '请输入简历名称。';
      input.focus();
      return;
    }
    const name = input.value;
    submitting = button.disabled = true;
    let ownsWrite = false;
    try {
      if (!await host.guard() || !selected()) return;
      host.lock(true);
      ownsWrite = true;
      await host.refresh();
      if (!selected()) return;
      const copy = await host.send(restoreRequest(row, host.current(), name));
      if (selected()) {
        await host.choose(copy.id);
        form.d.close();
        preview.close();
      }
    } catch (error) {
      if (form.d.open) host.failure(form.result, error);
    } finally {
      if (ownsWrite) host.lock(false);
      submitting = button.disabled = false;
    }
  }

  mountDialogParts(form, <>
    <p className="resume-manager-note">{parts.join(' · ')}</p>
    <label>新简历名称<input ref={field} defaultValue={initial} disabled={!row.version} maxLength={200}/></label>
  </>, <button className="resume-primary" type="button"
    onClick={event => void submit(event.currentTarget)}>创建恢复副本</button>);
  field.current!.focus();
}
