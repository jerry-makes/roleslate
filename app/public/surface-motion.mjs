// @ts-check
/** @typedef {[name:string, value:string, priority:string]} Declaration */
/** @type {WeakMap<HTMLElement,object>} */
const pending=new WeakMap();
/** @type {WeakMap<HTMLElement,Declaration[]>} */
const geometry=new WeakMap();

/** @param {HTMLElement} element @returns {element is HTMLDialogElement} */
export function managedDialog(element){
 return element.matches('dialog:not(#context-rail-dialog,#job-agent)');
}
// Presentation cleanup only. Native close/hide and business results stay immediate.
import {prefersReducedMotion as reducedSurfaceMotion} from './presentation-values.mjs';
export {reducedSurfaceMotion};
/** @param {HTMLElement} element */
const open=element=>element.tagName==='DIALOG'?/** @type {HTMLDialogElement} */(element).open:!!HTMLElement.prototype.showPopover&&element.matches(':popover-open');
/** @param {HTMLElement|null|undefined} element @returns {Promise<boolean>} */
export function removeSurface(element){
 if(!element)return Promise.resolve(false);
 if(element.matches('dialog[open],:popover-open'))return Promise.resolve(false);
 if(!element.isConnected||!document.body.classList.contains('v3-native')||reducedSurfaceMotion()||!element.matches('dialog,[popover],[role=dialog]')){element.remove();return Promise.resolve(true);}
 const ticket={};pending.set(element,ticket);element.inert=true;element.setAttribute('aria-hidden','true');
 // Flush the close state before querying transitions; no cloned UI or sensitive data.
 getComputedStyle(element).opacity;
 const animations=element.getAnimations().filter(a=>a.playState==='running'||/** @type {string} */(a.playState)==='pending');
 if(!animations.length){pending.delete(element);element.remove();return Promise.resolve(true);}
 return new Promise(resolve=>{const finish=()=>{if(pending.get(element)===ticket&&!open(element)){pending.delete(element);element.remove();resolve(true);}else resolve(false);};
 const timer=setTimeout(finish,450);Promise.allSettled(animations.map(a=>a.finished)).then(()=>{clearTimeout(timer);finish();});});
}
// Keep live content visible until its own exit finishes. No copies of form values.
/** @param {HTMLElement} element @param {()=>void} finish */
export function afterSurfaceExit(element,finish){
 getComputedStyle(element).opacity;
 const active=element.getAnimations().filter(animation=>animation.playState==='running'||animation.pending);
 if(reducedSurfaceMotion()||!active.length){finish();return;}
 Promise.allSettled(active.map(animation=>animation.finished)).then(finish);
}
/** @param {HTMLElement} element */
export function enterFloatingSurface(element){
 if(!reducedSurfaceMotion())element.animate([{opacity:0},{opacity:1}],{duration:170,easing:'ease-out'});
}
/** @param {HTMLElement} element */
export function removeFloatingSurface(element){
 if(!element.isConnected||element.hidden||reducedSurfaceMotion()){element.remove();return;}
 element.inert=true;element.setAttribute('aria-hidden','true');element.dataset.floatingExit='';
 const animation=element.animate([{opacity:getComputedStyle(element).opacity},{opacity:0}],{duration:140,easing:'ease-in',fill:'both'});
 animation.finished.then(()=>element.remove(),()=>element.remove());
}
/** @param {HTMLElement} element */
export function prepareSurfaceOpen(element){pending.delete(element);element.inert=false;element.removeAttribute('aria-hidden');const prior=geometry.get(element);if(prior){for(const[key,value,priority]of prior)element.style.setProperty(key,value,priority);geometry.delete(element);}}
if(typeof document!=='undefined')document.addEventListener('beforetoggle',event=>{
 const element=/** @type {HTMLElement} */(event.target);if(/** @type {ToggleEvent} */(event).newState==='open'){if(pending.has(element)||geometry.has(element))prepareSurfaceOpen(element);return;}
 if(!managedDialog(element)||!element.hasAttribute('open')||!document.body.classList.contains('v3-native')||reducedSurfaceMotion()||!CSS.supports('transition-behavior','allow-discrete'))return;
 // Native close drops [open] before the last painted frame. Preserve the
 // size constraints and scroll container too, then restore on the next open.
 const computed=getComputedStyle(element),width=computed.inlineSize,height=computed.blockSize;if(!(parseFloat(width)>0&&parseFloat(height)>0))return;
 const flow=computed.display.includes('flex')?['flex-direction','align-items','justify-content']:computed.display.includes('grid')?['grid-template-columns','grid-template-rows','gap']:[];
 const layout=['max-block-size','overflow-x','overflow-y',...flow],keys=['inline-size','block-size',...layout];
 if(!geometry.has(element))geometry.set(element,keys.map(key=>[key,element.style.getPropertyValue(key),element.style.getPropertyPriority(key)]));
 const values=layout.map(key=>[key,computed.getPropertyValue(key)]);element.style.inlineSize=width;element.style.blockSize=height;for(const[key,value]of values)element.style.setProperty(key,value);
},true);
