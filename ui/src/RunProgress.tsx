import {createRef, type RefObject} from 'react';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';

type Band = readonly [label: string, floor: number, limit: number];
export type Bands = Readonly<Record<string, Band>>;
export interface ProgressPlacement {
  parent?: HTMLElement;
  phases: Bands;
  completeLabel: string;
}

function Meter({label, fill}: {label: string; fill: RefObject<HTMLElement | null>}) {
  return <>
    <strong>{label}</strong>
    <span className="analysis-run-track"><i ref={fill}/></span>
  </>;
}

// A completed meter may move from the running form to the review header.
// Keep its host and fill node intact across title changes and reparenting.
export function createRunProgress(button: HTMLElement | null, options: ProgressPlacement) {
  const {parent, phases, completeLabel} = options;
  const bar = document.createElement('span');
  bar.className = 'analysis-run-progress';
  bar.setAttribute('role', 'progressbar');
  bar.hidden = true;
  const view = createRoot(bar);
  const ref = createRef<HTMLElement>();
  function render(label: string) {
    flushSync(() => view.render(<Meter label={label} fill={ref}/>));
  }
  render('');
  const fill = ref.current!;
  if (parent) parent.append(bar);
  else button!.after(bar);

  let timer: number | undefined;
  let phase: string | null = null;
  let value = 0, from = 0, since = 0;

  function title(text: string) {
    render(text);
    bar.setAttribute('aria-label', text);
  }

  // Only phase transitions render React. Keep interpolated paint out of state.
  function draw() {
    if (!bar.isConnected || phase === null || !phases[phase]) return;
    const [, floor, limit] = phases[phase], age = performance.now() - since;
    const target = floor + (limit - floor) * (1 - Math.exp(-age / 12000));
    value = Math.max(value, Math.min(.95, from + (target - from) * Math.min(1, age / 900)));
    fill.style.transform = 'scaleX(' + value + ')';
    if (limit - value > .0005) timer = window.setTimeout(draw, 160);
  }

  function reset() {
    clearTimeout(timer);
    phase = null;
    value = 0;
    bar.hidden = true;
    if (button) button.hidden = false;
    fill.style.transition = 'none';
    fill.style.transform = 'scaleX(0)';
  }

  function set(next?: string | null) {
    if (!next) {
      if (phase && phase !== 'complete') reset();
      return;
    }
    if (!Object.hasOwn(phases, next) || next === phase) return;
    if (phase === 'complete') reset();
    clearTimeout(timer);
    from = value;
    since = performance.now();
    phase = next;
    bar.hidden = false;
    if (button) button.hidden = true;
    if (fill.style.transition) {
      fill.getBoundingClientRect();
      fill.style.removeProperty('transition');
    }
    title(phases[next][0]);
    draw();
  }

  function complete(previous = value, holdMs = 500) {
    clearTimeout(timer);
    phase = 'complete';
    bar.hidden = false;
    if (button) button.hidden = false;
    fill.style.transition = 'none';
    fill.style.transform = 'scaleX(' + previous + ')';
    fill.getBoundingClientRect();
    fill.style.removeProperty('transition');
    title(completeLabel);
    fill.style.transform = 'scaleX(1)';
    timer = window.setTimeout(reset, holdMs);
  }
  return {
    element: bar, set, reset, complete,
    get value() { return phase && phase !== 'complete' ? value : null; }
  };
}
