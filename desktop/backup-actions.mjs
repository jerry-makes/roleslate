// @ts-check
import {BACKUP_EXTENSION} from './backup.mjs';

// Sender validation, the exclusive-operation counter and shutdown barriers
// stay in the main process. Only run the action selected by that boundary.
/**
 * @param {import('../ui/backup-contract.ts').BackupHost} host
 * @returns {import('../ui/backup-contract.ts').BackupActions}
 */
export function backupActions({backup,window,runtime,fileDialogs,maintain,restartAfterRestore,app,remember}){
  const filters=()=>[{name:'求职工作台备份',extensions:[BACKUP_EXTENSION]}];
  return {
    'backup-status': async()=>{
      const status=await backup.status();
      remember(status);
      return {...status,ui:runtime.preferences().ui,ui_restore_id:runtime.uiRestoreId()};
    },
    'backup-export': async input=>{
      if(input!==undefined&&(!input||Object.keys(input).some(name=>name!=='ui')))throw Error('backup_invalid_settings');
      const selection=await fileDialogs.showSaveDialog(window,{
        title:'导出完整备份',
        defaultPath:`求职工作台-${new Date().toISOString().slice(0,10)}.${BACKUP_EXTENSION}`,
        filters:filters()
      });
      if(selection.canceled)return {canceled:true};
      const suffix='.'+BACKUP_EXTENSION;
      const path=selection.filePath.endsWith(suffix)?selection.filePath:selection.filePath+suffix;
      const result=await maintain(()=>backup.export(path,input?.ui));
      remember(await backup.status());
      return result;
    },
    'backup-inspect': async()=>{
      backup.cancel();
      const selection=await fileDialogs.showOpenDialog(window,{
        title:'选择 RoleSlate 求职工作台备份',properties:['openFile'],filters:filters()
      });
      if(selection.canceled)return {canceled:true};
      if(selection.filePaths.length!==1)throw Error('backup_preview_required');
      return backup.inspect(selection.filePaths[0]);
    },
    'backup-cancel': token=>{
      if(token!==undefined&&(typeof token!=='string'||!token))throw Error('backup_preview_required');
      return backup.cancel(token);
    },
    'backup-restore': async input=>{
      if(!input||Object.keys(input).some(name=>!['token','confirmed','ui'].includes(name))||
        typeof input.token!=='string'||input.confirmed!==true)throw Error('backup_preview_required');
      const result=await maintain(()=>backup.restore(input.token,input.ui));
      // Relaunch also clears task-runner caches and in-memory analysis.
      setTimeout(()=>{
        if(restartAfterRestore)restartAfterRestore();
        else {app.relaunch();app.quit();}
      },500);
      return result;
    }
  };
}
