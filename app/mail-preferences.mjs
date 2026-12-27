// @ts-check
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';

/** @typedef {Pick<import('../ui/mail-contract').MailAccount,'id'|'active'|'createdAt'|'provider'|'email'|'host'|'port'>} BindingAccount */
/** @typedef {{accountId?:unknown,enabled?:unknown,confirmed?:unknown}} Toggle */

/**
 * Opt-in is local to a particular account identity, outside exported profiles.
 * A disconnect already holds the host queue. Never enqueue a nested write there.
 * @param {ReturnType<typeof import('./profile-writes.mjs').createProfileWrites> & {
 *   pathFor:(key:string)=>string,
 *   readCoreEnvelope:(key:string,fields:['assistantData'])=>Promise<{assistantData?:{accounts:BindingAccount[]}}>
 * }} host
 */
export function createMailPreferences({pathFor,serializeWrite,writeJsonFile,readCoreEnvelope}){
  /** @param {string} key */
  const mailOnOpenPath=key=>pathFor(key)+'.mail-on-open';
  // Keep opt-ins local. A profile-wide v1 flag never authorizes any individual inbox.
  /** @param {BindingAccount} a */
  const mailBinding=a=>createHash('sha256').update(JSON.stringify([
    a.id,a.createdAt,a.provider,a.email.toLowerCase(),a.host,a.port
  ])).digest('hex');
  /** @param {string} key @returns {Promise<Set<string>>} */
  async function readMailBindings(key){
    try{
      const value=JSON.parse(await readFile(mailOnOpenPath(key),'utf8'));
      return new Set(value?.version===2&&Array.isArray(value.bindings)?value.bindings:[]);
    }catch(error){if(/** @type {NodeJS.ErrnoException} */(error).code==='ENOENT'||error instanceof SyntaxError)return new Set();throw error;}
  }
  /** @param {string} key @param {Set<string>} bindings */
  const writeMailBindings=(key,bindings)=>writeJsonFile(mailOnOpenPath(key),{version:2,bindings:[...bindings]});
  /** @param {string} key @param {readonly BindingAccount[]} accounts */
  async function readMailOnOpen(key,accounts){
    const bindings=await readMailBindings(key);
    return accounts.filter(a=>bindings.has(mailBinding(a))).map(a=>a.id);
  }
  /** @param {BindingAccount[]} before @param {BindingAccount[]} after */
  function retiredBindings(before,after){
    const current=new Set(after.map(mailBinding));
    return before.map(mailBinding).filter(token=>!current.has(token));
  }
  const api={
    readMailOnOpen,
    /** @param {string} key @param {Toggle} input */
    setMailOnOpen(key,input){return serializeWrite(async()=>{
      if(input?.confirmed!==true||typeof input.enabled!=='boolean'||typeof input.accountId!=='string'||!input.accountId)throw Error('assistant_invalid_input');
      const accounts=(await readCoreEnvelope(key,['assistantData'])).assistantData?.accounts??[];
      const account=accounts.find(a=>a.id===input.accountId&&a.active);
      if(!account)throw Error('mail_account_required');
      const bindings=await readMailBindings(key),binding=mailBinding(account);
      if(input.enabled)bindings.add(binding);else bindings.delete(binding);
      await writeMailBindings(key,bindings);
      return {accountId:account.id,enabled:input.enabled};
    });},
  };
  return {api,retiredBindings,readMailBindings,writeMailBindings};
}
