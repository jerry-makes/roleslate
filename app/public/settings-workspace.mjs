import {showReadPlaceholder} from './read-state.mjs';
import {installRadioIndicator} from './radio-indicator.mjs';
import {renderAppearance} from './appearance-page.mjs';
import {renderPresentationSettings,readSafeErrors} from './presentation-settings.mjs';
import {settingsWorkspace,settingsPanel,settingsRow,settingsButton,settingsEntry,settingsPressFeedback,settingsSwitchRow} from './settings-layout.mjs';
import {createDrawer} from './workbench-drawer.mjs';
import {appendElement as add,showResultToast} from './ui-surfaces.mjs';
import {settingsLogFile} from './support-diagnostics.mjs';
import {renderSoftwareUpdates,renderReleaseHistory} from './software-updates.mjs';
const toast=(text,error=false)=>showResultToast(text,{error});
function versionDetails(get){
  return window.desktopAPI?.system?.about?.()??get('/api/profile/troubleshooting/context');
}
function choosePreference({title,name,options,value,apply}){
  const drawer=createDrawer(title,()=>{},null,{settingsFeedback:true,centered:true,saveOnClose:false,isDirty:()=>false,preserveScroll:true});
  drawer.dialog.classList.add('settings-choice-dialog');drawer.dialog.dataset.settingsSurface=name;settingsPressFeedback(drawer.footer);
  const panel=document.createElement('div');
  const choices=add(panel,'div',undefined,'settings-choice-options');
  choices.setAttribute('role','radiogroup');choices.setAttribute('aria-label',title);
  let selected=value;
  for(const [id,label] of options){
    const option=add(choices,'label'),radio=add(option,'input');
    radio.type='radio';radio.name='preference-'+name;radio.value=id;radio.checked=id===value;
    add(option,'span',label);
    radio.onchange=()=>{selected=id;};
  }
  installRadioIndicator(choices);
  const cancel=drawer.footer.querySelector('button');cancel.textContent='取消';
  settingsButton(drawer.footer,'确定',()=>{if(drawer.dialog.dataset.closing)return;if(selected!==value)apply(selected);drawer.dismiss();},true);
  drawer.dialog.addEventListener('close',()=>void drawer.destroy(),{once:true});
  drawer.open(panel);choices.querySelector(':checked').focus({preventScroll:true});
}

function generatedDirectory(body){
  const api=window.desktopAPI?.generatedFiles;
  const control=settingsRow(body,'生成文件保存位置',undefined,'folder');
  const row=control.parentElement;row.id='settings-tab-generated-files';
  const value=add(control.previousElementSibling,'p',api?'':'请在桌面工作台设置保存目录。','document-directory-value');
  if(!api)return;
  let reading=false,choosing=false,revision=0,readNotice,changeNotice;
  const controls=()=>{
    change.disabled=choosing;
    if(reveal)reveal.disabled=choosing||reading||!retry.hidden;
    retry.disabled=choosing||reading;
  };
  const display=result=>{
    if(!result?.path||result.error)throw Error(result?.error||'暂时无法读取保存位置');
    value.textContent=result.path;
    retry.hidden=true;
    readNotice?.dismiss();readNotice=null;
  };
  const read=async()=>{
    if(reading||choosing)return;
    const started=revision;
    reading=true;controls();
    try{
      const result=await api.directory();
      if(started===revision)display(result);
    }catch(error){
      if(started!==revision)return;
      if(!value.textContent){value.hidden=false;value.textContent='暂时无法读取保存位置';}
      retry.hidden=false;
      readNotice?.dismiss();readNotice=toast(error.message,true);
    }finally{reading=false;controls();}
  };
  const update=async operation=>{
    if(choosing)return;
    choosing=true;controls();
    try{
      const result=await operation();
      if(!result?.canceled){display(result);revision++;changeNotice?.dismiss();changeNotice=null;}
    }catch(error){changeNotice?.dismiss();changeNotice=toast(error.message,true);}
    finally{choosing=false;controls();}
  };
  const reveal=api.revealDirectory&&settingsButton(control,'打开文件夹',async()=>{
    reveal.disabled=true;
    try{
      const result=await api.revealDirectory();
      if(!result?.ok)throw Error(result?.error||'无法打开保存目录');
    }catch(error){toast(error.message,true);}
    finally{controls();}
  });
  const change=settingsButton(control,'更改',()=>void update(api.choose));
  const retry=settingsButton(control,'重新读取',read);
  retry.hidden=true;
  void read();
}

