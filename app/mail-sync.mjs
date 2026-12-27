// @ts-check
import {randomUUID} from 'node:crypto';
import {mailDeadline,mailFailure} from './mail-connection.mjs';
import {resumeLegacyMail,newMailForAlert} from './mail-sync-state.mjs';
import {mailSuggestions} from './mail-suggestions.mjs';
import {MAIL_BODY_CHARS} from './mail-content-status.mjs';

/**
 * @typedef {import('../ui/mail-contract.ts').SyncContext} SyncContext
 * @typedef {import('../ui/mail-contract.ts').MailAccount} Account
 * @typedef {import('../ui/mail-contract.ts').MailData} MailData
 * @typedef {import('../ui/mail-contract.ts').SyncItem} SyncItem
 * @typedef {import('../ui/mail-contract.ts').MailCounts} Counts
 * @typedef {import('./workbench-queries.mjs').Flight} Flight
 */

/** @param {MailData} data @param {string} accountId */
const accountOf=(data,accountId)=>data.accounts.find(row=>row.id===accountId);

/** @param {Account} account @param {import('../ui/mail-contract.ts').MailCheckpoint} item */
function checkpoint(account,item) {
  account.hasMore=!!item.hasMore;
  if(account.uidValidity!==item.uidValidity) {
    account.cursor=0;
    account.historyUid=0;
    delete account.legacyMailSince;
  }
  if(!account.hasMore) {
    account.historyUid??=0;
    delete account.legacyMailSince;
  }
  account.uidValidity=item.uidValidity;
}

/** @param {Counts} current @param {Omit<Counts,'processed'>} change */
function countMessage(current,change) {
  return {
    processed:current.processed+1,
    added:current.added+change.added,
    duplicates:current.duplicates+change.duplicates,
    recruitment:current.recruitment+change.recruitment,
    pending:current.pending+change.pending
  };
}

