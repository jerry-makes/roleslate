// @ts-check
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {atomicJson,readJson} from './settings.mjs';
// Dedicated credential storage. It is outside profile data, backups and support exports.
/** @param {import("../ui/runtime-contract.ts").VaultOptions} options @returns {import("../ui/runtime-contract.ts").SessionVault} */
export function createJobSessionVault({directory,safeStorage}){
 const file=join(directory,'job-sessions.json');
  /** @type {Promise<unknown>} */
  let queue=Promise.resolve();
 const available=()=>safeStorage.isEncryptionAvailable()&&safeStorage.getSelectedStorageBackend?.()!=='basic_text';
 /** @param {string} key */
 const identity=key=>{if(!/^[A-Za-z0-9_-]{43}$/.test(key))throw Error('profile_key_required');return createHash('sha256').update('boss\0'+key).digest('hex');};
 /** @template T @param {() => Promise<T>} work */
 const locked=work=>{const next=queue.then(work);queue=next.catch(()=>{});return next;};
 return {available,
  read:key=>locked(async()=>{const id=identity(key);if(!available())throw Error('source_encryption_unavailable');const value=(/** @type {Record<string,string>} */ (await readJson(file,{})))[id];if(!value)return null;try{return JSON.parse(safeStorage.decryptString(Buffer.from(value,'base64')));}catch{throw Error('source_login_required');}}),
  save:(key,value)=>locked(async()=>{const id=identity(key);if(!available())throw Error('source_encryption_unavailable');const serialized=JSON.stringify(value);if(serialized.length>1024*1024)throw Error('source_session_save_failed');const data=/** @type {Record<string,string>} */ (await readJson(file,{}));data[id]=safeStorage.encryptString(serialized).toString('base64');await mkdir(directory,{recursive:true,mode:0o700});await atomicJson(file,data);}),
  remove:key=>locked(async()=>{const id=identity(key),data=/** @type {Record<string,string>} */ (await readJson(file,{}));delete data[id];await mkdir(directory,{recursive:true,mode:0o700});await atomicJson(file,data);})};
}
