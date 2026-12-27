import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import type {SelectionCriteria} from '../../app/matching-contract.ts';

type Scope = SelectionCriteria['scope'];
const labels: Record<Scope, string> = {
  all: '全部岗位',
  saved: '已收藏',
  followed: '跟进中',
};

function ScopeOptions({initial}: {initial: Scope}) {
  return <>
    <legend>筛选范围</legend>
    {Object.entries(labels).map(([value,label]) =>
      <label key={value}>
        <input type="radio" name="match-scope" value={value}
          ref={node => { if (node) node.checked = initial === value; }} />
        <span>{label}</span>
      </label>
    )}
  </>;
}

// Native radios retain focus, keyboard movement and the form's input/change order.
// The marker moves between labels, independently of React's option nodes.
export function mountMatchingScope(
  fieldset: HTMLFieldSetElement, initial: Scope, reducedMotion: () => boolean,
) {
  const root = createRoot(fieldset);
  flushSync(() => root.render(<ScopeOptions initial={initial}/>));
  const inputs = Array.from(fieldset.querySelectorAll('input'));
  const stop = installScopeIndicator(fieldset, reducedMotion);
  return {
    inputs,
    read: () => inputs.find(input => input.checked)?.value ?? 'all',
    release() {
      stop?.();
      root.unmount();
    },
  };
}

function installScopeIndicator(fieldset: HTMLFieldSetElement, reducedMotion: () => boolean) {
  const selected = fieldset.querySelector<HTMLInputElement>('input:checked');
  if (!selected || !CSS.supports('anchor-scope: --scope-ring')) return;

  const dot = document.createElement('i');
  dot.className = 'match-scope-dot';
  dot.setAttribute('aria-hidden', 'true');
  let frame = 0, size = 1, offset = 0, shape = 1;

  function paint(radio: HTMLInputElement, scale = 1, dx = 0, squash = 1) {
    if (dot.parentElement !== radio.parentElement) radio.parentElement!.append(dot);
    size = scale;
    offset = dx;
    shape = squash;
    dot.style.transform = `translateX(${dx}px) scale(${scale * squash}, ${scale * (1 + (1 - squash) * 0.6)})`;
  }
  function smooth(progress: number) {
    const t = Math.max(0, Math.min(1, progress));
    return t * t * (3 - 2 * t);
  }

  paint(selected);
  fieldset.classList.add('has-scope-dot');
  const move = (event: Event) => {
    if (!(event.target instanceof HTMLInputElement)) return;
    const target = event.target;
    const from = dot.parentElement!.querySelector('input')!;
    cancelAnimationFrame(frame);
    if (target === from || reducedMotion()) {
      paint(target);
      return;
    }

    const direction = Math.sign(target.getBoundingClientRect().x - from.getBoundingClientRect().x);
    const start = performance.now(), startSize = size, startOffset = offset, startShape = shape;
    function tick(now: number) {
      if (!fieldset.isConnected) return;
      const elapsed = (now - start) / 285;
      if (elapsed >= 1 || reducedMotion()) {
        paint(target);
        return;
      }
      if (elapsed < 0.27) {
        const p = smooth(elapsed / 0.27);
        paint(from, startSize * (1 - p), startOffset * (1 - p) + direction * 1.2 * p, startShape + (1 - startShape) * p);
      } else {
        const p = (elapsed - 0.27) / 0.73;
        const contact = smooth(p / 0.45) * (1 - smooth((p - 0.60) / 0.40));
        paint(target, smooth(p / 0.55), -direction * 2.4 * (1 - smooth(p / 0.62)), 1 - 0.17 * contact);
      }
      frame = requestAnimationFrame(tick);
    }
    tick(start);
  };
  fieldset.addEventListener('change', move);
  return () => {
    fieldset.removeEventListener('change', move);
    cancelAnimationFrame(frame);
    dot.remove();
  };
}
