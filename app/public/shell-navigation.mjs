import {navigationState,legacyGroups} from './shell-view.mjs';
import {installSafeErrorLog} from './presentation-settings.mjs';

export function installShellNavigation(){
 installSafeErrorLog();
 const sidebar=document.getElementById('app-sidebar'),nav=document.getElementById('shell-navigation'),toggle=document.getElementById('shell-toggle'),menu=document.getElementById('shell-menu-open'),shade=document.getElementById('shell-backdrop');
 const key='career-shell-ui',sections=[...nav.querySelectorAll('[data-shell-group]')],links=[...nav.querySelectorAll('a[href]')];
 let preferences={};try{const value=JSON.parse(localStorage.getItem(key)||'{}');if(value&&typeof value==='object'&&!Array.isArray(value))preferences=value;}catch{}
 let state=navigationState(innerWidth,preferences.expanded!==true),overlay=false,trigger=null,activeOverride=null,modal=false;
 let scrollPositions={};try{scrollPositions=JSON.parse(sessionStorage.getItem('career-shell-navigation-scroll')||'{}')||{};}catch{}
 let scrollMode=state.mode;const suspended=new Map();
 const tip=document.createElement('div');tip.id='shell-navigation-tooltip';tip.popover='manual';tip.role='tooltip';document.body.append(tip);
 const failure=document.createElement('section');failure.id='shell-navigation-error';failure.hidden=true;failure.setAttribute('role','status');failure.append('导航偏好未保存，当前操作仍有效。 ');const retry=document.createElement('button');retry.type='button';retry.textContent='重试保存';failure.append(retry);document.body.append(failure);
 const groupValue=section=>preferences[section.dataset.shellGroup]??preferences[legacyGroups[section.dataset.shellGroup]]??section.dataset.shellGroup!=='更多工具';
 function currentOverride(){activeOverride=sections.find(section=>section.querySelector('[aria-current]')&&!groupValue(section))??null;}
 currentOverride();
 function save(){try{localStorage.setItem(key,JSON.stringify(preferences));failure.hidden=true;return true;}catch{failure.hidden=false;return false;}}
 retry.onclick=save;
 function hideTip(){if(tip.matches(':popover-open'))tip.hidePopover();links.forEach(a=>a.removeAttribute('aria-describedby'));}
 function showTip(anchor){if(state.mode!=='rail'||overlay||modal)return;hideTip();tip.textContent=anchor.getAttribute('aria-label')+(anchor.querySelector('.nav-count')?' · '+anchor.querySelector('.nav-count').textContent:'');tip.showPopover();const r=anchor.getBoundingClientRect();tip.style.left=Math.max(8,Math.min(sidebar.getBoundingClientRect().right+8,innerWidth-tip.offsetWidth-8))+'px';tip.style.top=Math.max(8,Math.min(innerHeight-tip.offsetHeight-8,r.top+(r.height-tip.offsetHeight)/2))+'px';anchor.setAttribute('aria-describedby',tip.id);}
 function edges(){sidebar.dataset.overflowTop=String(nav.scrollTop>2);sidebar.dataset.overflowBottom=String(nav.scrollTop+nav.clientHeight<nav.scrollHeight-2);}
 function syncBackground(){
  if(overlay){for(const element of document.body.children){if([sidebar,shade,tip].includes(element)||['SCRIPT','STYLE'].includes(element.tagName))continue;if(!suspended.has(element))suspended.set(element,element.inert);element.inert=true;}}
  else{for(const [element,value]of suspended)element.inert=value;suspended.clear();}
 }
 function revealCurrent(){const current=nav.querySelector('[aria-current]');if(!current?.getClientRects().length)return;const r=current.getBoundingClientRect(),area=nav.getBoundingClientRect();if(r.top<area.top+6)nav.scrollTop-=area.top+6-r.top;else if(r.bottom>area.bottom-6)nav.scrollTop+=r.bottom-area.bottom+6;}
 function layout(){
  const next=navigationState(innerWidth,preferences.expanded!==true);if(next.band!==state.band)overlay=false;state=next;
  const mode=overlay?'overlay':state.mode;if(mode!==scrollMode){scrollPositions[scrollMode]=nav.scrollTop;scrollMode=mode;nav.scrollTop=Number(scrollPositions[mode])||0;}
  document.body.dataset.navMode=state.mode;document.body.dataset.navOverlay=String(overlay);
  document.body.classList.toggle('shell-collapsed',state.mode==='rail'&&!overlay);document.body.classList.toggle('shell-open',state.mode==='expanded'||overlay);
  // Compatibility classes carry no layout rules; existing page integrations can inspect them.
  document.body.classList.add('pool-nav-ready');document.body.classList.toggle('pool-nav-auto',state.band==='compact'&&!overlay);document.body.classList.toggle('pool-nav-overlay',state.band==='compact'&&overlay);
  sidebar.inert=modal||state.mode==='hidden'&&!overlay;menu.disabled=modal;
  sidebar.setAttribute('role',overlay?'dialog':'complementary');if(overlay)sidebar.setAttribute('aria-modal','true');else sidebar.removeAttribute('aria-modal');shade.hidden=!overlay;
  const expanded=state.mode==='expanded'||overlay,label=overlay?'关闭导航':expanded?'收起导航':'展开导航';toggle.setAttribute('aria-expanded',String(expanded));toggle.setAttribute('aria-label',label);toggle.title=label;toggle.querySelector('span').textContent=label;menu.setAttribute('aria-expanded',String(overlay));
  for(const section of sections){const open=section===activeOverride||!!groupValue(section);if(section.open!==open)section.open=open;}
  hideTip();syncBackground();edges();
  const focused=document.activeElement;if(sidebar.contains(focused)&&!focused.getClientRects().length)(state.mode==='hidden'?menu:toggle).focus({preventScroll:true});
 }
 function closeOverlay(focus=true){overlay=false;layout();if(focus)(trigger?.isConnected&&trigger.getClientRects().length&&!trigger.inert?trigger:state.mode==='hidden'?menu:toggle).focus({preventScroll:true});}
 function openOverlay(){if(modal)return;trigger=document.activeElement;overlay=true;layout();revealCurrent();(nav.querySelector('[aria-current]')??links[0]).focus({preventScroll:true});}
 toggle.onclick=()=>{if(modal)return;layout();if(state.band==='wide'){preferences.expanded=state.mode!=='expanded';save();layout();toggle.focus({preventScroll:true});}else if(overlay)closeOverlay();else openOverlay();};
 menu.onclick=openOverlay;shade.onclick=()=>closeOverlay();
 for(const section of sections)section.querySelector('summary').addEventListener('click',event=>{event.preventDefault();activeOverride=activeOverride===section?null:activeOverride;preferences[section.dataset.shellGroup]=!section.open;save();layout();});
 for(const anchor of links){anchor.addEventListener('mouseenter',()=>showTip(anchor));anchor.addEventListener('mouseleave',hideTip);anchor.addEventListener('focus',()=>showTip(anchor));anchor.addEventListener('blur',hideTip);anchor.addEventListener('click',event=>{if(event.button||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;try{sessionStorage.setItem('career-shell-navigation-destination',anchor.pathname);}catch{}if(overlay)closeOverlay(false);});}
 sidebar.addEventListener('keydown',event=>{
  if(event.key==='Escape'){if(tip.matches(':popover-open')){event.preventDefault();event.stopPropagation();hideTip();return;}if(overlay){event.preventDefault();closeOverlay();return;}}
  const focusable=[...sidebar.querySelectorAll('a[href],button:not(:disabled),summary')].filter(n=>n.getClientRects().length);
  if(event.key==='Tab'&&overlay){const first=focusable[0],last=focusable.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}}
  if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)&&links.includes(document.activeElement)){event.preventDefault();const visible=links.filter(a=>a.getClientRects().length),i=visible.indexOf(document.activeElement),index=event.key==='Home'?0:event.key==='End'?visible.length-1:(i+(event.key==='ArrowDown'?1:-1)+visible.length)%visible.length;visible[index].focus({preventScroll:true});const r=visible[index].getBoundingClientRect(),area=nav.getBoundingClientRect();if(r.top<area.top)nav.scrollTop-=area.top-r.top;if(r.bottom>area.bottom)nav.scrollTop+=r.bottom-area.bottom;}
 });
 nav.addEventListener('scroll',()=>{scrollPositions[scrollMode]=nav.scrollTop;if(links.includes(document.activeElement))showTip(document.activeElement);else hideTip();edges();},{passive:true});
 const resize=()=>layout();addEventListener('resize',resize);
 const observer=new MutationObserver(records=>{if(records.some(r=>r.type==='attributes'&&r.target.tagName==='DIALOG'||[...r.addedNodes,...r.removedNodes].some(n=>n.nodeType===1&&(n.tagName==='DIALOG'||n.querySelector?.('dialog'))))){modal=!!document.querySelector('dialog[open]');if(modal&&overlay)overlay=false;layout();}else if(overlay&&records.some(r=>r.target===document.body))syncBackground();});
 observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open']});
 function restorePreferences(value){preferences=value&&typeof value==='object'&&!Array.isArray(value)?value:{};currentOverride();save();layout();}
 if(window.desktopAPI?.backup)window.desktopAPI.backup.status().then(info=>{if(info.ui_restore_id&&localStorage.getItem('career-ui-restore-id')!==info.ui_restore_id){restorePreferences(info.ui);localStorage.setItem('career-ui-restore-id',info.ui_restore_id);}}).catch(()=>{});
 layout();requestAnimationFrame(()=>requestAnimationFrame(()=>{document.body.dataset.navReady='true';}));try{if(sessionStorage.getItem('career-shell-navigation-destination')===location.pathname){sessionStorage.removeItem('career-shell-navigation-destination');const heading=document.querySelector('main h1');if(heading){heading.tabIndex=-1;heading.dataset.navigationFocus='true';heading.focus({preventScroll:true});}}}catch{}
 addEventListener('pagehide',()=>{scrollPositions[scrollMode]=nav.scrollTop;try{sessionStorage.setItem('career-shell-navigation-scroll',JSON.stringify(scrollPositions));}catch{}hideTip();observer.disconnect();removeEventListener('resize',resize);});
 addEventListener('pageshow',event=>{if(event.persisted){observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open']});addEventListener('resize',resize);layout();}});
 return {restorePreferences};
}
