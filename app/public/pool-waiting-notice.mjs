// @ts-check
import {showResultToast} from './ui-surfaces.mjs';
// A non-modal top-layer notice leaves the list and modal geometry unchanged.
import {positionNotice,removeNotice} from './notice-position.mjs';
/** @param {string} label @param {{host?:HTMLElement,delay?:number,id?:string}} [options] */
export function poolWaitingNotice(label,{host=document.body,delay=180,id}={}){
 const notice=document.createElement('div');notice.className='pool-waiting-notice';notice.popover='manual';notice.setAttribute('role','status');notice.setAttribute('aria-live','polite');
 if(id){removeNotice(document.getElementById(id));notice.id=id;}
 const spinner=document.createElement('span');spinner.className='pool-waiting-spinner';spinner.setAttribute('aria-hidden','true');const text=document.createElement('span');text.textContent=label;if(['正在读取岗位…','正在读取岗位池…','正在读取比较…','正在打开已有岗位…'].includes(label))text.className='visually-hidden';notice.append(spinner,text);
 let ended=false;
 /** @type {ReturnType<typeof positionNotice>|undefined} */
 let dispose;const remove=()=>{dispose?.();notice.remove();};const show=()=>{if(!notice.isConnected)host.append(notice);if(!notice.matches(':popover-open'))notice.showPopover();dispose??=positionNotice(notice,host);};const timer=setTimeout(()=>{if(!ended)show();},delay);
 return /** @param {{error?:string|null}} [result] */ ({error=null}={})=>{if(ended)return;ended=true;clearTimeout(timer);remove();if(error)showResultToast(error,{error:true});};
}
