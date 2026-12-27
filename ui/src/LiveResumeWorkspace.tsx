import {createRef} from 'react';
import {createPortal} from 'react-dom';
import {mountView} from './mount-rows';
import {ResetZoomMark} from './ResumeZoom';

type Workspace = {
  columns: HTMLElement;
  controls: HTMLElement;
  preview: HTMLElement;
  scroll: HTMLElement;
  getScale(): number;
  setScale(value: number): void;
  isFitPage(): boolean;
  layout(): void;
  resizable?: boolean;
};
type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
type Pane = 'edit' | 'preview';

function installPanes({columns, controls, scroll, layout}: Workspace) {
  columns.classList.add('resume-fixed-columns');
  columns.dataset.pane = 'edit';
  let editing: {input: Field; key: string} | null = null;
  let needsAnchor = false, editTop = 0;
  let caret: [number, number | null, 'forward' | 'backward' | 'none' | null] | null = null;
  function remember(event: Event) {
    const input = event.target as Field;
    const section = input.closest<HTMLElement>('[data-module]');
    if (!section || !input.matches('input:not([type=checkbox]):not([type=file]),textarea,select')) return;
    if (editing?.input !== input || event.type === 'input') needsAnchor = true;
    editing = {input, key: section.dataset.module!};
  }
  controls.addEventListener('focusin', remember);
  controls.addEventListener('input', remember);

  const tabs = document.createElement('div');
  tabs.className = 'resume-fixed-tabs';
  tabs.setAttribute('role','group');
  tabs.setAttribute('aria-label','简历工作区');
  columns.before(tabs);
  function activate(key: Pane, button: HTMLButtonElement) {
    if (key === columns.dataset.pane) return;
    const input = editing?.input;
    const valid = input?.isConnected && controls.contains(input);
    if (key === 'preview') {
      editTop = controls.scrollTop;
      caret = valid && 'selectionStart' in input && input.selectionStart != null
        ? [input.selectionStart, input.selectionEnd, input.selectionDirection] : null;
    }
    columns.dataset.pane = key;
    for (const other of tabs.children) other.setAttribute('aria-pressed', String(other === button));
    layout();
    if (key === 'preview' && valid && needsAnchor) {
      const module = editing!.key;
      const target = scroll.querySelector(module === 'basics'
        ? '.resume-identity' : '[data-resume-section="' + CSS.escape(module) + '"]');
      if (target) scroll.scrollTop += target.getBoundingClientRect().top - scroll.getBoundingClientRect().top - scroll.clientTop - 8;
      needsAnchor = false;
    }
    if (key === 'edit' && valid) {
      input.focus({preventScroll:true});
      if (caret && 'setSelectionRange' in input) input.setSelectionRange(caret[0], caret[1], caret[2]!);
      controls.scrollTop = editTop;
    }
  }
  mountView(tabs, <>
    <button type="button" aria-pressed="true" onClick={e => activate('edit',e.currentTarget)}>填写简历</button>
    <button type="button" aria-pressed="false" onClick={e => activate('preview',e.currentTarget)}>A4 预览</button>
  </>);
}

function installSplit({columns, controls, layout, resizable = true}: Workspace) {
  const splitter = resizable ? document.createElement('div') : null;
  if (splitter) {
    splitter.className = 'resume-splitter live-split';
    splitter.tabIndex = 0;
    splitter.role = 'separator';
    splitter.setAttribute('aria-label','调整编辑与预览区域');
    splitter.setAttribute('aria-valuemin','25');
    splitter.setAttribute('aria-valuemax','70');
    controls.after(splitter);
  }
  let ratio = resizable ? 38 : 44;
  if (resizable) try {
    ratio = Math.max(25,Math.min(70,Number(localStorage.getItem('career-resume-split')) || 38));
  } catch { /* Local storage is optional. */ }
  const narrow = () => innerWidth <= 900;
  function setRatio(value: number) {
    ratio = resizable ? Math.max(25,Math.min(70,value)) : 44;
    columns.style.setProperty('--resume-editor-ratio',ratio + '%');
    splitter?.setAttribute('aria-valuenow', String(Math.round(ratio)));
    splitter?.setAttribute('aria-orientation', narrow() ? 'horizontal' : 'vertical');
    if (resizable) try { localStorage.setItem('career-resume-split',String(ratio)); } catch { /* Keep the current layout. */ }
    layout();
  }
  if (splitter) {
    splitter.onpointerdown = e => {
      if (e.button !== 0) return;
      splitter.setPointerCapture(e.pointerId);
      splitter.dataset.dragging = 'true';
      splitter.focus({preventScroll:true});
      e.preventDefault();
    };
    splitter.onpointermove = e => {
      if (!splitter.hasPointerCapture(e.pointerId)) return;
      const r = columns.getBoundingClientRect(), css = getComputedStyle(columns);
      const start = narrow() ? r.top + parseFloat(css.paddingTop) : r.left + parseFloat(css.paddingLeft);
      const size = narrow()
        ? columns.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom)
        : columns.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
      if (size > 0) setRatio(((narrow() ? e.clientY : e.clientX) - start - 6) / size * 100);
    };
    const end = (e: PointerEvent) => {
      delete splitter.dataset.dragging;
      if (e?.pointerId != null && splitter.hasPointerCapture(e.pointerId)) splitter.releasePointerCapture(e.pointerId);
    };
    splitter.onpointerup = splitter.onpointercancel = splitter.onlostpointercapture = end;
    splitter.onkeydown = e => {
      const direction = ['ArrowLeft','ArrowUp'].includes(e.key) ? -1 : ['ArrowRight','ArrowDown'].includes(e.key) ? 1 : 0;
      if (direction) { e.preventDefault(); setRatio(ratio + direction * (e.shiftKey ? 5 : 1)); }
      if (e.key === 'Home') { e.preventDefault(); setRatio(25); }
      if (e.key === 'End') { e.preventDefault(); setRatio(70); }
    };
  }
  return () => setRatio(ratio);
}

