import {createRef} from 'react';
import {mountView} from './mount-rows';

type Retry=()=>void;
type Notice={dismiss?():void}|undefined;
type ToastOptions={error:true;retry?:Retry;persistent?:true;retryLabel?:string;code?:string};
export interface OverlayServices {
  closeIcon(control:HTMLButtonElement,label:string):void;
  removeSurface(dialog:HTMLDialogElement):Promise<boolean>;
  showResultToast(message:string,options?:ToastOptions):Notice;
  aiError(error:unknown):string;
}

// The dialog itself stays native for modal focus and Escape. Rows, fields and
// probe results mount inside the same form and release before their parent.
export function configurationSurface(title:string,services:OverlayServices) {
  const opener=document.activeElement as HTMLElement|null;
  const d=document.createElement('dialog');
  d.className='v3-ai-editor ai-config-dialog';
  document.body.append(d);
  d.setAttribute('aria-label',title);
  const close=createRef<HTMLButtonElement>(),body=createRef<HTMLDivElement>();
  const unmount=mountView(d,<>
    <header className="ui-dialog-heading">
      <h2>{title}</h2>
      <button type="button" className="secondary" ref={close}/>
    </header>
    <form><div className="ui-dialog-body" ref={body}/></form>
  </>);
  close.current!.onclick=()=>d.close();
  services.closeIcon(close.current!,'关闭'+title);
  let release:(()=>void)|undefined;
  d.addEventListener('close',()=>{
    void services.removeSurface(d).then(removed=>{
      if(removed){release?.();unmount();}
    });
    if(opener?.isConnected)opener.focus({preventScroll:true});
  },{once:true});
  return {d,fields:body.current!,open:()=>d.showModal(),releaseAfterExit(fn:()=>void){release=fn;}};
}

export function configurationFeedback(feedback:HTMLElement,services:OverlayServices) {
  let active:Notice;
  function clearReport(){
    active?.dismiss?.();
    active=undefined;
    feedback.replaceChildren();
    feedback.hidden=true;
  }
  function report(error:unknown,parent=feedback,retry?:Retry,retryLabel='重试'){
    const {message:code}=error as {message:string};
    const message=code==='ai_catalog_key_rebind'?'接收域名已变更，请填写新地址对应的 API Key。':services.aiError(error);
    parent.replaceChildren();
    if(parent===feedback||parent.classList.contains('ai-config-form-error')){
      parent.hidden=true;
      active?.dismiss?.();
      const notice=services.showResultToast(message,{error:true,persistent:true,retry,retryLabel,code});
      active=notice;
      parent.closest('dialog')?.addEventListener('close',()=>notice?.dismiss?.(),{once:true});
      return;
    }
    // The read controller owns this slot and replaces its children on retry.
    parent.hidden=false;
    const label=document.createElement('span');
    label.textContent=message;parent.append(label);
    if(retry){
      const button=document.createElement('button');
      button.textContent='重试';button.className='secondary small';parent.append(button);
      button.type='button';button.onclick=()=>void retry();
    }
  }
  return {report,clearReport};
}
