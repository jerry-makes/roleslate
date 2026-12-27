// @ts-check
/** @typedef {import('../../ui/src/RoadmapTour').RoadmapGlobal} RoadmapGlobal */
// A classic head script installs the same single-paint surface on both sides of a document navigation.
(() => {
  const root = document.documentElement;
  /** @type {Parameters<RoadmapGlobal['ensureRoadmapSurface']>[0]} */
  let leaveTour;
  // This script runs before page modules. Keep a way out even if startup or
  // a target stalls. Never dismiss the curtain onto the practice workspace.
  /** @param {HTMLElement} host */
  function watchWait(host) {
    /** @type {ReturnType<typeof setTimeout>|undefined} */
    let timer;
    /** @type {HTMLElement|null|undefined} */
    let panel;
    function reset() {
      clearTimeout(timer);timer=undefined;panel?.remove();panel=null;
    }
    const waiting = () => host.isConnected && !host.querySelector('.roadmap-welcome:not([inert])') &&
      (host.hasAttribute('data-covered') || host.hasAttribute('data-input-locked') ||
        (!root.hasAttribute('data-roadmap-managed') && root.hasAttribute('data-roadmap-pending')));
    const check = () => {
      if (!waiting()) {reset();return}
      if (panel || timer) return;
      timer=setTimeout(()=>{
        timer=undefined;
        if (!waiting()) return;
        panel=document.createElement('section');
        panel.className='roadmap-panel roadmap-recovery';
        panel.dataset.cardTheme=localStorage.getItem('acceptance-roadmap-card-theme-v1')==='light'?'light':'dark';
        const label=document.createElement('span');label.setAttribute('role','status');
        label.textContent='正在准备演示…';
        const exit=document.createElement('button');exit.type='button';
        exit.className='driver-popover-footer-btn';
        exit.textContent=location.pathname==='/profile'?'退出演示':'退出教程';
        exit.onclick=async()=>{
          if(leaveTour){
            try{await leaveTour()}catch{label.textContent='退出失败，请重试'}
            return;
          }
          if(root.hasAttribute('data-roadmap-practice')){
            exit.disabled=true;
            try{if((await /** @type {typeof window & {desktopAPI:{roadmap:Required<import('../../ui/src/RoadmapTour').TourSession>}}} */ (window).desktopAPI.roadmap.practice.leave()).ok)return}catch{}
            label.textContent='退出失败，请重试';exit.disabled=false;return;
          }
          sessionStorage.removeItem('acceptance-roadmap-run-v1');
          host.remove();delete root.dataset.roadmapPending;
        };
        panel.append(label,exit);host.append(panel);
      },host.hasAttribute('data-starting')?850:1800);
    };
    // Count time without progress, not the time taken by several intentional
    // cursor moves. A stuck move or an absent target still gets a real exit.
    new MutationObserver(records=>{
      if(records.some(r=>r.attributeName==='data-pointing'))reset();
      check();
    }).observe(host,{attributes:true,attributeFilter:['data-covered','data-input-locked','data-pointing','data-starting']});
    check();
  }
  /** @param {Parameters<RoadmapGlobal['ensureRoadmapSurface']>[0]} [exit] */
  function surface(exit) {
    leaveTour=exit;
    let host = document.getElementById('roadmap-surface');
    if (!host) {
      host = document.createElement('div');
      host.id = 'roadmap-surface'; host.className = 'roadmap-surface'; host.popover = 'manual';
      root.append(host);host.showPopover();watchWait(host);
    }
    return host;
  }
  /** @type {typeof window & RoadmapGlobal} */ (window).ensureRoadmapSurface = surface;
  // Cross-document snapshots can briefly paint the old or new page above the tour.
  // Let the existing top-layer curtain own guided navigation, not a second animation.
  /** @param {Event & {viewTransition?: ViewTransition|null}} event */
  const skipGuidedTransition = (event) => {
    if (root.hasAttribute('data-roadmap-pending')) event.viewTransition?.skipTransition();
  };
  window.addEventListener('pageswap', skipGuidedTransition);
  window.addEventListener('pagereveal', skipGuidedTransition);
  try {
    const trail = sessionStorage.getItem('acceptance-roadmap-run-v1');
    const target = sessionStorage.getItem('acceptance-roadmap-route-v1');
    const firstHome = location.pathname === '/' && !localStorage.getItem('acceptance-roadmap-seen-v1') && !/** @type {typeof window & RoadmapGlobal} */ (window).desktopAPI?.roadmap?.seen;
    // Page modules parse location.search before the tour controller runs.
    // Consume the private launch marker here, never as a business filter.
    const url=new URL(location.href);
    const practiceEntry=root.hasAttribute('data-roadmap-practice')&&url.searchParams.get('__roadmap_start')==='1';
    if(practiceEntry){
      root.dataset.roadmapStart='';
      url.searchParams.delete('__roadmap_start');
      history.replaceState(history.state,'',url);
    }
    if (firstHome || practiceEntry || (trail && (!target || target === location.pathname))) {
      root.dataset.roadmapPending = '';surface();
      window.addEventListener('load', () => {
        setTimeout(() => {if (!root.hasAttribute('data-roadmap-managed') && !root.hasAttribute('data-roadmap-practice')) {
          document.getElementById('roadmap-surface')?.remove();delete root.dataset.roadmapPending;
        }}, 12000);
      }, {once:true});
    }
  } catch {}
})();
