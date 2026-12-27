// @ts-check
import {identifyMailJob,removedMailJobs} from './mail-job-matching.mjs';
import {eventLabel} from './mail-events.mjs';

/**
 * @typedef {import('./mail-job-matching.mjs').Snapshot} Snapshot
 * @typedef {import('../ui/src/workbench-contract.ts').StoredMail} StoredMail
 * @typedef {{id:string,job_workspace_id:string,created_at:string,status:string}} Application
 * @typedef {{id:string,title:string,company:string,createdAt:string,status:string,removedFromMyJobs?:boolean}} Choice
 * @typedef {{uidValidity?:string|null,historyUid?:number,legacyMailSince?:number|null}} MailWindow
 * @typedef {MailWindow & {id:string,cursor:number,lastSyncedAt?:string|null,hasMore?:boolean,lastSync?:{status:string,startedAt?:string}}} Account
 * @typedef {{accountId?:string|null,uidValidity?:string,uid?:number,syncedAt?:string}} Received
 * @typedef {{uidValidity:string,uid:number,historicalThrough?:number,serverReceivedAt?:number}} Incoming
 */

/** @param {Snapshot & {workspaces:NonNullable<Snapshot['workspaces']>,applications:Application[]}} state */
export function mailApplications(state,removed=removedMailJobs(state)){
 const workspaces=new Map(state.workspaces.map(w=>[w.id,w]));
 /** @type {Map<string|undefined,Choice>} */
 const byId=new Map();
 /** @type {Choice[]} */
 const choices=[];
 for(const app of state.applications){
  const w=workspaces.get(app.job_workspace_id);
  /** @type {Choice} */
  const row={id:app.id,title:w?.title??'原岗位已移除',company:w?.company??'',createdAt:app.created_at,status:app.status};
  if(removed.workspaceIds.has(app.job_workspace_id))row.removedFromMyJobs=true;
  byId.set(app.id,row);
  if(w&&!removed.workspaceIds.has(w.id))choices.push(row);
 }
 return {byId,choices};
}

// Each alert belongs to the same message identity as its source. Never re-emit
// old rows on a classifier change. Receipts and mailbox actions are independent.
/** @param {Array<StoredMail & {mailbox?:string,alertEligible?:boolean,syncedAt:string}>} messages */
export function recentMailEvents(messages){
 const rows=[];
 for(let i=messages.length-1;i>=0;i--){
  const m=messages[i];
  if(m.mailbox!=='INBOX'||m.alertEligible!==true||m.ignored||!m.event)continue;
  const category=eventLabel(m.event);
  if(!category)continue;
  const company=identifyMailJob(m).company;
  rows.push({id:m.id,time:m.syncedAt,category,company,review:m.event.kind==='review',
    handled:m.status==='handled',subject:m.subject.replace(/[\r\n\u202a-\u202e\u2066-\u2069]/g,' ').slice(0,120)});
 }
 return rows;
}
// Older profiles had only the last fetched UID, not the upper bound of
// a capped import. Retain the old search time across retries until the
// initial backlog is drained. Do not trust a sender-supplied Date header.
/** @param {Account} account @param {Received[]} messages */
export function resumeLegacyMail(account,messages){
 if(!account.uidValidity||account.historyUid!==undefined||account.legacyMailSince!==undefined)return;
 const unfinished=!account.lastSyncedAt||account.hasMore||['partial','interrupted','running','cancelled'].includes(account.lastSync?.status??'');
 if(!unfinished||!account.cursor){account.historyUid=0;return;}
 // An unsuccessful retry may have replaced the original lastSync.
 const cursorTime=messages.findLast(m=>m.accountId===account.id&&m.uidValidity===account.uidValidity&&m.uid===account.cursor)?.syncedAt;
 const since=Date.parse(cursorTime??account.lastSyncedAt??account.lastSync?.startedAt??'');
 account.legacyMailSince=Number.isFinite(since)?since:null;
}

/** @param {MailWindow} account @param {Incoming} item @param {string|null|undefined} initialValidity */
export function newMailForAlert(account,item,initialValidity){
 const changed=account.uidValidity!==item.uidValidity;
 if(changed)delete account.legacyMailSince;
 if(changed||account.historyUid===undefined)
  account.historyUid=Number.isSafeInteger(item.historicalThrough)?(item.historicalThrough??0):0;
 if(item.uid>account.historyUid){
  delete account.legacyMailSince;
  return initialValidity===item.uidValidity||Number.isSafeInteger(item.historicalThrough);
 }
 const {legacyMailSince}=account;
 const {serverReceivedAt}=item;
 return legacyMailSince!=null&&serverReceivedAt!==undefined&&Number.isFinite(legacyMailSince)&&
   Number.isFinite(serverReceivedAt)&&serverReceivedAt>legacyMailSince;
}