function desktopOptions(overview,api){
  if(!api)return;
  const body=settingsPanel(overview,'系统与任务');
  const control=settingsRow(body,'获取岗位时阻止自动休眠',null,'power');
  const toggle=settingsButton(control,'',()=>save({wakeDuringCollection:!prefs.wakeDuringCollection}));
  toggle.className='switch';toggle.role='switch';toggle.setAttribute('aria-label','获取岗位时阻止自动休眠');settingsSwitchRow(toggle);
  const options=[['quit','直接退出'],['tray','最小化到系统托盘'],['ask','每次询问']];
  const title='关闭主窗口时';
  const mode=settingsEntry(body,title,'window',()=>!saving&&choosePreference({title,name:'closeMode',options,value:prefs.closeMode,apply:closeMode=>save({closeMode})}));
  mode.setAttribute('aria-haspopup','dialog');
  const current=document.createElement('span');current.className='settings-current-value';mode.lastElementChild.before(current);
  let prefs=null,saving=false;
  function paint(){
    toggle.disabled=mode.disabled=!prefs;
    if(!prefs)return;
    toggle.setAttribute('aria-checked',String(prefs.wakeDuringCollection));toggle.classList.toggle('on',prefs.wakeDuringCollection);
    current.textContent=options.find(([id])=>id===prefs.closeMode)?.[1];
  }
  const retry=settingsButton(body,'重新读取',load);
  async function load(){
    retry.hidden=true;paint();
    try{const result=await api.preferences();if(!options.some(([v])=>v===result?.closeMode))throw Error();prefs=result;paint();}
    catch{retry.hidden=false;toast('无法读取系统设置。',true);}
  }
  async function save(patch){
    if(saving)return;
    saving=true;body.setAttribute('aria-busy','true');
    try{const result=await api.save(patch);if(!options.some(([v])=>v===result?.closeMode))throw Error();prefs=result;}
    catch{toast('设置未保存，请重试。',true);}
    finally{saving=false;body.removeAttribute('aria-busy');paint();}
  }
  void load();
}

function downloadSupportFile(file){
 const url=URL.createObjectURL(new Blob([file.text],{type:file.type}));
 const anchor=document.createElement('a');
 anchor.href=url;anchor.download=file.name;anchor.click();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
 return {ok:true,browserDownload:true};
}

function logExportEntry(parent,get){
  let writing=false,savedNotice,saveError,revealError;
  const entry=settingsEntry(parent,'导出日志','support',event=>{
    if(event.detail>1)return;
    void save();
  });
  entry.id='settings-tab-logs';
  entry.addEventListener('keydown',event=>{
    if(event.repeat&&['Enter',' '].includes(event.key))event.preventDefault();
  });
  async function save(){
    if(writing)return;
    writing=true;
    entry.setAttribute('aria-busy','true');
    saveError?.dismiss();
    try{
      const errors=readSafeErrors();
      const native=window.desktopAPI?.support;
      if(!native?.saveLog){
        const environment=await get('/api/profile/troubleshooting/context');
        downloadSupportFile(settingsLogFile(errors,environment));
        toast('已发起下载');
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
        if(!located)revealError=showResultToast('无法打开日志文件夹',{error:true});
      };
      const notice=showResultToast('日志已保存',{retry:reveal,retryLabel:'打开文件夹',persistent:true});
      savedNotice=notice;
      // Keep the folder action reachable while hovered or keyboard focused.
      let deadline;
      const schedule=()=>{
        clearTimeout(deadline);
        deadline=setTimeout(()=>{
          if(notice.isConnected&&!notice.matches(':hover,:focus-within'))notice.dismiss();
        },4500);
      };
      notice.addEventListener('pointerleave',schedule);
      notice.addEventListener('focusout',schedule);
      schedule();
    }catch{
      saveError=showResultToast('日志未保存',{error:true,retry:save});
    }finally{
      writing=false;
      entry.removeAttribute('aria-busy');
    }
  }
}

