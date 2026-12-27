// @ts-check
import {taskConditions} from './automation-conditions.mjs';

/**
 * @typedef {import('../ui/assistant-contract.ts').AssistantSnapshot} Stored
 * @typedef {{provider:string,email:string,host:string,port:number}} Identity
 * @typedef {Stored['accounts'][number] & Identity & {lastStatus:string,lastSync?:{startedAt?:string}}} Account
 * @typedef {Stored['automations'][number] & {accountId?:string}} Task
 * @typedef {{
 *   store:{
 *     readMailOnOpen?:(key:string,accounts:Account[])=>Promise<string[]>,
 *     readAssistantData(key:string):Promise<{accounts:Account[]}>
 *   },
 *   vault?:{available():boolean,has?:(key:string,id:string)=>Promise<boolean>},
 *   stopped():boolean,
 *   syncMail:(key:string,id:string,signal:undefined,source:string,manual:false)=>Promise<unknown>
 * }} Startup
 */

/** @param {Identity} a @param {Identity} b */
export function sameIdentity(a,b) {
  return a.provider===b.provider && a.email.toLowerCase()===b.email.toLowerCase() &&
    a.host===b.host && a.port===b.port;
}

/** @param {Startup['store']} store @returns {store is Required<Startup['store']>} */
function supportsStartup(store) {
  return !!store.readMailOnOpen;
}

// A launch automation owns its own limit and run history. An independently
// opted-in inbox must not start a second reader for that launch.
/** @param {Startup} host */
export function createMailStartup({store,vault,syncMail,stopped}) {
  /** @param {string} key @param {{accounts:Account[]}} data @param {Task[]} launchTasks */
  return async function startMail(key,data,launchTasks) {
    if (!supportsStartup(store) || !vault?.available()) return;
    const optedIn=new Set(await store.readMailOnOpen(key,data.accounts));
    if (!optedIn.size) return;

    const covered=new Set(launchTasks.filter(t=>t.type==='sync_mail' ||
      t.type==='check_mail' && taskConditions(t.type,t.conditions).syncFirst).map(t=>t.accountId));
    await Promise.allSettled(data.accounts.map(async account=>{
      if (!optedIn.has(account.id) || !account.active || covered.has(account.id) ||
        ['untested','connecting','stopping','connection_failed','reauthorize'].includes(account.lastStatus)) return;
      if (vault.has && !await vault.has(key,account.id)) return;

      // The account or its preference can change while the lookup is in flight.
      const current=(await store.readAssistantData(key)).accounts.find(row=>row.id===account.id);
      if (!current?.active || current.lastSync?.startedAt!==account.lastSync?.startedAt ||
          !sameIdentity(current,account) || !(await store.readMailOnOpen(key,[current])).includes(account.id) ||
          stopped()) return;
      await syncMail(key,account.id,undefined,'启动同步',false);
    }));
  };
}
