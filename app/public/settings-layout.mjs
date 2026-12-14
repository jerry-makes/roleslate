import {reducedSurfaceMotion} from './surface-motion.mjs';
const paths = {
  mode:'M3 4h18v13H3z M8 21h8 M12 17v4',
  accent:'M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1-3.7 1.8 1.8 0 0 1 1-3.3h2a4 4 0 0 0 4-4c0-4-4-7-9-7z M7 10h.01 M10 7h.01 M15 7h.01',
  font:'M3 19l6-14 6 14 M5.2 14h7.6 M16 10h6 M19 10v9',
  motion:'M3 7h9 M2 12h6 M4 17h6 M11 12l5-7 5 7-5 7z',
  folder:'M3 6h6l2 2h10v12H3z',
  backup:'M4 8h16v12H4z M8 8V4h8v4 M9 13h6',
  support:'M5 5h14v12h-8l-4 4v-4H5z M9 9h6 M9 13h3',
  status:'M3 4h18v14H3z M6 12h3l2-4 2 6 2-3h3 M9 21h6',
  help:'M12 2a10 10 0 1 0 .01 0 M12 11v6 M12 7h.01',
  power:'M12 2v10 M7 5a8 8 0 1 0 10 0',
  window:'M3 4h18v16H3z M3 9h18',
  next:'m9 5 7 7-7 7'
};
function icon(name) {
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
  const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',paths[name]);svg.append(path);return svg;
}
export function settingsButton(parent,label,run,primary=false){const button=document.createElement('button');button.type='button';button.textContent=label;button.className=primary?'primary':'secondary';button.onclick=run;parent.append(button);return button;}
export function settingsPanel(root,title){const panel=document.createElement('section');panel.className='settings-panel';const header=document.createElement('header');header.className='settings-panel-head';const h=document.createElement('h2');h.textContent=title;header.append(h);const body=document.createElement('div');body.className='settings-panel-body';panel.append(header,body);root.append(panel);return body;}
export function settingsRow(root,title,copy,glyph){
  const row=document.createElement('div');row.className='settings-row';
  if(glyph)row.append(icon(glyph));
  const body=document.createElement('div');body.className='settings-row-copy';
  const h=document.createElement('h3');h.textContent=title;body.append(h);
  if(copy){const p=document.createElement('p');p.textContent=copy;p.className='hint';body.append(p);}
  const control=document.createElement('div');control.className='settings-row-control';row.append(body,control);root.append(row);return control;
}
export function settingsEntry(root,title,glyph,run){
  const button=settingsButton(root,'',run);button.className='settings-entry';
  const label=document.createElement('span');label.textContent=title;
  button.append(icon(glyph),label,icon('next'));return button;
}
export function settingsWorkspace(root,renderOverview,details){
  const overview=document.createElement('div');overview.className='settings-overview';
  const detail=document.createElement('div');detail.className='settings-detail';detail.hidden=true;
  const back=settingsButton(detail,'‹ 返回设置',()=>goBack());
  back.id='settings-back-overview';
  const header=document.createElement('header'),title=document.createElement('h2');
  header.className='settings-detail-heading';detail.prepend(header);header.append(back,title);
  root.replaceChildren(overview,detail);
  const panels=new Map();
  let active='',returnOffset=0,returnTo=null,frame;
  const scrollHost=()=>{
    for(let el=root.parentElement;el;el=el.parentElement)
      if(/auto|scroll/.test(getComputedStyle(el).overflowY))return el;
    return document.scrollingElement;
  };
  let surfaceMotion=null,shellWasInert=false,leaving=false,backPending=false;
  const shell=root.closest('.app');
  function open(id,trigger){
    if(!Object.hasOwn(details,id)||leaving||backPending||active===id)return;
    returnOffset=scrollHost().scrollTop;returnTo=trigger;
    history.replaceState({...history.state,settingsScroll:returnOffset,settingsFocus:trigger.id},'');
    const url=new URL(location.href);url.search='';url.hash='';url.searchParams.set('section',id);
    history.pushState({...history.state,settingsInternal:true},'',url);
    render(true);
  }
  function goBack(){
    if(leaving||backPending)return;
    if(history.state?.settingsInternal){backPending=true;history.back();return;}
    const url=new URL(location.href);url.search='';url.hash='';
    if(active==='update-log')url.searchParams.set('section','about');
    history.replaceState(history.state,'',url);render(true);
  }
  function render(focus=false,departed=''){
    const url=new URL(location.href);
    if(url.searchParams.get('section')==='support'){
      url.search='';url.hash='';history.replaceState(history.state,'',url);
    }
    // Resolve legacy bookmarks before deciding which surface to mount.
    const legacy=url.searchParams.get('section');
    const updateLink=['privacy','update','updates','software-updates','support-privacy'].includes(legacy)||
      ['#software-updates','#settings-updates','#updates'].includes(url.hash);
    if(updateLink||url.hash==='#update-log'){
      url.searchParams.set('section',url.hash==='#update-log'?'update-log':'about');
      url.hash='';
      history.replaceState(history.state,'',url);
    }
    const id=url.searchParams.get('section')||'';
    const next=Object.hasOwn(details,id)?id:'';
    if(active&&next!==active){
      if(leaving)return;
      leaving=true;detail.dispatchEvent(new Event('settings-leave'));
      const progress=Number(getComputedStyle(detail).opacity);surfaceMotion?.cancel();
      surfaceMotion=appearanceTransition(detail,false,progress);
      const finish=()=>{
        if(!leaving)return;
        leaving=false;surfaceMotion?.cancel();surfaceMotion=null;
        const previous=active;active='';
        // A subsequent visit must use the latest verified release, not a cached panel.
        if(previous==='update-log'){panels.get(previous)?.remove();panels.delete(previous);}
        if(detail.classList.contains('settings-appearance-screen')){
          detail.classList.remove('settings-appearance-screen');root.append(detail);
          if(shell)shell.inert=shellWasInert;
        }
        render(focus,previous);
      };
      if(surfaceMotion)surfaceMotion.finished.then(finish,()=>{});else finish();return;
    }
    const resumeFrom=leaving?Number(getComputedStyle(detail).opacity):null;
    if(leaving){leaving=false;surfaceMotion?.cancel();surfaceMotion=null;}
    const previous=departed||active;active=next;
    const heading=({appearance:'主题与外观',about:'关于','update-log':'更新日志'})[next];
    document.dispatchEvent(new Event('settings-update-view'));
    header.classList.toggle('reference-heading',!!heading);
    title.hidden=!heading;title.textContent=heading||'';
    back.textContent=heading?'←':'‹ 返回设置';if(heading)back.setAttribute('aria-label',next==='update-log'?'返回关于':'返回设置');else back.removeAttribute('aria-label');
    detail.dataset.section=next;overview.hidden=!!next&&next!=='appearance';detail.hidden=!next;
    if(next==='appearance'&&!detail.classList.contains('settings-appearance-screen')){
      detail.classList.add('settings-appearance-screen');document.body.append(detail);
      if(shell){shellWasInert=shell.inert;shell.inert=true;}
      detail.scrollTop=0;
    }
    if(next&&(next!==previous||resumeFrom!==null)){
      const entering=appearanceTransition(detail,true,resumeFrom??0);surfaceMotion=entering;
      entering?.finished.then(()=>{if(surfaceMotion===entering){entering.cancel();surfaceMotion=null;}},()=>{});
    }
    for(const [key,panel] of panels)panel.hidden=key!==next;
    if(next&&!panels.has(next)){
      const panel=document.createElement('section');panel.id='settings-'+next;panels.set(next,panel);detail.append(panel);
      const mount=async()=>{
        panel.replaceChildren();panel.setAttribute('aria-busy','true');
        try{await details[next](panel,open);}
        catch{const error=document.createElement('p');error.role='status';error.textContent='暂时无法读取，请重试。';panel.append(error);settingsButton(panel,'重新读取',mount);}
        finally{panel.removeAttribute('aria-busy');}
      };
      void mount();
    }
    cancelAnimationFrame(frame);
    frame=requestAnimationFrame(()=>{
      if(next){
        // A quick keyboard action may focus the download switch before the first frame.
        if(next==='about'&&panels.get(next)?.contains(document.activeElement))return;
        const resumeAbout=previous==='update-log'&&next==='about';
        if(next!=='appearance')scrollHost().scrollTop=resumeAbout?(history.state?.settingsScroll??returnOffset):0;
        if(resumeAbout)document.getElementById('update-log')?.focus({preventScroll:true});
        else if(focus||next==='update-log'||next==='about')back.focus({preventScroll:true});
        return;
      }
      if(previous){
        scrollHost().scrollTop=history.state?.settingsScroll??returnOffset;
        const opener=document.getElementById(history.state?.settingsFocus)||returnTo;
        const target=opener&&!opener.closest('[hidden]')?opener:document.getElementById('settings-tab-'+(previous==='about'?'help':previous));
        if(focus){
          target?.focus({preventScroll:true});
          if(target!==opener||(!returnTo&&history.state?.settingsScroll==null))target?.scrollIntoView({block:'nearest'});
        }
      }else if(id==='generated-files'||id==='help'){
        document.getElementById('settings-tab-'+id)?.scrollIntoView({block:'nearest'});
      }
    });
  }

  settingsPressFeedback(overview);settingsPressFeedback(detail);
  detail.addEventListener('keydown',event=>{if(active&&event.key==='Escape'&&!event.defaultPrevented&&!event.target.closest('dialog[open],select,[aria-expanded=true][role=combobox]')){event.preventDefault();goBack();}});
  renderOverview(overview,open);
  render();
  window.addEventListener('popstate',()=>{backPending=false;render(true);});
}

