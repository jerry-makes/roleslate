// @ts-check
/** @import {Presentation} from '../../ui/src/presentation.ts' */
/** @typedef {typeof globalThis & {desktopAPI?:Pick<import('../../ui/preload-contract').PreloadAPI,'presentation'|'diagnostics'>}} PresentationHost */
import {safeErrors} from './support-diagnostics.mjs';
import {presentationKey as prefKey, defaults, presentationSnapshot, applyAttributes} from './presentation-values.mjs';
const errorKey='career-safe-errors-v1';
/** @param {string} key @param {object} fallback */
const read=(key,fallback)=>{const native=key===prefKey?/** @type {PresentationHost} */ (globalThis).desktopAPI?.presentation?.initial:null,base=native?{...native}:fallback;try{const value=JSON.parse(/** @type {string} */ (localStorage.getItem(key)));return key===prefKey?value&&typeof value==='object'&&!Array.isArray(value)?value:base:value??fallback;}catch{return base;}};
/** @param {string} key @param {unknown} value */
const write=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));return true;}catch{return false;}};
const errors=()=>safeErrors(read(errorKey,[]));
export function applyPresentation(){
 applyAttributes(currentPresentation(),document.documentElement,()=>matchMedia('(prefers-color-scheme: dark)').matches);
 document.dispatchEvent(new Event('presentation-change'));
}
let safeLogInstalled=false;
export function installSafeErrorLog(){
 if(safeLogInstalled){applyPresentation();return;}safeLogInstalled=true;
 // No exception message, stack, form value, URL query, email, JD or secret is retained.
 /** @param {"browser_error"|"unhandled_promise"} category @param {Event & Partial<Pick<ErrorEvent,"filename"|"lineno"|"colno">>} event */
 const save=(category,event)=>{const rows=errors();let source;try{const url=new URL(/** @type {string} */ (event?.filename),location.origin);if(url.origin===location.origin&&/^\/[a-zA-Z0-9/_-]+\.m?js$/.test(url.pathname))source=url.pathname;}catch{}rows.push({time:new Date().toISOString(),route:location.pathname.replace(/[^a-zA-Z0-9/_-]/g,'').slice(0,80),category,...(source?{source,line:event.lineno,column:event.colno}:{})});write(errorKey,rows.slice(-100));};
 addEventListener('career-safe-operation-error',event=>{const code=event.detail?.code,rows=errors();if(typeof code!=='string'||!/^[a-z][a-z0-9_]{0,79}$/i.test(code))return;rows.push({time:new Date().toISOString(),route:location.pathname.replace(/[^a-zA-Z0-9/_-]/g,'').slice(0,80),category:'operation_error',code});write(errorKey,rows.slice(-100));});
 addEventListener('career-safe-request-error',event=>{const detail=event.detail??{},rows=errors();rows.push({time:new Date().toISOString(),route:location.pathname.replace(/[^a-zA-Z0-9/_-]/g,'').slice(0,80),category:'request_error',...(typeof detail.code==='string'&&/^[a-z][a-z0-9_]{0,79}$/i.test(detail.code)?{code:detail.code}:{}),...(Number.isInteger(detail.httpStatus)&&/** @type {number} */ (detail.httpStatus)>=100&&/** @type {number} */ (detail.httpStatus)<=599?{httpStatus:detail.httpStatus}:{})});write(errorKey,rows.slice(-100));});
 addEventListener('error',e=>save('browser_error',e));addEventListener('unhandledrejection',e=>save('unhandled_promise',e));applyPresentation();addEventListener('storage',e=>{if(e.key===prefKey)applyPresentation();});matchMedia('(prefers-color-scheme: dark)').addEventListener('change',applyPresentation);
}
export const readSafeErrors=errors;
let saveQueue=Promise.resolve();
/** @returns {Partial<Presentation>} */
export function currentPresentation(){return {...read(prefKey,{}),fontSize:defaults.fontSize};}
/** @param {Partial<Presentation>} patch */
export function savePresentation(patch){
 const snapshot=presentationSnapshot({...currentPresentation(),...patch});
 if(!write(prefKey,snapshot))return Promise.reject(Error('presentation_save_failed'));
 // Sidebar controls have applied their own state. Do not repaint the
 // appearance editor or reapply unrelated theme attributes on each fold.
 const keys=Object.keys(patch);
 if(!keys.length||keys.some(k=>k!=='sidebarMode'&&k!=='treeFolded'))applyPresentation();
 const api=/** @type {PresentationHost} */ (globalThis).desktopAPI?.presentation;
 if(!api?.save)return Promise.resolve();
 const work=saveQueue.then(async()=>{if(!(/** @type {{ok?:boolean}|undefined} */ (await api.save(snapshot)))?.ok)throw Error('presentation_save_failed');});
 saveQueue=work.catch(()=>{});return work;
}
/** @param {HTMLElement} root */
export function renderSafeSupport(root){
 /** @template {keyof HTMLElementTagNameMap} Tag @param {HTMLElement} p @param {Tag} t @param {string} [text] */
 const make=(p,t,text)=>{const n=document.createElement(t);if(text)n.textContent=text;p.append(n);return n;};
 /** @param {HTMLElement} p @param {string} t @param {()=>void} fn */
 const button=(p,t,fn)=>{const n=make(p,'button',t);n.type='button';n.className='secondary';n.onclick=fn;return n;};
 const section=make(root,'section');section.className='workspace-section';make(section,'h2','脱敏诊断与截图');make(section,'p','仅导出所选的应用状态与错误类别，不含密钥、邮箱正文、简历、岗位原文。截图请脱敏后再主动分享。');const status=make(section,'p');status.role='status';
 const options=make(section,'div');options.className='support-export-options';const stateLabel=make(options,'label'),withState=make(stateLabel,'input');withState.type='checkbox';withState.checked=true;stateLabel.append(document.createTextNode('应用状态'));const errorLabel=make(options,'label'),withErrors=make(errorLabel,'input');withErrors.type='checkbox';errorLabel.append(document.createTextNode('错误记录'));make(options,'small','后台完整日志当前不在此导出范围；截图由下方主动选择，仅本机预览。');
 /** @param {string} data @param {string} name */
 const download=(data,name,type='application/json')=>{const url=URL.createObjectURL(new Blob([data],{type})),a=make(section,'a');a.href=url;a.download=name;a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 const diagnostics=async()=>{let desktop=null;if(withState.checked&&/** @type {PresentationHost} */ (globalThis).desktopAPI?.diagnostics){const d=/** @type {Record<string,unknown>} */ (await /** @type {import("../../ui/preload-contract").PreloadAPI} */ (desktopAPI).diagnostics());desktop=Object.fromEntries(['version','os','node','electron','provider','strength','model','configured','connection','localServer','errorCategory','dataSchemaVersion'].filter(k=>['string','boolean','number'].includes(typeof d[k])).map(k=>[k,d[k]]));}return {format:'career-safe-support-v1',createdAt:new Date().toISOString(),desktop,ui:withState.checked?{theme:'white',fontSize:document.documentElement.dataset.fontSize}:null,errors:withErrors.checked?errors():[],privacy:'不包含业务内容、账号、用户绝对路径或凭据；最多100条浏览器错误类别及可得的应用模块/行列，并非完整后台日志。'};};
 button(section,'导出脱敏诊断与错误记录',async()=>{try{download(JSON.stringify(await diagnostics(),null,2),'career-safe-diagnostics.json');status.textContent='已生成本地文件，请自行检查后分享；没有自动上传。';}catch{status.textContent='导出失败，可重试；未发送任何数据。';}});
 const details=make(section,'details');make(details,'summary','已记录的错误类别');const output=make(details,'pre');
 button(section,'查看错误记录',()=>{output.textContent=JSON.stringify(errors(),null,2);details.open=true;output.scrollIntoView({block:'nearest'});});
 const guide=make(section,'details');make(guide,'summary','主动截图与核对');make(guide,'p','使用Windows Win+Shift+S选取所需区域，遮盖姓名、联系方式、正文和密钥后保存。下方仅在本机预览你主动选择的PNG/JPEG，不会上传。');const input=make(guide,'input');input.type='file';input.accept='image/png,image/jpeg';input.setAttribute('aria-label','选择已脱敏截图');const preview=make(guide,'img');preview.alt='用户主动选择的截图，仅本机预览';preview.hidden=true;preview.style.cssText='max-width:100%;max-height:360px;object-fit:contain';let version=0;input.onchange=()=>{const current=++version,f=/** @type {FileList} */ (input.files)[0];preview.hidden=true;preview.removeAttribute('src');if(!f||!['image/png','image/jpeg'].includes(f.type)||f.size>10000000){status.textContent='请选择10MB以内的PNG/JPEG。';return;}const reader=new FileReader();reader.onload=()=>{if(current!==version)return;preview.src=/** @type {string} */ (reader.result);preview.hidden=false;};reader.onerror=()=>{status.textContent='截图读取失败，可重新选择。';};reader.readAsDataURL(f);};addEventListener('pagehide',()=>{version++;preview.removeAttribute('src');},{once:true});
}
