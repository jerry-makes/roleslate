import {createRoot} from 'react-dom/client';
import {revisionReview} from './RevisionReview';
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
  api(path:string): Promise<{opportunity:Opening}>;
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
      if ((error as Error).message !== 'opportunity_version_conflict') {
        task.status.textContent='保存未完成，输入仍保留，请重试。';
        return;
      }
      const base = item;
      revisionReview(task.status, {
        message: '编辑期间岗位记录已更新，当前输入已保留。',
        apply: '保留我的修改，更新未编辑项',
        async load() {
          const {opportunity: latest} = await api('/' + encodeURIComponent(base.id));
          if (!task.dialog.open || item !== base || latest.id !== base.id || pending) return;
          return {
            fields: fields.filter(([key]) => (latest[key] ?? '') !== (base[key] ?? ''))
              .map(([key, label]) => label + '（最新） ' + (latest[key] || '空')),
            empty: '可编辑的岗位信息没有变化。',
            keep() {
              if (item !== base || pending || !task.dialog.open) return;
              for (const [key, input] of controls) {
                if (input.value.trim() === (base[key] ?? '')) input.value = latest[key] ?? '';
              }
              item = latest;
              baseline = JSON.stringify([...controls.keys()].map(k => [k, (item[k] ?? '').trim()]));
              task.status.textContent = '已更新未编辑项。请核对后再保存修改。';
              validate();
            }
          };
        }
      });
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
