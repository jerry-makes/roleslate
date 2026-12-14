import {showReadPlaceholder} from './read-state.mjs';
import {removeSurface} from './surface-motion.mjs';
import {extractDocxImages} from './docx-text.mjs';
import {confirmAction} from './ui-surfaces.mjs';
const el=(parent,tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;parent.append(n);return n;};
const btn=(parent,text,fn)=>{const b=el(parent,'button',text);b.type='button';b.onclick=fn;return b;};
const errorText=e=>e.name==='PasswordException'?'PDF 需要密码，请解除密码后重试':e.message?.startsWith('photo_')?({photo_format:'图片格式暂不支持',photo_size:'图片过大，请另行上传较小的头像',photo_pdf:'PDF 页数或页面尺寸超出预览限制',photo_crop:'请先框选照片区域',photo_large:'照片压缩后仍过大，请缩小选区'})[e.message]:'图片无法读取，可跳过并继续导入文字';
function dimensions(data){
 const v=new DataView(data.buffer,data.byteOffset,data.byteLength);let w,h,type;
 if(data.length>=24&&v.getUint32(0)===0x89504e47&&v.getUint32(4)===0x0d0a1a0a){w=v.getUint32(16);h=v.getUint32(20);type='image/png';}
 else if(data[0]===255&&data[1]===216){type='image/jpeg';let i=2;while(i+4<data.length){if(data[i++]!==255)throw Error('photo_format');while(data[i]===255)i++;const marker=data[i++];if(marker===0xda||marker===0xd9)break;const size=v.getUint16(i);if(size<2||i+size>data.length)throw Error('photo_format');if([0xc0,0xc1,0xc2].includes(marker)){h=v.getUint16(i+3);w=v.getUint16(i+5);break;}i+=size;}}
 if(!w||!h)throw Error('photo_format');if(w*h>16_000_000||Math.max(w,h)>16000)throw Error('photo_size');return {w,h,type};
}
export async function imageCanvas(data){
 const {type}=dimensions(data);const bitmap=await createImageBitmap(new Blob([data],{type}));
 try{if(bitmap.width*bitmap.height>16_000_000)throw Error('photo_size');const c=document.createElement('canvas'),scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));c.width=Math.max(1,Math.round(bitmap.width*scale));c.height=Math.max(1,Math.round(bitmap.height*scale));c.getContext('2d').drawImage(bitmap,0,0,c.width,c.height);return c;}finally{bitmap.close();}
}
export function avatarData(canvas,crop){
 const {x,y,w,h}=crop;if(w<2||h<2)throw Error('photo_crop');
 const c=document.createElement('canvas'),scale=Math.min(1,512/Math.max(w,h));c.width=Math.max(1,Math.round(w*scale));c.height=Math.max(1,Math.round(h*scale));const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(canvas,x,y,w,h,0,0,c.width,c.height);
 for(const quality of [.9,.8,.65,.5]){const value=c.toDataURL('image/jpeg',quality);if(value.length<266000)return value;}throw Error('photo_large');
}
export async function openResumePhoto({bytes,kind,api,onSaved}){
 const d=el(document.body,'dialog');d.className='resume-photo-dialog';d.setAttribute('aria-label','从简历选择头像');
 const head=el(d,'header');el(head,'h2','从简历选择头像');
 const workspace=el(d,'div');workspace.className='resume-photo-workspace';
 const documentPane=el(workspace,'section');documentPane.className='resume-photo-document';documentPane.setAttribute('aria-label','简历原页');
 const choices=el(documentPane,'div');choices.className='resume-photo-choices';
 const board=el(documentPane,'div');board.className='resume-photo-board';
 const stage=el(board,'div');stage.className='resume-photo-stage';const canvas=el(stage,'canvas');canvas.setAttribute('aria-label','照片选区预览');canvas.tabIndex=0;const box=el(stage,'div');box.className='resume-photo-selection';box.hidden=true;
 const side=el(workspace,'section');side.className='resume-photo-tools';
 const result=el(side,'div');result.className='resume-photo-output';el(result,'h3','头像预览');
 const frame=el(result,'div');frame.className='resume-photo-frame';
 const preview=el(frame,'img');preview.className='resume-photo-result';preview.alt='头像预览';preview.hidden=true;
 const fields=el(side,'fieldset');el(fields,'legend','选区（%）');fields.className='resume-photo-coordinates';fields.disabled=true;const inputs={};for(const [key,title]of [['x','左侧'],['y','顶部'],['w','宽度'],['h','高度']]){const l=el(fields,'label',title);const n=el(l,'input');n.type='number';n.min='0';n.max='100';n.step='0.1';n.value=key==='w'||key==='h'?'100':'0';n.setAttribute('aria-label','选区'+title+'百分比');inputs[key]=n;}
 const message=el(documentPane,'p');message.role='status';message.className='resume-photo-status';
 const foot=el(d,'footer');const cancel=btn(foot,'跳过',()=>{if(!saving)d.close();});const save=btn(foot,'使用此照片',()=>void commit());save.className='primary';save.disabled=true;
 let pdfTask,pdf,renderTask,source,crop,token=0,saving=false,closed=false;
 const alive=()=>!closed&&d.isConnected;
 d.addEventListener('cancel',e=>{if(saving)e.preventDefault();});
 d.addEventListener('close',()=>{closed=true;token++;renderTask?.cancel();void pdfTask?.destroy();source=null;canvas.width=canvas.height=1;removeSurface(d);},{once:true});d.showModal();
 const report=e=>{message.role='alert';message.textContent=errorText(e)??'图片无法读取，可跳过并继续导入文字';};
 function update(editing){
  if(!source||!crop)return;box.hidden=false;box.style.left=crop.x/source.width*100+'%';box.style.top=crop.y/source.height*100+'%';box.style.width=crop.w/source.width*100+'%';box.style.height=crop.h/source.height*100+'%';
  for(const key of ['x','y','w','h'])if(inputs[key]!==editing)inputs[key].value=(crop[key]/(['x','w'].includes(key)?source.width:source.height)*100).toFixed(1);
  save.disabled=crop.w<2||crop.h<2;try{preview.src=avatarData(source,crop);preview.hidden=false;}catch{preview.hidden=true;save.disabled=true;}
 }
 function resetCrop(){start=null;delete canvas.dataset.cropPosition;crop=null;box.hidden=true;preview.hidden=true;preview.removeAttribute('src');save.disabled=true;for(const [k,n] of Object.entries(inputs))n.value=k==='w'||k==='h'?'100':'0';}
 function show(c,full){resetCrop();fields.disabled=false;source=c;stage.style.setProperty('--photo-ratio',String(c.width/c.height));stage.style.setProperty('--photo-width',c.width+'px');canvas.width=c.width;canvas.height=c.height;canvas.getContext('2d').drawImage(c,0,0);crop=full?{x:0,y:0,w:c.width,h:c.height}:null;box.hidden=true;preview.hidden=true;save.disabled=true;if(crop)update();}
 for(const n of Object.values(inputs)){n.onblur=()=>{if(crop&&source)update()};n.oninput=()=>{if(!source||saving)return;const vals=Object.fromEntries(Object.entries(inputs).map(([k,n])=>[k,Math.max(0,Math.min(100,Number(n.value)||0))]));crop={x:vals.x/100*source.width,y:vals.y/100*source.height,w:Math.min(vals.w,100-vals.x)/100*source.width,h:Math.min(vals.h,100-vals.y)/100*source.height};update(n);};}
 const point=e=>{const r=canvas.getBoundingClientRect();return{x:Math.max(0,Math.min(source.width,(e.clientX-r.left)/r.width*source.width)),y:Math.max(0,Math.min(source.height,(e.clientY-r.top)/r.height*source.height))};};let start;
 const inside=({x,y})=>crop&&x>=crop.x&&x<=crop.x+crop.w&&y>=crop.y&&y<=crop.y+crop.h;
 const movable=()=>crop&&(crop.w<source.width||crop.h<source.height);
 function moveCrop(original,dx,dy){
  crop={...original,x:Math.max(0,Math.min(source.width-original.w,original.x+dx)),y:Math.max(0,Math.min(source.height-original.h,original.y+dy))};
  update();
 }
 canvas.onpointerdown=e=>{
  if(e.button!==0||!source||saving||start)return;
  const from=point(e);
  start={from,original:crop&&{...crop},move:movable()&&inside(from),id:e.pointerId};
  canvas.focus({preventScroll:true});canvas.setPointerCapture(e.pointerId);
 };
 canvas.onpointermove=e=>{
  if(!source||saving)return;
  const end=point(e);
  if(!start){canvas.dataset.cropPosition=movable()&&inside(end)?'move':'draw';return;}
  if(start.id!==e.pointerId)return;
  const dx=end.x-start.from.x,dy=end.y-start.from.y;
  if(start.move)moveCrop(start.original,dx,dy);
  else{crop={x:Math.min(start.from.x,end.x),y:Math.min(start.from.y,end.y),w:Math.abs(dx),h:Math.abs(dy)};update();}
 };
 canvas.onpointerup=e=>{if(start?.id===e.pointerId)start=null;};
 canvas.onpointercancel=e=>{if(start?.id!==e.pointerId)return;const previous=start.original;resetCrop();if(previous){crop=previous;update();}};
 canvas.onkeydown=e=>{
  if(!crop||!source||saving||e.altKey||e.ctrlKey||e.metaKey)return;
  const offset={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
  if(offset){e.preventDefault();moveCrop(crop,offset[0]*source.width/100,offset[1]*source.height/100);}
 };
 async function commit(){
  if(saving||!crop)return; saving=true;save.disabled=true;cancel.disabled=true;
  try{const photo=avatarData(source,crop);const current=(await api('/api/profile')).profile;
   if(!alive())return;const replace=!!current.personalInformation?.photo;
   if(!await confirmAction(replace?'将替换当前个人头像，其他资料保持不变。':'将此照片保存为个人头像？',{copyId:"P072",copyValues:{操作:replace?'替换':'保存',动作:replace?'替换当前':'保存为'},title:replace?'替换已有头像':'保存个人头像',confirmLabel:replace?'确认替换':'确认保存',parent:d}))return;
   await api('/api/profile/edit',{operation:'set_personal_information',expected_revision:current.revision,data:{...current.personalInformation,photo}});
   document.dispatchEvent(new Event('career-data-changed'));onSaved?.(photo);d.close();
  }catch(e){message.role='alert';message.textContent=e.message==='profile_revision_conflict'?'资料已变化，请重试并重新确认':'头像保存失败或未确认，请重试或核对个人资料';}
  finally{saving=false;if(alive()){save.disabled=!crop||preview.hidden;cancel.disabled=false;}}
 }
 try{
  if(kind==='docx'){
   const result=await extractDocxImages(bytes);if(!alive())return;let count=0,failed=result.skipped,pixels=0;
   for(const image of result.images){if(!alive())return;try{const c=await imageCanvas(image.data);if(!alive())return;if(pixels+c.width*c.height>12_000_000){c.width=c.height=1;throw Error('photo_size');}pixels+=c.width*c.height;count++;const b=btn(choices,'',()=>{if(!saving)show(c,true);});b.setAttribute('aria-label','选择图片 '+count);const thumb=el(b,'img');thumb.src=avatarData(c,{x:0,y:0,w:c.width,h:c.height});thumb.alt='候选图片 '+count;if(!source)show(c,true);}catch{failed++;}}
   if(alive())message.textContent=count?`${count===1?'找到 1 张图片，请确认是否用作头像':`找到 ${count} 张图片，请选择本人照片`}${failed?'；部分图片无法预览':''}`:failed?'未找到可读取的 JPEG/PNG 图片，可跳过':'未找到内嵌照片，可跳过';
  }else{
   const pdfjs=await import('/pdfjs/pdf.mjs');if(!alive())return;pdfjs.GlobalWorkerOptions.workerSrc='/pdfjs/pdf.worker.mjs';
   pdfTask=pdfjs.getDocument({data:new Uint8Array(bytes.slice(0)),isEvalSupported:false,maxImageSize:16_000_000});pdf=await pdfTask.promise;if(!alive())return;if(pdf.numPages>100)throw Error('photo_pdf');
   const label=el(choices,'label');label.className='resume-photo-page-selector';el(label,'span','页码');const select=el(label,'select');select.setAttribute('aria-label','PDF 页码');for(let i=1;i<=pdf.numPages;i++){const o=el(select,'option',String(i));o.value=String(i);}
   async function page(number){const version=++token;renderTask?.cancel();save.disabled=true;source=null;resetCrop();fields.disabled=true;showReadPlaceholder(message,'正在加载页面');let timeout;
    try{const p=await pdf.getPage(number);if(!alive()||version!==token)return;const base=p.getViewport({scale:1});if(!Number.isFinite(base.width*base.height)||base.width<=0||base.height<=0||base.width*base.height>100_000_000)throw Error('photo_pdf');const scale=Math.min(2,1600/Math.max(base.width,base.height)),v=p.getViewport({scale});const c=document.createElement('canvas');c.width=Math.ceil(v.width);c.height=Math.ceil(v.height);const task=p.render({canvasContext:c.getContext('2d'),viewport:v});renderTask=task;timeout=setTimeout(()=>task.cancel(),15000);await task.promise;if(alive()&&version===token){show(c,false);message.replaceChildren();message.role='status';}p.cleanup();}
    catch(e){if(alive()&&version===token)report(e);}finally{clearTimeout(timeout);}}
   select.onchange=()=>{if(!saving)void page(Number(select.value));};await page(1);
  }
 }catch(e){if(alive())report(e);}
 return d;
}
