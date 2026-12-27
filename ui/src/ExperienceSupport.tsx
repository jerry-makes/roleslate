import {skillRecord} from './SupportForms';
import {DirectoryIcon, supportMatch, type Support} from './ExperienceDirectory';
import {mountView} from './mount-rows';

type RecordItem = Support & {id:string};
type Group = 'skills' | 'certificates';
type Options = {
  root: HTMLElement;
  opener: HTMLElement;
  type: Group;
  read: () => {skills:RecordItem[]; certificates?:RecordItem[]};
  query: () => string;
  edit: (id?:string) => HTMLDialogElement;
  confirm: (dialog:HTMLDialogElement, unit:string, object:string) => Promise<boolean>;
  mutate: {
    (operation:'set_skills', data:{items:{id:string; name:string; declaration:string}[]}): Promise<unknown>;
    (operation:'delete_certificate', data:{certificateId:string}): Promise<unknown>;
  };
  removeSurface: (dialog:HTMLDialogElement) => Promise<boolean>;
};

function SupportRows({items, skill, unit}:{items:RecordItem[]; skill:boolean; unit:string}) {
  if (!items.length) return <div className="book-empty">
    <DirectoryIcon name="file"/><h3>{skill?'还没有技能与工具':'还没有证书与荣誉'}</h3>
  </div>;
  return items.map((item,index)=><section key={index} className="book-support-item">
    <div className="book-support-copy">
      <h3>{item.name}</h3>
      {skill ? <p>{item.declaration??''}</p> : <>
        <p className="book-caption">{[item.issuer,item.date].filter(Boolean).join(' · ')}</p>
        <p>{item.description??''}</p>
      </>}
    </div>
    <div className="book-row-actions">
      <button type="button" data-support-action="edit" aria-label={'编辑'+unit} data-support-id={item.id}>编辑</button>
      <button type="button" className="danger" data-support-action="delete" aria-label={'删除'+unit} data-support-id={item.id}>删除</button>
    </div>
  </section>);
}

export function openSupportDialog({type,root,opener,read,query,edit,confirm,mutate,removeSurface}:Options) {
  const id='book-support-'+type;
  const existing=document.getElementById(id);
  if (existing) { existing.focus(); return; }
  const skill=type==='skills';
  const title=skill?'技能与工具':'证书与荣誉';
  const unit=skill?'技能':'证书';
  const dialog=document.createElement('dialog');
  dialog.id=id;
  dialog.className='profile-a-dialog book-support-dialog';
  dialog.setAttribute('aria-label',title);
  const release=mountView(dialog,<>
    <header className="dialog-head"><h2 tabIndex={-1}>{title}</h2></header>
    <div className="dialog-body">
      <div className="book-support-list"/>
      <p className="form-error" role="alert"/>
    </div>
    <footer className="dialog-footer">
      <button type="button" data-support-action="close">关闭</button>
      <button type="button" className="secondary" data-support-action="add">{'添加'+unit}</button>
    </footer>
  </>);
  const body=dialog.querySelector<HTMLElement>('.dialog-body')!;
  const list=body.querySelector<HTMLElement>('.book-support-list')!;
  const error=body.querySelector<HTMLElement>('.form-error')!;
  let releaseRows:(()=>void)|undefined;
  let busy=false;

  // The directory may be replaced by a successful nested editor save.
  function paint() {
    const items=[...(read()[type]??[])];
    const hit=(item:RecordItem)=>Number(!!supportMatch(item,query()));
    items.sort((a,b)=>hit(b)-hit(a));
    releaseRows?.();
    releaseRows=mountView(list,<SupportRows items={items} skill={skill} unit={unit}/>);
  }

  function openEditor(itemId?:string) {
    const scroll=dialog.scrollTop;
    edit(itemId).addEventListener('close',()=>{
      if (!dialog.open) return;
      paint();
      dialog.scrollTop=scroll;
      const row=itemId&&list.querySelector<HTMLButtonElement>('[data-support-action="edit"][data-support-id="'+CSS.escape(itemId)+'"]');
      (row||dialog.querySelector<HTMLButtonElement>('[data-support-action="add"]')!).focus({preventScroll:true});
    },{once:true});
  }
  function setBusy(value:boolean) {
    busy=value;
    for (const button of dialog.querySelectorAll('button')) button.disabled=value;
  }
  async function remove(itemId:string) {
    if (!await confirm(dialog,unit,skill?unit:'证书记录')) return;
    setBusy(true);
    try {
      if (skill) {
        const items=read().skills.filter(s=>s.id!==itemId)
          .map(skillRecord);
        await mutate('set_skills',{items});
      } else {
        await mutate('delete_certificate',{certificateId:itemId});
      }
      if (dialog.open) { paint(); error.textContent=''; }
    } catch {
      if (dialog.open) error.textContent='删除未完成 请重试';
    } finally {
      setBusy(false);
    }
  }

  document.body.append(dialog);
  paint();
  dialog.showModal();
  dialog.onclose=()=>{
    void removeSurface(dialog).then(removed=>{if(removed){releaseRows?.();release();}});
    const target=opener.isConnected?opener:root.querySelector<HTMLElement>('[data-book-action=support][data-kind="'+type+'"]');
    target?.focus({preventScroll:true});
  };
  dialog.addEventListener('cancel',event=>{if (busy) event.preventDefault();});
  dialog.addEventListener('click',event=>{
    const button=event.target instanceof Element&&event.target.closest<HTMLButtonElement>('[data-support-action]');
    if (!button||button.disabled||busy) return;
    const {supportAction,supportId}=button.dataset;
    if (supportAction==='close') dialog.close();
    if (supportAction==='add'||supportAction==='edit') openEditor(supportId);
    if (supportAction==='delete') void remove(supportId!);
  });
}
