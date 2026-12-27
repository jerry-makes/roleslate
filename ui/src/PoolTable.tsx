import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';

const columns = [
  {label:'选择比较', width:'44px', kind:'choice'},
  {label:'岗位与公司', width:'', kind:'title'},
  {label:'地点', width:'13%'},
  {label:'学历与经验', width:'14%'},
  {label:'薪资', width:'13%'},
  {label:'操作', width:'290px'}
];
const titleWidths = new WeakMap<HTMLElement,number>();
const updateTitleBounds = new WeakMap<HTMLTableElement,()=>void>();
const widthKey = 'career-pool-title-width-v1';
const minimum = 152;

function savedWidth(list:HTMLElement) {
  if (titleWidths.has(list)) return titleWidths.get(list);
  try {
    const raw = sessionStorage.getItem(widthKey);
    if (raw !== null && Number.isSafeInteger(Number(raw)) && Number(raw)>=minimum) return Number(raw);
  } catch { /* Use the natural width when storage is unavailable. */ }
}

function rememberWidth(list:HTMLElement) {
  const width = titleWidths.get(list);
  if (width !== undefined) {
    try { sessionStorage.setItem(widthKey,String(width)); } catch { /* Retain the in-page preference. */ }
  }
}

function Headings() {
  return <tr>{columns.map(({kind,label})=>
    <th key={label} scope="col" aria-label={kind==='choice' ? label : undefined}>
      {kind==='choice' ? null : label}
      {kind==='title' && <span className="pool-title-grip" tabIndex={0} role="separator"
        aria-label="调整岗位名称列宽" aria-orientation="vertical"/>}
    </th>
  )}</tr>;
}

function titleWidthControl(list:HTMLElement,table:HTMLTableElement,head:HTMLTableSectionElement) {
  const grip = head.querySelector<HTMLElement>('.pool-title-grip')!;
  const heading = grip.closest('th')!;
  const maximum = () => Math.max(960,list.clientWidth)-718;
  function bounds() {
    grip.setAttribute('aria-valuemin',String(minimum));
    grip.setAttribute('aria-valuemax',String(maximum()));
    grip.setAttribute('aria-valuenow',String(Math.round(heading.getBoundingClientRect().width)));
  }
  function setWidth(width:number) {
    titleWidths.set(list,width);
    table.style.setProperty('--pool-title-width',width+'px');
    table.classList.add('manual-title-width');
  }
  function adjust(px:number) {
    setWidth(Math.min(maximum(),Math.max(minimum,Math.round(px))));
    bounds();
  }
  const saved = savedWidth(list);
  if (saved !== undefined) setWidth(saved);
  updateTitleBounds.set(table,bounds);
  requestAnimationFrame(()=>{if(grip.isConnected) bounds();});
  let drag:{id:number; x:number; width:number}|null = null;
  grip.addEventListener('pointerdown',event=>{
    if (event.button!==0 || !event.isPrimary) return;
    event.preventDefault();
    event.stopPropagation();
    grip.focus({preventScroll:true});
    drag = {id:event.pointerId,x:event.clientX,width:heading.getBoundingClientRect().width};
    grip.setPointerCapture(event.pointerId);
  });
  grip.addEventListener('pointermove',event=>{
    if (drag?.id===event.pointerId) adjust(drag.width+event.clientX-drag.x);
  });
  grip.addEventListener('lostpointercapture',()=>{
    if (drag) rememberWidth(list);
    drag = null;
  });
  grip.addEventListener('click',event=>event.stopPropagation());
  grip.addEventListener('keydown',event=>{
    const width = heading.getBoundingClientRect().width, step = event.shiftKey ? 32 : 8;
    const choices:Record<string,number> = {ArrowLeft:width-step,ArrowRight:width+step,Home:minimum,End:maximum()};
    const value = choices[event.key];
    if (value === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    adjust(value);
    rememberWidth(list);
  });
}

// The row renderer owns tbody across asynchronous append/clear. It must not
// rebuild the header while someone is adjusting the column width.
export function createPoolTable(list:HTMLElement) {
  const table = document.createElement('table');
  table.className = 'pool-flat-table';
  table.setAttribute('aria-label','岗位列表');
  list.append(table);
  const cols = document.createElement('colgroup');
  table.append(cols);
  for (const {width} of columns) {
    const col = document.createElement('col');
    if (width) col.style.width = width;
    cols.append(col);
  }
  const head = table.createTHead();
  const root = createRoot(head);
  flushSync(()=>root.render(<Headings/>));
  titleWidthControl(list,table,head);
  return table.createTBody();
}

interface Layout {
  root:HTMLElement;
  heading:HTMLElement;
  progressRow:HTMLElement;
  pagination:HTMLElement;
  onLayoutResize():void;
}

export function installPoolTableLayout({root,heading,progressRow,pagination,onLayoutResize}:Layout) {
  const main = root.closest('main')!;
  main.classList.add('pool-a-page');
  heading.querySelector('h2')?.remove();
  const controls = document.createElement('div');
  controls.className = 'pool-table-controls';
  root.prepend(controls);
  for (const el of [
    heading,document.querySelector('.pool-direction-context'),document.getElementById('pool-match-banner'),
    progressRow,document.getElementById('discovery-feedback'),root.querySelector('.pool-search'),
    root.querySelector('.pool-results-heading'),root.querySelector('.pool-gallery-risks')
  ]) if (el) controls.append(el);

  const list = document.getElementById('opportunity-list')!;
  list.setAttribute('role','region');
  list.setAttribute('aria-label','岗位列表');
  const hint = document.createElement('p');
  hint.className = 'pool-table-scroll-hint';
  hint.textContent = '左右滑动查看完整表格';
  hint.id = 'pool-table-scroll-hint';
  hint.hidden = true;
  list.before(hint);
  let table:HTMLTableElement|null = null;
  function updateHint() {
    if (table) updateTitleBounds.get(table)?.();
    const visible = table?.isConnected && list.clientWidth>0 && list.scrollWidth>list.clientWidth;
    if (hint.hidden===!visible) return;
    hint.hidden = !visible;
    if (visible) list.setAttribute('aria-describedby',hint.id);
    else list.removeAttribute('aria-describedby');
  }
  const sizes = new ResizeObserver(updateHint);
  sizes.observe(list);
  root.append(pagination);
  const layout = new ResizeObserver(()=>{
    root.style.setProperty('--pool-controls-gutter',Math.max(0,controls.offsetWidth-controls.clientWidth)+'px');
    onLayoutResize();
  });
  layout.observe(controls);
  const viewport = root.closest('#main-scroll');
  if (viewport) layout.observe(viewport);

  return {
    update(view:string,showJobs=true) {
      main.dataset.poolView = view;
      root.dataset.poolView = view;
      const empty = list.classList.contains('pool-empty');
      const current = view==='table' && showJobs && !empty ? list.querySelector('table') : null;
      if (current!==table) {
        if (table) sizes.unobserve(table);
        table = current;
        if (table) sizes.observe(table);
      }
      updateHint();
      pagination.hidden = list.hasAttribute('data-view-read') || empty;
    }
  };
}
