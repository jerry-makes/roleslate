const controllers = new WeakMap();

export function cancelModuleReorder(root) {
  controllers.get(root)?.();
}

export function setupModuleReorder(root, presentation, commit) {
  const modules = () => [...root.children].filter(node => node.classList.contains('resume-module'));
  const animations = new Map();
  let cancel, lastFrame;
  const reorder = (next, animate = true) => {
    const before = new Map(modules().map(card => [card, card.getBoundingClientRect().top]));
    for (const animation of animations.values()) animation.cancel();
    animations.clear();
    const footer = [...root.children].find(node => !node.classList.contains('resume-module')) ?? null;
    let cursor = root.firstElementChild;
    for (const card of next) {
      if (cursor !== card) {
        if (root.moveBefore) root.moveBefore(card, cursor ?? footer);
        else root.insertBefore(card, cursor ?? footer);
      }
      cursor = card.nextElementSibling;
    }
    if (!animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const card of next) {
      const delta = before.get(card) - card.getBoundingClientRect().top;
      if (Math.abs(delta) < 1) continue;
      const animation = card.animate([{transform:'translateY('+delta+'px)'},{transform:'translateY(0)'}],
        {duration:180,easing:'cubic-bezier(.2,.75,.3,1)'});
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

  root.addEventListener('pointerdown', event => {
    const header = event.target.closest('summary[data-module-sortable]');
    const source = header?.parentElement;
    if (source?.parentElement !== root || cancel || event.button !== 0 || !event.isPrimary || event.pointerType === 'touch' ||
      event.target.closest('button,input,select,textarea,label,a,[role=button],[role=link],[contenteditable],[draggable=true]')) return;
    const original = modules(), pointer = event.pointerId;
    const active = new AbortController(), opts = {signal:active.signal};
    const startX = event.clientX, startY = event.clientY;
    let x = startX, y = startY, ghost, target, changed = false;

    let scroller = root;
    while (scroller !== document.documentElement &&
      !(/auto|scroll/.test(getComputedStyle(scroller).overflowY) && scroller.scrollHeight > scroller.clientHeight + 2)) {
      scroller = scroller.parentElement;
    }
    const surface = () => {
      const hit = document.elementFromPoint(x, y);
      if (!hit || !root.contains(hit)) return;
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
      if (hovered === target) return;
      const next = modules(), from = next.indexOf(source), to = next.indexOf(hovered);
      if (to < 0) return;
      target = hovered;
      next.splice(to, 0, next.splice(from, 1)[0]);
      reorder(next);
      changed = true;
    };
    const scrollAlong = () => {
      if (!ghost || !root.isConnected) { if (!root.isConnected) cancel?.(false,false); return; }
      const rect = scroller === document.documentElement ? {top:0,bottom:innerHeight} : scroller.getBoundingClientRect();
      if (surface()) {
        const old = scroller.scrollTop, edge = 44;
        if (y < Math.max(0,rect.top)+edge) scroller.scrollTop -= 13;
        if (y > Math.min(innerHeight,rect.bottom)-edge) scroller.scrollTop += 13;
        if (old !== scroller.scrollTop) { target = null; applyPosition(); }
      }
      lastFrame = requestAnimationFrame(scrollAlong);
    };
    cancel = (save, animate = true) => {
      active.abort();
      if (root.hasPointerCapture(pointer)) root.releasePointerCapture(pointer);
      cancelAnimationFrame(lastFrame);
      ghost?.remove();
      root.classList.remove('resume-module-sorting');
      source.classList.remove('resume-module-drag-target');
      cancel = null;
      if (changed && !save) reorder(original, animate);
      else if (changed && modules().some((card, i) => card !== original[i])) saveOrder();
      if (animate && ghost && source.isConnected && document.activeElement===document.body) header.focus({preventScroll:true});
    };
    addEventListener('pointermove', move => {
      if (move.pointerId !== pointer || (!ghost && Math.hypot(move.clientX-startX,move.clientY-startY) < 5)) return;
      if (move.clientX === x && move.clientY === y) return;
      x=move.clientX; y=move.clientY;
      if (!ghost) {
        root.setPointerCapture(pointer);
        getSelection()?.removeAllRanges();
        ghost = document.createElement('div');
        ghost.className = 'resume-module-float';
        ghost.setAttribute('aria-hidden','true');
        ghost.textContent = source.querySelector('.resume-module-title').textContent;
        root.append(ghost);
        root.classList.add('resume-module-sorting');
        source.classList.add('resume-module-drag-target');
        lastFrame = requestAnimationFrame(scrollAlong);
      }
      applyPosition();
    }, opts);
    addEventListener('pointerup', up => {
      if (up.pointerId !== pointer) return;
      x=up.clientX; y=up.clientY;
      if (ghost) swallowDragClick();
      cancel(!!ghost && !!surface());
    }, opts);
    root.addEventListener('lostpointercapture', event => { if (event.pointerId === pointer) cancel(false); }, opts);
    addEventListener('pointercancel', event => { if (event.pointerId === pointer) cancel(false); }, opts);
    addEventListener('blur', () => cancel(false), opts);
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && ghost) { event.preventDefault(); event.stopPropagation(); swallowDragClick(pointer); cancel(false); }
    }, {...opts,capture:true});
  }, {signal:scope.signal});
  return moveBy;
}
