// Presentation only: both modes share the exact editable DOM and document model.
export function installLiveResume({columns,controls,preview,scroll,getScale,setScale,isFitPage,layout,resizable=true}){
 const make=(parent,tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;parent.append(n);return n;};
 const splitter=resizable?document.createElement('div'):null;if(splitter){splitter.className='resume-splitter live-split';splitter.tabIndex=0;splitter.role='separator';splitter.setAttribute('aria-label','调整编辑与预览区域');splitter.setAttribute('aria-valuemin','25');splitter.setAttribute('aria-valuemax','70');controls.after(splitter);}
 let ratio=resizable?38:44;if(resizable)try{ratio=Math.max(25,Math.min(70,Number(localStorage.getItem('career-resume-split'))||38));}catch{}
 if(!resizable){columns.classList.add('resume-fixed-columns');columns.dataset.pane='edit';let editing=null,needsAnchor=false,editTop=0,caret=null;
  function remember(event){
   const input=event.target,section=input.closest('[data-module]');
   if(!section||!input.matches('input:not([type=checkbox]):not([type=file]),textarea,select'))return;
   if(editing?.input!==input||event.type==='input')needsAnchor=true;
   editing={input,key:section.dataset.module};
  }
  controls.addEventListener('focusin',remember);controls.addEventListener('input',remember);
  const tabs=document.createElement('div');tabs.className='resume-fixed-tabs';tabs.setAttribute('role','group');tabs.setAttribute('aria-label','简历工作区');columns.before(tabs);for(const [key,label]of [['edit','填写简历'],['preview','A4 预览']]){const b=make(tabs,'button',label);b.type='button';b.setAttribute('aria-pressed',String(key==='edit'));b.onclick=()=>{
   if(key===columns.dataset.pane)return;
   const input=editing?.input,valid=input?.isConnected&&controls.contains(input);
   if(key==='preview'){
    editTop=controls.scrollTop;caret=valid&&input.selectionStart!=null?[input.selectionStart,input.selectionEnd,input.selectionDirection]:null;
   }
   columns.dataset.pane=key;for(const other of tabs.children)other.setAttribute('aria-pressed',String(other===b));layout();
   if(key==='preview'&&valid&&needsAnchor){
    const target=scroll.querySelector(editing.key==='basics'?'.resume-identity':'[data-resume-section="'+CSS.escape(editing.key)+'"]');
    if(target)scroll.scrollTop+=target.getBoundingClientRect().top-scroll.getBoundingClientRect().top-scroll.clientTop-8;
    needsAnchor=false;
   }
   if(key==='edit'&&valid){
    input.focus({preventScroll:true});if(caret)input.setSelectionRange(...caret);controls.scrollTop=editTop;
   }
  };}}
 const narrow=()=>innerWidth<=900;
 const ratioSet=value=>{ratio=resizable?Math.max(25,Math.min(70,value)):44;columns.style.setProperty('--resume-editor-ratio',ratio+'%');splitter?.setAttribute('aria-valuenow',String(Math.round(ratio)));splitter?.setAttribute('aria-orientation',narrow()?'horizontal':'vertical');if(resizable)try{localStorage.setItem('career-resume-split',String(ratio));}catch{}layout();};
 if(splitter){splitter.onpointerdown=e=>{if(e.button!==0)return;splitter.setPointerCapture(e.pointerId);splitter.dataset.dragging='true';splitter.focus({preventScroll:true});e.preventDefault();};splitter.onpointermove=e=>{if(!splitter.hasPointerCapture(e.pointerId))return;const r=columns.getBoundingClientRect(),css=getComputedStyle(columns),start=narrow()?r.top+parseFloat(css.paddingTop):r.left+parseFloat(css.paddingLeft),size=narrow()?columns.clientHeight-parseFloat(css.paddingTop)-parseFloat(css.paddingBottom):columns.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight);if(size>0)ratioSet(((narrow()?e.clientY:e.clientX)-start-6)/size*100);};const end=e=>{delete splitter.dataset.dragging;if(e?.pointerId!=null&&splitter.hasPointerCapture(e.pointerId))splitter.releasePointerCapture(e.pointerId);};splitter.onpointerup=splitter.onpointercancel=splitter.onlostpointercapture=end;
 splitter.onkeydown=e=>{const direction=['ArrowLeft','ArrowUp'].includes(e.key)?-1:['ArrowRight','ArrowDown'].includes(e.key)?1:0;if(direction){e.preventDefault();ratioSet(ratio+direction*(e.shiftKey?5:1));}if(e.key==='Home'){e.preventDefault();ratioSet(25);}if(e.key==='End'){e.preventDefault();ratioSet(70);}};}
 const head=preview.querySelector('header');head.classList.add('resume-preview-toolbar-clean');const identity=make(head,'div');identity.className='resume-preview-identity';identity.append(head.querySelector('strong'));const zoom=make(head,'div');zoom.className='resume-continuous-zoom resume-zoom-controls-clean';zoom.role='group';zoom.setAttribute('aria-label','预览缩放');zoom.append(head.querySelector('#resume-page-count'));const stepper=make(zoom,'div');stepper.className='resume-zoom-stepper';const act=(parent,text,fn,label)=>{const b=make(parent,'button',text);b.type='button';b.className='secondary';b.onclick=fn;if(label)b.setAttribute('aria-label',label);return b;};
 const less=act(stepper,'−',()=>scale(getScale()-.05),'缩小 5%'),percent=make(stepper,'input');percent.type='number';percent.min='50';percent.max='150';percent.step='1';percent.setAttribute('aria-label','预览缩放百分比');make(stepper,'span','%');const more=act(stepper,'＋',()=>scale(getScale()+.05),'放大 5%');
 const slider=make(zoom,'input');slider.type='range';slider.min='50';slider.max='150';slider.step='1';slider.setAttribute('aria-label','连续缩放');
 const tip=make(zoom,'span');tip.className='resume-slider-value';tip.popover='manual';tip.setAttribute('aria-hidden','true');
 let tipTimer,adjusting=false;
 function closeTip(){clearTimeout(tipTimer);adjusting=false;if(tip.matches(':popover-open'))tip.hidePopover();}
 function showTip(){
  if(!slider.isConnected||!slider.getClientRects().length)return;
  clearTimeout(tipTimer);
  tip.textContent=slider.value+'%';if(!tip.matches(':popover-open'))tip.showPopover();
  const rect=slider.getBoundingClientRect(),fraction=(Number(slider.value)-Number(slider.min))/(Number(slider.max)-Number(slider.min));
  const x=rect.left+8+fraction*Math.max(0,rect.width-16),half=tip.offsetWidth/2;
  tip.style.left=Math.max(half+2,Math.min(innerWidth-half-2,x))+'px';
  tip.style.top=Math.max(2,rect.top-tip.offsetHeight-4)+'px';
 }
 function releaseTip(){adjusting=false;clearTimeout(tipTimer);tipTimer=setTimeout(closeTip,850);}
 slider.addEventListener('pointerdown',()=>{adjusting=true;showTip();});
 slider.addEventListener('pointerup',releaseTip);
 slider.addEventListener('pointercancel',closeTip);slider.addEventListener('blur',closeTip);
 slider.addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','PageUp','PageDown'].includes(e.key)){adjusting=true;showTip();}});
 slider.addEventListener('keyup',()=>{if(adjusting)releaseTip();});
 function scale(value){setScale(Math.max(Number(percent.min)/100,Math.min(1.5,Math.round(value*100)/100)));sync(true);}
 function sync(force=false){percent.setCustomValidity('');const value=String(Math.round(getScale()*100));if(isFitPage())percent.min=slider.min=String(Math.min(50,Number(value)));if(force===true||document.activeElement!==percent)percent.value=value;slider.value=value;less.disabled=Number(value)<=Number(percent.min);more.disabled=Number(value)>=150;}
 percent.onchange=()=>{const v=Number(percent.value);if(!Number.isFinite(v)||v<Number(percent.min)||v>150){percent.setCustomValidity('请选择'+percent.min+'%到150%');percent.reportValidity();sync(true);return;}percent.setCustomValidity('');scale(v/100);};slider.oninput=()=>{scale(Number(slider.value)/100);showTip();if(!adjusting)releaseTip();};const reset=act(zoom,'',()=>scale(1),'重置缩放至 100%');reset.classList.add('resume-zoom-reset-clean');reset.title='重置缩放至 100%';const mark=document.createElementNS('http://www.w3.org/2000/svg','svg');mark.setAttribute('viewBox','0 0 24 24');mark.setAttribute('aria-hidden','true');mark.innerHTML='<path d="M3 11a9 9 0 1 1 2 7M3 4v7h7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>';reset.prepend(mark);
 columns.addEventListener('resume-preview-updated',sync);addEventListener('resize',()=>ratioSet(ratio));ratioSet(ratio);sync();return {sync};
}
