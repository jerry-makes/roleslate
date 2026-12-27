// @ts-check
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {ISOLATED_PARENT,assertIsolatedRoot} from '../scripts/web-dev-isolation.mjs';

// Fresh on every launch: never reopen a previous grant, ledger or credential.
export async function preparePilotLocalLive() {
  const root=join(ISOLATED_PARENT,'pilot-local-live-'+randomUUID());
  assertIsolatedRoot(root);
  await mkdir(ISOLATED_PARENT,{recursive:true});
  await mkdir(root); // Exclusive; EEXIST stops rather than reusing history.
  assertIsolatedRoot(root);
  return Object.freeze({userDataPath:root,pilotPreparationOnly:true,
    aiEnvironment:Object.freeze({AI_MODE:'local',AI_PROVIDER:'deepseek',AI_MODEL:'deepseek-flash'}),
    fetchImpl:async()=>{throw Error('pilot_preparation_network_denied');}});
}

/** @param {{method:string, url?:string}} request */
export function pilotPreparationRequestAllowed(request) {
  return ['GET','HEAD'].includes(request.method)||request.method==='POST'&&request.url==='/api/beta-access';
}
/** @param {string} name */
export const pilotPreparationIpcAllowed=name=>['status','diagnostics','backup-status'].includes(name);
