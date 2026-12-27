// @ts-check
// Apply saved presentation before the first styled paint; no credentials are read.
(()=>{
 /** @typedef {Partial<Omit<import('../../ui/src/presentation').Presentation,'fontSize'>> & {fontSize?:string}} SavedPresentation */
 const desktop=/** @type {typeof globalThis & {desktopAPI?:{presentation?:{initial?:SavedPresentation}}}} */(globalThis);
 let saved,p={...(desktop.desktopAPI?.presentation?.initial??{})};
 try{saved=localStorage.getItem('career-presentation-v1');const value=saved&&JSON.parse(saved);if(value&&typeof value==='object'&&!Array.isArray(value))p=value;}catch{}const root=document.documentElement;
 // Navigation uses the same initial desktop preferences as the theme, before first paint.
 // The practice origin has separate storage. Render the entry mode on every
 // chapter before layout, expanding a folded tree only inside the exercise.
 const practice=root.dataset.roadmapPractice!==undefined;
 if(!practice)root.dataset.pointerMode=p.pointerMode==='system'?'system':'theme';
 root.toggleAttribute('data-side-tree',practice?root.dataset.roadmapAreas===undefined:p.sidebarMode!=='areas');
 root.toggleAttribute('data-side-fold',!practice&&!!p.sidebarMode&&p.treeFolded===true);
 try{root.toggleAttribute('data-assistant-history-collapsed',localStorage.getItem('career-agent-sessions-collapsed')==='true');}catch{}const choice=['light','dark','system'].includes(p.colorMode??'')?p.colorMode:'light',dark=choice==='dark'||choice==='system'&&matchMedia('(prefers-color-scheme:dark)').matches;root.dataset.colorMode=dark?'dark':'light';root.dataset.colorPreference=choice;root.dataset.theme=dark?'dark':'white';const accent=p.defaultAccent===true?'purple':p.accent;root.toggleAttribute('data-picked-purple',p.defaultAccent===false&&accent==='purple');const custom=typeof accent==='string'&&/^#[0-9a-f]{6}$/i.test(accent);root.dataset.accent=custom?'custom':['purple','blue','teal'].includes(accent??'')?accent:'purple';if(custom)root.style.setProperty('--user-accent',accent);else root.style.removeProperty('--user-accent');root.dataset.fontSize='compact';root.dataset.reduceMotion=String(p.reduceMotion===true);if(!saved||(p.fontSize&&p.fontSize!=='compact'))try{localStorage.setItem('career-presentation-v1',JSON.stringify({...p,fontSize:'compact'}));}catch{}})();

// A rapid second navigation can supersede either snapshot before the
// first frame. Observe ready even when the document never reaches reveal.
(()=>{
  /** @param {Event & {viewTransition?:ViewTransition|null}} event */
  const watch=({viewTransition})=>{
    viewTransition?.ready.catch(error=>{
      if(error?.name!=='AbortError')throw error;
    });
  };
  globalThis.addEventListener?.('pageswap',watch);
  globalThis.addEventListener?.('pagereveal',watch);
})();
