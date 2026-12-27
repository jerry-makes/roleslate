// @ts-check
import {stat} from 'node:fs/promises';
import {join} from 'node:path';
import {atomicJson,readJson} from './settings.mjs';

/** @typedef {Awaited<ReturnType<typeof import('./tutorials.mjs').createTutorialPreferences>>} Tours */
/** @typedef {ReturnType<typeof import('../app/notification-store.mjs').createNotificationStore>} Notifications */
/** @typedef {ReturnType<typeof import('./window-appearance.mjs').createWindowAppearance>} Appearance */
/** @typedef {Parameters<import('../ui/preload-contract').PreloadAPI['notificationDisposition']>[0]} Receipt */
/** @typedef {()=>Promise<{ok:boolean}>} PracticeAction */

/**
 * Only the initial route uses the snapshot. Explicit acknowledgement still
 * propagates write errors, unlike the best-effort first-run migration.
 * @param {string} directory
 * @param {Tours} tours
 * @param {boolean} enabled
 */
export async function prepareRoadmap(directory,tours,enabled){
  if(!enabled)return {seen:false};
  const file=join(directory,'roadmap-seen-v1.json');
  const recorded=await readJson(file,null).catch(()=>null);
  const existing=tours.initial.length>0||await stat(join(directory,'runtime.json')).then(()=>true,()=>false);
  const seen=typeof recorded==='boolean'?recorded:existing;
  if(typeof recorded!=='boolean')await atomicJson(file,seen).catch(()=>{});
  return {seen,markSeen:()=>atomicJson(file,true).then(()=>({ok:true}))};
}

/**
 * Bind the current profile at invocation. Practice lifecycle, sender checks
 * and operation guards stay with the BrowserWindow owner.
 * @param {{
 *   runtime:{profileKey:string}, store:Pick<Notifications,'editNotificationDisposition'>,
 *   downloads:ReturnType<typeof import('./document-actions.mjs').documentActions>,
 *   tours:Tours, roadmap:Awaited<ReturnType<typeof prepareRoadmap>>,
 *   practice:{enter:PracticeAction,leave:PracticeAction}|null,
 *   frameAppearance:Pick<Appearance,'save'>
 * }} host
 */
export function workspaceActions({runtime,store,downloads,tours,roadmap,practice,frameAppearance}){
  return {
    /** @param {Receipt} input */
    'notification-disposition':input=>store.editNotificationDisposition(runtime.profileKey,input),
    ...downloads,
    /** @param {unknown} input */
    'tour-seen':input=>tours.mark(input),
    ...(roadmap.markSeen?{'roadmap-seen':roadmap.markSeen}:{}),
    ...(practice?{'roadmap-practice-enter':practice.enter,'roadmap-practice-leave':practice.leave}:{}),
    'presentation-save':frameAppearance.save,
  };
}