export function settingsPressFeedback(root){
  root.addEventListener('pointerdown',event=>{
    if(root.classList.contains('settings-detail') && !root.classList.contains('settings-appearance-screen'))return;
    const control=event.target.closest('button,.settings-switch-row');
    if(!control||!root.contains(control)||event.button!==0||control.disabled||control.matches('.switch,.appearance-swatch,.appearance-custom,[aria-haspopup="dialog"]')||reducedSurfaceMotion())return;
    const box=control.getBoundingClientRect(),x=event.clientX-box.left,y=event.clientY-box.top;
    const diameter=2*Math.hypot(Math.max(x,box.width-x),Math.max(y,box.height-y));
    const ink=document.createElement('i');ink.className='settings-press-ink';ink.setAttribute('aria-hidden','true');
    Object.assign(ink.style,{left:x+'px',top:y+'px',width:diameter+'px',height:diameter+'px'});
    control.insertBefore(ink,control.lastElementChild);
    ink.animate([{transform:'translate(-50%,-50%) scale(.03)'},{transform:'translate(-50%,-50%) scale(1)'}],{duration:225,easing:'cubic-bezier(.2,0,.2,1)',fill:'both'});
    const listeners=new AbortController();
    const release=e=>{
      if(e.pointerId!=null&&e.pointerId!==event.pointerId)return;
      listeners.abort();ink.animate([{opacity:.075},{opacity:0}],{duration:125,fill:'both'}).finished.finally(()=>ink.remove());
    };
    for(const name of ['pointerup','pointercancel','blur'])window.addEventListener(name,release,{capture:true,signal:listeners.signal});
    control.addEventListener('pointerleave',release,{signal:listeners.signal});
  });
}