function installSliderTip(slider: HTMLInputElement, tip: HTMLSpanElement) {
  let tipTimer: number | undefined, adjusting = false;
  function closeTip() {
    clearTimeout(tipTimer);
    adjusting = false;
    if (tip.matches(':popover-open')) tip.hidePopover();
  }
  function showTip() {
    if (!slider.isConnected || !slider.getClientRects().length) return;
    clearTimeout(tipTimer);
    tip.textContent = slider.value + '%';
    if (!tip.matches(':popover-open')) tip.showPopover();
    const rect = slider.getBoundingClientRect();
    const fraction = (Number(slider.value) - Number(slider.min)) / (Number(slider.max) - Number(slider.min));
    const x = rect.left + 8 + fraction * Math.max(0, rect.width - 16), half = tip.offsetWidth / 2;
    tip.style.left = Math.max(half + 2, Math.min(innerWidth - half - 2,x)) + 'px';
    tip.style.top = Math.max(2,rect.top - tip.offsetHeight - 4) + 'px';
  }
  function releaseTip() {
    adjusting = false;
    clearTimeout(tipTimer);
    tipTimer = window.setTimeout(closeTip,850);
  }
  slider.addEventListener('pointerdown', () => { adjusting = true; showTip(); });
  slider.addEventListener('pointerup', releaseTip);
  slider.addEventListener('pointercancel', closeTip);
  slider.addEventListener('blur', closeTip);
  slider.addEventListener('keydown', e => {
    if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','PageUp','PageDown'].includes(e.key)) {
      adjusting = true;
      showTip();
    }
  });
  slider.addEventListener('keyup', () => { if (adjusting) releaseTip(); });
  return () => { showTip(); if (!adjusting) releaseTip(); };
}

function installZoom({preview, getScale, setScale, isFitPage}: Workspace) {
  // Move the existing identity and count so the document renderer keeps its references.
  const head = preview.querySelector('header')!;
  head.classList.add('resume-preview-toolbar-clean');
  const identity = document.createElement('div');
  identity.className = 'resume-preview-identity';
  head.append(identity);
  identity.append(head.querySelector('strong')!);
  const zoom = document.createElement('div');
  zoom.className = 'resume-continuous-zoom resume-zoom-controls-clean';
  zoom.role = 'group';
  zoom.setAttribute('aria-label','预览缩放');
  head.append(zoom);
  zoom.append(head.querySelector('#resume-page-count')!);
  const stepper = document.createElement('div');
  stepper.className = 'resume-zoom-stepper';
  zoom.append(stepper);
  const decrease = createRef<HTMLButtonElement>(), increase = createRef<HTMLButtonElement>();
  const field = createRef<HTMLInputElement>(), range = createRef<HTMLInputElement>(), tip = createRef<HTMLSpanElement>();
  const limits = {min: 50, max: 150, step: 1};
  mountView(stepper, <>
    <button ref={decrease} type="button" className="secondary" aria-label="缩小 5%" onClick={() => scale(getScale()-.05)}>−</button>
    <input ref={field} type="number" {...limits} aria-label="预览缩放百分比"/>
    <span>%</span>
    <button ref={increase} type="button" className="secondary" aria-label="放大 5%" onClick={() => scale(getScale()+.05)}>＋</button>
    {createPortal(<>
      <input ref={range} type="range" {...limits} aria-label="连续缩放"/>
      <span ref={tip} className="resume-slider-value" popover="manual" aria-hidden="true"/>
      <button type="button" className="secondary resume-zoom-reset-clean" aria-label="重置缩放至 100%" title="重置缩放至 100%" onClick={() => scale(1)}>
        <ResetZoomMark/>
      </button>
    </>,zoom)}
  </>);
  const percent = field.current!, slider = range.current!;
  const showValue = installSliderTip(slider, tip.current!);
  function scale(value: number) {
    setScale(Math.max(Number(percent.min)/100, Math.min(1.5,Math.round(value*100)/100)));
    sync(true);
  }
  function sync(force: boolean | Event = false) {
    percent.setCustomValidity('');
    const value = String(Math.round(getScale()*100));
    if (isFitPage()) percent.min = slider.min = String(Math.min(50,Number(value)));
    if (force === true || document.activeElement !== percent) percent.value = value;
    slider.value = value;
    decrease.current!.disabled = Number(value) <= Number(percent.min);
    increase.current!.disabled = Number(value) >= 150;
  }
  // Commit percentages on native change; the slider follows each input event.
  percent.onchange = () => {
    const value = Number(percent.value);
    if (!Number.isFinite(value) || value < Number(percent.min) || value > 150) {
      percent.setCustomValidity('请选择'+percent.min+'%到150%');
      percent.reportValidity();
      sync(true);
      return;
    }
    percent.setCustomValidity('');
    scale(value/100);
  };
  slider.oninput = () => { scale(Number(slider.value)/100); showValue(); };
  return sync;
}

// One editor and document model survive tab switches, drags and zoom changes.
export function installLiveResume(options: Workspace) {
  const layout = installSplit(options);
  if (options.resizable === false) installPanes(options);
  const sync = installZoom(options);
  options.columns.addEventListener('resume-preview-updated',sync);
  addEventListener('resize',layout);
  layout();
  sync();
  return {sync};
}