/** @param {SyncContext} context */
export function createMailSync(context) {
  const {store,edit,now,hash,mailboxBusy,mailFlights,mailTimeouts,closed,stopped,resolveAccount,readMailbox,stageOf}=context;

  /**
   * @param {string} key @param {string} accountId @param {AbortSignal} [outerSignal]
   * @param {string} [source] @param {boolean} [manual] @param {number} [taskLimit]
   */
  async function syncMail(key,accountId,outerSignal,source='手动同步',manual=true,taskLimit) {
    if(stopped())throw Error('mail_sync_busy');
    const flightKey=key+':'+accountId;
    if(mailboxBusy(key,accountId,outerSignal))throw Error('mail_sync_busy');
    const controller=new AbortController();
    /** @type {Flight} */
    const flight={key,accountId,kind:'sync',stage:'input',startedAt:new Date(now()).toISOString(),
      lastProgressAt:new Date(now()).toISOString(),source,controller};
    mailFlights.set(flightKey,flight);
    const deadline=mailDeadline({
      signal:outerSignal?AbortSignal.any([controller.signal,outerSignal]):controller.signal,
      timeouts:mailTimeouts
    });
    const {signal}=deadline;
    const guard=()=>signal.throwIfAborted();
    let stage='input';
    const counts={added:0,duplicates:0,processed:0,recruitment:0,pending:0};
    // Status and checkpoints refer to the account reserved by this flight.
    /** @param {MailData} data */
    const active=data=>/** @type {Account} */(accountOf(data,accountId));
    try {
      const {config,secret}=await deadline.wait(()=>resolveAccount(key,{id:accountId}));
      if(!config.active)throw Error('mail_account_required');
      guard();
      await edit(key,data=>{
        const account=active(data);
        resumeLegacyMail(account,data.messages);
        account.lastStatus='syncing';
        account.lastError=null;
        account.lastFailure=null;
        account.lastSync={...counts,status:'running',startedAt:flight.startedAt};
      },guard);
      const limit=taskLimit??(manual?(config.manualSyncLimit??200):200);
      for await(const item of readMailbox(config,secret,{
        cursor:config.cursor,uidValidity:config.uidValidity,limit,signal,now:now(),timeouts:mailTimeouts,
        onStage:s=>{stage=s;stageOf(flight,deadline,s);},
        onProgress:p=>{
          if(signal.aborted)return;
          const total=/** @type {number} */(p.total);
          if(Number.isSafeInteger(total)&&total>=0&&total<=limit)flight.total=total;
          deadline.progress();
          flight.lastProgressAt=new Date(now()).toISOString();
        }
      },deadline)) {
        guard();
        if(item.checkpoint) {
          await edit(key,data=>checkpoint(active(data),item),guard);
          continue;
        }
        if(counts.processed>=limit) {
          await edit(key,data=>{active(data).hasMore=true;},guard);
          break;
        }
        if(!Number.isSafeInteger(item.uid)||item.uid<1||typeof item.uidValidity!=='string')
          throw Error('mail_sync_failed');
        stage='saving';
        stageOf(flight,deadline,stage);
        const outcome={added:0,duplicates:0,recruitment:0,pending:0};
        await edit(key,data=>{
          const account=accountOf(data,accountId);
          if(!account)throw Error('mail_account_required');
          const identity=hash(accountId+'\0'+(item.messageId?String(item.messageId):item.uidValidity+':'+item.uid));
          const incremental=newMailForAlert(account,item,config.uidValidity);
          if(data.messages.some(m=>m.accountId===accountId&&m.identity===identity))outcome.duplicates++;
          else {
            const subject=String(item.subject??'').slice(0,500);
            const body=String(item.body??'').slice(0,MAIL_BODY_CHARS);
            const suggestion=mailSuggestions(subject,body,item);
            data.messages.push({
              id:randomUUID(),accountId,identity,...(incremental&&suggestion.event?{alertEligible:true}:{}),
              mailbox:'INBOX',uid:item.uid,uidValidity:item.uidValidity,subject,sender:String(item.sender??'').slice(0,500),
              body,receivedAt:item.receivedAt??null,syncedAt:new Date(now()).toISOString(),truncated:!!item.truncated,
              ...(item.bodyTextVersion?{bodyTextVersion:item.bodyTextVersion}:{}),
              ...(item.messageId?{messageId:String(item.messageId).slice(0,1000)}:{}),
              ...(item.bodyState?{bodyState:item.bodyState}:{}),...(item.bodyFormat?{bodyFormat:item.bodyFormat}:{}),
              status:'pending',applicationId:null,todoId:null,...suggestion
            });
            outcome.added++;
            if(suggestion.relevant){outcome.recruitment++;outcome.pending++;}
          }
          account.cursor=account.uidValidity===item.uidValidity?Math.max(account.cursor,item.uid):item.uid;
          account.uidValidity=item.uidValidity;
          account.lastSync={...countMessage(counts,outcome),status:'running',startedAt:flight.startedAt};
        },guard);
        // Do not publish progress for a write that failed its commit guard.
        Object.assign(counts,countMessage(counts,outcome));
        const {processed,added,duplicates,recruitment}=counts;
        Object.assign(flight,{processed,added,duplicates,recruitment,lastProgressAt:new Date(now()).toISOString()});
        deadline.progress();
      }
      guard();
      await edit(key,data=>{
        const account=active(data);
        account.lastStatus='connected';
        account.lastError=null;
        account.lastFailure=null;
        account.lastSyncedAt=new Date(now()).toISOString();
        account.lastResult={...counts,status:'completed'};
        account.lastSync={...counts,status:'completed',startedAt:flight.startedAt,finishedAt:new Date(now()).toISOString()};
      },guard);
      return {...counts};
    } catch(cause) {
      const error=/** @type {Error & {failure?:ReturnType<typeof mailFailure>}} */(cause);
      const failure=error.failure??mailFailure(signal.aborted?signal.reason:error,stage);
      const status=controller.signal.aborted||outerSignal?.aborted?'cancelled':counts.processed?'partial':'failed';
      await edit(key,data=>{
        const account=accountOf(data,accountId);
        if(!account)return;
        account.lastStatus=status==='cancelled'?'cancelled':
          ['authentication','reauthorize','access_disabled'].includes(failure.kind)?'reauthorize':
          status==='partial'?'partial':'sync_failed';
        account.lastSync={...counts,status,startedAt:flight.startedAt,finishedAt:new Date(now()).toISOString()};
        account.lastFailure=status==='cancelled'?null:failure;
        account.lastError=status==='cancelled'?'同步已停止，已保存邮件保留，可继续同步。':failure.message;
      }).catch(()=>{});
      throw Object.assign(Error('mail_sync_failed'),{failure,result:{...counts},cancelled:status==='cancelled'});
    } finally {
      deadline.dispose();
      mailFlights.delete(flightKey);
    }
  }

  /** @param {string} key @param {string} accountId */
  async function startSync(key,accountId) {
    if(closed())throw Error('mail_sync_failed');
    if(stopped()||mailboxBusy(key,accountId))throw Error('mail_sync_busy');
    if(!(await store.readAssistantData(key)).accounts.some(a=>a.id===accountId&&a.active))
      throw Error('mail_account_required');
    if(stopped()||mailboxBusy(key,accountId))throw Error('mail_sync_busy');
    const promise=syncMail(key,accountId);
    promise.catch(()=>{});
    return {started:true};
  }
  return {syncMail,startSync};
}
