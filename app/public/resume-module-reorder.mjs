import {reducedSurfaceMotion} from './surface-motion.mjs';

const controllers = new WeakMap();

export function cancelModuleReorder(root) {
  controllers.get(root)?.();
}

export function setupModuleReorder(root, presentation, commit, moveEntries) {
  const modules = () => [...root.children].filter(node => node.classList.contains('resume-module'));
  const animations = new Map();
  let cancel, lastFrame;
  const reorder = (next, animate = true, parent = root) => {
    const prior = parent===root ? modules() : entries(parent);
    const origin = parent.getBoundingClientRect().top;
    const before = new Map(next.map(card => [card, card.getBoundingClientRect().top-origin]));
    for (const animation of animations.values()) animation.cancel();
    animations.clear();
    let cursor = parent===root ? parent.firstElementChild : entries(parent)[0];
    for (const card of next) {
      if (cursor !== card) {
        if (parent.moveBefore) parent.moveBefore(card, cursor);
        else parent.insertBefore(card, cursor);
      }
      cursor = card.nextElementSibling;
    }
    if (!animate || reducedSurfaceMotion()) return;
    const top = parent.getBoundingClientRect().top;
    for (const [index,card] of next.entries()) {
      if (prior[index]===card) continue;
      const delta = before.get(card) - (card.getBoundingClientRect().top-top);
      if (Math.abs(delta) < 1) continue;
      const animation = card.animate([{transform:'translateY('+delta+'px)'},{transform:'translateY(0)'}],
        {duration:180,easing:'cubic-bezier(.2,.75,.3,1)'});
      animation.id=parent===root?'resume-module-move':'resume-entry-move';
      animations.set(card, animation);
      animation.onfinish = () => { if (animations.get(card) === animation) animations.delete(card); };
    }
  };
  const syncButtons = () => modules().forEach((card, index, list) => {
    for (const [direction, unavailable] of [['up', !index], ['down', index === list.length - 1]]) {
      const button = card.querySelector('[data-module-move='+direction+']');
      button.disabled = unavailable;
      button.dataset.resumeUnavailable = String(unavailable);
    }
    card.firstElementChild.toggleAttribute('data-module-sortable', list.length > 1);
  });
  const saveOrder = () => {
    const keys = modules().map(node => node.dataset.module), visible = new Set(keys);
    let i = 0;
    presentation.moduleOrder = presentation.moduleOrder.map(key => visible.has(key) ? keys[i++] : key);
    syncButtons();
    commit();
  };
  const moveBy = (card, step) => {
    const next = modules(), from = next.indexOf(card), to = from + step;
    if (cancel || from < 0 || to < 0 || to >= next.length) return;
    next.splice(to, 0, next.splice(from, 1)[0]);
    const focused = document.activeElement;
    reorder(next);
    saveOrder();
    if (card.contains(focused) && (focused.disabled || document.activeElement !== focused)) {
      card.firstElementChild.focus({preventScroll:true});
    }
  };
  const scope = new AbortController();
  controllers.set(root, () => {
    cancel?.(false, false);
    for (const animation of animations.values()) animation.cancel();
    scope.abort();
    controllers.delete(root);
  });
  syncButtons();

  function swallowDragClick(waitForPointer) {
    const guard = new AbortController();
    const snub = event => {
      if (event.detail && (root.contains(event.target) || event.target===document.body)) {
        event.preventDefault();event.stopImmediatePropagation();
      }
    };
    if (waitForPointer === undefined) setTimeout(() => guard.abort(),0);
    else {
      const end = event => {if(event.pointerId===waitForPointer)setTimeout(()=>guard.abort(),0);};
      addEventListener('pointerup',end,{signal:guard.signal});
      addEventListener('pointercancel',end,{signal:guard.signal});
      addEventListener('blur',()=>guard.abort(),{once:true,signal:guard.signal});
    }
    document.addEventListener('click',snub,{capture:true,signal:guard.signal});
  }

  const rowSelector = '[aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"]';
  const entries = body => [...body.children].filter(node=>node.matches(rowSelector));
  root.addEventListener('keydown',event=>{
    if(cancel||!event.altKey||event.shiftKey||event.ctrlKey||event.metaKey||!event.target.matches(rowSelector))return;
    if(!['ArrowUp','ArrowDown'].includes(event.key))return;
    event.preventDefault();
    const card=event.target,body=card.parentElement,next=entries(body);
    const from=next.indexOf(card),to=from+(event.key==='ArrowUp'?-1:1);
    if(to<0||to>=next.length)return;
    next.splice(to,0,next.splice(from,1)[0]);
    reorder(next,true,body);
    moveEntries(next,'commit');
    card.focus({preventScroll:true});
    card.scrollIntoView({block:'nearest'});
  },{signal:scope.signal});

  root.addEventListener('pointerdown', event => {
    const row = event.target.closest(rowSelector);
    const header = row || event.target.closest('summary[data-module-sortable]');
    const source = row || header?.parentElement;
    const parent = row?.parentElement ?? root;
    if (!source || source.parentElement !== parent || cancel || event.button !== 0 || !event.isPrimary || event.pointerType === 'touch' ||
      event.target.closest('button,input,select,textarea,label,a,[role=button],[role=link],[contenteditable],[draggable=true]')) return;
    if(row && (event.target.closest('h3,p,span,strong,small') || !getSelection()?.isCollapsed))return;
    const cards = row ? ()=>entries(parent) : modules;
    const original = cards(), pointer = event.pointerId;
    const active = new AbortController(), opts = {signal:active.signal};
    const startX = event.clientX, startY = event.clientY;
    let x = startX, y = startY, ghost, target, changed = false, timer;

    let scroller = root;
    while (scroller !== document.documentElement &&
      !(/auto|scroll/.test(getComputedStyle(scroller).overflowY) && scroller.scrollHeight > scroller.clientHeight + 2)) {
      scroller = scroller.parentElement;
    }
    // Keep drop slots independent from the moving cards and their FLIP transforms.
    // Scrolling moves the body but never changes these relative coordinates.
    let slots;
    const surface = () => {
      const hit = document.elementFromPoint(x, y);
      if (!hit || !root.contains(hit)) return;
      if(row){
        if(!parent.contains(hit)||!slots)return;
        const localY=y-parent.getBoundingClientRect().top;
        const index=slots.findIndex(end=>localY<end);
        return cards()[index<0?slots.length-1:index];
      }
      const card = hit.closest('.resume-module');
      if (card?.parentElement === root) return card;
      const list = modules(), last = list.at(-1);
      const top = list[0]?.getBoundingClientRect().top;
      if (last && y >= top && y <= last.getBoundingClientRect().bottom) return root;
    };
    const applyPosition = () => {
      const hovered = surface();
      ghost.classList.toggle('resume-module-float-outside', !hovered);
      ghost.style.transform = 'translate3d('+Math.min(Math.max(8,x+14),Math.max(8,innerWidth-ghost.offsetWidth-8))+'px,'+
        Math.min(Math.max(8,y+13),Math.max(8,innerHeight-ghost.offsetHeight-8))+'px,0)';
      if (!hovered || hovered === root || hovered === source) { target = null; return; }
      if (!row && hovered === target) return;
      const next = cards(), from = next.indexOf(source), to = next.indexOf(hovered);
      if (to < 0) return;
      target = hovered;
      next.splice(to, 0, next.splice(from, 1)[0]);
      reorder(next,true,parent);
      if(row){
        moveEntries(next,'preview');
        ghost.textContent=source.querySelector('h3,.resume-asset-copy strong')?.textContent;
      }
      changed = true;
    };
    const scrollAlong = () => {
      if (!ghost || !root.isConnected) { if (!root.isConnected) cancel?.(false,false); return; }
      const rect = scroller === document.documentElement ? {top:0,bottom:innerHeight} : scroller.getBoundingClientRect();
      if (surface() && (!row || Math.hypot(x-startX,y-startY)>4)) {
        const old = scroller.scrollTop, edge = 44;
        if (y < Math.max(0,rect.top)+edge && (!row||parent.getBoundingClientRect().top<Math.max(0,rect.top))) scroller.scrollTop -= 13;
        if (y > Math.min(innerHeight,rect.bottom)-edge && (!row||parent.getBoundingClientRect().bottom>Math.min(innerHeight,rect.bottom))) scroller.scrollTop += 13;
        if (old !== scroller.scrollTop) { target = null; applyPosition(); }
      }
      lastFrame = requestAnimationFrame(scrollAlong);
    };
    cancel = (save, animate = true) => {
      clearTimeout(timer);
      active.abort();
      if (root.hasPointerCapture(pointer)) root.releasePointerCapture(pointer);
      cancelAnimationFrame(lastFrame);
      ghost?.remove();
      root.classList.remove('resume-module-sorting');
      source.classList.remove('resume-module-drag-target');
      cancel = null;
      if(changed){
        const next=cards(), modified=save && next.some((card,i)=>card!==original[i]);
        if(!save)reorder(original,animate,parent);
        if(row)moveEntries(modified?next:original,modified?'commit':'cancel');
        else if(modified)saveOrder();
      }
      if (animate && ghost && source.isConnected && document.activeElement===document.body) header.focus({preventScroll:true});
    };
    const begin = () => {
        if(!source.isConnected || (row&&!getSelection()?.isCollapsed)){cancel(false);return;}
        if(row){
          const top=parent.getBoundingClientRect().top;
          slots=original.map(card=>{
            animations.get(card)?.cancel();
            return card.getBoundingClientRect().bottom-top;
          });
        }
        root.setPointerCapture(pointer);
        getSelection()?.removeAllRanges();
        ghost = document.createElement('div');
        ghost.className = 'resume-module-float';
        ghost.setAttribute('aria-hidden','true');
        ghost.textContent = row ? row.querySelector('h3,.resume-asset-copy strong')?.textContent : source.querySelector('.resume-module-title').textContent;
        root.append(ghost);
        root.classList.add('resume-module-sorting');
        source.classList.add('resume-module-drag-target');
        lastFrame = requestAnimationFrame(scrollAlong);
        applyPosition();
    };
    if(row)timer=setTimeout(begin,260);
    addEventListener('pointermove', move => {
      if (move.pointerId !== pointer || (!ghost && Math.hypot(move.clientX-startX,move.clientY-startY) < 5)) return;
      if (move.clientX === x && move.clientY === y) return;
      x=move.clientX; y=move.clientY;
      if(!ghost && row){cancel(false);return;}
      if(!ghost)begin();
      else applyPosition();
    }, opts);
    addEventListener('pointerup', up => {
      if (up.pointerId !== pointer) return;
      x=up.clientX; y=up.clientY;
      if (ghost) {if(row)applyPosition();swallowDragClick();}
      cancel(!!ghost && !!surface());
    }, opts);
    root.addEventListener('lostpointercapture', event => { if (event.pointerId === pointer) cancel(false); }, opts);
    addEventListener('pointercancel', event => { if (event.pointerId === pointer) cancel(false); }, opts);
    addEventListener('blur', () => cancel(false), opts);
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && (ghost || row)) { event.preventDefault(); event.stopPropagation(); swallowDragClick(pointer); cancel(false); }
    }, {...opts,capture:true});
  }, {signal:scope.signal});
  return moveBy;
}
