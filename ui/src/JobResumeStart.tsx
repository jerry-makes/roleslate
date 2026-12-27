import {createRef, type ReactNode} from 'react';
import {mountResumeOptions} from './DialogChoices';
import {lockControls, mountDialogParts, type LibraryDialog} from './LibraryDialog';
import type {Entry, Selection} from '../../app/independent-resume-contract';

type Picker = ReturnType<typeof import('../../app/public/job-resume-experience-picker.mjs').jobResumeExperiencePicker>;
type Start = 'copy' | 'blank' | 'experience';

interface Preparation {
  open(title: string, introduction: ReactNode): LibraryDialog;
  target: {title: string; company?: string};
  active?: string;
  candidates: Entry[];
  versionName(entry: Entry): string;
  indicate(group: HTMLElement): void;
  picker(host: LibraryDialog, change: () => void, blank: () => void): Picker;
  busy(): boolean;
  lock(value: boolean): void;
  failure(area: HTMLElement, error: unknown): void;
  save(mode: Start, source?: Entry, selection?: Selection): Promise<void>;
}

export function startJobResume(view: Preparation) {
  const {target, candidates, active} = view;
  const host = view.open('准备岗位简历', <div className="resume-job-picker-target">
    <div className="resume-target-primary">
      <strong>{target.title}</strong><span className="resume-target-label">目标岗位</span>
    </div>
    {target.company && <p className="resume-target-company">{target.company}</p>}
  </div>);
  const {d, result} = host;
  d.classList.add('resume-name-dialog', 'resume-job-base-dialog');
  const starts = createRef<HTMLFieldSetElement>();
  const copy = createRef<HTMLLabelElement>();
  const select = createRef<HTMLSelectElement>();
  const apply = createRef<HTMLButtonElement>();
  let complete = false;

  // The workbench combobox wraps the native select after mounting. It stays
  // authoritative for mouse and keyboard choices, including when hidden.
  mountDialogParts(host, <>
    <fieldset className="resume-start-options" ref={starts} />
    <label ref={copy}>已有简历<select ref={select} name="source-resume" aria-label="已有简历">
      {candidates.map(item => <option key={item.id} value={item.id}>
        {item.name + '（' + view.versionName(item) + '）'}
      </option>)}
    </select></label>
  </>, <button type="button" ref={apply} className="resume-primary" onClick={confirm}>开始填写</button>,
  () => { modes.dispose(); picker.dispose(); });
  if (active && candidates.some(item => item.id === active)) select.current!.value = active;
  const picker = view.picker(host, syncChoices, () => modes.selectBlank());
  const modes = mountResumeOptions(starts.current!, view.indicate, {
    hasCopies: candidates.length > 0, hasExperiences: picker.hasChoices,
  });

  function syncChoices() {
    const mode = modes.value;
    const fromExperience = mode === 'experience';
    modes.showNote(mode === 'blank');
    copy.current!.hidden = mode !== 'copy';
    select.current!.disabled = mode !== 'copy';
    d.classList.toggle('job-resume-selecting', fromExperience && picker.hasChoices);
    const {valid} = picker.state(fromExperience);
    apply.current!.disabled = fromExperience && !valid;
  }

  async function confirm() {
    if (view.busy()) return;
    const mode = modes.value as Start;
    const source = mode === 'copy' ? candidates.find(item => item.id === select.current!.value) : undefined;
    const selected = mode === 'experience' ? picker.state(true) : null;
    if ((mode === 'copy' && !source) || (selected && !selected.valid)) return;
    view.lock(true);
    const unlock = lockControls(d, false);
    try {
      await view.save(mode, source, selected?.payload);
      complete = true;
      d.close();
    } catch (error) {
      view.failure(result, error);
    } finally {
      view.lock(false);
      unlock();
    }
  }

  starts.current!.addEventListener('change', () => {
    result.textContent = '';
    syncChoices();
  });
  syncChoices();
  d.addEventListener('cancel', event => { if (view.busy()) event.preventDefault(); });
  const heading = d.querySelector('h2')!;
  heading.tabIndex = -1;
  heading.focus({preventScroll:true});
  return new Promise<boolean>(resolve => d.addEventListener('close', () => resolve(complete), {once:true}));
}