export function settingsSwitchRow(toggle){
  const row=toggle.closest('.settings-row');
  row.classList.add('settings-switch-row');
  row.addEventListener('click',e=>{
    if(!toggle.disabled&&!e.target.closest('button')){toggle.click();toggle.focus({preventScroll:true});}
  });
}

const folding=new WeakMap();
export function revealSetting(trigger,region,open,position=false){
  const previous=folding.get(region),height=region.hidden?0:region.offsetHeight;
  const opacity=region.hidden?0:Number(getComputedStyle(region).opacity);
  previous?.cancel();folding.delete(region);
  trigger.setAttribute('aria-expanded',String(open));
  region.hidden=false;region.inert=!open;
  if(reducedSurfaceMotion()){region.hidden=!open;region.style.overflow='';return;}
  const duration=position?280:260;
  region.style.overflow='clip';
  const animation=region.animate([
    {height:height+'px',opacity},
    {height:(open?region.offsetHeight:0)+'px',opacity:open?1:0}
  ],{duration,easing:'cubic-bezier(.32,0,.25,1)',fill:'both'});
  folding.set(region,animation);
  animation.finished.then(()=>{
    if(folding.get(region)!==animation)return;
    region.hidden=!open;region.style.overflow='';folding.delete(region);animation.cancel();
    if(position&&open&&trigger.closest('[data-section="appearance"]')){
      const host=region.closest('.settings-appearance-screen');if(!host)return;
      const extra=region.getBoundingClientRect().bottom+12-host.getBoundingClientRect().bottom;
      const space=trigger.getBoundingClientRect().top-host.getBoundingClientRect().top-70;
      if(extra>0&&space>0)host.scrollBy({top:Math.min(space,extra),behavior:'smooth'});
    }
  },()=>{});
}

export function appearanceTransition(element,enter,progress=enter?0:1){
  if(reducedSurfaceMotion())return null;
  const frame=p=>({opacity:p,transform:'scale('+(0.96+p*.04)+')'});
  return element.animate([frame(progress),frame(enter?1:0)],{duration:enter?220:160,easing:'cubic-bezier(.4,0,.2,1)',fill:'both'});
}
