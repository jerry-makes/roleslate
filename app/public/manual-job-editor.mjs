import {taskDialog} from './task-dialog.mjs';
export function manualJobEditor({parent,api,onSaved}){
 const form=document.createElement('form');form.className='pool-entry-grid';let item=null,baseline='',pending=false;
 const fields=[['title','岗位名称'],['company','公司'],['location','地点'],['salary','薪资'],['education','学历要求'],['experience','工作经验'],['employmentType','招聘类型'],['sourceName','来源名称'],['sourceUrl','来源链接'],['description','职责描述'],['requirements','要求描述']];
 const controls=new Map();for(const [name,label]of fields){const wrap=document.createElement('div');wrap.className='pool-entry-field';const text=document.createElement('label');text.htmlFor='pool-edit-'+name;text.textContent=label;const input=document.createElement(['description','requirements'].includes(name)?'textarea':'input');input.id=text.htmlFor;input.name=name;input.maxLength=['description','requirements'].includes(name)?50000:name==='sourceUrl'?2000:name==='employmentType'?100:200;if(name==='sourceUrl')input.type='url';if(name==='title')input.required=true;if(input.tagName==='TEXTAREA'){input.rows=5;wrap.classList.add('pool-entry-wide');}controls.set(name,input);wrap.append(text,input);form.append(wrap);}
 let attempted=false;
 function validate(){
  const name=controls.get('title'),link=controls.get('sourceUrl');
  name.setCustomValidity(name.value&&!name.value.trim()?'请填写岗位名称':'');
  const url=URL.parse(link.value.trim());
  link.setCustomValidity(link.value&&(!url||!['http:','https:'].includes(url.protocol)||url.username||url.password||url.port&&!['80','443'].includes(url.port))?'请填写有效的招聘链接':'');
  for(const input of [name,link]){
   if(attempted&&!input.validity.valid)input.setAttribute('aria-invalid','true');
   else input.removeAttribute('aria-invalid');
  }
 }
 form.addEventListener('input',validate);
 form.addEventListener('invalid',()=>{attempted=true;validate()},true);
 const snapshot=()=>JSON.stringify([...controls].map(([name,n])=>[name,n.value.trim()]));const task=taskDialog({unsavedCopyId:'P137',id:'pool-manual-edit-dialog',title:'补充岗位信息',nodes:[form],parent,saveOnClose:()=>save,dirty:()=>snapshot()!==baseline});task.dialog.classList.add('import-a');const footer=document.createElement('footer');footer.className='pool-dialog-footer';const cancel=document.createElement('button');cancel.type='button';cancel.className='secondary';cancel.textContent='取消';cancel.onclick=()=>task.close();const save=document.createElement('button');save.type='submit';save.textContent='保存修改';save.setAttribute('form','pool-manual-edit-form');form.id='pool-manual-edit-form';footer.append(cancel,save);task.dialog.append(footer);
 form.onsubmit=async event=>{event.preventDefault();if(pending)return;attempted=true;validate();if(!form.reportValidity())return;const data=Object.fromEntries([...controls].filter(([name,n])=>n.value.trim()!==(item[name]??'')).map(([name,n])=>[name,n.value.trim()||(['salary','education','experience','sourceUrl'].includes(name)?null:'')]));if(!Object.keys(data).length){await task.close(true);return;}pending=true;for(const n of [...controls.values(),save,cancel,task.dialog.querySelector('.drawer-close')])n.disabled=true;save.textContent='保存中';task.status.textContent='';try{const result=await api('/'+item.id,'PATCH',{expectedVersion:item.contentVersion,data});item=result.opportunity;baseline=snapshot();await onSaved(item);await task.close(true);}catch(error){task.status.textContent=error.message==='opportunity_version_conflict'?'岗位已被更新，输入仍保留。请关闭后重新打开核对。':'保存未完成，输入仍保留，请重试。';}finally{pending=false;for(const n of [...controls.values(),save,cancel,task.dialog.querySelector('.drawer-close')])n.disabled=false;save.textContent='保存修改';}};
 task.dialog.addEventListener('cancel',event=>{if(pending){event.preventDefault();event.stopImmediatePropagation();}},true);task.dialog.querySelector('.drawer-close').addEventListener('click',event=>{if(pending){event.preventDefault();event.stopImmediatePropagation();}},true);
 return {show(next){if(item?.id!==next.id||snapshot()===baseline){item=next;for(const [name,n]of controls)n.value=next[name]??'';baseline=snapshot();}attempted=false;validate();task.status.textContent='';task.show();}};
}