function supportAndPrivacy(panel,get,openLog){
  panel.classList.add('settings-reference-body','support-page');
  const updates=renderSoftwareUpdates(panel,window.desktopAPI?.updates,openLog);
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
  const privacy=add(information,'section',undefined,'settings-privacy-info');
  add(privacy,'h3','资料与隐私').id='settings-privacy-heading';
  privacy.setAttribute('aria-labelledby','settings-privacy-heading');
  const list=add(privacy,'dl',undefined,'settings-facts');
  add(list,'dt','资料存储');
  add(list,'dd','简历、经历和求职记录保存在本机。');
  add(list,'dt','外部 AI');
  add(list,'dd','使用外部 AI 时，所选服务商会收到你的提问和这次使用的资料。');
  let hasPreferences=false;
  try{hasPreferences=localStorage.getItem('career-shell-ui')!==null;}catch{}
  if(hasPreferences){
    const clear=settingsButton(privacy,'清除导航偏好',()=>{
      try{localStorage.removeItem('career-shell-ui');clear.hidden=true;toast('导航偏好已清除。');}
      catch{toast('导航偏好未清除，请重试。',true);}
    });
  }

  void read();
  const usage=add(information,'section',undefined,'about-usage');
  add(usage,'h3','使用说明','appearance-group-title');
  add(usage,'p','本工具仅供个人学习使用，不得用于商业用途，包括销售、付费分发和收费代办。');
  add(usage,'p','使用第三方招聘信息时，请遵守来源平台的使用规则和授权范围。');
}

export async function renderSettings(root,get){
  if(root.querySelector('.settings-overview'))return;
  root.classList.add('settings-a');
  let logSnapshot;
  settingsWorkspace(root,(overview,open)=>{
    const showSupport=event=>open('about',event.currentTarget);
    renderPresentationSettings(overview,open);
    desktopOptions(overview,window.desktopAPI?.system);
    const files=settingsPanel(overview,'文件与数据');
    generatedDirectory(files);
    const backup=settingsEntry(files,'完整备份与恢复','backup',event=>open('backup',event.currentTarget));
    backup.id='settings-tab-backup';
    logExportEntry(files,get);
    const help=settingsPanel(overview,'帮助');
    const entry=settingsEntry(help,'关于','help',showSupport);
    entry.id='settings-tab-help';
  },{
    appearance:renderAppearance,
    about:(target,open)=>supportAndPrivacy(target,get,snapshot=>{
      logSnapshot=snapshot;
      open('update-log',target.querySelector('#update-log'));
    }),
    'update-log':async target=>{
      const snapshot=logSnapshot;
      logSnapshot=null;
      const state=snapshot?snapshot.state:await Promise.resolve().then(()=>window.desktopAPI?.updates?.status()).catch(()=>undefined);
      const readVersion=async()=>{try{return (await versionDetails(get))?.version;}catch{return undefined;}};
      async function render(version){
        if(!target.isConnected)return;
        target.replaceChildren();
        if(version)return renderReleaseHistory(target,{state,currentVersion:version});
        const row=settingsRow(target,'当前版本读取失败',undefined,'help');
        const retry=settingsButton(row,'重新读取',async()=>{
          retry.disabled=true;
          const updated=await readVersion();
          if(updated)return render(updated);
          retry.disabled=false;
          retry.focus();
        });
        const history=add(target,'div');
        renderReleaseHistory(history,{state,currentVersion:version});
      }
      const version=snapshot?snapshot.currentVersion:await readVersion();
      await render(version);
    },
    backup:async target=>{
      if(window.desktopAPI?.backup){
        const {renderDesktopBackup}=await import('./desktop-backup.mjs');await renderDesktopBackup(target);
      }else{
        add(target,'p','请在桌面应用中导出或恢复完整备份。','settings-web-notice');
      }
    }
  });
}
