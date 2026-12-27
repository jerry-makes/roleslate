// @ts-check
import {trustedSender} from './security.mjs';
import {operationFailure} from './operation-failure.mjs';
import {pilotPreparationIpcAllowed} from './pilot-local-live-preparation.mjs';
import {pilotExecutionIpcAllowed} from './pilot-execution.mjs';
import {pilotLiveCredentialActionAllowed} from './pilot-live-execution.mjs';

/**
 * @import {BrowserWindow,IpcMain} from 'electron'
 * @typedef {ReturnType<typeof import('./desktop-activity.mjs').createDesktopActivity>} Activity
 * @typedef {{
 *   window:Pick<BrowserWindow,'webContents'>,
 *   origin:string,
 *   handlers:Record<string,(input:unknown)=>unknown>,
 *   ipcMain:Pick<IpcMain,'handle'>,
 *   activity:Pick<Activity,'enter'|'maintenance'>,
 *   pilotPreparationOnly:boolean,
 *   pilotExecutionOnly:boolean,
 *   pilotLiveExecutionOnly:boolean,
 *   readonly practice?:{origin:string}|null,
 *   fail(category:'local_operation'):void
 * }} ChannelHost
 */

/** @param {ChannelHost} host */
export function bindDesktopChannels(host){
  const {window,origin,handlers,ipcMain,activity,pilotPreparationOnly,pilotExecutionOnly,pilotLiveExecutionOnly}=host;
  for (const [name, handler] of Object.entries(handlers)) ipcMain.handle(`desktop:${name}`, async (event, /** @type {unknown} */ input) => {
    const backupAction = ['backup-export','backup-inspect','backup-restore','backup-cancel'].includes(name);
    const runtimeAction = name==='settings-log-save'||name.startsWith('document-')||['save','configure','delete','test','save-usage'].includes(name)||name.startsWith('consent-');
    let leave;
    try {
      const practice=host.practice;
      const training=practice&&trustedSender(event,practice.origin,window.webContents);
      if(training&&name!=='roadmap-practice-leave')return {ok:false};
      if ((!training&&!trustedSender(event, origin, window.webContents)) || activity.maintenance ||
          !['update-auto-download','update-defer','update-install-ready','system-save','document-prepare-download','document-export','document-reveal','tour-seen','presentation-save','settings-log-save','settings-log-reveal','support-copy','support-copy-note','support-export','support-export-bundle','notification-disposition','save', 'test', 'configure', 'delete','save-usage', 'backup-export', 'backup-restore','backup-cancel','consent-prepare','consent-confirm','consent-inspect','consent-revoke'].includes(name) && input !== undefined) return { ok: false, error: '请求不被允许。' };
      if(pilotPreparationOnly&&!pilotPreparationIpcAllowed(name))return {ok:false,error:'Pilot准备实例仅供查看，不允许写入、授权或执行。'};
      if(pilotExecutionOnly&&!pilotExecutionIpcAllowed(name)&&
        !(pilotLiveExecutionOnly&&pilotLiveCredentialActionAllowed(name,input)))
        return {ok:false,error:'请求不被允许。'};
      leave=activity.enter(backupAction,runtimeAction);
      return await handler(input);
    } catch (error) { host.fail('local_operation');
      return operationFailure(name, error, backupAction);
    } finally { leave?.(); }
  });
}
