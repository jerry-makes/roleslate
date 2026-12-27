import type {Step} from '../../app/public/product-tour-sections.mjs';

export type PageStep=Step & {demo?:string;choiceMenu?:boolean};
export type PageLesson=PageStep & {page:string};

export function tourTarget(selector:string, allowDisabled = false) {
  return Array.from(document.querySelectorAll<HTMLElement>(selector)).find(node =>
    node.getClientRects().length && node.checkVisibility() && (allowDisabled || !node.matches(':disabled')) && !node.closest('[aria-disabled=true],[hidden],[inert],dialog:not([open])'));
}

export function createResumeTour(normalSteps:PageLesson[], restoreZoom:()=>boolean, emptyLessons:PageLesson[]) {
  const main = document.querySelector('main')!;
  const empty = main.dataset.tourInventory === 'resume' && main.dataset.tourCount === '0' &&
    Boolean(document.getElementById('resume-empty')) && !main.querySelector('[data-load-error="true"],[aria-busy="true"]');
  const steps = empty ? emptyLessons : normalSteps;
  const example = {role:'产品运营', reference:false, saved:false};
  const columns = document.querySelector<HTMLElement>('.resume-editor-columns');
  const tabs = document.querySelector('.resume-fixed-tabs');
  const initialPane = columns?.dataset.pane;
  const folds = new Set<HTMLDetailsElement>();
  const positions = new Map<Element,[number,number]>();
  const remember = (node:Element|null) => {
    for (; node; node = node.parentElement) {
      if (!positions.has(node) && (node.scrollHeight > node.clientHeight || node.scrollWidth > node.clientWidth))
        positions.set(node, [node.scrollLeft, node.scrollTop]);
    }
  };
  for (const node of document.querySelectorAll('#resume-controls,#resume-preview-scroll,#resume-empty,#page-tour')) remember(node);

  function showPane(pane?:string) {
    if (!pane || !tabs?.checkVisibility() || columns!.dataset.pane === pane) return;
    const button = tabs.querySelector<HTMLButtonElement>('button[aria-pressed="false"]');
    if (button) button.click();
  }
  function prepare(step:PageStep) {
    showPane(step.pane);
    const target = document.querySelector(step.target);
    if (!target) return;
    remember(target);
    const box = target.closest<HTMLDetailsElement>('details.resume-module');
    if (box && !box.open && !target.closest('summary')) {
      box.open = true;
      folds.add(box);
    }
    if (target.checkVisibility()) target.scrollIntoView({behavior:'instant',block:'center',inline:'nearest'});
  }
  function restore() {
    if (!restoreZoom()) return;
    for (const box of folds) if (box.isConnected) box.open = false;
    showPane(initialPane);
    for (const [node, [left,top]] of positions)
      if (node.isConnected) node.scrollTo({left,top,behavior:'instant'});
  }
  return {steps, prepare, restore, example, empty};
}

export function stepClickCue(step:PageStep, signal:AbortSignal) {
  let nextButton:HTMLElement|undefined, marked:HTMLElement|null|undefined, used = false;
  const mark = (node:HTMLElement|null) => {
    if (marked === node) return;
    marked?.removeAttribute('data-tour-click-cue');
    marked = node;
    marked?.setAttribute('data-tour-click-cue', '');
  };
  const update = () => {
    if (signal.aborted || !nextButton) return;
    const action = step.clickCue && !used && tourTarget(step.target);
    const canAct = action && action.matches('button,summary,[role=button],[role=tab]') &&
      !action.matches('[aria-selected=true],[aria-pressed=true],details[open] > summary') &&
      !(step.openNext && tourTarget(step.openNext));
    mark(canAct ? action : nextButton);
  };
  if (step.clickCue) {
    const region = tourTarget(step.target)?.closest('main') ?? document.body;
    const observer = new MutationObserver(update);
    observer.observe(region, {subtree:true, childList:true, attributes:true,
      attributeFilter:['class','style','disabled','aria-disabled','aria-pressed','aria-selected','hidden','inert','open','aria-expanded']});
    document.addEventListener('click', event => {
      if (!marked || marked === nextButton || !event.composedPath().includes(marked)) return;
      used = true;
      observer.disconnect();
      queueMicrotask(update);
    }, {capture:true, signal});
    window.addEventListener('resize', update, {signal});
    signal.addEventListener('abort', () => observer.disconnect(), {once:true});
  }
  signal.addEventListener('abort', () => mark(null), {once:true});
  return (button:HTMLElement) => { nextButton = button; update(); };
}

export function waitForTarget(selector:string, signal:AbortSignal, timeout = 1600, allowDisabled = false) {
  if (signal.aborted) return Promise.resolve(false);
  if (tourTarget(selector, allowDisabled)) return Promise.resolve(true);
  return new Promise<boolean>(resolve => {
    const finish = (found:boolean) => {
      clearTimeout(timer);
      observer.disconnect();
      signal.removeEventListener('abort', cancel);
      resolve(found);
    };
    const cancel = () => finish(false);
    const observer = new MutationObserver(() => { if (tourTarget(selector, allowDisabled)) finish(true); });
    const timer = setTimeout(cancel, timeout);
    signal.addEventListener('abort', cancel, {once:true});
    observer.observe(document.body, {subtree:true, childList:true, attributes:true, attributeFilter:['hidden','disabled','aria-disabled','open','inert','data-page-read','class','style','aria-busy']});
  });
}

export function restoreTourFocus(opener?:HTMLElement|null) {
  const target = opener?.isConnected && opener.checkVisibility() ? opener :
    tourTarget('main h1, .overview-intro h2, main h2, main, #main-scroll');
  if (!target) return;
  if (!target.matches('button,a[href],select,input,textarea,[tabindex]')) target.tabIndex = -1;
  target.focus({preventScroll:true});
}
