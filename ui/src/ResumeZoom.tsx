import {createRef} from 'react';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';

type Options = {
  workspace: boolean;
  hideIdentity: boolean;
  reading: boolean;
  initial: number;
  min: number;
  max: number;
  base: number;
  step: (direction: -1 | 1) => void;
  manual: (percent: number) => void;
  invalid: () => void;
  fitWidth: () => void;
  reset: () => void;
};

export function ResetZoomMark() {
  return <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M3 11a9 9 0 1 1 2 7M3 4v7h7" fill="none" stroke="currentColor" strokeWidth="1.7"
      strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

function controls() {
  return {
    less: createRef<HTMLButtonElement>(), more: createRef<HTMLButtonElement>(),
    percent: createRef<HTMLInputElement>(), range: createRef<HTMLInputElement>(),
    fit: createRef<HTMLButtonElement>(), actual: createRef<HTMLButtonElement>(),
    announced: createRef<HTMLOutputElement>(), pages: createRef<HTMLSpanElement>(),
  };
}

function ResumeZoom({refs, options}: {refs: ReturnType<typeof controls>, options: Options}) {
  const {workspace, reading, initial, min, max, step, manual, fitWidth, reset} = options;
  const action = {type: 'button', className: 'secondary small'} as const;
  const limit = {min, max, step: 1, defaultValue: initial};
  const stepper = <>
    <button {...action} ref={refs.less} aria-label="缩小只读简历" onClick={() => step(-1)}>−</button>
    <input ref={refs.percent} type="number" {...limit} aria-label="只读简历缩放百分比" />
    <span>%</span>
    <button {...action} ref={refs.more} aria-label="放大只读简历" onClick={() => step(1)}>+</button>
  </>;
  const slider = <input type="range" {...limit} aria-label="只读简历连续缩放" ref={refs.range}
    onInput={event => manual(Number(event.currentTarget.value))} />;
  const presets = <>
    <button {...action} ref={refs.fit} aria-label="适配简历宽度" hidden={workspace} onClick={fitWidth}>适配宽度</button>
    <button type="button" ref={refs.actual} onClick={reset}
      className={workspace ? 'secondary small resume-zoom-reset-clean' : 'secondary small'}
      title={workspace ? '重置缩放至 100%' : undefined} aria-label={workspace ? '重置缩放至 100%' : '按原尺寸阅读简历'}>
      {workspace ? <ResetZoomMark/> : '100%'}
    </button>
  </>;
  return <>
    {workspace ? <>
      {!options.hideIdentity && <div className="resume-preview-identity"><strong>A4 预览</strong></div>}
      <div className="resume-zoom-controls-clean">
        <span ref={refs.pages} className="resume-page-count" aria-label="页数尚未读取">— 页</span>
        <div className="resume-zoom-stepper">{stepper}</div>
        {slider}{presets}
      </div>
    </> : reading ? <>
      <div className="resume-zoom-adjust"><div className="resume-zoom-step">{stepper}</div>{slider}</div>
      <div className="resume-zoom-presets">{presets}</div>
    </> : <>{stepper}{slider}{presets}</>}
    <output className="visually-hidden" aria-live="polite" ref={refs.announced} />
  </>;
}

export function mountResumeZoom(host: HTMLDivElement, options: Options) {
  const {base, min, max, workspace, reading, invalid, manual} = options;
  host.dataset.baseScale = String(base);
  if (workspace) host.classList.add('resume-preview-toolbar-clean');
  else if (reading) host.classList.add('resume-reading-zoom');
  const root = createRoot(host);
  const refs = controls();
  flushSync(() => root.render(<ResumeZoom refs={refs} options={options} />));
  const percent = refs.percent.current!, slider = refs.range.current!;
  const actual = refs.actual.current!, fit = refs.fit.current!;
  const less = refs.less.current!, more = refs.more.current!;
  const pageCount = refs.pages.current, announced = refs.announced.current!;
  for (const control of [less, more, percent, slider, fit, actual]) control.disabled = true;

  // Native change commits the number on blur. React onChange would rescale after each digit.
  percent.onchange = () => {
    const value = Number(percent.value);
    if (!Number.isFinite(value) || value < min || value > max) {
      percent.setCustomValidity('请选择' + min + '%到' + max + '%');
      percent.reportValidity();
      invalid();
      return;
    }
    manual(value);
  };

  return {
    update(scale: number, fitMode: boolean, ready: boolean, forceInput: boolean) {
      const shown = String(Math.round(scale / base * 100));
      percent.setCustomValidity('');
      if (forceInput || document.activeElement !== percent) percent.value = shown;
      slider.value = shown;
      announced.textContent = shown + '%';
      for (const control of [percent, slider, fit, actual]) control.disabled = !ready;
      less.disabled = !ready || scale <= min / 100 * base + .0001;
      more.disabled = !ready || scale >= max / 100 * base - .0001;
      fit.setAttribute('aria-pressed', String(fitMode));
      actual.setAttribute('aria-pressed', String(!fitMode && Math.abs(scale - base) < .001));
    },
    count(sheet: HTMLElement) {
      if (!pageCount) return;
      const pages = sheet.dataset.pages || sheet.querySelectorAll('.resume-paper').length || 1;
      pageCount.textContent = pages + ' 页';
      pageCount.setAttribute('aria-label', '共 ' + pages + ' 页');
    },
    dispose() {
      percent.onchange = null;
      root.unmount();
    },
  };
}
