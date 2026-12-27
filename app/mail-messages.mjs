// @ts-check
import {randomUUID} from 'node:crypto';
import {mailDeadline} from './mail-connection.mjs';
import {sameIdentity} from './mail-startup.mjs';
import {MAIL_BODY_CHARS} from './mail-content-status.mjs';
import {mailSuggestions} from './mail-suggestions.mjs';

/**
 * @typedef {import('../ui/mail-contract.ts').MailMessage} Message
 * @typedef {import('../ui/mail-contract.ts').SingleMessage} Content
 * @typedef {import('../ui/mail-contract.ts').MailData} Data
 * @typedef {import('../ui/mail-contract.ts').MailAccount} Account
 */

// Refresh the body only. Treatment, links, manual corrections and the
// mailbox cursor may have changed independently while the reader ran.
/**
 * @param {Data} data @param {Message & {mailbox:'INBOX'}} prior
 * @param {Account} config @param {Content} content @param {()=>number} now
 */
function mergeBody(data,prior,config,content,now) {
  const row=data.messages.find(m=>m.id===prior.id);
  const account=data.accounts.find(a=>a.id===prior.accountId);
  if(!row||!account||!sameIdentity(config,account)||row.identity!==prior.identity||
    row.uid!==prior.uid||row.uidValidity!==prior.uidValidity||row.body!==prior.body)
    throw Error('assistant_revision_conflict');
  if(!content.body?.trim()&&prior.body?.trim())throw Error('mail_body_unavailable');
  Object.assign(row,{
    body:String(content.body??'').slice(0,MAIL_BODY_CHARS),truncated:!!content.truncated,
    ...(content.bodyTextVersion?{bodyTextVersion:content.bodyTextVersion}:{}),
    ...(content.bodyState?{bodyState:content.bodyState}:{}),
    ...(content.bodyFormat?{bodyFormat:content.bodyFormat}:{}),
    bodyReadAt:new Date(now()).toISOString()
  });
  Object.assign(row,mailSuggestions(row.subject,row.body,row));
}

/** @param {import('../ui/mail-contract.ts').MessageContext} context */
export function createMessageWrites(context) {
  const {store,edit,now,hash,mailboxBusy,mailFlights,mailTimeouts,stopped,resolveAccount,readMailbox,stageOf}=context;

  /** @param {string} key @param {{confirmed?:boolean,id:string}} input */
  async function refreshMailBody(key,input) {
    if(input?.confirmed!==true||typeof input.id!=='string')throw Error('assistant_invalid_input');
    const d=await store.readAssistantData(key),prior=d.messages.find(m=>m.id===input.id);
    if(!prior||prior.mailbox!=='INBOX'||!Number.isSafeInteger(prior.uid)||prior.uid<1||
      typeof prior.uidValidity!=='string')throw Error('mail_body_unavailable');
    const flightKey=key+':'+prior.accountId;
    if(stopped()||mailboxBusy(key,prior.accountId))throw Error('mail_sync_busy');
    const controller=new AbortController();
    const flight={key,accountId:prior.accountId,kind:'body',stage:'input',startedAt:new Date(now()).toISOString(),
      lastProgressAt:new Date(now()).toISOString(),source:'重新读取单封正文',controller};
    mailFlights.set(flightKey,flight);
    const deadline=mailDeadline({signal:controller.signal,timeouts:{...mailTimeouts,syncMs:35000}});
    const {signal}=deadline;
    try {
      const {config,secret}=await deadline.wait(()=>resolveAccount(key,{id:prior.accountId}));
      if(!config.active)throw Error('mail_account_required');
      /** @type {Content|undefined} */ let found;
      for await(const item of readMailbox(config,secret,{
        message:{uid:prior.uid,uidValidity:prior.uidValidity,messageId:prior.messageId??null},
        signal,timeouts:mailTimeouts,onStage:s=>stageOf(flight,deadline,s)
      },deadline)) {
        if(item.checkpoint)continue;
        if(found||item.uid!==prior.uid||item.uidValidity!==prior.uidValidity||
          prior.messageId&&item.messageId!==prior.messageId)throw Error('mail_body_source_changed');
        found=item;
      }
      signal.throwIfAborted();
      if(!found)throw Error('mail_body_unavailable');
      const content=found;
      await edit(key,current=>mergeBody(current,prior,config,content,now),()=>signal.throwIfAborted());
      return {id:prior.id,message:content.body?.trim()?'正文已重新读取。':'已核对原邮件，请查看正文状态。'};
    } finally {
      deadline.dispose();
      mailFlights.delete(flightKey);
    }
  }

  /** @param {string} key @param {import('../ui/mail-contract.ts').PastedMail} input */
  async function pasteMail(key,input) {
    if(input?.confirmed!==true||typeof input.subject!=='string'||!input.subject.trim()||input.subject.length>500||
      typeof input.body!=='string'||!input.body.trim()||input.body.length>MAIL_BODY_CHARS||
      input.sender!==undefined&&(typeof input.sender!=='string'||input.sender.length>500)||
      input.receivedAt&&(!Number.isFinite(Date.parse(input.receivedAt))||!input.receivedAt.includes('T')))
      throw Error('assistant_invalid_input');
    const subject=input.subject.trim(),body=input.body.trim(),sender=(input.sender??'').trim();
    const identity='paste:'+hash(JSON.stringify([sender,subject,body,input.receivedAt??null]));
    /** @type {string|undefined} */ let id;
    let duplicate=false;
    await edit(key,d=>{
      const prior=d.messages.find(m=>m.accountId==='local-paste'&&m.identity===identity);
      if(prior) {
        id=prior.id;
        duplicate=true;
        return;
      }
      id=randomUUID();
      d.messages.push({
        id,accountId:'local-paste',identity,mailbox:'LOCAL',subject,sender,body,
        receivedAt:input.receivedAt??null,syncedAt:new Date(now()).toISOString(),origin:'paste',
        status:'pending',applicationId:null,todoId:null,...mailSuggestions(subject,body)
      });
    });
    return {id,duplicate};
  }
  return {pasteMail,refreshMailBody};
}
