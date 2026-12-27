// @ts-check
import {automaticNsisArguments} from './desktop-updates.mjs';

/**
 * @import {App, BrowserWindow, Dialog, Event} from 'electron'
 * @typedef {ReturnType<typeof import('./window-lifecycle.mjs').bindWindowExit>} ReadBounds
 * @typedef {ReturnType<typeof import('./desktop-updates.mjs').createUpdateHandoff>} Handoff
 * @typedef {{
 *   state:{stopping:boolean,quitRequested:boolean},
 *   app:Pick<App,'on'|'off'|'quit'>,
 *   window:Pick<BrowserWindow,'isDestroyed'|'webContents'>,
 *   origin:string,
 *   ai:{consentRuntime?:{close():unknown}},
 *   renewal:NodeJS.Timeout,
 *   server:Pick<import('node:http').Server,'close'|'closeAllConnections'>,
 *   store:{waitForCompanyReads():Promise<unknown>,waitForNotificationWrites():Promise<unknown>},
 *   updateHandoff:Pick<Handoff,'pending'|'take'|'cancel'>,
 *   updateWorkBusy():boolean,
 *   updatePolicy:{close():unknown},
 *   placement:{record(bounds:ReturnType<ReadBounds>):unknown},
 *   lastWindowBounds:ReadBounds,
 *   readonly workbenchRuntime?:{suspend():Promise<unknown>},
 *   tutorialSession:{close():unknown},
 *   spawn:typeof import('node:child_process').spawn,
 *   dialog:Pick<Dialog,'showErrorBox'>
 * }} DesktopExit
 */

/** @param {DesktopExit} host */
export function bindDesktopExit(host){
  const {state,app,window,origin,ai,renewal,server,store,updateHandoff,updateWorkBusy,
    updatePolicy,placement,lastWindowBounds,tutorialSession,spawn,dialog}=host;
  let checkingAnalysisExit=false,approvedAnalysisExit=false;
  app.on('before-quit',event=>{
    if(updateHandoff.pending()&&updateWorkBusy()){
      event.preventDefault();state.quitRequested=false;approvedAnalysisExit=false;
      updateHandoff.cancel('更新已下载，当前操作完成后可继续安装。');return;
    }
    const contents=window&&!window.isDestroyed()?window.webContents:null;
    const url=contents?.getURL();
    if(state.stopping||approvedAnalysisExit||!contents||!url||url.split(/[?#]/)[0]!==origin+'/analysis'){
      approvedAnalysisExit=false;state.quitRequested=true;return;
    }
    event.preventDefault();
    if(checkingAnalysisExit)return;
    checkingAnalysisExit=true;
    // The renderer decides only for its own editors. Other unload guards still run.
    void contents.executeJavaScript('globalThis.confirmAnalysisExit?.() ?? true')
      .catch(()=>!updateHandoff.pending()).then(leave=>{
        if(leave&&!contents.isDestroyed()&&contents.getURL()===url){approvedAnalysisExit=true;app.quit();}
        else updateHandoff.cancel();
      }).finally(()=>{checkingAnalysisExit=false;});
  });
  // will-quit runs after the windows have accepted closing. A veto keeps the server alive.
  /** @param {Event} event */
  const finishQuit = event => {
    event.preventDefault();
    if (state.stopping) return;
    state.stopping = true; clearInterval(renewal);
    ai.consentRuntime?.close();
    void Promise.allSettled([updatePolicy.close(),placement.record(lastWindowBounds()),host.workbenchRuntime?.suspend(),tutorialSession.close()]).finally(()=>{
      server.close(()=>void Promise.allSettled([store.waitForCompanyReads(),store.waitForNotificationWrites()]).then(()=>{
        app.off('will-quit', finishQuit);
        const pendingInstaller=updateHandoff.take();
        if(!pendingInstaller){app.quit();return;}
        const child=spawn(pendingInstaller,automaticNsisArguments,{detached:true,stdio:'ignore',windowsHide:true});
        child.once('spawn',()=>{child.unref();app.quit();});
        child.once('error',()=>{dialog.showErrorBox('未能打开更新安装程序','请重启工作台后重新检查更新。');app.quit();});
      }));
      server.closeAllConnections();
    });
  };
  app.on('will-quit', finishQuit);
}
