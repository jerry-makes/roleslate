import {bindHoverHelp} from './ui-surfaces.mjs';
const node=(tag,text,parent,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;parent?.append(n);return n;};
function syncGlyph(button){if(button.firstElementChild?.localName==='svg')return;const label=button.textContent;button.replaceChildren();const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.innerHTML='<path d="'+(/停止/.test(label)?'M5 5h14v14H5z':'M20 11a8 8 0 1 0-2 6M20 4v7h-7')+'"/>';button.append(svg,document.createTextNode(label));}
export function matchesSourceScope(row,scope){
 const removed=row.dataset.removed==='true';
 if(scope==='removed')return removed;
 if(removed)return false;
 if(scope==='enabled')return row.dataset.enabled==='true';
 if(scope==='disabled')return row.source.catalogDisabled===true||(row.dataset.enabled==='false'&&row.source.activationState!=='setup');
 if(scope==='action')return row.dataset.needsAction==='true';
 return scope==='all';
}
export function sourceJobsLink(parent,source){
 const link=node('a','查看来源岗位',parent,'ui-action-link secondary small source-jobs-link');
 link.href='/opportunities?'+new URLSearchParams({source:source.id,status:'all',recruitmentStatus:'all'});
 link.addEventListener('click',()=>{try{sessionStorage.setItem('career-source-jobs-scope',JSON.stringify({id:source.id,name:source.name}));}catch{}});
 return link;
}
export function installSourceLedger({root,head,tools,onFilter,onCategoryChange}){
 root.closest('main').classList.add('source-ledger-page');head.classList.add('source-ledger-heading');const text=node('div',undefined,undefined);node('h2','管理招聘来源',text);head.querySelector('p')?.remove();head.prepend(text);head.append(tools);
 const stats=node('nav',undefined,undefined,'source-ledger-stats');stats.setAttribute('aria-label','筛选来源');head.after(stats);
 const highlight=node('span',undefined,stats,'source-ledger-selection');highlight.setAttribute('aria-hidden','true');
 const cards=new Map();let selected='all',category='all';const select=value=>{selected=value;
  const index=[...cards.keys()].indexOf(value);
  stats.toggleAttribute('data-selection-hidden',index<0);
  if(index>=0)highlight.style.setProperty('--source-ledger-shift',index*100+'%');
  for(const [key,{button}]of cards){button.setAttribute('aria-pressed',String(key===selected));button.tabIndex=key===(selected==='removed'?'all':selected)?0:-1;}removed.setAttribute('aria-pressed',String(selected==='removed'));onFilter();};
 const switchScope=value=>value!==selected&&onCategoryChange?onCategoryChange([],()=>select(value)):select(value);
 for(const [key,label]of [['all','来源'],['enabled','启用'],['disabled','停用'],['action','需要处理']]){const button=node('button',undefined,stats);button.type='button';button.className='secondary';button.setAttribute('aria-pressed',String(key==='all'));button.tabIndex=key==='all'?0:-1;button.onclick=()=>switchScope(key);node('span',label,button);cards.set(key,{button,number:node('strong','−',button)});}
 stats.addEventListener('keydown',event=>{
  const entries=[...cards],at=entries.findIndex(([,card])=>card.button===event.target);
  if(at<0||event.altKey||event.ctrlKey||event.metaKey)return;
  const target={ArrowLeft:(at+entries.length-1)%entries.length,ArrowRight:(at+1)%entries.length,Home:0,End:entries.length-1}[event.key];
  if(target===undefined)return;
  event.preventDefault();
  const [key,{button}]=entries[target];switchScope(key);button.focus({preventScroll:true});
 });
 const add=document.getElementById('source-add-open');if(!add.querySelector('svg')){const mark=document.createElementNS('http://www.w3.org/2000/svg','svg');mark.setAttribute('viewBox','0 0 24 24');mark.setAttribute('aria-hidden','true');mark.innerHTML='<path d="M12 5v14M5 12h14"/>';add.prepend(mark);}
 const removed=node('button','已删除',undefined);removed.type='button';removed.setAttribute('aria-pressed','false');removed.onclick=()=>switchScope(selected==='removed'?'all':'removed');
 const reset=scope=>{const search=document.getElementById('source-search');search.value='';select(scope);search.focus({preventScroll:true});};
 const search=document.getElementById('source-search');search.after(removed);
 const categoryButtons=new Map();
 const selectCategory=value=>{
  if(!categoryButtons.has(value))return;
  const apply=()=>{category=value;for(const [key,button] of categoryButtons)button.setAttribute('aria-pressed',String(key===category));updateCounts();select('all');};
  if((category!==value||selected!=='all')&&onCategoryChange)onCategoryChange([...categoryButtons.values()],apply);else apply();
 };
 {
  const nav=node('nav',undefined,undefined,'mixed-source-categories');nav.setAttribute('aria-label','来源分类');search.closest('.source-tools').before(nav);
  for(const [key,label] of [['all','全部来源'],['ai','AI 检索来源']]){const group=node('div',undefined,nav);const button=node('button',label,group,'secondary small mixed-classification');button.type='button';button.setAttribute('aria-pressed',String(key===category));button.setAttribute('aria-controls','source-ledger-scroll');button.onclick=()=>selectCategory(key);categoryButtons.set(key,button);if(key==='ai')bindHoverHelp(button,'只显示由 AI 从招聘公告中检索岗位的来源，可在这里单独或批量更新。').tip.classList.add('mixed-hover-tip');}
 }
 const matchesCategory=row=>category!=='ai'||row.dataset.sourceKind==='ai';
 function updateCounts(){
  const rows=[...root.querySelectorAll('#discovery-list>tr[data-source-id]')].filter(matchesCategory);
  for(const [scope,{number}] of cards)number.textContent=String(rows.filter(row=>matchesSourceScope(row,scope)).length);
 }
 return{get filter(){return selected;},get category(){return category;},select,selectCategory,matches:row=>matchesCategory(row)&&matchesSourceScope(row,selected),clear:reset,activeControl:()=>cards.get(selected)?.button??removed,
  update(){updateCounts();
   for(const control of document.querySelectorAll('#discovery-list [data-source-sync]'))syncGlyph(control);
  }};
}
