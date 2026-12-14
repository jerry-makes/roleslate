const node=(tag,text,parent,cls)=>{const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;parent.append(n);return n;};
export function installBulkSources(root,{apply,isBusy,onChange=()=>{}}){
 const selected=new Set(),table=root.querySelector('#source-ledger-table');
 const toolbar=document.createElement('div');toolbar.className='source-bulk-toolbar';toolbar.setAttribute('role','group');toolbar.setAttribute('aria-label','批量管理来源');
 table.closest('.source-ledger-surface').before(toolbar);
 const scope=node('label','',toolbar,'source-bulk-scope');const all=node('input','',scope);all.type='checkbox';all.setAttribute('aria-label','全选当前列表');node('span','全选当前列表',scope);
 const count=node('span','',toolbar,'source-bulk-count');count.setAttribute('aria-live','polite');
 const actions=node('div','',toolbar,'source-bulk-actions');const commands={};
 const available=()=>[...table.querySelectorAll('tbody>tr[data-source-id]:not([hidden])')].filter(row=>!row.source.removed);
 const eligible=(row,op)=>!row.source.removed&&(op==='remove'||row.source.enabled!==(op==='enable')&&(!row.querySelector('[data-source-manage=toggle]')?.matches('[data-base-disabled=true]')));
 for(const [op,label] of [['enable','批量启用'],['disable','批量停用'],['remove','批量删除']]){
  const button=node('button',label,actions,op==='remove'?'secondary danger small':'secondary small');button.type='button';
  button.onclick=()=>{const rows=available().filter(r=>selected.has(r.source.id)&&eligible(r,op));if(rows.length&&!isBusy())void apply(op,rows);};commands[op]=button;
 }
 function sync(){
  const visible=available(),ids=new Set(visible.map(r=>r.source.id)),busy=isBusy();
  for(const id of selected)if(!ids.has(id))selected.delete(id);
  toolbar.hidden=!visible.length;all.checked=visible.length>0&&selected.size===visible.length;all.indeterminate=selected.size>0&&!all.checked;all.disabled=busy;count.textContent='已选 '+selected.size+' 项';
  for(const row of visible){const check=row.querySelector('.source-row-check');if(check){check.checked=selected.has(row.source.id);check.disabled=busy;}}
  for(const [op,button] of Object.entries(commands))button.disabled=busy||!visible.some(r=>selected.has(r.source.id)&&eligible(r,op));
 }
 all.onchange=()=>{const value=all.checked;selected.clear();if(value)for(const row of available())selected.add(row.source.id);sync();onChange();};
 return {selected,sync,
  decorate(row){
   const identity=row.querySelector('.source-identity'),check=node('input','',identity,'source-row-check');check.type='checkbox';check.hidden=!!row.source.removed;check.setAttribute('aria-label','选择 '+row.source.name);
   check.onchange=()=>{if(check.checked)selected.add(row.source.id);else selected.delete(row.source.id);sync();onChange();};
   const actions=row.querySelector('.source-actions'),controls=[...actions.children];
   const access=node('div','',actions,'source-row-access'),manage=node('div','',actions,'source-row-maintenance');
   for(const c of controls)if(c.matches('[data-source-details],.source-jobs-link'))access.append(c);else manage.append(c);
   const jobs=access.querySelector('.source-jobs-link');if(jobs)access.prepend(jobs);
  }
 };
}
