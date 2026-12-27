import {createRef} from 'react';
import {mountView} from './mount-rows';
import {providerNames} from './MailConnection';
import type {AccountInput} from '../assistant-contract';

interface Account extends AccountInput {
  id:string;
  manualSyncLimit?:number;
}
type Drawer = typeof import('../../app/public/workbench-drawer.mjs').createDrawer;
type Remove = typeof import('../../app/public/surface-motion.mjs').removeSurface;
type Startup = {mailOnOpenIds?:string[]|null};
type Toggle = {accountId:string; enabled:boolean};
interface StartupPort {
  current():Startup;
  write(input:Toggle & {confirmed:true}):Promise<Toggle>;
  refresh():Promise<Startup>;
  invalidate():void;
  report(message:string):void;
}

// One pending write serializes the controls shared by the connection result
// and the management list. Their owner can refresh the view during a request.
export function mailStartupPreference(port:StartupPort) {
  let pending:Toggle|null=null;
  function paint(){
    for(const action of document.querySelectorAll<HTMLButtonElement>('.mail-connection-success button')){
      action.disabled=!!pending;
    }
    for(const field of document.querySelectorAll<HTMLInputElement>('[data-mail-on-open]')){
      const id=field.dataset.mailOnOpen!;
      const value=pending?.accountId===id?pending.enabled:port.current().mailOnOpenIds?.includes(id);
      field.disabled=!!pending||value==null;
      field.checked=value===true;
      field.indeterminate=value==null;
      field.closest('label')!.title=value==null?'设置读取失败，请重新打开邮箱页面':'';
    }
  }

  function bind(box:HTMLInputElement,accountId:string){
    const initial=port.current().mailOnOpenIds;
    box.checked=initial?.includes(accountId)===true;
    box.disabled=!!pending||initial==null;
    box.indeterminate=initial==null;
    box.onchange=async()=>{
      if(pending||port.current().mailOnOpenIds==null){paint();return;}
      const enabled=box.checked;
      pending={accountId,enabled};
      paint();
      try{
        const saved=await port.write({accountId,enabled,confirmed:true});
        if(saved.accountId!==accountId||saved.enabled!==enabled)throw Object.assign(Error(),{uncertain:true});
        port.invalidate();
        const ids=new Set(port.current().mailOnOpenIds);
        if(enabled)ids.add(accountId);else ids.delete(accountId);
        port.current().mailOnOpenIds=[...ids];
      }catch(error){
        const {uncertain}=error as {uncertain?:boolean};
        if(uncertain){
          port.invalidate();
          port.current().mailOnOpenIds=await port.refresh().then(v=>v.mailOnOpenIds).catch(()=>null);
        }
        port.report(uncertain?'暂未确认启动同步设置，请重新核对。':'启动同步设置未保存，请重试。');
      }finally{
        pending=null;
        paint();
        if(box.isConnected&&box.closest('dialog[open]')&&document.activeElement===document.body)box.focus({preventScroll:true});
      }
    };
  }
  return {paint,bind,saving:()=>!!pending};
}

type Limit = number|null;
interface SyncPort {
  createDrawer:Drawer;
  autoSaveSetting(read:()=>Limit|undefined,write:(limit:Limit)=>Promise<void>,onError:()=>void):{
    reset(value:Limit):void;
    commit():Promise<unknown>;
  };
  save(input:{id:string;limit:Limit;confirmed:true}):Promise<unknown>;
  report(message:string):void;
}

