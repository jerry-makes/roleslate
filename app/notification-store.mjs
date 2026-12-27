// @ts-check
import {readFile} from 'node:fs/promises';
import {notificationKinds} from './notification-events.mjs';
import {validNotificationId} from './public/notification-badge-state.mjs';

/** @typedef {typeof notificationKinds[number]} Kind */
/** @typedef {Partial<Record<Kind,boolean>>} Settings */
/** @typedef {{readIds:string[],clearedIds:string[]}} Disposition */
/** @typedef {Record<string,unknown>} Input */

/**
 * Receipts are profile-local, outside the transferable profile envelope.
 * Keep the host's profile-key validation, atomic writer and single write queue.
 * @param {ReturnType<typeof import('./profile-writes.mjs').createProfileWrites> & {
 *   pathFor:(key:string)=>string
 * }} host
 */
export function createNotificationStore({pathFor,serializeWrite,writeJsonFile}){
  /** @type {Set<Promise<{ok:boolean,disposition:Disposition}>>} */
  const pending=new Set();
  const suffix={settings:'.notifications',viewed:'.notifications-in-view',disposition:'.notification-disposition'};

  /** @param {string} key @param {keyof typeof suffix} kind */
  async function load(key,kind){
    try{
      return JSON.parse(await readFile(pathFor(key)+suffix[kind],'utf8'));
    }catch(error){
      if(/** @type {NodeJS.ErrnoException} */(error).code==='ENOENT')return undefined;
      // A malformed receipt ledger must not be overwritten with an empty one.
      if(kind!=='disposition' && error instanceof SyntaxError)return undefined;
      throw error;
    }
  }

  /** @param {string} key @returns {Promise<Settings>} */
  async function readNotificationSettings(key){
    const saved=await load(key,'settings');
    return Object.fromEntries(notificationKinds.filter(k=>saved?.[k]===false).map(k=>[k,false]));
  }

  /** @param {string} key @returns {Promise<string[]>} */
  async function readNotificationInView(key){
    const ids=await load(key,'viewed');
    return Array.isArray(ids)?ids.filter(validNotificationId):[];
  }

  /** @param {string} key @returns {Promise<Disposition>} */
  async function readNotificationDisposition(key){
    const state=await load(key,'disposition');
    if(state===undefined)return {readIds:[],clearedIds:[]};
    if(!state||![state.readIds,state.clearedIds].every(ids=>Array.isArray(ids)&&ids.every(validNotificationId)))
      throw Error('invalid_notification_disposition');
    return {readIds:state.readIds,clearedIds:state.clearedIds};
  }

  return {
    readNotificationSettings,
    readNotificationInView,
    readNotificationDisposition,
    /** @param {string} key @param {Input} input */
    editNotificationDisposition(key,input){
      const {action,ids}=input??{};
      if(!input||Object.keys(input).some(name=>!['action','ids'].includes(name))||(action!=='read'&&action!=='clear')
        ||!Array.isArray(ids)||!ids.length||ids.length>256||!ids.every(validNotificationId))throw Error('assistant_invalid_input');
      const write=serializeWrite(async()=>{
        const before=await readNotificationDisposition(key);
        const read=new Set(before.readIds),cleared=new Set(before.clearedIds);
        for(const id of ids){
          if(action==='clear'){cleared.add(id);read.delete(id);}
          else if(!cleared.has(id))read.add(id);
        }
        const disposition={readIds:[...read],clearedIds:[...cleared]};
        if(read.size!==before.readIds.length||cleared.size!==before.clearedIds.length){
          await writeJsonFile(pathFor(key)+suffix.disposition,disposition);
        }
        return {ok:true,disposition};
      });
      pending.add(write);
      const release=()=>pending.delete(write);
      void write.then(release,release);
      return write;
    },
    waitForNotificationWrites:()=>Promise.allSettled([...pending]),
    /** @param {string} key @param {Input} input */
    rememberNotificationInView(key,input){
      const {ids}=input??{};
      if(!Array.isArray(ids)||ids.length>128||!ids.every(validNotificationId))throw Error('assistant_invalid_input');
      return serializeWrite(async()=>{
        const before=await readNotificationInView(key),merged=new Set([...before,...ids]);
        if(merged.size!==before.length)await writeJsonFile(pathFor(key)+suffix.viewed,[...merged]);
        return {ok:true};
      });
    },
    /** @param {string} key @param {Input} input */
    setNotificationSetting(key,input){
      return serializeWrite(async()=>{
        const {kind,enabled}=input??{};
        if(!notificationKinds.includes(/** @type {Kind} */(kind))||typeof enabled!=='boolean')
          throw Error('assistant_invalid_input');
        const settings=await readNotificationSettings(key);
        const name=/** @type {Kind} */(kind);
        if(enabled)delete settings[name];else settings[name]=false;
        await writeJsonFile(pathFor(key)+suffix.settings,settings);
        return {settings};
      });
    },
  };
}
