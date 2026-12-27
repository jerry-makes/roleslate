// @ts-check
import {WebContentsView,session} from 'electron';
import {fileURLToPath} from 'node:url';
import {pointerSeed,arrowPalette} from '../app/public/pointer-palette.mjs';
import {navigationMarkup} from '../app/shell-document.mjs';
import {windowPreferences,trustedSender} from './security.mjs';

// A child view of the existing window survives native document navigations.
// It gets only static markup, selection and appearance. No site session,
// desktop API, URL navigation, profile data or permission is shared with it.
/**
 * @typedef {import('../ui/preload-contract.ts').SidebarEvents} SidebarEvents
 * @param {Electron.BrowserWindow} owner
 * @param {string} origin
 * @param {()=>string|undefined} practiceOrigin
 */
export async function attachSidebar(owner,origin,practiceOrigin){
  const isolated=session.fromPartition('workbench-navigation');
  isolated.setPermissionRequestHandler((_web,_permission,reply)=>reply(false));
  isolated.setPermissionCheckHandler(()=>false);
  const view=new WebContentsView({webPreferences:{...windowPreferences,session:isolated,
    preload:fileURLToPath(new URL('./sidebar-preload.cjs',import.meta.url))}});
  const rail=view.webContents,host=owner.webContents;
  rail.setWindowOpenHandler(()=>({action:'deny'}));
  rail.on('will-navigate',event=>event.preventDefault());
  rail.on('will-attach-webview',event=>event.preventDefault());
  // The workspace can be destroyed before BrowserWindow.closed. A close
  // request alone may be cancelled or just hide the window in the tray.
  let loading=false;
  /** @type {number|null|undefined} */
  let pending;
  let visible=false;
  /** @type {import('../ui/preload-contract.ts').RailTheme|undefined} */
  let tourStyle;
  let disposed=false;
  /** @type {string|undefined} */
  let pointerColor;
  /** @type {Array<()=>void>} */
  const subscriptions=[];
  const live=()=>!disposed&&!host.isDestroyed()&&!owner.isDestroyed()&&!rail.isDestroyed();
  function dispose(){
    if(disposed)return;
    disposed=true;visible=false;pending=null;
    for(const off of subscriptions.splice(0))off();
    if(!rail.isDestroyed())rail.close();
  }
  /**
   * @template {keyof SidebarEvents} K
   * @param {NodeJS.EventEmitter} emitter
   * @param {K} name
   * @param {(...args:SidebarEvents[K])=>void} handler
   */
  function listen(emitter,name,handler){
    // An emitter may already have copied its listeners for this dispatch.
    /** @param {SidebarEvents[K]} args */
    const forward=(...args)=>{if(live())handler(...args);};
    emitter.on(name,forward);
    subscriptions.push(()=>emitter.off(name,forward));
  }
  for(const [target,event] of /** @type {Array<[NodeJS.EventEmitter,string]>} */ ([[host,'destroyed'],[owner,'closed'],[rail,'destroyed']])){
    target.once(event,dispose);
    subscriptions.push(()=>target.off(event,dispose));
  }
  try{
    await rail.loadFile(fileURLToPath(new URL('./sidebar-pane.html',import.meta.url)));
  }catch(error){
    if(disposed)return; // Window closed while loadFile was pending.
    dispose();throw error;
  }
  if(!live()){dispose();return;}
  rail.send('rail:init',navigationMarkup('/').sidebar);
  view.setVisible(false);
  owner.contentView.addChildView(view);

  /** @param {boolean} next */
  function show(next){
    if(visible===next)return;
    if(!next&&rail.isFocused())host.focus();
    visible=next;view.setVisible(next);
  }
  listen(host,'did-start-navigation',details=>{
    if(details.isMainFrame&&!details.isSameDocument)loading=true;
  });
  listen(host,'did-navigate',(_e,url)=>{
    if(new URL(url).origin!==origin||new URL(url).pathname.startsWith('/__acceptance/')){
      pending=null;show(false);
    }
  });
  listen(host,'did-stop-loading',()=>{if(!host.isLoadingMainFrame())loading=false;});
  listen(host.ipc,'rail:restore',event=>{
    if(visible&&trustedSender(event,origin,host))rail.send('rail:restore');
  });
  listen(host.ipc,'rail:state',(event,state)=>{
    if(!trustedSender(event,origin,host)||rail.isDestroyed())return;
    if(!state){pending=null;rail.send('rail:restore');show(false);return;}
    const width=Math.round(state.width*host.getZoomFactor());
    const height=owner.getContentSize()[1];
    if(width<1||width>owner.getContentSize()[0]||height<1)return;
    const bounds=view.getBounds();
    if(bounds.width!==width||bounds.height!==height)view.setBounds({x:0,y:0,width,height});
    if(rail.getZoomFactor()!==host.getZoomFactor())rail.setZoomFactor(host.getZoomFactor());
    // A tour runs on a different, temporary origin. Carry only presentation
    // attributes, never a route, a profile or any credentials.
    tourStyle={theme:state.theme,accent:state.accent};
    // Only send trusted, locally generated artwork when the seed changes.
    const seed=pointerSeed(state.theme['data-accent'],state.accent,state.theme['data-pointer-mode']);
    rail.send('rail:update',state,seed===pointerColor?null:arrowPalette(seed));
    pointerColor=seed;
    show(true);
    if(pending!=null&&!host.isLoadingMainFrame()){
      host.send('rail:activate',pending);pending=null;
    }
  });
  // The first workspace opens before the pane. Reconnect only the new
  // workspace preload on subsequent navigations, never the pane itself.
  host.send('rail:ready');
  listen(host,'dom-ready',()=>{
    loading=false;
    host.send('rail:ready',new URL(host.getURL()).origin===practiceOrigin()?tourStyle:undefined);
    if(pending!=null&&visible){host.send('rail:activate',pending);pending=null;}
  });
  listen(rail.ipc,'rail:activate',(_event,index)=>{
    if(!visible||!Number.isInteger(index)||index<0||index>32)return;
    // Coalesce clicks while Chromium is swapping the workspace document.
    if(loading)pending=index;
    else host.send('rail:activate',index);
  });
  listen(rail.ipc,'rail:scroll',(_event,offset)=>{
    if(visible&&!loading&&Number.isFinite(offset)&&offset>=0)host.send('rail:scroll',offset);
  });
  listen(rail.ipc,'rail:hint',(_event,index,y)=>{
    if(visible&&!loading)host.send('rail:hint',index,y);
  });
  listen(host.ipc,'rail:enter',(event,reverse)=>{
    if(visible&&trustedSender(event,origin,host)){
      rail.focus();rail.send('rail:enter',reverse);
    }
  });
  listen(rail.ipc,'rail:leave',(_event,reverse)=>{
    if(visible){host.focus();host.send('rail:leave',reverse);}
  });
  listen(rail,'render-process-gone',()=>{
    show(false);
    host.send('rail:unavailable');
    dispose();
  });
}
