import {NOTE_ICONS as keys,noteDefaults,type NoteIcon as Pattern} from '../../app/note-contract.mjs';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {mountView} from './mount-rows';

type Popover = {hide():void;toggle():void};
type Anchor = (trigger:HTMLElement,panel:HTMLElement,options:{width:number;above:boolean})=>Popover;

// The saved key is part of the archive format. Native paper symbols and
// picker buttons share the same approved two-tone paths and accessible names.
const patterns={
  triangle:{label:'红色三角形',graphic:
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="#f9dce0" stroke="#bd4350" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10.65 4.6a1.55 1.55 0 0 1 2.7 0l7.2 12.5a1.55 1.55 0 0 1-1.35 2.33H4.8a1.55 1.55 0 0 1-1.35-2.33Z"/>
      <path d="m9.5 10.4 2.5-4.3" fill="none" opacity=".52"/>
    </svg>},
  leaf:{label:'绿色叶子',graphic:
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="#d9eee2" stroke="#287a5a" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M19.5 4.5c-7.7-.7-14.3 2.4-14.3 8.6a5.5 5.5 0 0 0 5.6 5.7c6.2 0 9.4-6.5 8.7-14.3Z" strokeWidth="1.7"/>
      <path d="m4.5 20 10.7-10.7" fill="none" strokeWidth="1.4"/>
    </svg>},
  star:{label:'星星',graphic:
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="#faebbc" stroke="#a97616" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m12 3.3 2.65 5.43 6 .88-4.34 4.24 1.02 6-5.33-2.83-5.33 2.83 1.02-6L3.35 9.61l6-.88Z"/>
      <path d="m10.1 9.95 1.9-3.9" fill="none" opacity=".5"/>
    </svg>},
  heart:{label:'爱心',graphic:
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="#f6dce7" stroke="#b64975" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 20s-7.7-4.65-8.55-9.27C2.5 5.64 8.24 3.34 12 7.44c3.76-4.1 9.5-1.8 8.55 3.29C19.7 15.35 12 20 12 20Z"/>
      <path d="M6.3 9.2c.1-1.1 1.06-1.8 2.1-1.5" fill="none" opacity=".5"/>
    </svg>},
  bookmark:{label:'书签',graphic:
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="#e0e7f9" stroke="#526daf" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 3.8h10a1 1 0 0 1 1 1v15.4l-6-3.6-6 3.6V4.8a1 1 0 0 1 1-1Z"/>
      <path d="M9 7.2h6" fill="none" opacity=".6"/>
    </svg>},
} as const;
const symbols=new Map<Pattern,SVGSVGElement>();

export function noteSymbol(host:HTMLElement,key:Pattern) {
  const icon=Object.hasOwn(patterns,key)?key:noteDefaults.icon;
  // Polls and position-only saves should leave the existing SVG mounted.
  if(host.dataset.noteIcon===icon&&host.firstElementChild)return;
  const {label,graphic}=patterns[icon];
  let symbol=symbols.get(icon);
  if(!symbol){
    // A paper may be repainted during polling. Keep only immutable templates,
    // not a React root per paper or a reference to a removed user note.
    const stencil=document.createElement('div');
    const unmount=mountView(stencil,graphic);
    symbol=stencil.firstElementChild!.cloneNode(true) as SVGSVGElement;
    unmount();
    symbols.set(icon,symbol);
  }
  host.replaceChildren(symbol.cloneNode(true));
  host.dataset.noteIcon=icon;
  host.classList.add('note-symbol');
  host.title=label;
}

function Patterns({selected,pick}:{selected:Pattern;pick:(value:Pattern)=>void}){
  return keys.map(key=>{
    const {label,graphic}=patterns[key];
    return <button key={key} type="button" data-icon={key} className="secondary note-symbol"
      aria-label={label} title={label} aria-pressed={key===selected} onClick={()=>pick(key)}>
      {graphic}
    </button>;
  });
}

export function noteIconPalette(parent:HTMLElement,trigger:HTMLElement,initial:Pattern,
  choose:(icon:Pattern)=>unknown,anchor:Anchor) {
  const picker=document.createElement('div');
  picker.className='note-icon-picker';
  picker.role='group';
  picker.setAttribute('aria-label','图案');
  parent.append(picker);
  const root=createRoot(picker);
  let selected=initial;
  function paint(value:Pattern){
    selected=value;
    flushSync(()=>root.render(<Patterns selected={selected} pick={pick}/>));
  }
  function pick(value:Pattern){
    paint(value);
    picker.dispatchEvent(new Event('input',{bubbles:true}));
  }
  Object.defineProperty(picker,'value',{get:()=>selected,set:paint});
  paint(initial);
  const popup=anchor(trigger,picker,{width:236,above:false});
  picker.addEventListener('input',async()=>{
    popup.hide();
    trigger.focus({preventScroll:true});
    await choose(selected);
    if(document.activeElement===document.body&&trigger.checkVisibility()&&
      !('disabled' in trigger&&trigger.disabled))trigger.focus({preventScroll:true});
  });
  picker.addEventListener('keydown',event=>{
    if(event.key!=='Escape')return;
    event.preventDefault();
    event.stopPropagation();
    popup.hide();
    trigger.focus({preventScroll:true});
  });
  return {
    get value(){return selected;},
    hide:popup.hide,
    dispose(){root.unmount();},
    toggle(value:Pattern){
      paint(value);
      popup.toggle();
      if(picker.matches(':popover-open'))picker.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus({preventScroll:true});
    }
  };
}
