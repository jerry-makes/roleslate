// @ts-check
import {presentationKey} from './presentation-values.mjs';
import {reducedSurfaceMotion} from './surface-motion.mjs';

import {currentPresentation,savePresentation} from './presentation-settings.mjs';

const scrollKey='workbench-side-nav-v1';
/** @param {HTMLElement} sidebar @param {MediaQueryList} compact */
export function installSidebarModes(sidebar,compact){
  const html=document.documentElement;
  const area=/** @type {HTMLElement} */ (sidebar.querySelector('#shell-navigation'));
  const mode=/** @type {HTMLElement} */ (sidebar.querySelector('#side-mode')),fold=/** @type {HTMLElement} */ (sidebar.querySelector('#side-fold'));
  const local=document.querySelector('#workspace-topbar .local-nav');
  const branches=/** @type {HTMLElement[]} */ ([...area.querySelectorAll('.side-branch')]);
  const leaves=/** @type {HTMLAnchorElement[]} */ ([...area.querySelectorAll('.side-leaf')]);
  const parent=area.querySelector('.has-children.active');
  const tree=()=>html.hasAttribute('data-side-tree');
  const folded=()=>html.hasAttribute('data-side-fold');
  const active=()=>/** @type {HTMLAnchorElement|null} */ (tree() && area.querySelector('.side-leaf.active') || sidebar.querySelector('.area-button.active'));
  const scrollId=()=>tree()?folded()?'icons':'tree':'areas';
  /** @type {Partial<Record<ReturnType<typeof scrollId>, number>>} */
  let positions={};
  try {positions=JSON.parse(/** @type {string} */ (sessionStorage.getItem(scrollKey)))||{};} catch {}
  function remember(){
    if(area.clientHeight)positions[scrollId()]=area.scrollTop;
  }
  function reveal(restore=false){
    if(!area.clientHeight)return;
    if(restore)area.scrollTop=positions[scrollId()]||0;
    const item=active();
    if(!area.contains(item))return;
    const box=area.getBoundingClientRect(),target=/** @type {HTMLAnchorElement} */ (item).getBoundingClientRect();
    if(target.top<box.top+3)area.scrollTop+=target.top-box.top-3;
    else if(target.bottom>box.bottom-3)area.scrollTop+=target.bottom-box.bottom+3;
  }
  /** @param {HTMLElement|null} item */
  function enter(item){
    if(!item || !item.offsetWidth || reducedSurfaceMotion())return;
    item.animate([{opacity:.64,transform:'translateX(-3px)'},{opacity:1,transform:'none'}],
      {duration:180,easing:'cubic-bezier(.2,.7,.2,1)'});
  }
  // The book changes between records and archive in place. The top tabs remain
  // the source of truth for that transition, including cancelled dirty guards.
  function followTab(){
    const selected=/** @type {HTMLAnchorElement|undefined|null} */ (local?.querySelector('a[aria-current="page"]'));
    if(!selected)return;
    const key=selected.pathname==='/profile' && new URL(selected.href).searchParams.get('view')==='archive'
      ?'/profile?view=archive':selected.pathname;
    const next=leaves.find(a=>a.dataset.leaf===key);
    if(!next || leaves.every(a=>a.classList.contains('active')===(a===next)))return;
    for(const link of leaves){
      link.classList.toggle('active',link===next);
      if(link===next)link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
    }
    if(tree()){reveal();enter(next);}
  }
  if(local){
    new MutationObserver(followTab).observe(local,{subtree:true,attributes:true,attributeFilter:['aria-current']});
  }

  function renderFold(){
    fold.setAttribute('aria-label',folded()?'展开侧栏':'收拢侧栏');
    fold.setAttribute('aria-expanded',String(!folded()));
  }
  function render(){
    const detail=tree();
    mode.setAttribute('aria-label',detail?'切换到简洁导航':'切换到分级导航');
    /** @type {HTMLSpanElement} */ (mode.querySelector('span')).textContent=detail?'简洁':'分级';
    renderFold();
    parent?.setAttribute('aria-current',detail?'location':'page');
    branches.forEach(b=>{b.inert=!detail;});
    for(const link of /** @type {NodeListOf<HTMLAnchorElement>} */ (sidebar.querySelectorAll('.dock-footer a'))){
      link.setAttribute('aria-label',link.textContent.trim());
      if(detail)link.removeAttribute('title');else link.title=link.textContent.trim();
    }
  }
  const tip=document.createElement('div'),hintText=document.createTextNode('');
  tip.append(hintText);
  tip.className='side-hint';tip.role='tooltip';tip.setAttribute('aria-hidden','true');
  (document.querySelector('.side-hint-layer')??document.body).append(tip);
  /** @type {Element|null|undefined} */
  let over;
  function hide(){over=null;tip.classList.remove('shown');}
  /** @param {Element|null} el */
  function hint(el){
    if(!el||el===over||(!el.closest('.side-tools')&&!(tree()&&folded())))return;
    const box=el.getBoundingClientRect(),group=el.closest('.side-branch');
    over=el;
    hintText.data=(group?group.getAttribute('aria-label')+' · ':'')+el.getAttribute('aria-label');
    tip.classList.add('shown');
    const x=compact.matches?box.right+8:sidebar.getBoundingClientRect().right+8;
    tip.style.left=Math.min(x,innerWidth-tip.offsetWidth-8)+'px';
    const y=compact.matches&&x+tip.offsetWidth>innerWidth?box.bottom+6:box.top+(box.height-tip.offsetHeight)/2;
    tip.style.top=Math.max(5,Math.min(y,innerHeight-tip.offsetHeight-5))+'px';
  }
  /** @param {Event} e */
  const target=e=>/** @type {Element} */ (e.target).closest('.side-tools button,.area-button,.side-leaf');
  sidebar.addEventListener('pointerover',e=>{if(e.pointerType!=='touch')hint(target(e));});
  sidebar.addEventListener('pointerout',e=>{if(!over?.contains(/** @type {Node|null} */ (e.relatedTarget)))hide();});
  sidebar.addEventListener('focusin',e=>{
    const el=target(e);
    if(el?.matches(':focus-visible'))hint(el);
  });
  sidebar.addEventListener('focusout',hide);
  sidebar.addEventListener('pointerdown',hide);
  sidebar.addEventListener('scroll',()=>{
    // The covered copy mirrors native scrolling, not the pointer or focus.
    if(html.hasAttribute('data-pinned-rail'))return;
    const focused=/** @type {Element} */ (document.activeElement);
    hide();
    // Keyboard focus can bring the next row into view after focusin.
    if(sidebar.contains(focused)&&focused.matches('.side-leaf:focus-visible,.area-button:focus-visible')){
      const box=focused.getBoundingClientRect(),clip=area.getBoundingClientRect();
      if(box.bottom>clip.top && box.top<clip.bottom)hint(focused);
    }
  },true);
  document.addEventListener('keydown',e=>{if(e.key==='Escape')hide();});
  window.addEventListener('resize',hide);
  /** @type {ReturnType<typeof setTimeout>|undefined} */
  let finish;
  const practice=html.hasAttribute('data-roadmap-practice');
  if(practice){
    document.addEventListener('rail-practice-layout',()=>{render();reveal();});
  }
  // Commit the responsive columns once. Only the rail changes width during
  // the tween; move the workspace as one surface without reflowing its rows.
  const workspace=/** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (sidebar.parentElement).querySelector('.workspace'));
  /** @type {Animation|undefined} */
  let railChange;
  /** @type {Animation|undefined} */
  let contentChange;
  /** @param {number} from @param {boolean} swap */
  function resizeRail(from,swap){
    railChange?.cancel();contentChange?.cancel();
    delete sidebar.dataset.modeWidth;
    if(!from||compact.matches||reducedSurfaceMotion())return;
    const to=sidebar.getBoundingClientRect().width;
    if(Math.abs(from-to)<1)return;
    const timing=swap?{duration:310,easing:'cubic-bezier(.33,0,.15,1)'}:{duration:200,easing:'ease-in-out'};
    // The native menu measures the destination once, while its viewport
    // follows the actual rail width on each frame of the resize.
    if(swap)sidebar.dataset.modeWidth=String(to);
    railChange=sidebar.animate([{width:from+'px'},{width:to+'px'}],timing);
    contentChange=/** @type {HTMLElement} */ (workspace).animate([{translate:(from-to)+'px 0'},{translate:'0px 0'}],timing);
    if(swap)railChange.onfinish=()=>{delete sidebar.dataset.modeWidth;};
  }
  /** @param {'data-side-fold'|'data-side-tree'} attr */
  function toggle(attr){
    if(practice)return;
    hide();remember();
    const initial=active();
    const desktop=workspace&&html.hasAttribute('data-pinned-rail')&&!compact.matches;
    const from=desktop?sidebar.getBoundingClientRect().width:0;
    html.toggleAttribute(attr);
    if(attr==='data-side-fold')renderFold();else render();
    if(desktop){
      resizeRail(from,attr==='data-side-tree');
      if(attr==='data-side-tree'&&!reducedSurfaceMotion()){
        for(const a of workspace.getAnimations())if(a.id==='sidebar-change')a.cancel();
        workspace.animate([{opacity:.86},{opacity:1}],{id:'sidebar-change',duration:180,easing:'ease-out'});
      }
    }
    savePresentation({sidebarMode:tree()?'tree':'areas',treeFolded:folded()}).catch(()=>{
      void import('./ui-surfaces.mjs').then(({showResultToast})=>showResultToast('导航偏好未保存，本次切换仍有效。',{error:true}));
    });
    if(!desktop&&!reducedSurfaceMotion()){
      const menu=tree()||!compact.matches?area:/** @type {HTMLElement} */ (sidebar.querySelector('.nav-mega'));
      for(const target of [menu,mode]){
        target.getAnimations().filter(a=>a.id==='sidebar-change').forEach(a=>a.cancel());
        target.animate([{opacity:.68,transform:'translateX(-3px)'},{opacity:1,transform:'none'}],
          {id:'sidebar-change',duration:180,easing:'cubic-bezier(.2,.7,.2,1)'});
      }
      if(initial!==active())enter(active());
    }
    clearTimeout(finish);
    reveal(true);
    if(!reducedSurfaceMotion())finish=setTimeout(()=>reveal(),220);
  }
  mode.onclick=()=>toggle('data-side-tree');
  fold.onclick=()=>toggle('data-side-fold');
  function restore(){
    if(practice){render();reveal();return;}
    const ui=/** @type {Partial<import('../../ui/src/presentation').Presentation>} */ (currentPresentation());
    html.toggleAttribute('data-side-tree',ui.sidebarMode!=='areas');
    html.toggleAttribute('data-side-fold',!!ui.sidebarMode&&ui.treeFolded===true);
    render();followTab();reveal(true);
  }
  // Capture the final scroll position while the document is still visible.
  window.addEventListener('onpageswap' in window?'pageswap':'pagehide',()=>{
    hide();remember();
    try{sessionStorage.setItem(scrollKey,JSON.stringify(positions));}catch{}
  });
  window.addEventListener('pageshow',e=>{if(e.persisted)restore();});
  window.addEventListener('storage',e=>{if(e.key===presentationKey)restore();});
  document.addEventListener('workbench-navigation-toggle',e=>{
    hide();
    if(/** @type {CustomEvent<{open:boolean}>} */ (e).detail.open)requestAnimationFrame(()=>reveal(true));
  });
  compact.addEventListener('change',()=>requestAnimationFrame(()=>reveal(true)));
  render();followTab();
  // The desktop pane already owns selection and scroll. Position its document
  // counterpart at the first layout, before paint, without forcing one here.
  if(html.hasAttribute('data-rail-workspace')&&!compact.matches&&!practice){
    const firstLayout=new ResizeObserver(()=>{firstLayout.disconnect();reveal(true);});
    firstLayout.observe(area);
  }else reveal(true);
  if(document.referrer&&compact.matches)enter(active());
}