export function openLimitDialog(account:Account,trigger:HTMLButtonElement,port:SyncPort){
  const drawer=port.createDrawer('同步设置',()=>{},null,{
    centered:true,saveOnClose:false,isDirty:()=>false,restoreFocus:()=>trigger,
    beforeClose:async()=>{try{await save.commit();return true;}catch{return false;}}
  });
  drawer.dialog.classList.add('suite-dialog','mail-sync-settings');
  const form=document.createElement('form');
  const limitRef=createRef<HTMLInputElement>();
  const release=mountView(form,<label>单次同步上限<input ref={limitRef} aria-label="单次同步上限"
    type="number" min="1" max={Number.MAX_SAFE_INTEGER} step="1" placeholder="默认 200 封"/></label>);
  drawer.dialog.addEventListener('close',()=>{
    void drawer.destroy().then(removed=>{if(removed)release();});
  },{once:true});
  const input=limitRef.current!;
  input.value=String(account.manualSyncLimit??'');
  const save=port.autoSaveSetting(
    ()=>input.validity.valid?(input.value===''?null:input.valueAsNumber):undefined,
    async limit=>{
      await port.save({id:account.id,limit,confirmed:true});
      if(limit===null)delete account.manualSyncLimit;else account.manualSyncLimit=limit;
    },
    ()=>port.report('同步设置未保存，请重试。')
  );
  save.reset(account.manualSyncLimit??null);
  input.onchange=()=>void save.commit();
  const close=drawer.footer.querySelector('button')!;
  form.onsubmit=event=>{event.preventDefault();if(form.reportValidity())close.click();};
  drawer.dialog.addEventListener('close',()=>void save.commit(),{once:true});
  drawer.open(form);
  close.textContent='关闭';
  input.focus({preventScroll:true});
}

interface DisconnectPort {
  createDrawer:Drawer;
  removeSurface:Remove;
  copy(id:'P130'|'P131'):{title:string;message:string;buttons:string[]};
  closeAccounts():void;
  available():boolean;
  run(commit:()=>Promise<{message:string}>,trigger:HTMLButtonElement,notice:HTMLElement):void;
  remove(input:{id:string;removeCache:boolean;confirmed:true}):Promise<unknown>;
}

export function openDisconnectDialog(account:Account,port:DisconnectPort){
  const panel=document.createElement('section');
  panel.className='mail-disconnect-panel';
  const clearRef=createRef<HTMLInputElement>();
  const scopeRef=createRef<HTMLParagraphElement>();
  const noticeRef=createRef<HTMLParagraphElement>();
  const release=mountView(panel,<>
    <strong>{providerNames[account.provider]+' · '+account.email}</strong>
    <p ref={scopeRef} style={{whiteSpace:'pre-line'}}>{port.copy('P130').message}</p>
    <label className="mail-cache-option">
      <input ref={clearRef} aria-label="同时删除此邮箱的本地邮件缓存" type="checkbox"/>同时删除此邮箱的本地邮件缓存
    </label>
    <p ref={noticeRef} role="status" className="mail-form-feedback"/>
  </>);
  const clear=clearRef.current!, notice=noticeRef.current!, scope=scopeRef.current!;
  clear.value='';
  function remove(){
    void port.removeSurface(drawer.dialog).then(removed=>{if(removed)release();});
  }
  const drawer=port.createDrawer('断开邮箱连接',remove,null,{
    centered:true,saveOnClose:false,isDirty:()=>false,canClose:port.available
  });
  drawer.dialog.id='mail-disconnect-dialog';
  drawer.dialog.classList.add('suite-dialog','mail-action-dialog','confirmation-surface');
  port.closeAccounts();
  drawer.open(panel);
  const cancel=drawer.footer.querySelector('button')!;
  cancel.textContent='取消';
  const submit=document.createElement('button');
  submit.type='button';
  submit.textContent='断开连接';
  drawer.footer.append(submit);
  submit.onclick=()=>port.run(async()=>{
    await port.remove({id:account.id,removeCache:clear.checked,confirmed:true});
    drawer.close();
    remove();
    return {message:'已断开邮箱连接。'};
  },submit,notice);
  submit.className='danger';
  function paint(){
    const copy=port.copy(clear.checked?'P131':'P130');
    scope.textContent=copy.message;
    drawer.header.querySelector('h2')!.textContent=copy.title;
    cancel.textContent=copy.buttons[0];
    submit.textContent=copy.buttons.at(-1)!;
  }
  clear.addEventListener('change',paint);
  paint();
}
