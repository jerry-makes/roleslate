import {showResultToast} from './ui-surfaces.mjs';

const inReader=()=>location.pathname==='/settings'&&(
  ['about','privacy','support-privacy','update','updates','software-updates','update-log'].includes(new URLSearchParams(location.search).get('section'))||
  ['#updates','#software-updates','#settings-updates','#update-log'].includes(location.hash)
);

// Keep the corner available to existing progress surfaces and movable notes.
// Observe only while a verified update is waiting for a decision.
function dock(card){
  const neighbors='.task-progress-floating,.mail-sync-floating,.floating-note,.note-composer';
  function place(){
    if(!card.offsetWidth)return;
    const w=card.offsetWidth,h=card.offsetHeight,gap=12;
    const bounds=document.querySelector('.workspace')?.getBoundingClientRect();
    const left=Math.max(0,bounds?.left||0);
    const boxes=Array.from(document.querySelectorAll(neighbors),el=>el.getBoundingClientRect())
      .filter(r=>r.width&&r.height);
    let right=20,bottom=20;
    for(const box of boxes.sort((a,b)=>b.right-a.right)){
      const x=innerWidth-right,y=innerHeight-bottom;
      if(x<=box.left-gap||x-w>=box.right+gap||y<=box.top-gap||y-h>=box.bottom+gap)continue;
      if(box.left-w-gap>left+12&&box.height>160)right=Math.ceil(innerWidth-box.left+gap);
      else if(box.top-h-gap>74)bottom=Math.ceil(innerHeight-box.top+gap);
      else if(box.left-w-gap>left+12)right=Math.ceil(innerWidth-box.left+gap);
    }
    card.style.right=right+'px';card.style.bottom=bottom+'px';
  }
  const size=new ResizeObserver(place);
  const changes=new MutationObserver(observe);
  function observe(){
    size.disconnect();changes.disconnect();
    size.observe(card);
    changes.observe(document.body,{childList:true});
    for(const el of document.querySelectorAll('.floating-notes'))changes.observe(el,{childList:true});
    for(const el of document.querySelectorAll(neighbors)){
      size.observe(el);
      changes.observe(el,{attributes:true,attributeFilter:['style','hidden','class']});
    }
    place();
  }
  observe();
  window.addEventListener('resize',place);
  return ()=>{size.disconnect();changes.disconnect();window.removeEventListener('resize',place);};
}

function createPrompt(state,choose){
  const card=document.createElement('aside');
  card.className='update-ready-card';
  card.setAttribute('aria-label','软件更新');
  // All update metadata is inserted as text.
  card.innerHTML=`<div role="status" aria-live="polite">
    <strong><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m-5-5 5 5 5-5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg><span></span></strong>
    <p></p></div><div class="update-ready-actions"><button type="button" class="secondary">稍后</button><button type="button" class="primary">安装并重启</button></div>`;
  card.querySelector('span').textContent=(state.simulated?'模拟更新 ':'新版本 ')+state.version+' 已就绪';
  const message=card.querySelector('p');
  const [later,install]=card.querySelectorAll('button');
  later.onclick=()=>choose('defer',state.version);
  install.onclick=()=>choose('installReady',state.version);
  const detail=state.simulated?'仅模拟安装，不会重启工作台。':'安装前请保存正在编辑的内容。';
  function paint(busy,reason){
    card.setAttribute('aria-busy',String(!!busy));
    later.disabled=install.disabled=!!busy;
    install.textContent=busy==='installReady'?'正在准备…':'安装并重启';
    message.textContent=reason||detail;
  }
  paint(null,state.message);
  (document.querySelector('.workspace')??document.body).append(card);
  const release=dock(card);
  return {version:state.version,paint,remove(){release();card.remove();}};
}

export function installUpdateNotice(api=window.desktopAPI?.updates){
  if(!api?.onChange||!api.defer||!api.installReady)return;
  let prompt,sequence=0,unsubscribe,busy,paused=false;
  function dismiss(){prompt?.remove();prompt=undefined;}
  function show(state){
    if(paused||inReader()||!state?.autoDownload||!state.available||state.phase!=='ready'||
       !state.version||state.promptDeferred||state.ok===false){dismiss();return;}
    if(prompt?.version!==state.version){
      dismiss();prompt=createPrompt(state,choose);
    }
    prompt.paint(busy,state.message);
  }
  async function refresh(){
    const request=++sequence;
    try{
      const snapshot=await api.status();
      if(request===sequence)show(snapshot);
    }catch{/* The view may already be unloading. */}
  }
  async function choose(action,version){
    if(busy||paused||prompt?.version!==version)return;
    busy=action;prompt.paint(action);
    let next;
    try{next=await api[action](version);}catch{/* Preserve the pending choice for retry. */}
    busy=undefined;
    if(paused)return;
    if(!next||next.ok===false){
      await refresh();
      if(prompt?.version===version)prompt.paint(null,action==='defer'?'未能记住选择，请重试。':'安装未开始，请重试。');
      return;
    }
    // Always re-read: the host can veto quitting after the apply call returns.
    await refresh();
    if(action!=='installReady')return;
    if(next.phase==='simulated')showResultToast(next.message);
    if(next.phase==='untrusted'||next.phase==='download_failed'){
      showResultToast('更新校验未通过，请重新检查更新。',{error:true,retryLabel:'前往关于',
        retry:()=>location.assign('/settings?section=about')});
    }
  }
  function subscribe(){
    paused=false;
    unsubscribe=api.onChange(refresh);
    void refresh();
  }
  subscribe();
  document.addEventListener('settings-update-view',()=>{if(inReader())dismiss();else void refresh();});
  addEventListener('pagehide',()=>{paused=true;sequence++;unsubscribe?.();dismiss();});
  addEventListener('pageshow',event=>{if(event.persisted)subscribe();});
}
