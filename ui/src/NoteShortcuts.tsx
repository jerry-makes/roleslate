import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';

interface Paper {
  element: HTMLElement;
  body: HTMLElement;
  text: HTMLTextAreaElement;
  actions: HTMLElement;
  editor: HTMLElement;
  toggle: HTMLButtonElement;
  fold: HTMLButtonElement;
  pin: HTMLButtonElement;
  panel: HTMLElement;
  menu: {hide():void};
  dirty: boolean;
  pending: boolean;
  renaming?: boolean;
  sideRename?: boolean;
  appearance: {pinned: boolean; expanded: boolean};
  openMenu(compact:boolean):void;
  startRename(side:boolean):void;
}

type Area = {left:number; top:number; width:number; height:number};
const paths = {
  rename: 'm4 16-1 5 5-1L20 8l-4-4z M13 7l4 4',
  pin: 'M6 3h12v18l-6-4-6 4z',
  fold: 'M5 9l7 7 7-7M5 4h14',
  expand: 'm5 16 7-7 7 7M5 20h14'
};
const actions = ['rename','pin','fold','more'] as const;
type Action = typeof actions[number];
interface State {
  pending:boolean;
  expanded:boolean;
  pinned:boolean;
  panelId:string;
  open:boolean;
}
interface Commands {
  press():void;
  activate(action:Action,detail:number):void;
  hint(control:HTMLButtonElement):void;
  hideHint():void;
}

function ShortcutButtons({state,commands}:{state: State;commands: Commands}) {
  const labels = {
    rename:'重命名',
    pin:state.pinned?'取消常驻':'常驻展开',
    fold:state.expanded?'收起便签':'展开便签',
    more:'更多'
  };
  return actions.map(key=>{
    const glyph=key==='fold'&&!state.expanded?'expand':key;
    const menu=key==='more';
    return <button key={key} type="button" className="note-quick-action" data-action={key}
      aria-label={labels[key]} disabled={state.pending} aria-pressed={key==='pin'?state.pinned:undefined}
      aria-haspopup={menu?'menu':undefined} aria-controls={menu?state.panelId:undefined} aria-expanded={menu?state.open:undefined}
      onPointerDown={menu?commands.press:undefined} onClick={event=>commands.activate(key,event.detail)}
      title={menu?labels[key]:undefined}
      onPointerEnter={menu?undefined:event=>commands.hint(event.currentTarget)} onPointerLeave={commands.hideHint}
      onFocus={event=>{if(event.currentTarget.matches(':focus-visible'))commands.hint(event.currentTarget)}}
      onBlur={commands.hideHint}>
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.65">
        {glyph==='more'?<g fill="currentColor" stroke="none">
          {[5,12,19].map(cx=><circle key={cx} cx={cx} cy="12" r="1.6"/>)}
        </g>:<path d={paths[glyph]}/>}
      </svg>
    </button>;
  });
}

export const clamp = (v:number,min:number,max:number) => Math.max(min,Math.min(max,v));

