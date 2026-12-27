import {useLayoutEffect, useRef, useState} from 'react';
import type {CSSProperties, PointerEvent} from 'react';
import {hexOf, hsv, normalizeHex} from './colors';

const unit = (value: number) => Math.max(0, Math.min(1, value));
const arrows: Record<string, ['s' | 'v', number]> = {
  ArrowLeft: ['s', -.01], ArrowRight: ['s', .01], ArrowDown: ['v', -.01], ArrowUp: ['v', .01],
};

interface Props {
  initial: string;
  save(hex: string): void;
  close(): void;
}

// Keep invalid text local. The last valid color still drives the plane and sample.
export function ColorPicker({initial, save, close}: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState(() => hsv(initial));
  const [code, setCode] = useState(() => hexOf(selected).toUpperCase());
  const valid = normalizeHex(code);

  useLayoutEffect(() => input.current?.focus({preventScroll:true}), []);

  function paint(next: typeof selected) {
    setSelected(next);
    setCode(hexOf(next).toUpperCase());
  }

  function pick(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    paint({
      h: selected.h,
      s: unit((event.clientX - box.left) / box.width),
      v: 1 - unit((event.clientY - box.top) / box.height),
    });
  }

  return <form className="appearance-picker" onKeyDown={event => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    close();
  }} onSubmit={event => {
    event.preventDefault();
    if (valid) {save(valid); close();}
  }}>
    <div className="picker-controls">
      <label>HEX<input ref={input} required spellCheck={false} aria-invalid={!valid}
        value={code} onChange={event => {
          const value = event.currentTarget.value;
          const hex = normalizeHex(value);
          setCode(value);
          if (hex) setSelected(hsv(hex));
        }}/></label>
      <span className="picker-sample" style={{backgroundColor:hexOf(selected)}}/>
    </div>
    <div className="picker-work">
      <div className="picker-plane" tabIndex={0} role="group" aria-label="饱和度与亮度"
        style={{'--hue':selected.h} as CSSProperties}
        onPointerDown={event => {
          if (event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          pick(event);
        }}
        onPointerMove={event => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) pick(event);
        }}
        onKeyDown={event => {
          const move = arrows[event.key];
          if (!move) return;
          event.preventDefault();
          const [axis, delta] = move;
          paint({...selected, [axis]:unit(selected[axis] + delta)});
        }}>
        <span className="picker-cursor"
          style={{left:selected.s * 100 + '%', top:(1 - selected.v) * 100 + '%'}}/>
      </div>
      <input className="picker-hue" type="range" min="0" max="360" aria-label="色相"
        value={selected.h} onChange={event => paint({...selected, h:event.currentTarget.valueAsNumber})}/>
    </div>
    <div className="picker-footer">
      <button type="button" className="secondary" onClick={close}>取消</button>
      <button type="submit" className="primary" disabled={!valid}>确定</button>
    </div>
  </form>;
}
