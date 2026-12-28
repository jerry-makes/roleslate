import {marks} from '../../app/wayfinding.mjs';

export type MarkName = keyof typeof marks;

// The visible heading is the accessible name. The graphic is decorative.
export function Wayfinding({name, tab=false}: {name: MarkName; tab?: boolean}) {
  const {tone, paths}=marks[name];
  return <svg className={tab?'mj-icon':'section-mark'} viewBox="0 0 24 24" data-mark={name}
    data-tone={tone} aria-hidden="true" focusable="false" width={tab?16:'1em'} height={tab?16:'1em'}>
    {Object.entries(paths).map(([part,d])=><path key={part} data-layer={part} d={d}/>)}
  </svg>;
}

// Pages that still use native DOM controls draw the same, fixed set of paths.
export function createMark(name: MarkName, style: 'section-mark'|'tab-mark'|'mail-icon'='section-mark'){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  const {tone, paths}=marks[name];
  svg.setAttribute('class',style);
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');
  svg.setAttribute('focusable','false');
  svg.dataset.mark=name;
  svg.dataset.tone=tone;
  for (const [part,d] of Object.entries(paths)){
    const path=document.createElementNS('http://www.w3.org/2000/svg','path');
    path.setAttribute('d',d);
    path.dataset.layer=part;
    svg.append(path);
  }
  return svg;
}
