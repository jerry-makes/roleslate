import {createRef} from 'react';
import {ResumeOptions} from './DialogChoices';
import {lockControls, mountDialogParts, type LibraryDialog} from './LibraryDialog';

const labels = {
  rename: ['重命名简历', '保存名称'],
  duplicate: ['复制简历', '创建副本'],
  save_as: ['另存为新简历', '另存并编辑'],
  create: ['新建独立简历', '创建并编辑'],
} as const;

type Operation = keyof typeof labels;
interface NameRequest {
  open(title: string): LibraryDialog;
  operation: Operation;
  source?: {name: string; jobKeys: string[]};
  destination?: string;
  indicate(options: HTMLElement): void;
  busy(): boolean;
  lock(value: boolean): void;
  failure(area: HTMLElement, error: unknown): void;
  save(name: string, startMode: string, copyBindings: boolean): Promise<boolean>;
}

export function requestResumeName(view: NameRequest) {
  const {operation, source, destination} = view;
  const [title, submitLabel] = labels[operation];
  const host = view.open(title);
  const {d, result} = host;
  const id = 'resume-name-' + crypto.randomUUID();
  const name = createRef<HTMLInputElement>();
  const options = createRef<HTMLFieldSetElement>();
  const copy = createRef<HTMLInputElement>();
  let completed = false;

  async function submit() {
    if (view.busy()) return;
    const input = name.current!;
    if (!input.value.trim()) {
      result.textContent = '请输入简历名称。';
      input.focus();
      return;
    }
    view.lock(true);
    const unlock = lockControls(d);
    try {
      const mode = options.current?.querySelector<HTMLInputElement>('input:checked')?.value ?? 'blank';
      completed = await view.save(input.value, mode, copy.current?.checked === true);
      if (completed) d.close();
    } catch (error) {
      view.failure(result, error);
    } finally {
      view.lock(false);
      unlock();
    }
  }

  d.addEventListener('cancel', event => { if (view.busy()) event.preventDefault(); });
  d.classList.add('resume-name-dialog');
  mountDialogParts(host, <>
    {destination !== undefined && <p className="resume-create-job">{destination}</p>}
    <form id={id} noValidate onSubmit={event => { event.preventDefault(); void submit(); }}>
      <label>简历名称<input ref={name} required maxLength={200} placeholder="例如：杭州产品运营简历" /></label>
      {operation === 'create' && <fieldset className="resume-start-options" ref={options}>
        <ResumeOptions />
      </fieldset>}
      {operation === 'duplicate' && !!source?.jobKeys.length &&
        <label><input ref={copy} type="checkbox" />复制岗位关联</label>}
    </form>
  </>, <button className="resume-primary" type="submit" form={id}>{submitLabel}</button>);
  if (source && operation === 'rename') name.current!.value = source.name;
  if (source && operation === 'duplicate') name.current!.value = source.name + ' 副本';
  if (options.current) view.indicate(options.current);
  return new Promise<boolean>(resolve => {
    d.addEventListener('close', () => resolve(completed), {once: true});
    name.current!.focus();
  });
}
