import {openDateCalendar} from './date-calendar.mjs';
import {removeSurface} from './surface-motion.mjs';
import {imageCanvas,avatarData} from './resume-photo.mjs';
const node=(p,t,text)=>{const n=document.createElement(t);if(text!==undefined)n.textContent=text;p.append(n);return n;};
const button=(p,text,fn)=>{const b=node(p,'button',text);b.type='button';b.onclick=fn;return b;};
export function monthPicker(field,label,readonly){
 field.hidden=true;const holder=node(field.parentElement,'span');holder.className='resume-month-control';
 const trigger=button(holder,'',()=>open());trigger.className='resume-month-trigger';trigger.setAttribute('aria-label',label);trigger.setAttribute('aria-haspopup','dialog');trigger.disabled=readonly;
 const paint=()=>{trigger.textContent=field.value||'选择年月';trigger.classList.toggle('is-empty',!field.value);};paint();let locked=false;
 Object.defineProperty(field,'readOnly',{get:()=>locked,set:v=>{locked=!!v;trigger.disabled=locked||readonly;}});
 function open(){
  if(locked||readonly)return;
  openDateCalendar(trigger,{label,kind:'month',value:field.value,ongoing:/结束/.test(label),onCommit:value=>{
   if(value===field.value)return;field.value=value;field.oninput();paint();
  }});
 }
 return trigger;
}

export function cropResumePhoto(file){return new Promise(resolve=>{
 const opener=document.activeElement,d=node(document.body,'dialog');d.className='resume-upload-crop';d.setAttribute('aria-label','裁剪简历照片');node(d,'h2','裁剪照片');const status=node(d,'p','拖动选框移动，拖动边角调整范围。');status.role='status';const stage=node(d,'div');stage.className='resume-crop-stage';const canvas=node(stage,'canvas'),box=node(stage,'div');box.className='resume-crop-box';box.tabIndex=0;box.setAttribute('aria-label','移动裁剪框，可使用方向键');box.hidden=true;
 const directions={nw:'左上角',n:'上边',ne:'右上角',e:'右边',se:'右下角',s:'下边',sw:'左下角',w:'左边'};for(const [key,label]of Object.entries(directions)){const h=button(box,'',()=>{});h.className='resume-crop-handle';h.dataset.handle=key;h.setAttribute('aria-label','调整'+label);}
 const foot=node(d,'footer');button(foot,'取消',()=>d.close());const done=button(foot,'完成裁剪',()=>{try{result=avatarData(source,crop);d.close();}catch{status.textContent='选区无法生成照片，请调整范围后重试。';}});done.className='primary';done.disabled=true;
 let source,crop,result=null,start=null;
 const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 const paint=()=>{if(!source||!crop)return;for(const [k,v]of Object.entries({left:crop.x/source.width,top:crop.y/source.height,width:crop.w/source.width,height:crop.h/source.height}))box.style[k]=v*100+'%';};
 function adjust(base,dx,dy,handle){const min=Math.min(16,source.width/4,source.height/4);if(!handle)return{x:clamp(base.x+dx,0,source.width-base.w),y:clamp(base.y+dy,0,source.height-base.h),w:base.w,h:base.h};let l=base.x,t=base.y,r=l+base.w,b=t+base.h;if(handle.includes('w'))l=clamp(l+dx,0,r-min);if(handle.includes('e'))r=clamp(r+dx,l+min,source.width);if(handle.includes('n'))t=clamp(t+dy,0,b-min);if(handle.includes('s'))b=clamp(b+dy,t+min,source.height);return{x:l,y:t,w:r-l,h:b-t};}
 stage.onpointerdown=e=>{if(!source||!e.target.closest('.resume-crop-box')||e.button!==0)return;e.preventDefault();const r=stage.getBoundingClientRect();start={id:e.pointerId,x:e.clientX,y:e.clientY,scaleX:source.width/r.width,scaleY:source.height/r.height,base:{...crop},handle:e.target.dataset.handle??''};stage.setPointerCapture(e.pointerId);};
 stage.onpointermove=e=>{if(!start||start.id!==e.pointerId)return;crop=adjust(start.base,(e.clientX-start.x)*start.scaleX,(e.clientY-start.y)*start.scaleY,start.handle);paint();};stage.onpointerup=stage.onpointercancel=stage.onlostpointercapture=()=>{start=null;};
 box.onkeydown=e=>{const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(!delta||!source)return;e.preventDefault();const step=e.shiftKey?10:1;crop=adjust(crop,delta[0]*step,delta[1]*step,e.target.dataset.handle??'');paint();};
 d.addEventListener('close',()=>{if(source)source.width=source.height=1;removeSurface(d).then(removed=>{if(removed)canvas.width=canvas.height=1;});opener?.isConnected&&opener.focus({preventScroll:true});resolve(result);},{once:true});d.showModal();
 (async()=>{try{if(file.size>8*1024*1024)throw Error('large');const data=new Uint8Array(await file.arrayBuffer());const c=await imageCanvas(data);if(!d.open){c.width=c.height=1;return;}source=c;canvas.width=c.width;canvas.height=c.height;canvas.getContext('2d').drawImage(c,0,0);stage.style.width=`min(100%, ${Math.min(540,360*c.width/c.height)}px)`;stage.style.aspectRatio=c.width+'/'+c.height;crop={x:c.width*.1,y:c.height*.1,w:c.width*.8,h:c.height*.8};box.hidden=false;paint();done.disabled=false;}catch(e){if(d.open){status.role='alert';status.textContent=e.message==='large'?'图片超过 8MB，请选择较小的照片。':'图片无法读取，请选择有效的 PNG 或 JPEG 照片。';}}})();
});}
