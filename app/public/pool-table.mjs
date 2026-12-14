// Selected A presentation. Existing controllers retain data, actions and request ownership.
const node=(tag,text,parent,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;parent?.append(n);return n;};
// Keep the width across filtering, paging and reload in this window.
const titleWidths=new WeakMap(),updateTitleBounds=new WeakMap();
const widthKey='career-pool-title-width-v1';
function savedTitleWidth(list){
 if(titleWidths.has(list))return titleWidths.get(list);
 try{const raw=sessionStorage.getItem(widthKey);if(raw!==null&&Number.isSafeInteger(Number(raw))&&Number(raw)>=152)return Number(raw);}catch{}
}
function rememberTitleWidth(list){
 const width=titleWidths.get(list);if(width!==undefined)try{sessionStorage.setItem(widthKey,String(width));}catch{}
}
function titleWidthControl(list,table,heading){
 const grip=node('span',undefined,heading,'pool-title-grip');grip.tabIndex=0;grip.setAttribute('role','separator');
 grip.setAttribute('aria-label','调整岗位名称列宽');grip.setAttribute('aria-orientation','vertical');
 const minimum=152;
 const maximum=()=>Math.max(960,list.clientWidth)-718;
 const bounds=()=>{grip.setAttribute('aria-valuemin',String(minimum));grip.setAttribute('aria-valuemax',String(maximum()));grip.setAttribute('aria-valuenow',String(Math.round(heading.getBoundingClientRect().width)))};
 function apply(px){
  const width=Math.min(maximum(),Math.max(minimum,Math.round(px)));
  titleWidths.set(list,width);table.style.setProperty('--pool-title-width',width+'px');table.classList.add('manual-title-width');bounds();
 }
 const saved=savedTitleWidth(list);
 if(saved!==undefined){titleWidths.set(list,saved);table.style.setProperty('--pool-title-width',saved+'px');table.classList.add('manual-title-width');}
 updateTitleBounds.set(table,bounds);
 requestAnimationFrame(()=>{if(grip.isConnected)bounds()});
 let drag;
 grip.addEventListener('pointerdown',e=>{
  if(e.button!==0||!e.isPrimary)return;
  e.preventDefault();e.stopPropagation();grip.focus({preventScroll:true});
  drag={id:e.pointerId,x:e.clientX,width:heading.getBoundingClientRect().width};grip.setPointerCapture(e.pointerId);
 });
 grip.addEventListener('pointermove',e=>{if(drag?.id===e.pointerId)apply(drag.width+e.clientX-drag.x)});
 grip.addEventListener('lostpointercapture',()=>{if(drag)rememberTitleWidth(list);drag=null;});
 grip.addEventListener('click',e=>e.stopPropagation());
 grip.addEventListener('keydown',e=>{
  const width=heading.getBoundingClientRect().width,step=e.shiftKey?32:8;
  const value={ArrowLeft:width-step,ArrowRight:width+step,Home:minimum,End:maximum()}[e.key];
  if(value===undefined)return;e.preventDefault();e.stopPropagation();apply(value);rememberTitleWidth(list);
 });
}
export function createPoolTable(list){
 const table=node('table',undefined,list,'pool-flat-table');table.setAttribute('aria-label','岗位列表');const cols=node('colgroup',undefined,table);for(const width of ['44px','','13%','14%','13%','290px']){const col=node('col',undefined,cols);if(width)col.style.width=width;}const row=node('tr',undefined,node('thead',undefined,table));for(const label of ['选择比较','岗位与公司','地点','学历与经验','薪资','操作']){const th=node('th',label,row);th.scope='col';if(label==='选择比较'){th.textContent='';th.setAttribute('aria-label',label);}else if(label==='岗位与公司')titleWidthControl(list,table,th);}return node('tbody',undefined,table);
}
export function installPoolTableLayout({root,heading,status,progressRow,pagination,onLayoutResize}){
 const main=root.closest('main');main.classList.add('pool-a-page');heading.querySelector('h2')?.remove();const controls=node('div',undefined,undefined,'pool-table-controls');root.prepend(controls);
 for(const n of [heading,document.querySelector('.pool-direction-context'),document.getElementById('pool-match-banner'),progressRow,document.getElementById('discovery-feedback'),root.querySelector('.pool-search'),root.querySelector('.pool-results-heading'),root.querySelector('.pool-gallery-risks')])if(n)controls.append(n);
 const list=document.getElementById('opportunity-list');list.setAttribute('role','region');list.setAttribute('aria-label','岗位列表');const hint=node('p','左右滑动查看完整表格',undefined,'pool-table-scroll-hint');hint.id='pool-table-scroll-hint';hint.hidden=true;list.before(hint);
 let table=null;
 function updateHint(){
  if(table)updateTitleBounds.get(table)?.();
  const visible=table?.isConnected && list.clientWidth>0 && list.scrollWidth>list.clientWidth;
  if(hint.hidden===!visible)return;
  hint.hidden=!visible;
  if(visible)list.setAttribute('aria-describedby',hint.id);
  else list.removeAttribute('aria-describedby');
 }
 const sizeObserver=new ResizeObserver(updateHint);
 sizeObserver.observe(list);
 root.append(pagination);
 const layoutObserver=new ResizeObserver(()=>{
  root.style.setProperty('--pool-controls-gutter',Math.max(0,controls.offsetWidth-controls.clientWidth)+'px');
  onLayoutResize();
 });
 layoutObserver.observe(controls);
 const viewport=root.closest('#main-scroll');
 if(viewport)layoutObserver.observe(viewport);
 return{update(view,showJobs=true){
  main.dataset.poolView=view;root.dataset.poolView=view;
  const current=view==='table' && showJobs && !list.classList.contains('pool-empty') ? list.querySelector('table') : null;
  if(current!==table){
   if(table)sizeObserver.unobserve(table);
   table=current;
   if(table)sizeObserver.observe(table);
  }
  updateHint();
  pagination.hidden=list.hasAttribute('data-view-read')||list.classList.contains('pool-empty');
 }};
}
