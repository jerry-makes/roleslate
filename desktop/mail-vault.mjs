// @ts-check
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {atomicJson,readJson} from './settings.mjs';
// The same OS safeStorage and atomic persistence used for AI credentials.
/** @param {import("../ui/runtime-contract.ts").VaultOptions} options @returns {import("../ui/runtime-contract.ts").MessageVault} */
export function createMailVault({directory,safeStorage}){
  const path=join(directory,'mail-vault.json');
  /** @type {Promise<unknown>} */
  let serial=Promise.resolve();
  const available=()=>safeStorage.isEncryptionAvailable()&&safeStorage.getSelectedStorageBackend?.()!=='basic_text';
  /** @param {string} key @param {string} account */
  const id=(key,account)=>createHash('sha256').update(key+'\0'+account).digest('hex');
  /** @template T @param {() => Promise<T>} fn */
  const locked=fn=>{const next=serial.then(fn);serial=next.catch(()=>{});return next;};
  return {
    available,
    has:(key,account)=>locked(async()=>!!(/** @type {Record<string,string>} */ (await readJson(path,{})))[id(key,account)]),
    save:(key,account,value)=>locked(async()=>{if(!available())throw Error('mail_encryption_unavailable');if(typeof value!=='string'||!value||value.length>4096||/[\r\n]/.test(value))throw Error('mail_invalid_secret');const d=/** @type {Record<string,string>} */ (await readJson(path,{}));d[id(key,account)]=safeStorage.encryptString(value).toString('base64');await atomicJson(path,d);}),
    read:(key,account)=>locked(async()=>{if(!available())throw Error('mail_encryption_unavailable');const d=/** @type {Record<string,string>} */ (await readJson(path,{})),value=d[id(key,account)];if(!value)throw Error('mail_reauthorize');return safeStorage.decryptString(Buffer.from(value,'base64'));}),
    remove:(key,account)=>locked(async()=>{const d=/** @type {Record<string,string>} */ (await readJson(path,{}));delete d[id(key,account)];await atomicJson(path,d);})
  };
}
