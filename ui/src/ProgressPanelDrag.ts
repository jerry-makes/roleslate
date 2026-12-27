type Position = { left:number; top:number };
type Handle = { id:number; x:number; y:number } & Position;
const directions:Record<string,readonly [number,number]> = {
  ArrowLeft:[-1,0], ArrowRight:[1,0], ArrowUp:[0,-1], ArrowDown:[0,1]
};

function constrain(value:number, min:number, max:number) {
  return Math.min(Math.max(value,min),Math.max(min,max));
}

// Both the mailbox and job refresh panels can grow after the user positions them.
// Keep the preferred location separate from the clamped on-screen coordinates.
export function installProgressPanelDrag(panel:HTMLElement, header:HTMLElement) {
  let origin:Handle|null = null;
  let preferred:Position|null = null;
  function place() {
    if (!preferred || panel.hidden) return;
    const {width,height} = panel.getBoundingClientRect(), gutter = 8;
    const left = constrain(preferred.left,Math.min(gutter,Math.max(0,innerWidth-width)),innerWidth-width-gutter);
    const top = constrain(preferred.top,Math.min(gutter,Math.max(0,innerHeight-height)),innerHeight-height-gutter);
    panel.style.setProperty('--pool-panel-left',left+'px');
    panel.style.setProperty('--pool-panel-top',top+'px');
    panel.dataset.moved = 'true';
  }
  function move(left:number,top:number) {
    preferred = {left,top};
    place();
  }
  header.tabIndex = 0;
  const hint = '拖动标题移动窗口；也可用方向键，Home 复位';
  header.title = hint;
  header.setAttribute('aria-description',hint);
  header.addEventListener('pointerdown', event => {
    if (origin || !event.isPrimary || event.button !== 0 ||
        (event.target as Element).closest('button,a,input,select,textarea')) return;
    const {left,top} = panel.getBoundingClientRect();
    origin = {id:event.pointerId,x:event.clientX,y:event.clientY,left,top};
    header.setPointerCapture(event.pointerId);
  });
  header.addEventListener('pointermove', event => {
    if (origin?.id !== event.pointerId) return;
    const dx = event.clientX-origin.x, dy = event.clientY-origin.y;
    if (!panel.hasAttribute('data-dragging') && Math.hypot(dx,dy) < 4) return;
    panel.dataset.dragging = 'true';
    move(origin.left+dx,origin.top+dy);
  });
  for (const type of ['pointerup','pointercancel','lostpointercapture'] as const) {
    header.addEventListener(type, event => {
      if (origin?.id !== event.pointerId) return;
      origin = null;
      delete panel.dataset.dragging;
    });
  }
  header.addEventListener('keydown', event => {
    if (event.target !== header || event.altKey || event.ctrlKey || event.metaKey) return;
    const direction = directions[event.key];
    if (!direction && event.key !== 'Home') return;
    event.preventDefault();
    if (event.key === 'Home') {
      preferred = null;
      delete panel.dataset.moved;
      return;
    }
    const {left,top} = panel.getBoundingClientRect(), step = event.shiftKey ? 40 : 16;
    move(left + direction[0]*step,top + direction[1]*step);
  });
  new ResizeObserver(place).observe(panel);
  window.addEventListener('resize',place);
}
