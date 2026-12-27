// @ts-check
// Position transient feedback in its owner viewport, independently of document height.
/** @type {WeakMap<HTMLElement,()=>void>} */
const disposers=new WeakMap();
/** @param {HTMLElement|null|undefined} notice */
export function removeNotice(notice){if(!notice)return;disposers.get(notice)?.();notice.remove();}
/** @param {HTMLElement} notice @param {HTMLElement} [owner] */
export function positionNotice(notice,owner=document.body){
 const dialog=owner?.closest?.('dialog[open]')??(owner?.tagName==='DIALOG'&&/** @type {HTMLDialogElement} */ (owner).open?owner:null);
 const area=dialog?.querySelector(':scope>.drawer-body,:scope>.pool-task-body,:scope>.opportunity-dialog-body,.opportunity-dialog-scroll')??dialog;
 const place=()=>{const v=visualViewport,view={left:v?.offsetLeft??0,top:v?.offsetTop??0,width:v?.width??innerWidth,height:v?.height??innerHeight},r=area?.getBoundingClientRect();const left=Math.max(view.left,r?.left??view.left),top=Math.max(view.top,r?.top??view.top),right=Math.min(view.left+view.width,r?.right??view.left+view.width),bottom=Math.min(view.top+view.height,r?.bottom??view.top+view.height);notice.style.setProperty('--notice-x',((left+right)/2)+'px');notice.style.setProperty('--notice-y',((top+bottom)/2)+'px');notice.style.setProperty('--notice-max-width',Math.max(120,right-left-32)+'px');};
 const observer=new ResizeObserver(place);if(area)observer.observe(area);addEventListener('resize',place);document.addEventListener('scroll',place,true);visualViewport?.addEventListener('resize',place);visualViewport?.addEventListener('scroll',place);place();
 const dispose=()=>{observer.disconnect();removeEventListener('resize',place);document.removeEventListener('scroll',place,true);visualViewport?.removeEventListener('resize',place);visualViewport?.removeEventListener('scroll',place);disposers.delete(notice);};disposers.set(notice,dispose);return dispose;
}
