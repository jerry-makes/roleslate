// @ts-check
import {matches, mailQuery, matchesMailQuery, emptyMailCounts, MAIL_PAGE_SIZE, MAIL_QUERY_LIMIT} from './mail-list-policy.mjs';
import {recognizeMail,eventLabel} from './mail-events.mjs';
import {mailSuggestions,mailTimeElapsed} from './mail-suggestions.mjs';
import {mailReading} from './mail-body.mjs';

/**
 * @typedef {import('../ui/src/workbench-contract.ts').Message} Message
 * @typedef {import('../ui/src/workbench-contract.ts').StoredMail} StoredMail
 * @typedef {{id:string,email:string}} Account
 * @typedef {ReturnType<typeof emptyMailCounts>} Counts
 */

/** @param {Pick<Message,'origin'|'accountId'>} m */
function sourceOf(m){
  if(m.origin==='paste'||m.accountId==='local-paste')return 'paste';
  return m.accountId?'account:'+m.accountId:'unknown';
}

/**
 * Preserve the existing masked account names and disambiguate collisions
 * by the shortest distinct account ID prefix, starting at four characters.
 * @param {Account[]} accounts
 * @param {StoredMail[]} messages
 */
function sourceNames(accounts,messages){
  const masks=accounts.map(a=>{
    const at=a.email.lastIndexOf('@'),local=a.email.slice(0,at);
    return local.slice(0,local.length>3?2:1)+'***'+(local.length>2?local.slice(-1):'')+a.email.slice(at);
  });
  const labels=new Map(accounts.map((a,i)=>{
    const mask=masks[i];
    const peers=accounts.filter((other,j)=>j!==i&&masks[j]===mask);
    if(!peers.length)return ['account:'+a.id,mask];
    let length=4;
    while(length<a.id.length&&peers.some(other=>other.id.slice(0,length)===a.id.slice(0,length)))length++;
    return ['account:'+a.id,mask+' · '+a.id.slice(0,length)];
  }));
  for(const message of messages){
    const key=sourceOf(message);
    if(labels.has(key))continue;
    const label=key==='paste'?'手动粘贴':key==='unknown'?'来源未记录':'已断开邮箱 · '+message.accountId;
    labels.set(key,label);
  }
  return labels;
}

/**
 * List entries never include the full message body.
 * @param {StoredMail} mail
 * @param {number} at
 */
function summarize(mail,at){
  const {body,...row}=mail;
  /** @type {Message} */
  const m=row;
  const decision=recognizeMail(mail);
  m.relevant=decision.relevant;
  m.event=decision.event;
  m.eventLabel=eventLabel(m.event);
  m.type=decision.type;
  if(m.event&&['interview','written_test','assessment'].includes(m.event.kind)){
    const advice=mailSuggestions(m.subject,body,m,decision);
    m.timeElapsed=mailTimeElapsed(advice.timeEvidence,at);
  }
  m.needsReview=!!m.event&&m.status==='pending'&&!m.ignored&&!m.timeElapsed;
  m.bodyPreview=mailReading(body.slice(0,4096)).body.slice(0,180);
  return m;
}

/**
 * @param {StoredMail[]} stored
 * @param {Account[]} accounts
 * @param {ReadonlyMap<string|undefined,{company?:string;title?:string}>} choices
 * @param {URLSearchParams|null|undefined} options
 * @param {number} at
 */
export function mailboxPage(stored,accounts,choices,options,at){
  /** @type {Map<string|undefined,{all:number,pending:number}>} */
  const accountCounts=new Map();
  const tabs=emptyMailCounts();
  const filter=options?.get('filter')??'all';
  const query=mailQuery(options?.get('q')??'');
  const page=Number(options?.get('page')??1);
  if(!Number.isSafeInteger(page)||page<1||query.length>MAIL_QUERY_LIMIT||!Object.hasOwn(tabs,filter))throw Error('assistant_invalid_input');
  const messages=[],offset=(page-1)*MAIL_PAGE_SIZE;
  const sourceLabels=sourceNames(accounts,stored);
  const requestedSource=options?.get('source');
  const source=requestedSource&&sourceLabels.has(requestedSource)?requestedSource:'';
  let total=0;
  for(let i=stored.length-1;i>=0;i--){
    const m=summarize(stored[i],at);
    // Account totals span all messages. Tab counts respect search and
    // source, and the selected tab only narrows the final rows.
    const account=accountCounts.get(m.accountId)??{all:0,pending:0};
    account.all++;
    if(matches(m,'pending'))account.pending++;
    accountCounts.set(m.accountId,account);
    const sourceKey=sourceOf(m);
    if(source&&sourceKey!==source)continue;
    const linked=choices.get(m.applicationId);
    if(!matchesMailQuery(m,linked,query))continue;
    for(const tab of /** @type {(keyof Counts)[]} */(Object.keys(tabs))){
      if(matches(m,tab))tabs[tab]++;
    }
    if(!matches(m,/** @type {keyof Counts} */(filter)))continue;
    m.sourceLabel=sourceLabels.get(sourceKey);
    if(!options||total>=offset&&messages.length<MAIL_PAGE_SIZE)messages.push(m);
    total++;
  }
  if(!options)messages.reverse();
  return {accountCounts,messages,total,page,tabs,source,sourceLabels};
}
