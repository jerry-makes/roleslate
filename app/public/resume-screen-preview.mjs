import {afterSurfaceExit} from './surface-motion.mjs';
import {PREVIEW_BASE_SCALE} from './resume-preview-scale.mjs';
// Screen-only controls shared by saved resumes and immutable job archives.
// The source HTML and print dimensions are never rewritten in storage.
const screenStyles='@media screen{#resume-output:not([data-screen-ready=true]){visibility:hidden}html,body{margin:0;padding:0}body{overflow:auto;background:transparent}.resume-output-actions{display:none!important}.resume-screen-center{display:flex;justify-content:center;min-width:100%;box-sizing:border-box}#resume-output{flex:none;margin:0!important;padding-top:0!important;transform-origin:top center}}@media print{.resume-screen-center{display:block!important;width:auto!important;min-width:0!important}#resume-output{zoom:1!important}.resume-output-actions{display:none!important}}';
// Keep vertical scrolling on the document. Only the export sheet pans across
// its viewport, so hiding its horizontal track cannot hide the vertical one.
const panStyles=`@media screen{
 html[data-fit-scroll]{scrollbar-gutter:stable}
 /* Use the laid-out A4 sheet, including the template's own rounding of 210mm. */
 #resume-output{width:max-content;display:flow-root}
 .resume-screen-center{justify-content:safe center;overflow-x:auto;scrollbar-width:none;overscroll-behavior-x:contain}
 .resume-screen-center[tabindex]{cursor:grab}
 .resume-screen-center[data-panning]{cursor:grabbing;user-select:none}
}`;
function exportFitScale(root,center,fit){
 const doc=root.ownerDocument,view=doc.defaultView;
 const sheet=root.getBoundingClientRect();
 // Decide before zooming whether full width needs vertical scrolling. Near the
 // page-height threshold a scrollbar can otherwise repeatedly resize itself.
 const scroll=fit&&sheet.width>0&&sheet.height*view.innerWidth>view.innerHeight*sheet.width;
 doc.documentElement.toggleAttribute('data-fit-scroll',scroll);
 if(!fit)return;
 const paperWidth=parseFloat(view.getComputedStyle(root).width);
 return paperWidth?(scroll?center.clientWidth:view.innerWidth)/paperWidth:1;
}
function enableSheetPan(center){
 let drag;
 center.addEventListener('pointerdown',event=>{
  if(!center.hasAttribute('tabindex')||event.pointerType!=='mouse'||event.button!==0||event.shiftKey||
    event.target.closest('a,button,input,textarea,select,[contenteditable]'))return;
  // Keep text selection and touchpad scrolling native.
  if([...event.target.childNodes].some(n=>n.nodeType===3&&n.data.trim()))return;
  drag={id:event.pointerId,x:event.clientX,left:center.scrollLeft};
  center.setPointerCapture(event.pointerId);
  center.dataset.panning='';
  event.preventDefault();
 });
 center.addEventListener('pointermove',event=>{
  if(event.pointerId===drag?.id)center.scrollLeft=drag.left+drag.x-event.clientX;
 });
 center.addEventListener('lostpointercapture',()=>{drag=null;delete center.dataset.panning;});
}
export function resumeScreenPreview(frame,{toolbarHost,panOverflow=false,initialPercent,onReady=()=>{},onEscape,compact=false,naturalHeight=false,fitContentHeight=false,maxHeightFraction=.6,workspaceControls=false,minPercent=workspaceControls?50:10}={}){
 const styles=panOverflow?screenStyles+panStyles:screenStyles;
 const toolbar=document.createElement('div');toolbar.className='resume-screen-tools resume-continuous-zoom';toolbar.role='group';toolbar.setAttribute('aria-label','只读简历缩放');if(toolbarHost)toolbarHost.prepend(toolbar);else frame.before(toolbar);
 const base=workspaceControls?PREVIEW_BASE_SCALE:1,min=minPercent,max=workspaceControls?150:200;
 const initial=initialPercent==null?100:Math.max(min,Math.min(max,initialPercent));
 let mode=initialPercent==null?'fit':'manual',scale=base*initial/100,disposed=false,mutation;
 toolbar.dataset.baseScale=String(base);let controls=toolbar,stepper=toolbar,pageCount;
 if(workspaceControls){toolbar.classList.add('resume-preview-toolbar-clean');const identity=document.createElement('div');identity.className='resume-preview-identity';identity.innerHTML='<strong>A4 预览</strong>';toolbar.append(identity);controls=document.createElement('div');controls.className='resume-zoom-controls-clean';toolbar.append(controls);pageCount=document.createElement('span');pageCount.className='resume-page-count';pageCount.textContent='— 页';pageCount.setAttribute('aria-label','页数尚未读取');controls.append(pageCount);stepper=document.createElement('div');stepper.className='resume-zoom-stepper';controls.append(stepper);}
 const action=(text,label,run,parent=controls)=>{const b=document.createElement('button');b.type='button';b.className='secondary small';b.textContent=text;b.setAttribute('aria-label',label);b.onclick=run;parent.append(b);return b;};
 const less=action('−','缩小只读简历',()=>set(scale-.05*base),stepper),percent=document.createElement('input');percent.type='number';percent.value=String(initial);percent.min=String(min);percent.max=String(max);percent.step='1';percent.setAttribute('aria-label','只读简历缩放百分比');stepper.append(percent);const unit=document.createElement('span');unit.textContent='%';stepper.append(unit);
 const more=action('+','放大只读简历',()=>set(scale+.05*base),stepper),slider=document.createElement('input');slider.type='range';slider.min=String(min);slider.max=String(max);slider.step='1';slider.value=String(initial);slider.setAttribute('aria-label','只读简历连续缩放');controls.append(slider);const fit=action('适配宽度','适配简历宽度',()=>{mode='fit';paint();}),actual=action(workspaceControls?'':'100%',workspaceControls?'重置缩放至 100%':'按原尺寸阅读简历',()=>set(base));
 if(!workspaceControls&&frame.classList.contains('resume-library-print')&&!compact){
  toolbar.classList.add('resume-reading-zoom');
  const group=(name,...nodes)=>{const row=document.createElement('div');row.className=name;row.append(...nodes);return row;};
  toolbar.append(group('resume-zoom-adjust',group('resume-zoom-step',less,percent,unit,more),slider),group('resume-zoom-presets',fit,actual));
 }
 if(workspaceControls){fit.hidden=true;actual.classList.add('resume-zoom-reset-clean');actual.title='重置缩放至 100%';actual.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11a9 9 0 1 1 2 7M3 4v7h7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';}
 const announced=document.createElement('output');announced.className='visually-hidden';announced.setAttribute('aria-live','polite');toolbar.append(announced);
 for(const control of [less,more,percent,slider,fit,actual])control.disabled=true;
 percent.onchange=()=>{const value=Number(percent.value);if(!Number.isFinite(value)||value<min||value>max){percent.setCustomValidity('请选择'+min+'%到'+max+'%');percent.reportValidity();paint(true);return;}set(value/100*base);};slider.oninput=()=>set(Number(slider.value)/100*base);
 if(compact)toolbar.hidden=true;
 function set(value){mode='manual';scale=Math.max(min/100*base,Math.min(max/100*base,Math.round(value/base*100)/100*base));paint(true);}
 function paint(forceInput=false){
  if(disposed||!frame.getClientRects().length)return;const doc=frame.contentDocument,root=doc?.getElementById('resume-output');if(!root)return;
  const center=root.closest('.resume-screen-center');
  if(center&&panOverflow){
   // Preserve the paper point at the viewer's centre, even after panning.
   const x=center.scrollWidth>center.clientWidth?(center.scrollLeft+center.clientWidth/2)/center.scrollWidth:.5;
   const page=doc.scrollingElement;
   const y=page.scrollTop>0?(page.scrollTop+page.clientHeight/2)/page.scrollHeight:0;
   scale=exportFitScale(root,center,mode==='fit')??scale;
   root.style.zoom=String(scale);
   if(forceInput&&mode==='manual'){
    center.scrollLeft=x*center.scrollWidth-center.clientWidth/2;
    if(y)page.scrollTop=y*page.scrollHeight-page.clientHeight/2;
   }
   if(center.scrollWidth>center.clientWidth)center.tabIndex=0;
   else center.removeAttribute('tabindex');
  }else{
   const width=parseFloat(doc.defaultView.getComputedStyle(root).width)||794;
   const viewport=doc.documentElement.clientWidth||frame.clientWidth;
   if(mode==='fit')scale=Math.min(base,Math.max(min/100*base,(viewport-24)/width));
   root.style.zoom=String(scale);
   if(center)center.style.width=Math.max(viewport,width*scale+24)+'px';
  }
  const shown=String(Math.round(scale/base*100)),print=doc.getElementById('resume-output-print'),ready=!print||!print.disabled;percent.setCustomValidity('');if(forceInput===true||document.activeElement!==percent)percent.value=shown;slider.value=shown;announced.textContent=shown+'%';for(const control of [percent,slider,fit,actual])control.disabled=!ready;less.disabled=!ready||scale<=min/100*base+.0001;more.disabled=!ready||scale>=max/100*base-.0001;fit.setAttribute('aria-pressed',String(mode==='fit'));actual.setAttribute('aria-pressed',String(mode==='manual'&&Math.abs(scale-base)<.001));
  if(naturalHeight){
   const height=Math.ceil(root.getBoundingClientRect().height)+24+'px';
   if(frame.style.height!==height)frame.style.height=height;
  }else if(fitContentHeight&&(mode==='fit'||!frame.style.height)){const height=Math.min(Math.ceil(root.getBoundingClientRect().height)+24,Math.floor(innerHeight*maxHeightFraction));if(frame.style.height!==height+'px')frame.style.height=height+'px';}
  if(pageCount){const pages=root.dataset.pages||root.querySelectorAll('.resume-paper').length||1;pageCount.textContent=pages+' 页';pageCount.setAttribute('aria-label','共 '+pages+' 页');}if(ready){root.dataset.screenReady='true';onReady();}
 }
 function loaded(){if(disposed)return;const doc=frame.contentDocument;if(!doc)return;
  const root=doc.getElementById('resume-output');if(root&&!root.closest('.resume-screen-center')){const center=doc.createElement('div');center.className='resume-screen-center';root.before(center);center.append(root);
   if(panOverflow)enableSheetPan(center);
  }
  if(!doc.querySelector('style[data-screen-preview]')){const style=doc.createElement('style');style.dataset.screenPreview='';style.textContent=styles;doc.head.append(style);}
  if(onEscape)doc.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();onEscape();}});
  mutation?.disconnect();mutation=new MutationObserver(paint);mutation.observe(doc.body,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled']});paint();requestAnimationFrame(paint);
 }
 frame.addEventListener('load',loaded);const resize=new ResizeObserver(paint);resize.observe(frame);
 if(frame.contentDocument?.getElementById('resume-output'))loaded();
 return {load(html){const css='<style data-screen-preview>'+styles+'</style>';frame.srcdoc=/<\/head>/i.test(html)?html.replace(/<\/head>/i,css+'</head>'):css+html;},resize:paint,destroy(){
  disposed=true;resize.disconnect();mutation?.disconnect();frame.removeEventListener('load',loaded);
  const closing=toolbar.closest('dialog:not([open])');
  if(closing)afterSurfaceExit(closing,()=>toolbar.remove());else toolbar.remove();
 }};
}
