type Resize = typeof import('../../app/public/surface-size.mjs').resizeSurfaceOnce;
type Motion = typeof import('../../app/public/surface-motion.mjs').reducedSurfaceMotion;

interface Gallery {
  root: HTMLElement;
  overview: HTMLElement;
  pageActions: HTMLElement;
  advancedPanel: HTMLElement;
  basics: HTMLElement;
  geographyTrigger: HTMLElement;
  compactFilters: HTMLElement;
  quickFilters: HTMLElement;
}

interface Totals {
  total: number;
  totalJobs?: number;
  companyTotal?: number;
}

const mainFilters = [
  ['province','省份'], ['city','城市'], ['recruitmentType','招聘类型'], ['sourceCategory','来源类别']
] as const;

function placeFields({advancedPanel,quickFilters,geographyTrigger,compactFilters,basics}: Gallery) {
  const fields=document.createElement('div');
  fields.className='pool-gallery-fields';
  for(const [name,label] of mainFilters){
    const control=document.getElementById('pool-'+name)!;
    control.setAttribute('aria-label',label);
    fields.append(control.closest('label')!);
  }
  const more=advancedPanel.querySelector('.pool-fields')!;
  more.append(document.getElementById('pool-employmentType')!.closest('label')!);
  const quick=document.createElement('section');
  quick.className='pool-option-quick';
  const title=document.createElement('h3');
  title.textContent='快捷条件';
  quick.append(title,quickFilters);
  advancedPanel.prepend(quick);
  geographyTrigger.hidden=true;
  compactFilters.hidden=true;
  basics.hidden=true;
  const search=document.getElementById('pool-q') as HTMLInputElement;
  search.setAttribute('aria-label','搜索岗位名称或公司名称');
  search.placeholder='搜索岗位名称或公司名称';
  search.after(fields);
}

function placeResults(){
  const resultHeader=document.querySelector('.pool-results-heading')!;
  const metrics=document.querySelector('.pool-metric-filters')!;
  metrics.classList.add('pool-gallery-risks');
  resultHeader.after(metrics);
  const size=document.getElementById('pool-pageSize') as HTMLSelectElement;
  for(const value of [6,12,24]){
    if(![...size.options].some(o=>o.value===String(value)))size.add(new Option(value+' 条',String(value)));
  }
  size.replaceChildren(...[...size.options].sort((a,b)=>Number(a.value)-Number(b.value)));
  size.value='20';
}

// The form owns the fields. Move each live node with its listeners and state.
function placeHeading({root,pageActions,overview}:Gallery){
  const main=root.closest('main')!;
  main.classList.add('pool-b-page');
  const heading=document.createElement('div');
  heading.className='pool-gallery-heading';
  const title=document.createElement('h2');
  title.textContent='筛选岗位机会';
  heading.append(title,pageActions);
  for(const id of ['#pool-add','#discovery-refresh']){
    const button=pageActions.querySelector(id);
    if(button)pageActions.append(button);
  }
  const addLabel=pageActions.querySelector('#pool-add')!.querySelector('span');
  if(addLabel)addLabel.textContent='新增岗位';
  overview.replaceWith(heading);
  overview.hidden=true;
  main.append(overview);
  return heading;
}

// Share the running page's existing surface animation controller. It tracks
// the current transition and finishes it when focus moves inside the panel.
function installHeader(root:HTMLElement,heading:HTMLElement,resize:Resize){
  const section=root.querySelector<HTMLElement>('.pool-search')!;
  const query=document.getElementById('pool-query')!;
  const tools=root.querySelector<HTMLElement>('.pool-results-heading')!;
  const risks=root.querySelector('.pool-gallery-risks')!;
  const primary=document.createElement('div');
  primary.className='pool-header-primary-actions';
  primary.setAttribute('role','group');
  primary.setAttribute('aria-label','岗位池操作');
  primary.append(heading);
  query.append(primary);
  tools.insertBefore(risks,tools.querySelector('.pool-toolbar-tools'));
  section.append(tools);
  root.dataset.headerLayout='a';
  const toggle=document.createElement('button');
  toggle.type='button';
  toggle.className='secondary pool-narrow-toggle';
  toggle.textContent='筛选与操作';
  const groups=[query.querySelector('.pool-gallery-fields')!,query.querySelector('.pool-search-actions')!,
    primary,tools.querySelector('.pool-toolbar-tools')!];
  groups.forEach((group,i)=>{group.id||='pool-optional-'+i});
  toggle.setAttribute('aria-controls',[...groups.map(group=>group.id),'pool-update-details','pool-retry-failed'].join(' '));
  toggle.setAttribute('aria-expanded','false');
  let settle:ReturnType<Resize>|undefined;
  toggle.onclick=()=>{
    const open=toggle.getAttribute('aria-expanded')!=='true';
    toggle.setAttribute('aria-expanded',String(open));
    settle=resize(section,()=>section.classList.toggle('pool-filters-open',open));
  };
  section.addEventListener('focusin',event=>{if(event.target!==toggle)settle?.()});
  const field=document.getElementById('pool-q')!;
  (field.closest('.pool-search-line')??field).after(primary,toggle);
}

function countNode(host:HTMLElement,key:'jobs'|'companies'){
  const node=host.querySelector<HTMLElement>('[data-number='+key+']')??
    Object.assign(document.createElement('span'),{className:'pool-count-value'});
  node.dataset.number=key;
  return node;
}

export function createPoolGallery(reducedMotion:Motion,resize:Resize){
  function updatePoolNumber(node:HTMLElement,value:number|string|undefined){
    const before=node.textContent;
    const next=String(value);
    if(next===before)return;
    node.textContent=next;
    node.getAnimations().filter(a=>a.id==='pool-count').forEach(a=>a.cancel());
    if(/^[0-9]/.test(before)&&/^[0-9]/.test(next)&&!reducedMotion()){
      node.animate([{opacity:.42},{opacity:1}],{duration:155,easing:'ease-out',id:'pool-count'});
    }
  }

  // Loading, announcement and error states can replace the entire counter.
  // Reuse attached numbers only, preserving the transition from their last values.
  function update(result:Totals){
    const jobs=result.totalJobs??result.total,companies=result.companyTotal;
    const host=document.getElementById('opportunity-count')!;
    const j=countNode(host,'jobs'),c=countNode(host,'companies');
    const mode=!Number.isFinite(companies)?'jobs':companies===0&&jobs>0?'unknown':'both';
    if(host.dataset.countMode!==mode||j.parentNode!==host){
      host.dataset.countMode=mode;
      host.replaceChildren('共 ',j,' 个机会');
      if(mode==='unknown')host.append('（公司数待核对）');
      if(mode==='both')host.append('，',c,' 家公司');
    }
    updatePoolNumber(j,jobs);
    if(mode==='both')updatePoolNumber(c,companies);
  }

  function installPoolGalleryLayout(controls:Gallery){
    const heading=placeHeading(controls);
    placeFields(controls);
    placeResults();
    return {heading,update};
  }

  function installPoolHeaderA({root,heading}:{root:HTMLElement,heading:HTMLElement}){
    installHeader(root,heading,resize);
  }
  return {updatePoolNumber,installPoolGalleryLayout,installPoolHeaderA};
}
