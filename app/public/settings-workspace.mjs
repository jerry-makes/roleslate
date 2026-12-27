// @ts-check
/** @import {SettingsWindow, ReadDetails, HistoryView, OpenSection, OverviewHost} from '../../ui/src/settings-contract.ts' */
import {showReadPlaceholder} from './read-state.mjs';
import {installRadioIndicator} from './radio-indicator.mjs';
import {settingsWorkspace,createLogExport,renderAppearance,renderOverview,renderSupportInfo,renderWebBackup,mountPreferenceOptions} from './appearance-page.mjs';
import {readSafeErrors} from './presentation-settings.mjs';
import {settingsIconPath,settingsButton,settingsPressFeedback,settingsSwitchRow} from './settings-layout.mjs';
import {createDrawer} from './workbench-drawer.mjs';
import {appendElement as add,showResultToast} from './ui-surfaces.mjs';
import {settingsLogFile} from './support-diagnostics.mjs';
import {renderSoftwareUpdates,renderReleaseHistory} from './software-updates.mjs';
/** @param {HTMLElement} p @param {string} t @param {string} [text] @param {string} [cls] */
/** @param {string} text */
const toast=(text,error=false)=>showResultToast(text,{error});
/** @param {ReadDetails} get */
function versionDetails(get){
  return /** @type {SettingsWindow} */ (window).desktopAPI?.system?.about?.()??get('/api/profile/troubleshooting/context');
}
/** @param {Parameters<OverviewHost['choose']>[0]} preference */
function choosePreference(preference){
  const {title,name}=preference;
  const drawer=createDrawer(title,()=>{},null,{centered:true,saveOnClose:false,isDirty:()=>false,preserveScroll:true});
  drawer.dialog.classList.add('settings-choice-dialog');drawer.dialog.dataset.settingsSurface=name;settingsPressFeedback(drawer.footer);
  const panel=document.createElement('div');
  const cancel=/** @type {HTMLButtonElement} */ (drawer.footer.querySelector('button'));cancel.textContent='取消';
  const choices=mountPreferenceOptions(panel,drawer.footer,preference,installRadioIndicator,drawer.dismiss);
  drawer.dialog.addEventListener('close',()=>void drawer.destroy().then(choices.dispose),{once:true});
  drawer.open(panel);
  choices.focus();
}

/** @param {{name:string,text:string,type:string}} file */
function downloadSupportFile(file){
 const url=URL.createObjectURL(new Blob([file.text],{type:file.type}));
 const anchor=document.createElement('a');
 anchor.href=url;anchor.download=file.name;anchor.click();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
 return {ok:true,browserDownload:true};
}

/** @param {HTMLElement} panel @param {ReadDetails} get @param {(snapshot:HistoryView)=>void} openLog */
function supportAndPrivacy(panel,get,openLog){
  panel.classList.add('settings-reference-body','support-page');
  const updates=renderSoftwareUpdates(panel,/** @type {SettingsWindow} */ (window).desktopAPI?.updates,openLog);
  // Keep the update state when returning from the log in the same document.
  window.addEventListener('pagehide',event=>{if(!event.persisted)updates.dispose();});
  const version=updates.version;
  const retry=settingsButton(updates.versionInfo,'重新读取',read);
  async function read(){
    retry.hidden=true;showReadPlaceholder(version,'正在读取应用版本');
    try{
      const info=await versionDetails(get);
      if(!info?.version)throw Error('version_unavailable');
      version.textContent=info.version;
      updates.setCurrentVersion(info.version);
    }catch{version.textContent='读取失败';retry.hidden=false;}
  }
  const information=add(panel,'div',undefined,'support-information');
  renderSupportInfo(information,toast);
  void read();
}

/** @param {HTMLElement} root @param {ReadDetails} get */
export async function renderSettings(root,get){
  if(root.querySelector('.settings-overview'))return;
  root.classList.add('settings-a');
  /** @type {HistoryView | null | undefined} */
  let logSnapshot;
  settingsWorkspace(root,(overview,open)=>{
    renderOverview(overview,{
      system:/** @type {SettingsWindow} */ (window).desktopAPI?.system,files:/** @type {SettingsWindow} */ (window).desktopAPI?.generatedFiles,
      iconPath:settingsIconPath,bindSwitch:settingsSwitchRow,
      open,choose:choosePreference,notify:toast,exportLogs:createLogExport({
        readErrors:readSafeErrors,desktop:()=>/** @type {SettingsWindow} */ (window).desktopAPI?.support,notify:showResultToast,
        environment:()=>get('/api/profile/troubleshooting/context'),
        download(errors,environment){
          downloadSupportFile(settingsLogFile(errors,environment));
          toast('已发起下载');
        },
      }),
    });
  },{
    appearance:renderAppearance,
    about:(target,open)=>supportAndPrivacy(target,get,snapshot=>{
      logSnapshot=snapshot;
      open('update-log',/** @type {HTMLButtonElement} */ (target.querySelector('#update-log')));
    }),
    'update-log':async target=>{
      const snapshot=logSnapshot;
      logSnapshot=null;
      const state=snapshot?snapshot.state:await Promise.resolve().then(()=>/** @type {SettingsWindow} */ (window).desktopAPI?.updates?.status()).catch(()=>undefined);
      const readVersion=async()=>{try{return (await versionDetails(get))?.version;}catch{return undefined;}};
      /** @type {(() => void) | undefined} */
      let unmount;
      target.addEventListener('settings-discard',()=>unmount?.(),{once:true});
      /** @param {string | undefined} version @returns {Promise<void>} */
      async function render(version){
        if(!target.isConnected)return;
        unmount?.();
        target.replaceChildren();
        unmount=renderReleaseHistory(target,{state,currentVersion:version},version?undefined:{
          icon:settingsIconPath('help'),readVersion,resume:render,
        });
      }
      const version=snapshot?snapshot.currentVersion:await readVersion();
      await render(version);
    },
    backup:async target=>{
      if(/** @type {SettingsWindow} */ (window).desktopAPI?.backup){
        const {renderDesktopBackup}=await import('./desktop-backup.mjs');await renderDesktopBackup(target);
      }else{
        renderWebBackup(target);
      }
    }
  });
}
