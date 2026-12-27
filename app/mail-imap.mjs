// @ts-check
/** @import {MailAccount, ImapRead, ReadEvent} from '../ui/mail-contract.ts' */
import {ImapFlow} from 'imapflow';
import {parseMailBody,readMailBodyParts,MAIL_BODY_BYTES} from './mail-body.mjs';
import {lookup} from 'node:dns/promises';
import {connect as tlsConnect} from 'node:tls';
import {isPublicAddress} from './job-source.mjs';
import {connectionError,mailDeadline} from './mail-connection.mjs';
// INBOX only, TLS only, no flags/store/delete/SMTP capability is exposed.
/** @param {Pick<MailAccount,'host'|'email'|'historyUid'>} account
 * @param {string} secret
 * @param {ImapRead} [options]
 * @returns {AsyncGenerator<ReadEvent>}
 */
export async function* readImapMessages(account,secret,{cursor=0,uidValidity=null,limit=200,message=null,signal:outerSignal,testOnly=false,resolve=lookup,clientFactory=options=>new ImapFlow(options),onStage=()=>{},onProgress=()=>{},timeouts,now=Date.now()}={}){
  const deadline=mailDeadline({signal:outerSignal,testOnly,timeouts}),{signal}=deadline;
  /** @type {import('./mail-connection.mjs').Connection & {port:993,tls:true}} */
  const connection={server:account.host,port:993,tls:true};
  let stage='dns';
  /** @type {ImapFlow|undefined} */
  let client;
  /** @type {Awaited<ReturnType<ImapFlow['getMailboxLock']>>|undefined} */
  let lock;
  let connected=false;
  /** @param {string} value */
  const report=value=>{stage=value;deadline.stage(value);onStage(value);};
  const stop=()=>{try{client?.close();}catch{}};
  try{
  report('dns');signal?.throwIfAborted();
  // A DNS lookup must not outlive the same operation deadline as TLS/authentication.
  const addresses=await deadline.wait(()=>resolve(account.host,{all:true,verbatim:true}));
  signal?.throwIfAborted();
  if(!addresses.length||addresses.some(a=>!isPublicAddress(a.address)))throw Error('mail_host_blocked');
  connection.resolvedAddresses=addresses.map(a=>a.address);
  // Pin the validated DNS snapshot, not its first address. Native Happy Eyeballs
  // falls back between IPv6/IPv4 without a second lookup (or a second login).
  /** @type {import('node:net').LookupFunction} */
  const safeLookup=(hostname,options,callback)=>{
    const rows=addresses.filter(a=>!options.family||a.family===options.family);
    if(hostname!==account.host||!rows.length)return /** @type {(error:NodeJS.ErrnoException)=>void} */(callback)(Object.assign(Error('lookup failed'),{code:'ENOTFOUND'}));
    callback(null,.../** @type {[import('node:dns').LookupAddress[]|string,number?]} */(options.all?[rows]:[rows[0].address,rows[0].family]));
  };
  report('server');
  client=clientFactory({host:account.host,port:993,secure:true,servername:account.host,tls:{servername:account.host,rejectUnauthorized:true,lookup:safeLookup,autoSelectFamily:true,autoSelectFamilyAttemptTimeout:250},auth:{user:account.email,pass:secret},logger:false,disableAutoIdle:true,connectionTimeout:15000,greetingTimeout:15000,socketTimeout:20000,clientInfo:{name:'Career Workbench',version:'0.4'},
    transport:{connect(options,ready){const socket=tlsConnect({...options.tls,host:options.host,port:993,servername:account.host,rejectUnauthorized:true},()=>{
      report('greeting');ready();
      // Only inspect the bounded first protocol line; never retain/log mail or replies.
      let greeting='';
      /** @param {Buffer} chunk */
      const welcome=chunk=>{greeting+=chunk.toString('ascii');const end=greeting.indexOf('\r\n');if(end<0&&greeting.length<8192)return;socket.removeListener('data',welcome);if(/^\* (?:OK|PREAUTH)\b/i.test(greeting.slice(0,end<0?8192:end)))report('authentication');greeting='';};socket.on('data',welcome);
    });socket.once('connect',()=>{connection.remoteAddress=socket.remoteAddress;connection.family=socket.remoteFamily;report('tls');});return socket;}}});
  client.on('error',()=>{});signal?.addEventListener('abort',stop,{once:true});
    signal.throwIfAborted();await deadline.wait(()=>/** @type {ImapFlow} */(client).connect());connected=true;signal.throwIfAborted();report('readonly');
    lock=await deadline.wait(()=>/** @type {ImapFlow} */(client).getMailboxLock('INBOX',{readOnly:true,acquireTimeout:25000}));
    if(testOnly){yield {connected:true};return;}
    /** @template T @param {string} name @param {()=>Promise<T>} run */
    const operation=async(name,run)=>{report(name);const value=await deadline.operation(run,name);onProgress({stage:name});return value;};
    const validity=String(/** @type {Exclude<ImapFlow['mailbox'],false>} */(client.mailbox).uidValidity),after=uidValidity===validity?cursor:0;
    if(message&&(!Number.isSafeInteger(message.uid)||message.uid<1||message.uidValidity!==validity))throw Error('mail_body_source_changed');
    const ids=message?[message.uid]:await operation('list',()=>/** @type {ImapFlow} */(client).search(after?{uid:`${after+1}:*`}:{since:new Date(now-30*86400000)},{uid:true}));
    const eligible=message?/** @type {number[]} */(ids):(ids||[]).filter(uid=>uid>after).sort((a,b)=>a-b);
    // The first search can span multiple capped syncs. Freeze its UID boundary
    // so old pages stay historical even after interruption or UIDVALIDITY rotation.
    // Pre-feature accounts can be in the middle of an initial capped search.
    const historicalThrough=!message&&(uidValidity!==validity||account.historyUid===undefined)?(eligible.at(-1)??0):undefined;
    const count=Math.min(eligible.length,message?1:limit);
    onProgress({total:count});
    for(let offset=0;offset<count;offset+=200){
      const batch=eligible.slice(offset,Math.min(offset+200,count));
      for(const uid of batch){
        signal.throwIfAborted();const info=await operation('metadata',()=>/** @type {ImapFlow} */(client).fetchOne(String(uid),{uid:true,envelope:true,internalDate:true,size:true,bodyStructure:true},{uid:true}));if(!info||info.uid!==uid)throw Error(message?'mail_body_source_changed':'mail_sync_failed');
        if(message?.messageId&&message.messageId!==info.envelope?.messageId)throw Error('mail_body_source_changed');
        /** @type {(Awaited<ReturnType<typeof parseMailBody>>|{body:string,bodyState:'parse_failed',parsed?:undefined})} */
        let content;
        if(Number.isFinite(info.size)&&/** @type {number} */(info.size)<=MAIL_BODY_BYTES){const full=await operation('body',()=>/** @type {ImapFlow} */(client).fetchOne(String(uid),{source:{maxLength:MAIL_BODY_BYTES+1}},{uid:true}));if(!full||full.uid!==uid)throw Error('mail_body_unavailable');
          if(!full.source?.length&&!message)content={body:'',bodyState:'parse_failed'};
          else content=await operation('parsing',()=>parseMailBody(/** @type {Buffer} */(full.source)));}
        else content=await readMailBodyParts(client,uid,info.bodyStructure,operation,signal);
        const {parsed,...bodyInfo}=content;
        const env=info.envelope??{},received=info.internalDate??parsed?.date??env.date;
        yield {uid,uidValidity:validity,serverReceivedAt:/** @type {{getTime?:()=>number}|undefined} */(info.internalDate)?.getTime?.(),...(historicalThrough!==undefined?{historicalThrough}:{}),messageId:parsed?.messageId??env.messageId??null,subject:String(parsed?.subject??env.subject??'（无主题）').slice(0,500),sender:String(parsed?.from?.text??env.from?.map(a=>a.name?`${a.name} <${a.address}>`:a.address).join(', ')??'').slice(0,500),...bodyInfo,receivedAt:received&&Number.isFinite(new Date(received).getTime())?new Date(received).toISOString():null};
      }
    }
    if(!message)yield {checkpoint:true,uidValidity:validity,hasMore:eligible.length>count};
  }catch(error){if(!signal.aborted&&['mail_body_source_changed','mail_body_unavailable'].includes(/** @type {Error} */(error).message))throw error;throw connectionError(signal?.aborted?signal.reason:/** @type {Error} */(error),stage,connection);}
  finally{deadline.dispose();try{lock?.release();}finally{try{if(client&&connected&&!signal.aborted){let timer;try{await Promise.race([client.logout(),new Promise(resolve=>{timer=setTimeout(resolve,1000);})]);}catch{}finally{clearTimeout(timer);}}}finally{stop();signal.removeEventListener('abort',stop);}}}
}
