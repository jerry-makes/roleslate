// @ts-check
/** @typedef {import('../ui/preload-contract.ts').RailState} RailState */
/** @typedef {HTMLAnchorElement|HTMLButtonElement} Destination */
/** @typedef {{effects:Animation[],layer:HTMLDivElement}} RailMotion */
const {ipcRenderer}=require('electron');
ipcRenderer.once('rail:init',(_event,markup)=>{
  // The main process builds these fixed links from the same route table as
  // the workspace. No document content is copied from the workspace.
  document.body.innerHTML=markup;
  const root=document.documentElement,sidebar=/** @type {HTMLElement} */ (document.getElementById('app-sidebar'));
  const menu=/** @type {HTMLElement} */ (document.getElementById('shell-navigation'));
  const items=/** @type {Destination[]} */ ([...sidebar.querySelectorAll('.brand,.side-tools button,.area-button,.side-leaf')]);
  const mode=/** @type {HTMLElement} */ (document.getElementById('side-mode')),fold=/** @type {HTMLElement} */ (document.getElementById('side-fold'));
  const visible=()=>items.filter(el=>el.offsetWidth);
  /** @type {RailState} */
  let state;
  /** @type {Element|null|undefined} */
  let hovered;
  function hide(){hovered=null;ipcRenderer.send('rail:hint',-1);}
  // Only the background moves. The links, keyboard focus and aria-current
  // remain owned by the normal route update, including cancelled navigation.
  const track=document.createElement('div'),selection=document.createElement('div');
  track.className='rail-selection-track';
  track.setAttribute('aria-hidden','true');
  selection.className='rail-selection';
  track.append(selection);
  sidebar.append(track);
  const reduce=matchMedia('(prefers-reduced-motion:reduce)');
  const current=()=>items[state?.tree&&state.leaf>=0?state.leaf:state?.area];
  /** @type {Map<Destination,Destination>} */
  const lastLeaf=new Map();
  /** @type {Destination|undefined} */
  let positioned;
  /** @type {number|undefined} */
  let scrollAtPaint;
  /** @type {Destination|null|undefined} */
  let requested;
  /** @param {Destination|null} el */
  function pending(el){
    requested?.removeAttribute('data-rail-pending');
    requested=el;
    requested?.setAttribute('data-rail-pending','');
  }
  /** @param {boolean} [slide] @param {number} [started] */
  function placeSelection(slide=false,started){
    const el=current();
    if(!el||!el.offsetWidth||(slide&&positioned===el))return;
    const box=el.getBoundingClientRect(),base=sidebar.getBoundingClientRect();
    const port=menu.getBoundingClientRect();
    // Clip a scrolled-out link, but leave the path from the fixed footer
    // open when the destination is in view. Scrolling recomputes the clip.
    const clipped=menu.contains(el)&&box.bottom>port.bottom+0.5;
    const bottom=clipped?port.bottom:base.bottom;
    const matrix=getComputedStyle(el).transform;
    const dx=matrix==='none'?0:new DOMMatrixReadOnly(matrix).m41;
    const style={
      transform:'translate('+(box.left-base.left-dx)+'px,'+(box.top-base.top)+'px)',
      width:box.width+'px',height:box.height+'px'
    };
    scrollAtPaint=menu.scrollTop;
    const move=slide&&positioned&&positioned!==el&&!reduce.matches&&root.dataset.reduceMotion!=='true';
    // Native transitions retarget from the current interpolated geometry,
    // even when another destination is selected before this move finishes.
    selection.classList.toggle('glide',!!move);
    track.style.clipPath='inset('+(port.top-base.top)+'px 0 '+(base.bottom-bottom)+'px 0)';
    Object.assign(selection.style,style);
    if(move&&Number.isFinite(started)){
      const start=/** @type {number} */ (started)-performance.timeOrigin;
      // Use the same timeline across the two WebContents, including IPC.
      if(Math.abs(performance.now()-start)<100){
        for(const animation of selection.getAnimations())animation.startTime=start;
      }
    }
    positioned?.removeAttribute('data-rail-target');
    el.setAttribute('data-rail-target','');
    positioned=el;
  }
  menu.addEventListener('scroll',()=>{
    if(!morph&&menu.scrollTop!==scrollAtPaint)placeSelection();
  },{passive:true});
  reduce.addEventListener('change',()=>{if(reduce.matches)finishMode();placeSelection();});

  /** @param {Element|null} el */
  function hint(el){
    if(!el||el.classList.contains('brand')||(!el.closest('.side-tools')&&!(state?.tree&&state.fold)))return;
    const box=el.getBoundingClientRect();
    hovered=el;
    ipcRenderer.send('rail:hint',items.indexOf(/** @type {Destination} */ (el)),box.top+box.height/2);
  }
  /** @param {Element|null} el */
  function reveal(el){
    if(!el||!menu.contains(el))return;
    const item=el.getBoundingClientRect(),box=menu.getBoundingClientRect();
    if(item.top<box.top)menu.scrollTop+=item.top-box.top;
    if(item.bottom>box.bottom)menu.scrollTop+=item.bottom-box.bottom;
  }
  for(const el of sidebar.querySelectorAll('.dock-footer a')){
    el.setAttribute('aria-label',el.textContent.trim());el.removeAttribute('title');
  }
  /** @type {RailMotion|null|undefined} */
  let morph;
  let height=innerHeight;
  window.addEventListener('resize',()=>{
    hide();
    if(height!==innerHeight){
      height=innerHeight;
      const focused=/** @type {Element} */ (document.activeElement);
      reveal(menu.contains(focused)&&focused.matches(':focus-visible')?focused:current());
    }
    if(!morph)placeSelection();
  });
  // Capture real, currently painted positions, including a reversal midway.
  // Only noninteractive ink is retained for entries leaving the menu.
  const primary=items.filter(el=>el.matches('.area-button'));
  const links=items.filter(el=>el.matches('.area-button,.side-leaf'));
  const logo=/** @type {Element} */ (sidebar.querySelector('.brand-mark')),dock=/** @type {Element} */ (sidebar.querySelector('.dock-footer'));
  function captureLayout(){
    /** @type {Map<Element|null,DOMRect>} */
    const positions=new Map();
    const exits=[],width=sidebar.getBoundingClientRect().width;
    /** @param {Element} el */
    const remember=el=>{
      if(!el?.getClientRects().length)return;
      const r=el.getBoundingClientRect();
      positions.set(el,r);
      return r;
    };
    remember(logo);remember(selection);remember(dock);
    const viewport=menu.getBoundingClientRect();
    for(const link of links){
      if(!remember(link))continue;
      for(const ink of link.children){
        const rect=remember(ink);
        if(!rect)continue;
        const leaf=link.matches('.side-leaf');
        if(leaf&&(rect.bottom<viewport.top||rect.top>viewport.bottom))continue;
        const glyph=ink.matches('svg');
        if(!leaf&&(glyph||state.tree))continue;
        const style=getComputedStyle(ink);
        const drawing=glyph?{fill:style.fill,stroke:style.stroke,strokeWidth:style.strokeWidth,
          strokeLinecap:style.strokeLinecap,strokeLinejoin:style.strokeLinejoin}:{};
        exits.push({ink,rect,glyph,drawing,color:style.color,font:style.font,opacity:style.opacity});
      }
    }
    return {positions,exits,viewport,width};
  }
  function finishMode(){
    if(!morph)return;
    for(const effect of morph.effects)effect.cancel();
    morph.layer.remove();
    morph=null;
    root.removeAttribute('data-mode-motion');
    sidebar.style.removeProperty('--rail-overhang');
    sidebar.style.width=state.tree?'':state.width+'px';
  }
  /** @param {ReturnType<typeof captureLayout>} previous */
  function moveLayout({positions,exits,viewport}){
    const layer=document.createElement('div');
    /** @type {Animation[]} */
    const effects=[];
    layer.className='rail-departure';
    layer.inert=true;layer.setAttribute('aria-hidden','true');
    layer.style.clipPath='inset('+viewport.top+'px 0 '+Math.max(0,innerHeight-viewport.bottom)+'px 0)';
    const token=morph={effects,layer};
    const curve='cubic-bezier(.33,0,.15,1)';
    /** @param {Element} el @param {Keyframe[]} frames */
    const animate=(el,frames,duration=310)=>{
      const a=el.animate(frames,{id:'rail-mode',duration,easing:curve});
      effects.push(a);return a;
    };
    /** @type {Map<Element|null,DOMRect>} */
    const target=new Map();
    /** @param {Element} el */
    const read=el=>{if(el?.getClientRects().length)target.set(el,el.getBoundingClientRect())};
    read(logo);read(selection);read(dock);
    for(const link of primary){
      read(link);
      // A folding caption can still report a sub-pixel width while its
      // discrete display transition ends. It has no target in icon mode.
      for(const part of link.children)if(!state.tree||!state.fold||part.matches('svg'))read(part);
    }
    const leaves=state.tree?menu.querySelectorAll('.side-leaf'):[];
    for(const leaf of leaves)read(leaf);
    for(const {ink,rect,glyph,drawing,color,font,opacity} of exits){
      if(target.has(ink))continue;
      const ghost=glyph?/** @type {SVGElement} */ (ink.cloneNode(true)):document.createElement('span');
      if(!glyph)ghost.textContent=ink.textContent;
      ghost.removeAttribute('class');
      Object.assign(ghost.style,{left:rect.x+'px',top:rect.y+'px',width:rect.width+'px',
        height:rect.height+'px',color,font,opacity,...drawing});
      layer.append(ghost);
    }
    sidebar.append(layer);
    const fade=animate(layer,[{opacity:1,translate:'0 0'},{opacity:0,translate:'0 -4px'}],98);
    fade.onfinish=()=>layer.remove();
    /** @param {Element} el */
    const shift=(el,px=0,py=0)=>{
      const from=positions.get(el),to=target.get(el);
      if(!to)return;
      if(!from){animate(el,[{opacity:0},{opacity:0,offset:.24},{opacity:1}]);return;}
      const x=from.left-to.left-px,y=from.top-to.top-py;
      /** @param {number} dx @param {number} dy */
      const offset=(dx,dy)=>({transform:'translate('+dx+'px,'+dy+'px)'});
      if(el.matches('.area-button>span')){
        // Take the label around the outside of its icon. A straight diagonal
        // from beside it to below it would put the text over the glyph.
        animate(el,[{...offset(x,y),opacity:1,scale:String(to.width&&from.width?Math.min(1.2,Math.max(.8,from.width/to.width)):1)},
          {...offset(Math.max(x,0),Math.max(y,0)+4),opacity:.58},
          {transform:'none',opacity:1,scale:'1'}]);
      }else if(Math.abs(x)+Math.abs(y)>.25)animate(el,[offset(x,y),{transform:'none'}]);
    };
    shift(logo);shift(dock);
    const dockShift=(positions.get(dock)?.top??0)-(target.get(dock)?.top??0);
    for(const link of primary){
      const from=positions.get(link),to=target.get(link);
      if(!from||!to)continue;
      shift(link,0,dock?.contains(link)?dockShift:0);
      for(const ink of link.children)shift(ink,from.x-to.x,from.y-to.y);
    }
    if(state.tree){
      for(const branch of menu.querySelectorAll('.side-branch')){
        animate(branch,[{opacity:0},{opacity:0,offset:.35},{opacity:1,offset:.7},{opacity:1}]);
      }
      // A tall branch opens between two travelling headings. Reveal each
      // row once both headings have cleared the text, even on a short rail.
      /** @param {Element|null} link @param {'top'|'bottom'} edge @param {number} limit */
      const clearance=(link,edge,limit)=>{
        const start=positions.get(link)?.[edge],end=target.get(link)?.[edge];
        if(start==null||end==null||start===end)return 0;
        return (limit-start)/(end-start);
      };
      for(const leaf of leaves){
        const branch=leaf.closest('.side-branch'),r=target.get(leaf);
        if(!r||!branch)continue;
        const prev=branch.previousElementSibling,next=branch.nextElementSibling;
        // Missing neighbouring bounds compare as false in either direction.
        const offset=Math.min(.94,Math.max(.45,
          /** @type {number} */ (positions.get(prev)?.bottom)>r.top?clearance(prev,'bottom',r.top):0,
          /** @type {number} */ (positions.get(next)?.top)<r.bottom?clearance(next,'top',r.bottom):0));
        animate(leaf,[{opacity:0},{opacity:0,offset},{opacity:1}]);
      }
      animate(fold,[{opacity:0},{opacity:1}]);
    }
    const from=positions.get(selection),to=target.get(selection);
    if(from&&to)animate(selection,[{translate:(from.x-to.x)+'px '+(from.y-to.y)+'px',
      width:from.width+'px',height:from.height+'px'},{translate:'0 0',width:to.width+'px',height:to.height+'px'}]);
    const last=animate(/** @type {HTMLSpanElement} */ (mode.querySelector('span')),[{opacity:0},{opacity:1}]);
    last.onfinish=()=>{if(morph===token){finishMode();placeSelection()}};
  }
  ipcRenderer.on('rail:update',(_event,/** @type {RailState} */ next,/** @type {Record<string,string>|null} */ pointers)=>{
    if(pointers)for(const [name,value] of Object.entries(pointers))document.body.style.setProperty(name,value);
    // The document may already have the new route while Chromium is still
    // showing its predecessor. Keep its selection until the page can paint.
    if(next.holding&&state)next={...next,area:state.area,leaf:state.leaf};
    const modeChanged=!state||state.tree!==next.tree;
    const swap=state&&modeChanged&&next.theme['data-reduce-motion']!=='true'&&!reduce.matches;
    const origin=swap?captureLayout():null;
    if(modeChanged||state.fold!==next.fold||state.area!==next.area||state.leaf!==next.leaf||
       next.theme['data-reduce-motion']==='true')finishMode();
    if(swap){
      sidebar.style.setProperty('--rail-overhang',Math.max(0,/** @type {ReturnType<typeof captureLayout>} */ (origin).width-(next.modeWidth||next.width))+'px');
      root.setAttribute('data-mode-motion','');
    }
    // Use the destination geometry for all measurements. The native view
    // clips this rail as the workspace animates its reserved width.
    if(modeChanged||!morph&&next.width!==state.width){
      sidebar.style.width=swap?(next.modeWidth||next.width)+'px':next.tree?'':next.width+'px';
    }
    const changed=modeChanged||state.fold!==next.fold;
    const selected=modeChanged||state.area!==next.area||state.leaf!==next.leaf;
    for(const [key,value] of Object.entries(next.theme)){
      if(value===null)root.removeAttribute(key);
      else if(root.getAttribute(key)!==value)root.setAttribute(key,value);
    }
    if(next.accent!==state?.accent)root.style.setProperty('--user-accent',next.accent);
    if(changed){
      hide();
      root.toggleAttribute('data-side-tree',next.tree);
      root.toggleAttribute('data-side-fold',next.fold);
      mode.setAttribute('aria-label',next.tree?'切换到简洁导航':'切换到分级导航');
      /** @type {Text} */ (/** @type {HTMLSpanElement} */ (mode.querySelector('span')).firstChild).data=next.tree?'简洁':'分级';
      fold.setAttribute('aria-label',next.fold?'展开侧栏':'收拢侧栏');
      fold.setAttribute('aria-expanded',String(!next.fold));
    }
    const priorStart=state?.started;
    state=next;
    if(next.leaf>=0)lastLeaf.set(items[next.area],items[next.leaf]);
    if(!next.holding&&(requested===current()||selected))pending(null);
    if(selected){
      for(const [i,el] of items.entries()){
        if(!el.matches('.area-button,.side-leaf'))continue;
        const active=i===next.area||i===next.leaf;
        el.classList.toggle('active',active);
        const marker=next.tree&&el.classList.contains('has-children')?'location':'page';
        if(active&&el.getAttribute('aria-current')!==marker)el.setAttribute('aria-current',marker);
        else if(!active&&el.hasAttribute('aria-current'))el.removeAttribute('aria-current');
      }
      if(!requested&&(changed||!/** @type {Element} */ (document.activeElement).matches('.area-button:focus-visible')))reveal(current());
      placeSelection(!changed,next.started!==priorStart?next.started:undefined);
    }else if(changed)placeSelection();
    if(origin)moveLayout(origin);
    // The renderer receiving the hint is replaced on cross-document clicks.
    if(hovered){
      if(hovered.matches(':hover,:focus-visible'))hint(hovered);
      else hide();
    }
    ipcRenderer.send('rail:scroll',menu.scrollTop);
  });
  ipcRenderer.on('rail:restore',()=>{
    pending(null);hide();
  });
  /** @param {Event} e @returns {Destination|null} */
  const target=e=>/** @type {Destination|null} */ (/** @type {Element} */ (e.target).closest('a,button'));
  sidebar.addEventListener('click',e=>{
    e.preventDefault();hide();
    const el=/** @type {Destination} */ (target(e)),index=items.indexOf(el);
    if(!e.isTrusted||index<0||!el.offsetWidth)return;
    // Acknowledge input immediately without moving the committed selection.
    if(el.matches('a')){
      let target=el.classList.contains('brand')?/** @type {HTMLAnchorElement} */ (menu.querySelector('.area-button')):el;
      if(state.tree&&target.classList.contains('has-children')){
        const group=/** @type {Element} */ (target.nextElementSibling);
        target=lastLeaf.get(target)??[...group.querySelectorAll('a')].find(a=>a.href===/** @type {HTMLAnchorElement} */ (target).href)??target;
      }
      pending(target===current()?null:target);
    }
    ipcRenderer.send('rail:activate',index);
  });
  sidebar.addEventListener('pointerover',e=>{if(e.pointerType!=='touch')hint(target(e));});
  sidebar.addEventListener('pointerout',e=>{if(!target(e)?.contains(/** @type {Node|null} */ (e.relatedTarget)))hide();});
  sidebar.addEventListener('focusin',e=>{if(/** @type {Element} */ (e.target).matches(':focus-visible'))hint(/** @type {Element} */ (e.target));});
  sidebar.addEventListener('focusout',hide);
  menu.addEventListener('scroll',()=>{
    ipcRenderer.send('rail:scroll',menu.scrollTop);
    hide();
    if(menu.contains(document.activeElement)&&/** @type {Element} */ (document.activeElement).matches(':focus-visible'))hint(document.activeElement);
  });
  ipcRenderer.on('rail:enter',(_e,reverse)=>visible().at(reverse?-1:0)?.focus(/** @type {FocusOptions & {focusVisible:true}} */ ({focusVisible:true})));
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape')hide();
    if(e.key==='Tab'&&document.activeElement===visible().at(e.shiftKey?0:-1)){
      e.preventDefault();ipcRenderer.send('rail:leave',e.shiftKey);
    }
  });
});
