// @ts-check
import {accountConfig} from './assistant-schema.mjs';
import {sameIdentity} from './mail-startup.mjs';
import {mailFailure,mailDeadline,MAIL_STAGES} from './mail-connection.mjs';
import {createMessageWrites} from './mail-messages.mjs';
import {createMailSync} from './mail-sync.mjs';

/**
 * @typedef {import('../ui/mail-contract.ts').MailHost} MailHost
 * @typedef {import('../ui/mail-contract.ts').ConnectionInput} Input
 * @typedef {import('../ui/mail-contract.ts').ConnectionSettings} Settings
 * @typedef {import('../ui/mail-contract.ts').MailAccount} Account
 * @typedef {import('../ui/mail-contract.ts').Deadline} Deadline
 * @typedef {import('./workbench-queries.mjs').Flight} Flight
 * @typedef {import('../ui/assistant-contract.ts').AccountInput} Fields
 */

/** @param {Input} input */
function checkFields(input) {
  if(!input||Object.keys(input).some(k=>!['id','provider','email','host','port','authorizationCode'].includes(k)))
    throw Error('assistant_invalid_input');
}

/** @param {MailHost} host */
export function createMailAccounts(host) {
  const {store,edit,now,vault,stopped,mailboxBusy,connections,mailTimeouts,imapReader}=host;

  /** @param {Flight} flight @param {Deadline} deadline @param {string} stage */
  function stageOf(flight,deadline,stage) {
    if(!MAIL_STAGES[/** @type {keyof typeof MAIL_STAGES} */(stage)]||deadline.signal.aborted)return;
    if(flight.stage!==stage)flight.lastProgressAt=new Date(now()).toISOString();
    flight.stage=stage;
    deadline.stage(stage);
  }

  /**
   * @template {import('../ui/mail-contract.ts').MailReaderOptions} T
   * @param {Settings} config @param {string} secret @param {T} options @param {Deadline} deadline
   */
  async function* readMailbox(config,secret,options,deadline) {
    const iterator=imapReader(config,secret,options)[Symbol.asyncIterator]();
    try {
      while(true) {
        const next=await deadline.wait(()=>iterator.next());
        if(next.done)return;
        yield next.value;
      }
    } finally {
      // An unresponsive reader must not hold the account lock past cancellation.
      try {
        const finishing=iterator.return?.();
        finishing?.catch(()=>{});
      } catch {}
    }
  }

  /**
   * @overload
   * @param {string} key @param {{id:string,email?:never}} input
   * @returns {Promise<{config:Account,secret:string}>}
   */
  /**
   * @overload
   * @param {string} key @param {Input} input
   * @returns {Promise<{config:Settings,secret:string,existing?:Account|null,same?:boolean|null}>}
   */
  /** @param {string} key @param {Input} input */
  async function resolveAccount(key,input) {
    if(!vault?.available())throw Error('mail_encryption_unavailable');
    checkFields(input);
    const existing=input.id?(await store.readAssistantData(key)).accounts.find(a=>a.id===input.id):null;
    if(input.id&&!existing)throw Error('mail_account_required');
    const {authorizationCode,...fields}=input;
    const config=input.email?accountConfig(/** @type {Fields} */(fields)):existing;
    if(!config)throw Error('mail_account_required');
    if(authorizationCode!==undefined&&(typeof authorizationCode!=='string'||authorizationCode.length>4096||
      /[\r\n]/.test(authorizationCode)))throw Error('assistant_invalid_input');
    if((await store.readAssistantData(key)).accounts.some(a=>a.id!==config.id&&a.email.toLowerCase()===config.email.toLowerCase()))
      throw Error('assistant_invalid_input');
    const same=existing&&sameIdentity(existing,config);
    if(!authorizationCode&&!same)throw Error('mail_reauthorize');
    const secret=authorizationCode||await vault.read(key,config.id);
    if(!secret)throw Error('mail_reauthorize');
    return {existing,config,secret,same};
  }

  /** @param {string} key @param {Input} input @param {()=>void} [guard] */
  async function saveAccount(key,input,guard=()=>{}) {
    guard();
    if(!vault?.available())throw Error('mail_encryption_unavailable');
    checkFields(input);
    const {authorizationCode,...config}=input;
    const a=accountConfig(/** @type {Fields} */(config));
    const existing=(await store.readAssistantData(key)).accounts.find(row=>row.id===a.id);
    if((await store.readAssistantData(key)).accounts.some(row=>row.email.toLowerCase()===a.email.toLowerCase()&&row.id!==a.id))
      throw Error('assistant_invalid_input');
    const changed=existing&&!sameIdentity(a,existing);
    if(changed&&!authorizationCode)throw Error('mail_reauthorize');
    if(!existing||authorizationCode)await vault.save(key,a.id,authorizationCode);
    guard();
    await edit(key,d=>{
      const current=d.accounts.find(row=>row.id===a.id);
      const row={
        ...current,...a,active:true,cursor:changed?0:existing?.cursor??0,
        uidValidity:changed?null:existing?.uidValidity??null,
        ...(changed?{lastSyncedAt:null,lastResult:null,hasMore:false,historyUid:0,legacyMailSince:undefined}:{}),
        lastStatus:'untested',lastError:null,lastFailure:null,createdAt:existing?.createdAt??new Date(now()).toISOString()
      };
      d.accounts=existing?d.accounts.map(x=>x.id===a.id?row:x):[...d.accounts,row];
    },guard);
    return {saved:true,accountId:a.id};
  }

  /** @param {string} key @param {Input} input @param {{save?:boolean}} [options] */
  async function testAccount(key,input,{save=false}={}) {
    if(stopped())throw Error('mail_sync_busy');
    const flightKey=key+':'+(input?.id??'new');
    if(mailboxBusy(key,input?.id??'new'))throw Error('mail_sync_busy');
    const controller=new AbortController();
    const flight={key,accountId:input?.id??null,kind:'connection',stage:'input',
      startedAt:new Date(now()).toISOString(),lastProgressAt:new Date(now()).toISOString(),controller};
    connections.set(flightKey,flight);
    const deadline=mailDeadline({signal:controller.signal,testOnly:true,timeouts:mailTimeouts});
    const {signal}=deadline;
    const guard=()=>signal.throwIfAborted();
    let resolved;
    try {
      resolved=await deadline.wait(()=>resolveAccount(key,input));
      const {existing,config,secret,same}=resolved;
      if(same)await edit(key,d=>{
        const a=/** @type {Account} */(d.accounts.find(a=>a.id===/** @type {Account} */(existing).id));
        a.lastStatus='connecting';
        a.lastError=null;
        a.lastFailure=null;
      });
      let connected=false;
      for await(const item of readMailbox(config,secret,{
        testOnly:true,signal,now:now(),timeouts:mailTimeouts,onStage:s=>stageOf(flight,deadline,s)
      },deadline)) {
        guard();
        if(item.connected)connected=true;
      }
      if(!connected)throw Error('mail_connection_failed');
      guard();
      if(save) {
        stageOf(flight,deadline,'saving');
        await saveAccount(key,{...config,authorizationCode:secret},guard);
      }
      guard();
      if(save||same)await edit(key,d=>{
        const a=d.accounts.find(a=>a.id===config.id);
        if(a) {
          a.lastStatus='connected';
          a.lastError=null;
          a.lastFailure=null;
          a.lastConnectedAt=new Date(now()).toISOString();
        }
      },guard);
      return save?{connected:true,saved:true,accountId:config.id}:{connected:true};
    } catch(cause) {
      const error=/** @type {Error & {failure?:ReturnType<typeof mailFailure>}} */(cause);
      const failure=error.failure??mailFailure(signal.aborted?signal.reason:error,flight.stage);
      const checked=resolved;
      if(checked?.same)await edit(key,d=>{
        const a=d.accounts.find(a=>a.id===checked.config.id);
        if(a) {
          a.lastStatus=controller.signal.aborted?'cancelled':
            ['authentication','access_disabled','reauthorize'].includes(failure.kind)?'reauthorize':'connection_failed';
          a.lastFailure=controller.signal.aborted?null:failure;
          a.lastError=failure.message;
        }
      }).catch(()=>{});
      if(['assistant_invalid_input','mail_encryption_unavailable','mail_account_required'].includes(error.message))throw error;
      throw Object.assign(Error('mail_'+failure.kind),{failure});
    } finally {
      deadline.dispose();
      connections.delete(flightKey);
    }
  }

  /** @param {string} key @param {string} id @param {{removeCache?:boolean}} [options] */
  async function removeAccount(key,id,{removeCache=false}={}) {
    if(mailboxBusy(key,id))throw Error('mail_sync_busy');
    await edit(key,d=>{
      if(!d.accounts.some(a=>a.id===id))throw Error('assistant_invalid_input');
      d.accounts=d.accounts.filter(a=>a.id!==id);
      if(removeCache)d.messages=d.messages.filter(m=>m.accountId!==id);
      d.automations.forEach(a=>{
        if(a.accountId===id) {
          a.enabled=false;
          a.lastStatus='account_removed';
        }
      });
    });
    await vault?.remove(key,id);
    return {removed:true};
  }

  /** @param {string} key @param {string} id @param {number|null} limit */
  async function setManualSyncLimit(key,id,limit) {
    if(limit!==null&&(!Number.isSafeInteger(limit)||limit<1))throw Error('assistant_invalid_input');
    await edit(key,d=>{
      const account=d.accounts.find(row=>row.id===id);
      if(!account)throw Error('mail_account_required');
      if(limit===null)delete account.manualSyncLimit;
      else account.manualSyncLimit=limit;
    });
    return {limit};
  }

  const shared={...host,stageOf,readMailbox,resolveAccount};
  return {
    ...createMessageWrites(shared),...createMailSync(shared),
    saveAccount,testAccount,removeAccount,setManualSyncLimit
  };
}
