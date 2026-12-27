// @ts-check
/** @import {AnnouncementCard, SharedArticle, SavedPoster, PosterRequest, NoticeActions} from '../../ui/src/NoticeMaterial' */
/** @template {keyof HTMLElementTagNameMap} K @param {HTMLElement} parent @param {K} tag @param {string} [text] */
const add=(parent,tag,text)=>{const n=document.createElement(tag);n.textContent=text??'';parent.append(n);return n;};
// Both the notice reader and the batch chooser use the same public link policy.
/** @param {string} [raw] */
export function noticeHref(raw){
 if(!raw)return;
 try{
  const u=new URL(raw);
  if(['http:','https:'].includes(u.protocol)&&!u.username&&!u.password)return u.href;
 }catch{/* No usable public link. */}
}
/** @param {HTMLElement} parent @param {string} title @param {string} [raw] */
export function noticeLink(parent,title,raw){
 const href=noticeHref(raw);if(!href)return;
 const a=add(parent,'a',title);a.className='workbench-text-link';a.href=href;a.rel='noopener noreferrer';a.target='_blank';
}
/** @param {File} file */
async function imagePayload(file){
 if(!['image/png','image/jpeg'].includes(file.type)||file.size>12000000)throw Error('请选择 PNG 或 JPEG 图片。');
 const image=await createImageBitmap(file);
 try{const scale=Math.min(1,2500/Math.max(image.width,image.height)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));
  const ctx=/** @type {CanvasRenderingContext2D} */(canvas.getContext('2d'));ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
  for(const quality of [.9,.72,.5]){const data=canvas.toDataURL('image/jpeg',quality).split(',')[1];if(data.length<=960000)return data;}
  throw Error('图片较大，请选取岗位所在区域。');
 }finally{image.close();}
}
export {posterRoleSuggestions} from './poster-roles.mjs';
import {posterRoleSuggestions} from './poster-roles.mjs';
/** @param {NoticeActions} actions */
export function noticeMaterialReader({host,api,manual,table,onSaved}){
 const resources=add(host,'div');resources.hidden=true;
 const tools=add(host,'div');tools.className='source-materials';
 const pasted=add(tools,'details');add(pasted,'summary','粘贴公开岗位表格');
 const input=add(pasted,'textarea');input.setAttribute('aria-label','公开岗位表格');input.rows=3;let clipboardHtml='';
 input.oninput=()=>{clipboardHtml='';};
 input.onpaste=e=>{
  const html=e.clipboardData?.getData('text/html');if(!html||!/<table\b/i.test(html))return;
  e.preventDefault();clipboardHtml=html;input.value=/** @type {DataTransfer} */(e.clipboardData).getData('text/plain')||'已粘贴表格';
 };
 const parse=add(pasted,'button','读取表格');parse.type='button';parse.onclick=()=>{if(!input.value.trim()){input.focus();return;}table(clipboardHtml||input.value,clipboardHtml?'html':'tsv');};
 const picker=add(host,'input');picker.type='file';picker.accept='image/png,image/jpeg';picker.hidden=true;
 const select=add(tools,'button','识别本地海报');select.type='button';select.onclick=()=>picker.click();
 const state=add(host,'div');state.setAttribute('role','status');
 let revision=0;
 /** @type {AbortController|undefined} */ let controller;
 /** @type {HTMLElement|null|undefined} */ let activeOutput;
 function suspend(){revision++;controller?.abort();if(activeOutput?.textContent==='正在识别图片…')activeOutput.replaceChildren();}
 function reset(){suspend();activeOutput?.replaceChildren();activeOutput=null;state.replaceChildren();resources.replaceChildren();resources.hidden=true;picker.value='';}
 /** @param {AnnouncementCard[]|undefined} items @param {string} [article] @param {HTMLElement} [parent] @param {string} [evidence] @param {SharedArticle} [shared] */
 function show(items,article,parent=resources,evidence,shared){
  parent.replaceChildren();parent.hidden=false;
  for(const item of items||[]){
   const row=add(parent,'div');
   if(item.kind==='card'){add(row,'strong',item.title);noticeLink(row,' 打开入口',item.url);noticeLink(row,' 查看封面',item.cover);}
   else {
    noticeLink(row,item.title||'公告图片',item.url);
    if(item.posterToken){
     const read=add(row,'button','识别海报');read.type='button';
     const output=add(row,'div');output.setAttribute('role','status');
     read.onclick=()=>recognize(()=>({posterToken:/** @type {string} */(item.posterToken)}),item.title||'招聘海报',item.url,output);
    }
   }
  }
  if(evidence){const details=add(parent,'details');add(details,'summary','查看岗位原文');add(details,'p',evidence);}
  noticeLink(parent,shared?'公众号原文':'查看原公告',article);
  if(shared){
   const keep=add(parent,'button','保留招聘公告');keep.type='button';
   keep.onclick=async()=>{
    keep.disabled=true;
    try{const saved=await api('/announcements','POST',{url:shared.url,title:shared.title.slice(0,200)||'公众号招聘原文'});keep.textContent='已保留公告';onSaved?.(saved.announcementCount);}
    catch{keep.disabled=false;keep.textContent='重试保留公告';}
   };
  }
 }
 /** @param {string} text @param {string} name @param {string|undefined} imageUrl @param {HTMLElement} output */
 function reviewText(text,name,imageUrl,output){
  const label=add(output,'label','核对图片文字'),body=add(label,'textarea');body.rows=6;body.value=text;
  const selection=()=>body.value.slice(body.selectionStart,body.selectionEnd).trim();
  const use=add(output,'button','用于填写岗位');use.type='button';
  use.onclick=()=>{const value=selection()||body.value.trim();if(value)manual(value,name);};
  const mark=add(output,'button','选为岗位名称');mark.type='button';mark.disabled=true;
  const suggestions=add(output,'div');
  const group=add(output,'div');group.hidden=true;
  const list=add(group,'ul');
  const orgLabel=add(group,'label','招聘单位'),org=add(orgLabel,'input');org.maxLength=200;
  const preview=add(group,'button','核对所选岗位');preview.type='button';
  /** @type {Set<string>} */
  const roles=new Set();
  const update=()=>{
   const title=selection();
   use.textContent=title?'用选中内容填写岗位':'用于填写岗位';
   mark.disabled=!title||title.length>200||/[\r\n\t]/.test(title)||roles.has(title);
   preview.disabled=!roles.size||!org.value.trim();
  };
  function paint(){
   suggestions.replaceChildren();const proposed=posterRoleSuggestions(body.value);
   for(const name of proposed){
    const l=add(suggestions,'label'),check=add(l,'input');check.type='checkbox';check.checked=roles.has(name);
    l.append(document.createTextNode(name));
    check.onchange=()=>{if(check.checked)roles.add(name);else roles.delete(name);paint();[...suggestions.querySelectorAll('label')].find(candidate=>candidate.textContent===name)?.querySelector('input')?.focus({preventScroll:true});};
   }
   list.replaceChildren();group.hidden=!roles.size;
   for(const title of roles){
    if(proposed.includes(title))continue;
    const li=add(list,'li',title+' '),remove=add(li,'button','移除');remove.type='button';
    remove.setAttribute('aria-label','移除'+title);remove.onclick=()=>{roles.delete(title);paint();mark.focus();};
   }
   update();
  }
  mark.onclick=()=>{const title=selection();if(title&&!mark.disabled){roles.add(title);paint();}};
  body.onselect=update;body.oninput=()=>{const current=posterRoleSuggestions(body.value);for(const role of roles)if(!body.value.includes(role)&&!current.includes(role))roles.delete(role);paint();};org.oninput=update;
  paint();
  preview.onclick=()=>{
   if(preview.disabled)return;
   const grid=document.createElement('table');
   /** @param {string[]} values @param {'td'|'th'} tag */
   const row=(values,tag)=>{const tr=add(grid,'tr');for(const v of values)add(tr,tag,v);};
   row(['岗位名称','招聘单位','海报出处'],'th');
   for(const title of roles)row([title,org.value.trim(),imageUrl||name],'td');
   table(grid.outerHTML,'html');
  };
 }
 /** @param {()=>PosterRequest|Promise<PosterRequest>} payload @param {string} name @param {string} [imageUrl] @param {HTMLElement} [output] */
 async function recognize(payload,name,imageUrl,output=state){
  const id=++revision;controller?.abort();controller=new AbortController();
  activeOutput?.replaceChildren();activeOutput=output;output.textContent='正在识别图片…';
  try{const data=await payload();if(id!==revision)return;
   const result=await api('/poster-text','POST',data,{signal:controller.signal});if(id!==revision)return;
   output.replaceChildren();if(result.error){output.textContent=result.error;return;}
   reviewText(result.text,name,imageUrl,output);
  }catch(error){if(id===revision)output.textContent=['请选择 PNG 或 JPEG 图片。','图片较大，请选取岗位所在区域。'].includes(/** @type {Error} */(error).message)?/** @type {Error} */(error).message:'未能识别图片，请重新选择。';}
 }
 picker.onchange=()=>{
  const file=/** @type {FileList} */(picker.files)[0];if(!file)return;
  picker.value='';void recognize(async()=>({image:await imagePayload(file)}),file.name);
 };
 function clear(){reset();input.value='';clipboardHtml='';pasted.open=false;}
 /** @param {SavedPoster} poster */
 function reviewSaved(poster){
  reset();resources.hidden=false;
  noticeLink(resources,'原海报',poster.url);
  if(poster.credit)add(resources,'span',' '+poster.credit+' ');
  noticeLink(resources,'图片许可',poster.license);
  reviewText(poster.evidence||poster.roles.join('\n'), '招聘海报',poster.url,state);
 }
 return {reset,clear,show,reviewSaved,suspend,hasDraft:()=>!!(input.value.trim()||clipboardHtml||activeOutput?.querySelector('textarea')?.value.trim())};
}
