import type {Environment} from '../../app/troubleshooting-contract';

// The renderer gets a receipt, never a file path. The same contract is
// implemented by the desktop service and consumed by the settings action.
export type LogReceipt = {ok:true; id:string};
export interface LogBridge {
  saveLog(errors:unknown[]):Promise<LogReceipt | {ok:false}>;
  revealLog(id:string):Promise<{ok:boolean}>;
}

type Notice = HTMLElement & {dismiss():void};
interface LogHost {
  readErrors():unknown[];
  desktop():LogBridge | undefined;
  environment():Promise<Environment>;
  download(errors:unknown[],environment:Environment):void;
  notify: typeof import('../../app/public/ui-surfaces.mjs').showResultToast;
}

function keepActionReachable(notice:Notice) {
  let deadline:number;
  const schedule=()=>{
    clearTimeout(deadline);
    deadline=window.setTimeout(()=>{
      if(notice.isConnected&&!notice.matches(':hover,:focus-within'))notice.dismiss();
    },4500);
  };
  notice.addEventListener('pointerleave',schedule);
  notice.addEventListener('focusout',schedule);
  schedule();
}

export function createLogExport(host:LogHost) {
  let writing=false;
  let savedNotice:Notice|undefined,saveError:Notice|undefined,revealError:Notice|undefined;
  return async function save(entry:HTMLButtonElement):Promise<void> {
    if(writing)return;
    writing=true;
    entry.setAttribute('aria-busy','true');
    saveError?.dismiss();
    try {
      const errors=host.readErrors();
      const native=host.desktop();
      if(!native?.saveLog) {
        const environment=await host.environment();
        host.download(errors,environment);
        return;
      }
      const result=await native.saveLog(errors);
      if(!result?.ok||!result.id)throw Error('save_failed');
      savedNotice?.dismiss();
      revealError?.dismiss();
      const reveal=async()=>{
        let located=false;
        try{located=(await native.revealLog(result.id))?.ok;}catch{}
        revealError?.dismiss();
        if(!located)revealError=host.notify('无法打开日志文件夹',{error:true});
      };
      savedNotice=host.notify('日志已保存',{retry:reveal,retryLabel:'打开文件夹',persistent:true});
      keepActionReachable(savedNotice);
    } catch {
      saveError=host.notify('日志未保存',{error:true,retry:()=>save(entry)});
    } finally {
      writing=false;
      entry.removeAttribute('aria-busy');
    }
  };
}
