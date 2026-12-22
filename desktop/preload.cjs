const { contextBridge, ipcRenderer } = require('electron');
// A one-way signal only. No callback, profile data or IPC handle crosses the bridge.
ipcRenderer.on('desktop:navigation-stayed',()=>window.dispatchEvent(new Event('career-navigation-stayed')));
let presentationInitial={};try{const argument=process.argv.find(value=>value.startsWith('--career-presentation='));if(argument){const value=JSON.parse(decodeURIComponent(argument.slice('--career-presentation='.length)));presentationInitial={fontSize:'compact',reduceMotion:value.reduceMotion===true,colorMode:['light','dark','system'].includes(value.colorMode)?value.colorMode:'light',accent:['purple','blue','teal'].includes(value.accent)||/^#[0-9a-f]{6}$/i.test(value.accent)?value.accent:'purple',...(['theme','system'].includes(value.pointerMode)?{pointerMode:value.pointerMode}:{}),...(['areas','tree'].includes(value.sidebarMode)?{sidebarMode:value.sidebarMode}:{}),...(typeof value.treeFolded==='boolean'?{treeFolded:value.treeFolded}:{}),...(typeof value.defaultAccent==='boolean'?{defaultAccent:value.defaultAccent}:{})};}}catch{}
contextBridge.exposeInMainWorld('desktopAPI', Object.freeze({
  notificationDisposition:input=>ipcRenderer.invoke('desktop:notification-disposition',input),
  system:Object.freeze({preferences:()=>ipcRenderer.invoke('desktop:system-preferences'),save:input=>ipcRenderer.invoke('desktop:system-save',input),about:()=>ipcRenderer.invoke('desktop:system-info')}),
  updates:Object.freeze({
    setAutoDownload:enabled=>ipcRenderer.invoke('desktop:update-auto-download',enabled),
    status:()=>ipcRenderer.invoke('desktop:update-status'),
    check:()=>ipcRenderer.invoke('desktop:update-check'),
    apply:()=>ipcRenderer.invoke('desktop:update-apply'),
    defer:version=>ipcRenderer.invoke('desktop:update-defer',version),
    installReady:version=>ipcRenderer.invoke('desktop:update-install-ready',version),
    onChange(callback){
      // Send a signal only. The sender check still guards every status read.
      if(typeof callback!=='function')return;
      const refresh=()=>callback();
      ipcRenderer.on('desktop:update-changed',refresh);
      return ()=>ipcRenderer.removeListener('desktop:update-changed',refresh);
    },
  }),
  generatedFiles:Object.freeze({prepareDownload:input=>ipcRenderer.invoke('desktop:document-prepare-download',input),directory:()=>ipcRenderer.invoke('desktop:document-directory'),revealDirectory:()=>ipcRenderer.invoke('desktop:document-directory-reveal'),choose:()=>ipcRenderer.invoke('desktop:document-directory-choose'),reset:()=>ipcRenderer.invoke('desktop:document-directory-reset'),reveal:input=>ipcRenderer.invoke('desktop:document-reveal',input)}),
  ...(process.argv.some(arg=>arg.startsWith('--career-roadmap='))?{roadmap:Object.freeze({
    seen:process.argv.includes('--career-roadmap=seen'),markSeen:()=>ipcRenderer.invoke('desktop:roadmap-seen'),
    ...(process.argv.includes('--career-roadmap-practice')?{practice:Object.freeze({enter:()=>ipcRenderer.invoke('desktop:roadmap-practice-enter'),leave:()=>ipcRenderer.invoke('desktop:roadmap-practice-leave')})}:{})
  })}:{}),
  tours:Object.freeze({initial:Object.freeze((process.argv.find(value=>value.startsWith('--career-tours='))?.slice('--career-tours='.length)||'').split(',').filter(Boolean)),mark:id=>ipcRenderer.invoke('desktop:tour-seen',id)}),
  presentation: Object.freeze({initial:Object.freeze(presentationInitial),save:input=>ipcRenderer.invoke('desktop:presentation-save',input)}),
  status: () => ipcRenderer.invoke('desktop:status'),
  save: input => ipcRenderer.invoke('desktop:save', input),
  delete: input => ipcRenderer.invoke('desktop:delete', input),
  configure: input => ipcRenderer.invoke('desktop:configure', input),
  saveUsage: input => ipcRenderer.invoke('desktop:save-usage', input),
  test: input => ipcRenderer.invoke('desktop:test', input),
  consent: Object.freeze({
    prepare: input => ipcRenderer.invoke('desktop:consent-prepare',input),
    confirm: input => ipcRenderer.invoke('desktop:consent-confirm',input),
    inspect: input => ipcRenderer.invoke('desktop:consent-inspect',input),
    revoke: input => ipcRenderer.invoke('desktop:consent-revoke',input),
  }),
  diagnostics: () => ipcRenderer.invoke('desktop:diagnostics'),
  copyDiagnostics: () => ipcRenderer.invoke('desktop:copy-diagnostics'),
  exportDiagnostics: () => ipcRenderer.invoke('desktop:export-diagnostics'),
  support: Object.freeze({
    saveLog: errors => ipcRenderer.invoke('desktop:settings-log-save',errors),
    revealLog: id => ipcRenderer.invoke('desktop:settings-log-reveal',id),
    reportVersion: 2,
    troubleshootingVersion: 1,
    bundleVersion: 1,
    exportBundle: input => ipcRenderer.invoke('desktop:support-export-bundle',input),
    copyNote: input => ipcRenderer.invoke('desktop:support-copy-note',input),
    copy: input => ipcRenderer.invoke('desktop:support-copy',input),
    export: input => ipcRenderer.invoke('desktop:support-export',input),
  }),
  backup: Object.freeze({
    status: () => ipcRenderer.invoke('desktop:backup-status'),
    export: input => ipcRenderer.invoke('desktop:backup-export', input),
    inspect: () => ipcRenderer.invoke('desktop:backup-inspect'),
    restore: input => ipcRenderer.invoke('desktop:backup-restore', input),
    cancel: token => ipcRenderer.invoke('desktop:backup-cancel', token),
  }),
}));

// The desktop can host navigation in a persistent child
// view. Keep native links here as the single path through session restore,
// archive routing and dirty-form guards, and for the narrow drawer.
if(process.argv.includes('--career-pinned-sidebar')){
  document.addEventListener('readystatechange',()=>{
    document.documentElement.setAttribute('data-rail-workspace','');
    // Register the live tooltip plane before pagereveal captures the page.
    // The deferred sidebar module can run after the first snapshot.
    const layer=document.createElement('div');
    layer.className='side-hint-layer';
    document.body?.append(layer);
  },{once:true});
  window.addEventListener('career-navigation-stayed',()=>ipcRenderer.send('rail:restore'));
  window.addEventListener('rail-navigation-cancelled',()=>ipcRenderer.send('rail:restore'));
  let available=true;
  ipcRenderer.on('rail:unavailable',()=>{
    available=false;document.documentElement?.removeAttribute('data-pinned-rail');
    document.documentElement?.removeAttribute('data-rail-covered');
  });
  window.addEventListener('DOMContentLoaded',()=>{
    const sidebar=document.getElementById('app-sidebar'),root=document.documentElement;
    if(!sidebar||!available){ipcRenderer.send('rail:state',null);return;}
    const items=[...sidebar.querySelectorAll('.brand,.side-tools button,.area-button,.side-leaf')];
    const narrow=matchMedia('(max-width:760px)');
    const themeKeys=['data-color-mode','data-theme','data-accent','data-picked-purple','data-reduce-motion','data-pointer-mode'];
    const menu=sidebar.querySelector('.area-nav');
    const needsReservation=location.pathname==='/settings'&&!CSS.supports('left','anchor(--workspace-rail right)');
    let scrollTop=0,frame;
    ipcRenderer.on('rail:scroll',(_event,offset)=>{
      scrollTop=offset;
      // Keep the covered document layer aligned before a native view handoff.
      if(menu&&root.hasAttribute('data-pinned-rail')&&Math.abs(menu.scrollTop-offset)>.5)menu.scrollTop=offset;
    });
    // close() clears :modal immediately, while Chromium still composites the
    // dialog and its backdrop. Keep the document rail in that same layer
    // until the actual top-layer exit, including interrupted/nested closes.
    const covers=new Set();
    function covered(){
      for(const dialog of document.querySelectorAll('dialog:modal'))covers.add(dialog);
      let exiting=false;
      for(const dialog of covers){
        if(dialog.matches(':modal'))continue;
        if(dialog.isConnected&&getComputedStyle(dialog).overlay==='auto')exiting=true;
        else covers.delete(dialog);
      }
      if(exiting&&!frame)frame=requestAnimationFrame(()=>{frame=null;sync();});
      return narrow.matches||covers.size||document.querySelector('#roadmap-surface:popover-open,.driver-active');
    }
    let previous,connected=false,paintPending=false,blend,started;
    function holdingPage(){
      if(document.querySelector('#page-read-indicator[hidden]'))return true;
      if(root.hasAttribute('data-route-paint')){paintPending=true;return true;}
      if(paintPending){
        paintPending=false;
        // A heavy first paint can separate a CSS unpause from the actual
        // compositor start. Observe the live transition, never a fixed delay.
        blend=document.getAnimations().find(a=>a.effect?.pseudoElement==='::view-transition-new(workbench-page)');
        if(blend){
          const release=()=>{
            if(blend?.startTime!=null)started=performance.timeOrigin+blend.startTime;
            blend=null;sync();
          };
          blend.ready.then(release,release);
        }
      }
      return !!blend;
    }
    function sync(){
      if(!available)return;
      const width=sidebar.getBoundingClientRect().width;
      // A modal temporarily hides the child view, not its layout column.
      const reserved=narrow.matches?'0px':width+'px';
      // Appearance is outside the grid. Modern desktop engines align it
      // during layout; fall back to observer updates only on older engines.
      if(needsReservation&&root.style.getPropertyValue('--rail-reserved')!==reserved)
        root.style.setProperty('--rail-reserved',reserved);
      if(!connected)return;
      const on=width>0&&!covered();
      root.toggleAttribute('data-pinned-rail',on);
      root.toggleAttribute('data-rail-covered',!on&&!narrow.matches&&covers.size>0);
      if(!on&&covers.size&&menu)menu.scrollTop=scrollTop;
      if(!on)document.querySelector('.side-hint')?.classList.remove('shown');
      const state=on?{
        holding:holdingPage(),started,
        width,modeWidth:Number(sidebar.dataset.modeWidth)||0,tree:root.hasAttribute('data-side-tree'),fold:root.hasAttribute('data-side-fold'),
        area:items.findIndex(el=>el.matches('.area-button.active')),
        leaf:items.findIndex(el=>el.matches('.side-leaf.active')),
        theme:Object.fromEntries(themeKeys.map(k=>[k,root.getAttribute(k)])),
        accent:root.style.getPropertyValue('--user-accent')
      }:null;
      // A height-only resize also changes the child view's viewport.
      const key=JSON.stringify([state,innerHeight,devicePixelRatio]);
      if(previous!==key){previous=key;ipcRenderer.send('rail:state',state);}
    }
    const observer=new MutationObserver(sync);
    observer.observe(root,{attributes:true,attributeFilter:[...themeKeys,'style','data-side-tree','data-side-fold','data-route-paint']});
    const indicator=document.getElementById('page-read-indicator');
    if(indicator)observer.observe(indicator,{attributes:true,attributeFilter:['hidden']});
    document.addEventListener('page-read-settled',sync);
    observer.observe(sidebar,{attributes:true,subtree:true,attributeFilter:['aria-current','data-mode-width']});
    observer.observe(document.body,{attributes:true,subtree:true,attributeFilter:['open']});
    new ResizeObserver(sync).observe(sidebar);
    narrow.addEventListener('change',sync);
    document.addEventListener('toggle',sync,true);
    document.addEventListener('close',sync,true);
    window.addEventListener('pageshow',()=>{previous=undefined;sync();});
    ipcRenderer.on('rail:ready',(_event,tourStyle)=>{
      if(root.hasAttribute('data-roadmap-practice')){
        for(const [key,value] of Object.entries(tourStyle?.theme??{})){
          if(value===null)root.removeAttribute(key);else root.setAttribute(key,value);
        }
        if(tourStyle)root.style.setProperty('--user-accent',tourStyle.accent);
        document.dispatchEvent(new Event('rail-practice-layout'));
        return;
      }
      connected=true;previous=undefined;sync();
    });
    const topLink=()=>document.querySelector('.settings-appearance-screen .reference-heading button')??[...document.querySelectorAll('#workspace-topbar a,#workspace-topbar button')].find(el=>el.offsetWidth&&!el.disabled);
    const skip=document.querySelector('[data-skip-main]');
    ipcRenderer.on('rail:activate',(_event,index)=>{
      if(!available||covered())return;
      items[index]?.click();
    });
    document.addEventListener('keydown',e=>{
      if(e.key==='Tab'&&root.hasAttribute('data-pinned-rail')&&e.target===(e.shiftKey?topLink():skip)){
        e.preventDefault();ipcRenderer.send('rail:enter',e.shiftKey);
      }
    });
    ipcRenderer.on('rail:leave',(_event,reverse)=>(reverse?skip:topLink())?.focus({focusVisible:true}));
    ipcRenderer.on('rail:hint',(_event,index,y)=>{
      const tip=document.querySelector('.side-hint'),el=items[index];
      if(!tip)return;
      if(!el||!root.hasAttribute('data-pinned-rail')||covered()){tip.classList.remove('shown');return;}
      const group=el.closest('.side-branch');
      // Width changes resend the same hint each frame. Replacing its text
      // node invalidates document-wide :has() rules, including long lists.
      const label=(group?group.getAttribute('aria-label')+' · ':'')+el.getAttribute('aria-label');
      const text=tip.firstChild??tip.appendChild(document.createTextNode(''));
      if(text.data!==label)text.data=label;
      tip.style.left=sidebar.getBoundingClientRect().right+8+'px';
      tip.style.top=Math.max(5,Math.min(y-tip.offsetHeight/2,innerHeight-tip.offsetHeight-5))+'px';
      tip.classList.add('shown');
    });
  });
}
