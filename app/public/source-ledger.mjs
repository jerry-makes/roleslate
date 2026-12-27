// @ts-check
/**
 * @import {SourceRow} from '../../ui/src/SourceTable'
 * @import {Source} from './source-priority.mjs'
 * @typedef {typeof import('../../ui/src/SourceLedger.tsx').mountSourceLedger} Mount
 * @typedef {Parameters<Mount>[0]} Host
 * @typedef {Pick<Host,'root'|'onFilter'|'onCategoryChange'> & {
 *    head:HTMLElement,tools:HTMLElement,mountSourceLedger:Mount
 * }} Options
 */
import {bindHoverHelp} from './ui-surfaces.mjs';
/** @template {keyof HTMLElementTagNameMap} T @param {T} tag @param {string|undefined} text @param {HTMLElement|undefined} parent @param {string} [cls] */
const node=(tag,text,parent,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;parent?.append(n);return n;};
/** @param {Element} button */
function syncGlyph(button){if(button.firstElementChild?.localName==='svg')return;const label=/** @type {string} */ (button.textContent);button.replaceChildren();const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.innerHTML='<path d="'+(/停止/.test(label)?'M5 5h14v14H5z':'M20 11a8 8 0 1 0-2 6M20 4v7h-7')+'"/>';button.append(svg,document.createTextNode(label));}
/** @param {SourceRow} row @param {Parameters<Host["matchesSourceScope"]>[1]} scope */
export function matchesSourceScope(row,scope){
 const removed=row.dataset.removed==='true';
 if(scope==='removed')return removed;
 if(removed)return false;
 if(scope==='enabled')return row.dataset.enabled==='true';
 if(scope==='disabled')return row.source.catalogDisabled===true||(row.dataset.enabled==='false'&&row.source.activationState!=='setup');
 if(scope==='action')return row.dataset.needsAction==='true';
 return scope==='all';
}
/** @param {HTMLElement} parent @param {Pick<Source,"id"|"name">} source */
export function sourceJobsLink(parent,source){
 const link=node('a','查看来源岗位',parent,'ui-action-link secondary small source-jobs-link');
 link.href='/opportunities?'+new URLSearchParams({source:source.id,status:'all',recruitmentStatus:'all'});
 link.addEventListener('click',()=>{try{sessionStorage.setItem('career-source-jobs-scope',JSON.stringify({id:source.id,name:source.name}));}catch{}});
 return link;
}
/** @param {Options} options */
export function installSourceLedger({root,head,tools,onFilter,onCategoryChange,mountSourceLedger}){
 /** @type {HTMLElement} */ (root.closest('main')).classList.add('source-ledger-page');head.classList.add('source-ledger-heading');const text=node('div',undefined,undefined);node('h2','管理招聘来源',text);head.querySelector('p')?.remove();head.prepend(text);head.append(tools);
 const stats=node('nav',undefined,undefined,'source-ledger-stats');stats.setAttribute('aria-label','筛选来源');head.after(stats);
 const add=/** @type {HTMLButtonElement} */ (document.getElementById('source-add-open'));if(!add.querySelector('svg')){const mark=document.createElementNS('http://www.w3.org/2000/svg','svg');mark.setAttribute('viewBox','0 0 24 24');mark.setAttribute('aria-hidden','true');mark.innerHTML='<path d="M12 5v14M5 12h14"/>';add.prepend(mark);}
 const removed=node('button','已删除',undefined);
 removed.type='button';
 const search=/** @type {HTMLInputElement} */ (document.getElementById('source-search'));
 search.after(removed);
 const categoryNav=node('nav',undefined,undefined,'mixed-source-categories');
 categoryNav.setAttribute('aria-label','来源分类');
 /** @type {HTMLElement} */ (search.closest('.source-tools')).before(categoryNav);
 return mountSourceLedger({
  root,stats,categoryNav,search,removed,matchesSourceScope,onFilter,onCategoryChange,
  updateGlyphs(){
   for(const control of document.querySelectorAll('#discovery-list [data-source-sync]'))syncGlyph(control);
  },
  showHelp(button){
   bindHoverHelp(button,'只显示由 AI 从招聘公告中检索岗位的来源，可在这里单独或批量更新。').tip.classList.add('mixed-hover-tip');
  }
 });
}
