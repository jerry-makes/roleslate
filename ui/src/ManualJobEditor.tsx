import {createRoot} from 'react-dom/client';
import {createPortal, flushSync} from 'react-dom';

const fields = [
  ['title', '岗位名称'], ['company', '公司'], ['location', '地点'], ['salary', '薪资'],
  ['education', '学历要求'], ['experience', '工作经验'], ['employmentType', '招聘类型'],
  ['sourceName', '来源名称'], ['sourceUrl', '来源链接'], ['description', '职责描述'], ['requirements', '要求描述']
] as const;

type Field = typeof fields[number][0];
type Values = Partial<Record<Field, string | null>>;
type Opening = Values & {id: string; contentVersion: number};
type TaskDialog = typeof import('../../app/public/task-dialog.mjs').taskDialog;
type Editor = {
  parent: HTMLElement;
  api(path: string, method: 'PATCH', body: {expectedVersion: number; data: Values}): Promise<{opportunity: Opening}>;
  onSaved(item: Opening): void | Promise<void>;
};
type Input = HTMLInputElement | HTMLTextAreaElement;

function Fields() {
  return fields.map(([name, label]) => {
    const wide = name === 'description' || name === 'requirements';
    const id = 'pool-edit-' + name;
    return <div key={name} className={wide ? 'pool-entry-field pool-entry-wide' : 'pool-entry-field'}>
      <label htmlFor={id}>{label}</label>
      {wide ? <textarea id={id} name={name} maxLength={50000} rows={5}/> :
        <input id={id} name={name} type={name === 'sourceUrl' ? 'url' : undefined}
          required={name === 'title'}
          maxLength={name === 'sourceUrl' ? 2000 : name === 'employmentType' ? 100 : 200}/>}
    </div>;
  });
}

// One mount per detail controller. Reopening the same item must preserve a
// draft and the native invalid/focus state of each form control.
export function mountManualJobEditor({parent, api, onSaved}: Editor, taskDialog: TaskDialog) {
  const form = document.createElement('form');
  form.className = 'pool-entry-grid';
  form.id = 'pool-manual-edit-form';
  const footer = document.createElement('footer');
  footer.className = 'pool-dialog-footer';
  const renderer = createRoot(form);
  flushSync(() => renderer.render(<>
    <Fields/>
    {createPortal(<>
      <button type="button" className="secondary">取消</button>
      <button type="submit" form={form.id}>保存修改</button>
    </>, footer)}
  </>));
  const cancel = footer.querySelector<HTMLButtonElement>('[type=button]')!;
  const save = footer.querySelector<HTMLButtonElement>('[type=submit]')!;
  const controls = new Map<Field, Input>();
  for (const [name] of fields) controls.set(name, form.querySelector<Input>('#pool-edit-' + name)!);
  const snapshot = () => JSON.stringify([...controls].map(([name, n]) => [name, n.value.trim()]));
  let item: Opening;
  let baseline = '';
  let pending = false;
  let attempted = false;

  function validate() {
    const name = controls.get('title')!;
    const link = controls.get('sourceUrl')!;
    name.setCustomValidity(name.value && !name.value.trim() ? '请填写岗位名称' : '');
    const url = URL.parse(link.value.trim());
    link.setCustomValidity(link.value && (!url || !['http:', 'https:'].includes(url.protocol) ||
      url.username || url.password || url.port && !['80', '443'].includes(url.port)) ? '请填写有效的招聘链接' : '');
    for (const input of [name, link]) {
      if (attempted && !input.validity.valid) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
    }
  }

  form.addEventListener('input', validate);
  form.addEventListener('invalid', () => { attempted = true; validate(); }, true);
  const task = taskDialog({
    unsavedCopyId: 'P137', id: 'pool-manual-edit-dialog', title: '补充岗位信息', nodes: [form],
    parent, saveOnClose: () => save, dirty: () => snapshot() !== baseline
  });
  task.dialog.classList.add('import-a');
  cancel.onclick = () => task.close();
  task.dialog.append(footer);
  const close = task.dialog.querySelector<HTMLButtonElement>('.drawer-close')!;
  function setPending(value: boolean) {
    pending = value;
    for (const input of [...controls.values(), save, cancel, close]) input.disabled = value;
    save.textContent = value ? '保存中' : '保存修改';
  }

  form.onsubmit = async event => {
    event.preventDefault();
    if (pending) return;
    attempted = true;
    validate();
    if (!form.reportValidity()) return;
    const data: Values = {};
    for (const [name, control] of controls) {
      const value = control.value.trim();
      if (value !== (item[name] ?? '')) {
        data[name] = value || (['salary', 'education', 'experience', 'sourceUrl'].includes(name) ? null : '');
      }
    }
    if (!Object.keys(data).length) { await task.close(true); return; }
    setPending(true);
    task.status.textContent = '';
    try {
      const result = await api('/' + item.id, 'PATCH', {expectedVersion: item.contentVersion, data});
      item = result.opportunity;
      baseline = snapshot();
      await onSaved(item);
      await task.close(true);
    } catch (error) {
      task.status.textContent = (error as Error).message === 'opportunity_version_conflict'
        ? '岗位已被更新，输入仍保留。请关闭后重新打开核对。' : '保存未完成，输入仍保留，请重试。';
    } finally {
      setPending(false);
    }
  };
  function protectPending(event: Event) {
    if (pending) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }
  task.dialog.addEventListener('cancel', protectPending, true);
  close.addEventListener('click', protectPending, true);
  return {
    show(next: Opening) {
      if (item?.id !== next.id || snapshot() === baseline) {
        item = next;
        for (const [name, control] of controls) control.value = next[name] ?? '';
        baseline = snapshot();
      }
      attempted = false;
      validate();
      task.status.textContent = '';
      task.show();
    }
  };
}
