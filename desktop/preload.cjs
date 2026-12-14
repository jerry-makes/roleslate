const { contextBridge, ipcRenderer } = require('electron');
let presentationInitial={};try{const argument=process.argv.find(value=>value.startsWith('--career-presentation='));if(argument){const value=JSON.parse(decodeURIComponent(argument.slice('--career-presentation='.length)));presentationInitial={fontSize:['compact','standard','large'].includes(value.fontSize)?value.fontSize:'compact',reduceMotion:value.reduceMotion===true,colorMode:['light','dark','system'].includes(value.colorMode)?value.colorMode:'light',accent:['purple','blue','teal'].includes(value.accent)||/^#[0-9a-f]{6}$/i.test(value.accent)?value.accent:'purple',...(typeof value.defaultAccent==='boolean'?{defaultAccent:value.defaultAccent}:{})};}}catch{}
contextBridge.exposeInMainWorld('desktopAPI', Object.freeze({
  notificationDisposition:input=>ipcRenderer.invoke('desktop:notification-disposition',input),
  system:Object.freeze({placement:()=>ipcRenderer.invoke('desktop:window-placement'),savePlacement:input=>ipcRenderer.invoke('desktop:window-placement-save',input),preferences:()=>ipcRenderer.invoke('desktop:system-preferences'),save:input=>ipcRenderer.invoke('desktop:system-save',input),about:()=>ipcRenderer.invoke('desktop:system-info')}),
  updates:Object.freeze({
    setAutoDownload:enabled=>ipcRenderer.invoke('desktop:update-auto-download',enabled),
    status:()=>ipcRenderer.invoke('desktop:update-status'),
    check:()=>ipcRenderer.invoke('desktop:update-check'),
    apply:()=>ipcRenderer.invoke('desktop:update-apply'),
    defer:version=>ipcRenderer.invoke('desktop:update-defer',version),
    installReady:version=>ipcRenderer.invoke('desktop:update-install-ready',version),
    onChange(callback){
      // Send a signal only. The sender check still guards every status read.
      if(typeof callback!=='function')return;
      const refresh=()=>callback();
      ipcRenderer.on('desktop:update-changed',refresh);
      return ()=>ipcRenderer.removeListener('desktop:update-changed',refresh);
    },
  }),
  generatedFiles:Object.freeze({prepareDownload:input=>ipcRenderer.invoke('desktop:document-prepare-download',input),directory:()=>ipcRenderer.invoke('desktop:document-directory'),choose:()=>ipcRenderer.invoke('desktop:document-directory-choose'),reset:()=>ipcRenderer.invoke('desktop:document-directory-reset'),save:input=>ipcRenderer.invoke('desktop:document-export',input),reveal:input=>ipcRenderer.invoke('desktop:document-reveal',input)}),
  ...(process.argv.some(arg=>arg.startsWith('--career-roadmap='))?{roadmap:Object.freeze({
    seen:process.argv.includes('--career-roadmap=seen'),markSeen:()=>ipcRenderer.invoke('desktop:roadmap-seen'),
    ...(process.argv.includes('--career-roadmap-practice')?{practice:Object.freeze({enter:()=>ipcRenderer.invoke('desktop:roadmap-practice-enter'),leave:()=>ipcRenderer.invoke('desktop:roadmap-practice-leave')})}:{})
  })}:{}),
  tours:Object.freeze({initial:Object.freeze((process.argv.find(value=>value.startsWith('--career-tours='))?.slice('--career-tours='.length)||'').split(',').filter(Boolean)),mark:id=>ipcRenderer.invoke('desktop:tour-seen',id)}),
  presentation: Object.freeze({initial:Object.freeze(presentationInitial),save:input=>ipcRenderer.invoke('desktop:presentation-save',input)}),
  status: () => ipcRenderer.invoke('desktop:status'),
  save: input => ipcRenderer.invoke('desktop:save', input),
  delete: input => ipcRenderer.invoke('desktop:delete', input),
  configure: input => ipcRenderer.invoke('desktop:configure', input),
  saveUsage: input => ipcRenderer.invoke('desktop:save-usage', input),
  test: input => ipcRenderer.invoke('desktop:test', input),
  consent: Object.freeze({
    prepare: input => ipcRenderer.invoke('desktop:consent-prepare',input),
    confirm: input => ipcRenderer.invoke('desktop:consent-confirm',input),
    inspect: input => ipcRenderer.invoke('desktop:consent-inspect',input),
    revoke: input => ipcRenderer.invoke('desktop:consent-revoke',input),
  }),
  diagnostics: () => ipcRenderer.invoke('desktop:diagnostics'),
  copyDiagnostics: () => ipcRenderer.invoke('desktop:copy-diagnostics'),
  exportDiagnostics: () => ipcRenderer.invoke('desktop:export-diagnostics'),
  support: Object.freeze({
    saveLog: errors => ipcRenderer.invoke('desktop:settings-log-save',errors),
    revealLog: id => ipcRenderer.invoke('desktop:settings-log-reveal',id),
    reportVersion: 2,
    troubleshootingVersion: 1,
    bundleVersion: 1,
    exportBundle: input => ipcRenderer.invoke('desktop:support-export-bundle',input),
    copyNote: input => ipcRenderer.invoke('desktop:support-copy-note',input),
    copy: input => ipcRenderer.invoke('desktop:support-copy',input),
    export: input => ipcRenderer.invoke('desktop:support-export',input),
  }),
  backup: Object.freeze({
    status: () => ipcRenderer.invoke('desktop:backup-status'),
    export: input => ipcRenderer.invoke('desktop:backup-export', input),
    inspect: () => ipcRenderer.invoke('desktop:backup-inspect'),
    restore: input => ipcRenderer.invoke('desktop:backup-restore', input),
    cancel: token => ipcRenderer.invoke('desktop:backup-cancel', token),
  }),
}));
