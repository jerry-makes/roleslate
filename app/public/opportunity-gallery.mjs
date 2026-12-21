import {reducedSurfaceMotion} from './surface-motion.mjs';
// Presentation adapters only. Existing controls, handlers and form ownership stay authoritative.
import {resizeSurfaceOnce} from './surface-size.mjs';
import {closeIcon} from './ui-surfaces.mjs';
export function centeredPoolOptions(trigger,panel){
 const dialog=document.createElement('dialog');dialog.id='pool-options-dialog';dialog.className='opportunity-design-dialog pool-b-dialog';const header=document.createElement('header'),title=document.createElement('h2');title.id='pool-options-heading';title.textContent='更多筛选';dialog.setAttribute('aria-labelledby',title.id);const close=document.createElement('button');close.type='button';closeIcon(close,'关闭更多筛选');header.append(title,close);const body=document.createElement('div');body.className='opportunity-dialog-body';const footer=document.createElement('footer'),actions=panel.querySelector(':scope>.actions');if(actions)footer.append(...actions.children);body.append(panel);dialog.append(header,body,footer);document.body.append(dialog);trigger.setAttribute('aria-haspopup','dialog');trigger.setAttribute('aria-controls',dialog.id);trigger.setAttribute('aria-expanded','false');
 let opener;const notify=open=>{trigger.setAttribute('aria-expanded',String(open));panel.dispatchEvent(new ToggleEvent('toggle',{oldState:open?'closed':'open',newState:open?'open':'closed'}));};
 const cancel=()=>document.getElementById('pool-advanced-cancel').click();close.onclick=cancel;dialog.addEventListener('cancel',e=>{e.preventDefault();cancel();});dialog.addEventListener('close',()=>{notify(false);if(opener?.isConnected)opener.focus({preventScroll:true});});
 return{dialog,show(){opener=document.activeElement;if(!dialog.open)dialog.showModal();notify(true);close.focus({preventScroll:true});},hide(){if(dialog.open)dialog.close();else notify(false);},toggle(){dialog.open?cancel():this.show();}};
}
export function updatePoolNumber(node,value){
 const before=node.textContent;
 const next=String(value);
 if(next===before)return;
 node.textContent=next;
 node.getAnimations().filter(a=>a.id==='pool-count').forEach(a=>a.cancel());
 if(/^[0-9]/.test(before)&&/^[0-9]/.test(next)&&!reducedSurfaceMotion())
   node.animate([{opacity:.42},{opacity:1}],{duration:155,easing:'ease-out',id:'pool-count'});
}
export function installPoolGalleryLayout({root,overview,pageActions,advancedPanel,basics,geographyTrigger,compactFilters,quickFilters}){
 const main=root.closest('main');main.classList.add('pool-b-page');const heading=document.createElement('div');heading.className='pool-gallery-heading';const title=document.createElement('h2');title.textContent='筛选岗位机会';heading.append(title,pageActions);pageActions.append(...['#pool-add','#discovery-refresh'].map(id=>pageActions.querySelector(id)).filter(Boolean));const addLabel=pageActions.querySelector('#pool-add').querySelector('span');if(addLabel)addLabel.textContent='新增岗位';overview.replaceWith(heading);overview.hidden=true;main.append(overview); // The old read-only metric references can still receive updates without creating a second visual shell.
 const query=document.getElementById('pool-query'),fields=document.createElement('div');fields.className='pool-gallery-fields';for(const [name,label]of [['province','省份'],['city','城市'],['recruitmentType','招聘类型'],['sourceCategory','来源类别']]){const control=document.getElementById('pool-'+name);control.setAttribute('aria-label',label);fields.append(control.closest('label'));}
 const more=advancedPanel.querySelector('.pool-fields');more.append(document.getElementById('pool-employmentType').closest('label'));const quick=document.createElement('section');quick.className='pool-option-quick';const h=document.createElement('h3');h.textContent='快捷条件';quick.append(h,quickFilters);advancedPanel.prepend(quick);
  geographyTrigger.hidden=true;compactFilters.hidden=true;basics.hidden=true;const search=document.getElementById('pool-q');search.setAttribute('aria-label','搜索岗位名称或公司名称');search.placeholder='搜索岗位名称或公司名称';search.after(fields);
 const collections=document.querySelector('.pool-collections');for(const b of collections.children)if(b.dataset.collection==='all')b.textContent='全部岗位';const resultHeader=document.querySelector('.pool-results-heading'),metrics=document.querySelector('.pool-metric-filters');metrics.classList.add('pool-gallery-risks');resultHeader.after(metrics);
 const size=document.getElementById('pool-pageSize');for(const value of [6,12,24])if(![...size.options].some(o=>o.value===String(value)))size.add(new Option(value+' 条',String(value)));const sorted=[...size.options].sort((a,b)=>Number(a.value)-Number(b.value));size.replaceChildren(...sorted);size.value='20';
 return{heading,update(result){
  const jobs=result.totalJobs??result.total,companies=result.companyTotal;
  const host=document.getElementById('opportunity-count');
  const number=key=>host.querySelector('[data-number='+key+']')??Object.assign(document.createElement('span'),{className:'pool-count-value'});
  const j=number('jobs'),c=number('companies');
  j.dataset.number='jobs';c.dataset.number='companies';
  const mode=!Number.isFinite(companies)?'jobs':companies===0&&jobs>0?'unknown':'both';
  if(host.dataset.countMode!==mode||j.parentNode!==host){
   host.dataset.countMode=mode;
   host.replaceChildren('共 ',j,' 个机会');
   if(mode==='unknown')host.append('（公司数待核对）');
   if(mode==='both')host.append('，',c,' 家公司');
  }
  updatePoolNumber(j,jobs);
  if(mode==='both')updatePoolNumber(c,companies);
 }};
}

// Selected header A changes placement only: retain the actual controls and listeners.
export function installPoolHeaderA({root,heading}){
 const section=root.querySelector('.pool-search'),query=document.getElementById('pool-query'),tools=root.querySelector('.pool-results-heading'),risks=root.querySelector('.pool-gallery-risks');
 const primary=document.createElement('div');primary.className='pool-header-primary-actions';primary.setAttribute('role','group');primary.setAttribute('aria-label','岗位池操作');primary.append(heading);query.append(primary);tools.insertBefore(risks,tools.querySelector('.pool-toolbar-tools'));section.append(tools);root.dataset.headerLayout='a';
 const toggle=document.createElement('button');
 toggle.type='button';toggle.className='secondary pool-narrow-toggle';toggle.textContent='筛选与操作';
 const groups=[query.querySelector('.pool-gallery-fields'),query.querySelector('.pool-search-actions'),primary,tools.querySelector('.pool-toolbar-tools')];
 groups.forEach((group,i)=>{group.id||='pool-optional-'+i;});
 toggle.setAttribute('aria-controls',[...groups.map(group=>group.id),'pool-update-details','pool-retry-failed'].join(' '));toggle.setAttribute('aria-expanded','false');
 let settle;
 toggle.onclick=()=>{
  const open=toggle.getAttribute('aria-expanded')!=='true';
  toggle.setAttribute('aria-expanded',String(open));
  settle=resizeSurfaceOnce(section,()=>section.classList.toggle('pool-filters-open',open));
 };
 section.addEventListener('focusin',event=>{if(event.target!==toggle)settle?.();});
 const field=document.getElementById('pool-q');(field.closest('.pool-search-line')??field).after(primary,toggle);
}
