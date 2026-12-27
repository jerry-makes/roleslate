// @ts-check
import {followWorkArea,startupBounds} from './window-placement.mjs';

/** @import {BrowserWindow, Screen, Dialog, MessageBoxSyncOptions} from 'electron' */
/** @typedef {Pick<Awaited<ReturnType<typeof import('./window-placement.mjs').windowPlacementStore>>, 'last'>} Placement */
/** @typedef {ReturnType<typeof startupBounds>} InitialBounds */

/** @param {Placement} placement @param {Screen} screen @returns {InitialBounds} */
export function openingBounds(placement,screen){
  let initialBounds={};
  try{initialBounds=startupBounds(placement.last(),screen.getAllDisplays(),screen.getPrimaryDisplay());}catch{}
  return initialBounds;
}

/**
 * @param {BrowserWindow} window
 * @param {Screen} screen
 * @param {Placement} placement
 * @param {InitialBounds} initialBounds
 * @param {boolean} showWindow
 */
export function restoreWindowFrame(window,screen,placement,initialBounds,showWindow){
  if(initialBounds.width!==undefined){
    const frame=window.getBounds();
    try{
      const display=screen.getDisplayMatching(frame);
      // Windows rounds the outer frame on scaled displays. Clamp its position
      // with the measured size, without feeding an enlarged frame back into setBounds.
      const fitted=startupBounds(placement.last(),screen.getAllDisplays(),display,frame);
      if(fitted.x!==undefined){
        if(initialBounds.minWidth!==fitted.minWidth||initialBounds.minHeight!==fitted.minHeight)
          window.setMinimumSize(fitted.minWidth,fitted.minHeight);
        const width=Math.max(fitted.minWidth,Math.min(initialBounds.width,fitted.width));
        const height=Math.max(fitted.minHeight,Math.min(initialBounds.height,fitted.height));
        if(frame.x!==fitted.x||frame.y!==fitted.y||initialBounds.width!==width||initialBounds.height!==height)
          window.setBounds({x:fitted.x,y:fitted.y,width,height});
      }
    }catch{}
  }
  followWorkArea(window,screen);
  if(showWindow){
    if(placement.last()?.maximized)window.maximize();
    window.show();
  }
}

/**
 * Read the current intent for each close, including after a cancelled handoff.
 * The last normal frame is only persisted by the host after a successful quit.
 * @param {BrowserWindow} window
 * @param {{
 *   fileDialogs:Pick<Dialog,'showMessageBoxSync'>,
 *   system:{close(event:{preventDefault():void}):void},
 *   quitting:()=>boolean, stay:()=>void
 * }} host
 */
export function bindWindowExit(window,{fileDialogs,system,quitting,stay}){
  /** @type {(import('electron').Rectangle & {maximized:boolean})|undefined} */
  let lastWindowBounds;
  window.on('close', event => {
    lastWindowBounds = {...window.getNormalBounds(),maximized:window.isMaximized()};
    if (!quitting()) system.close(event);
  });
  window.webContents.on('will-prevent-unload', event => {
    // Electron vetoes navigation silently unless the host resolves the renderer's dirty guard.
    /** @type {MessageBoxSyncOptions} */
    const options = {
      type: 'question', noLink: true, message: '放弃未保存的修改？',
      buttons: ['继续编辑', quitting() ? '放弃并退出' : '放弃并离开'], defaultId: 0, cancelId: 0
    };
    const leave = window.isVisible() ? fileDialogs.showMessageBoxSync(window, options) : fileDialogs.showMessageBoxSync(options);
    if (leave === 1) event.preventDefault();
    else {
      stay();
      if(!window.webContents.isDestroyed())window.webContents.send('desktop:navigation-stayed');
    }
  });
  return ()=>lastWindowBounds;
}