// Each selection reuses one grid. The native top layer keeps it inside the
// note's modal and tab scope, without clipping it to the paper.
export function noteShortcuts(bounds:()=>Area) {
  let active:Paper|null=null;
  const rail=document.createElement('div'),grid=document.createElement('div'),tip=document.createElement('span');
  rail.className='note-shortcuts';rail.popover='manual';rail.setAttribute('role','toolbar');
  rail.setAttribute('aria-label','便签快捷操作');
  grid.className='note-shortcut-grid';tip.className='note-shortcut-tip';tip.hidden=true;
  rail.append(grid,tip);

  const root=createRoot(grid);
  let previous:State|undefined;
  let menuOpenAtPress:Paper|null=null;
  const commands:Commands={
    // Light-dismiss can close the auto popover before the click arrives.
    press(){menuOpenAtPress=active?.panel.matches(':popover-open')?active:null;},
    activate(key,detail){
      const v=active;
      if(!v||v.pending||v.renaming)return;
      tip.hidden=true;
      if(key==='rename')v.startRename(true);
      if(key==='pin')v.pin.click();
      if(key==='fold')(v.appearance.expanded||v.appearance.pinned?v.fold:v.toggle).click();
      if(key==='more'){
        const closing=(detail>0&&menuOpenAtPress===v)||v.panel.matches(':popover-open');
        menuOpenAtPress=null;
        if(closing)v.menu.hide();else v.openMenu(true);
      }
    },
    hint(b){
      if(active?.renaming||active?.panel.matches(':popover-open'))return;
      tip.textContent=b.getAttribute('aria-label');
      tip.hidden=false;
      // The popover can itself be transformed. Keep the hint in its local frame.
      const r=b.getBoundingClientRect(),box=rail.getBoundingClientRect(),w=tip.offsetWidth,h=tip.offsetHeight;
      const x=clamp(r.left+(r.width-w)/2,4,innerWidth-w-4);
      const y=box.top>=h+9?box.top-h-5:box.bottom+5;
      tip.style.left=(x-box.left-rail.clientLeft)+'px';
      tip.style.top=(clamp(y,4,innerHeight-h-4)-box.top-rail.clientTop)+'px';
    },
    hideHint(){tip.hidden=true;}
  };
  function focus(action:Action) {
    grid.querySelector<HTMLButtonElement>('[data-action="'+action+'"]')?.focus({preventScroll:true});
  }

  function place(v:Paper) {
    if(active!==v||!rail.matches(':popover-open'))return;
    const r=v.element.getBoundingClientRect(),area=bounds(),gap=8;
    const viewport={left:4,top:4,right:innerWidth-4,bottom:innerHeight-4};
    const candidates=[{left:area.left,top:area.top,right:area.left+area.width,bottom:area.top+area.height},viewport];
    let best=null;
    for(const box of candidates){
      for(const row of [false,true]){
        rail.classList.toggle('horizontal',row);
        const w=rail.offsetWidth,h=rail.offsetHeight;
        const x=clamp(r.left+(r.width-w)/2,box.left,box.right-w),y=clamp(r.top+(r.height-h)/2,box.top,box.bottom-h);
        const options=row?[[x,r.top-h-gap],[x,r.bottom+gap]]:[[r.right+gap,y],[r.left-w-gap,y]];
        for(const [left,top] of options){
          if(left>=box.left&&top>=box.top&&left+w<=box.right&&top+h<=box.bottom){best={left,top,row};break;}
        }
        if(best)break;
      }
      if(best)break;
    }
    // Extremely short viewports can leave only the strip above the paper.
    if(!best)best={left:clamp(r.left,4,innerWidth-rail.offsetWidth-4),top:Math.max(0,r.top-rail.offsetHeight-2),row:true};
    rail.classList.toggle('horizontal',best.row);
    rail.style.left=best.left+'px';rail.style.top=best.top+'px';
  }
  function update(v:Paper){
    if(active!==v)return;
    const state:State={
      pending:!!v.pending,
      expanded:!!(v.appearance.expanded||v.appearance.pinned),
      pinned:!!v.appearance.pinned,
      panelId:v.panel.id,
      open:v.panel.matches(':popover-open')
    };
    if(!previous||previous.pending!==state.pending||previous.expanded!==state.expanded||
        previous.pinned!==state.pinned||previous.panelId!==state.panelId||previous.open!==state.open){
      // The placement routine measures the final button geometry synchronously.
      flushSync(()=>root.render(<ShortcutButtons state={state} commands={commands}/>));
      previous=state;
    }
    grid.hidden=!!v.sideRename;
    if(v.sideRename&&v.editor.parentElement!==rail)rail.append(v.editor);
    v.actions.hidden=!v.dirty||!!v.sideRename;
    // When the same click opens a folded paper, anchor once to its final edge.
    // The popover already owns its entry transition.
    if(!rail.matches(':popover-open')&&!v.pending)rail.showPopover();
    place(v);
  }
  function clear(){
    if(!active)return;
    const v=active;active=null;menuOpenAtPress=null;tip.hidden=true;v.menu.hide();
    // Put controls back before moving the toolbar to another note.
    if(v.editor.parentElement===rail){v.editor.hidden=true;v.element.append(v.editor);}
    v.actions.hidden=true;
    v.body.append(v.actions);
    if(rail.matches(':popover-open'))rail.hidePopover();
    rail.remove();v.element.classList.remove('note-selected');
  }
  function select(v:Paper){
    if(v.element.hidden||!v.element.isConnected)return;
    if(active!==v){
      clear();active=v;v.element.classList.add('note-selected');v.element.append(rail);
      rail.insertBefore(v.actions,tip);if(v.sideRename)v.editor.hidden=false;
    }
    update(v);
  }
  function exit(){
    if(!active)return;
    const v=active,returnToNote=rail.contains(document.activeElement);
    clear();if(returnToNote)(v.appearance.expanded||v.appearance.pinned?v.text:v.toggle).focus({preventScroll:true});
  }
  rail.addEventListener('keydown',e=>{
    if(active?.renaming||e.isComposing)return;
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();exit();return;}
    const items=[...rail.querySelectorAll('button')].filter(b=>!b.disabled&&b.checkVisibility()),i=items.findIndex(item=>item===e.target);
    if(i<0)return;
    if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key)){
      e.preventDefault();const delta=['ArrowLeft','ArrowUp'].includes(e.key)?-1:1;
      items[e.key==='Home'?0:e.key==='End'?items.length-1:(i+items.length+delta)%items.length].focus();
    }
  });
  const dismissOutside=(e:Event)=>{if(active&&e.target instanceof Node&&!active.element.contains(e.target))clear();};
  document.addEventListener('pointerdown',dismissOutside,true);
  document.addEventListener('focusin',dismissOutside);
  return {select,clear,place,update,exit,hint:commands.hint,hideHint:commands.hideHint,is:(v:Paper)=>active===v,
    focusMore:()=>focus('more'),focusFirst:()=>focus('rename')};
}
