import {createRef} from 'react';
import {createPortal, flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import type {ReactNode} from 'react';
import type {OverviewHost} from './settings-contract';

type Indicator = (group: HTMLElement) => void;
type Preference = Parameters<OverviewHost['choose']>[0];
type Option = readonly [value: string, label: string];
type Mode = 'blank' | 'reference' | 'copy' | 'experience';

// Keep selection in the native group. This lets the host lock the form and
// the existing indicator follow keyboard or programmatic changes in place.
function RadioList({name, items, initial, caption = label => label, note}: {
  name: string;
  items: readonly Option[];
  initial: string;
  caption?(label: string): ReactNode;
  note?: {value: string; id: string; text: string};
}) {
  return items.map(([value, label]) => {
    const detail = note?.value === value ? note : undefined;
    return <label key={value}>
      <input type="radio" name={name} value={value} defaultChecked={value === initial}
        aria-label={detail ? label : undefined} aria-describedby={detail?.id}/>
      <span>{caption(label)}{detail && <small id={detail.id}>{detail.text}</small>}</span>
    </label>;
  });
}

export function mountPreferenceOptions(panel: HTMLElement, footer: HTMLElement,
  {name, title, value, options, apply}: Preference, indicate: Indicator, dismiss: () => void) {
  const root = createRoot(panel);
  const group = createRef<HTMLDivElement>();
  function confirm() {
    if (footer.closest('dialog')?.dataset.closing) return;
    const selected = group.current?.querySelector<HTMLInputElement>('input:checked')?.value;
    const choice = options.find(([id]) => id === selected);
    if (choice && choice[0] !== value) apply(choice[0]);
    dismiss();
  }
  flushSync(() => root.render(<>
    <div className="settings-choice-options" role="radiogroup" aria-label={title} ref={group}>
      <RadioList name={'preference-' + name} items={options} initial={value}/>
    </div>
    {createPortal(<button type="button" className="primary" onClick={confirm}>确定</button>, footer)}
  </>));
  indicate(group.current!);
  return {
    focus() { group.current?.querySelector<HTMLInputElement>('input:checked')?.focus({preventScroll:true}); },
    dispose() { root.unmount(); },
  };
}

const standalone: Option[] = [['blank','空白简历'], ['reference','参考结构（含可编辑示例）']];
const jobOptions: Option[] = [['experience','从我的经历带入'], ['blank','直接填写']];
const blankNote = {
  value:'blank', id:'resume-blank-note', text:'手填内容只保存在这份简历里，不会加入“我的经历”。',
};

type JobOptions = {hasCopies: boolean; hasExperiences: boolean};

export function ResumeOptions({job}: {job?: JobOptions}) {
  const initial: Mode = job?.hasCopies ? 'copy' : job?.hasExperiences ? 'experience' : 'blank';
  const items: Option[] = !job ? standalone : job.hasCopies
    ? [['copy', '用已有简历做一份'], ...jobOptions] : jobOptions;
  return <>
    <legend>开始方式</legend>
    <RadioList name={job ? 'job-resume-start' : 'resume-start'} items={items}
      initial={initial} caption={label => <strong>{label}</strong>} note={job ? blankNote : undefined}/>
  </>;
}

export function mountResumeOptions(group: HTMLFieldSetElement, indicate: Indicator, job?: JobOptions) {
  const root = createRoot(group);
  flushSync(() => root.render(<ResumeOptions job={job} />));
  indicate(group);
  return {
    get value() { return group.querySelector<HTMLInputElement>('input:checked')?.value; },
    showNote(visible: boolean) {
      const hint = group.querySelector<HTMLElement>('#resume-blank-note');
      if (hint) hint.hidden = !visible;
    },
    selectBlank() {
      const blank = group.querySelector<HTMLInputElement>('input[value=blank]');
      blank?.click();
      blank?.focus();
    },
    dispose() { root.unmount(); },
  };
}
