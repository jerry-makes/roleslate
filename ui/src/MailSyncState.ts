import type {AccountInput} from '../assistant-contract';

export const counters = [
  ['processed','已处理'],['added','新增邮件'],['duplicates','重复邮件'],['recruitment','招聘通知']
] as const;
type Counts = Partial<Record<typeof counters[number][0], number>>;
type Kind = 'body' | 'sync' | 'connection';
type Result = Counts & {
  status:'running'|'completed'|'cancelled'|'partial'|'failed';
  startedAt?:string;
  finishedAt?:string;
};
interface Flight extends Counts {
  accountId:string;
  kind:Kind;
  startedAt?:string;
  total?:number;
  stage:string;
  source?:string;
  stopping?:boolean;
}

export interface Account extends AccountInput {
  id:string;
  authorized:boolean;
  lastStatus:string;
  lastFailure?:{message?:string;nextAction?:string};
  lastError?:string;
  lastSync?:Result;
  lastSyncedAt?:string;
  hasMore?:boolean;
  mailCounts?:{all?:number;pending?:number};
}

export interface SyncView {
  accounts:Account[];
  syncs?:Flight[];
  connections?:(Omit<Flight,'accountId'> & {accountId:string|null})[];
}
export interface Operation {
  status:Result['status']|'starting'|'accepted'|'unknown'|'finished';
  attempt?:symbol;
  baseline?:string;
  previousStart?:string;
  notified?:boolean;
  startedAt?:string|null;
  finishedAt?:string|null;
  stopping?:boolean;
  error?:string|null;
  kind?:Kind;
  live?:Flight|null;
  result?:Result|null;
}
export interface SyncFailure {
  message:string;
  uncertain?:boolean;
  failure?:Account['lastFailure'];
}
export interface SyncActions {
  stages:Record<string,string>;
  identity(account:Account|undefined,id:string):string;
  stop(id:string):Promise<unknown>;
  retry(id:string):void;
  refresh():Promise<void>;
}

const signature=(a?:Account)=>JSON.stringify([a?.lastSync,a?.lastSyncedAt,a?.lastFailure]);
export const pending=(entry?:Operation)=>!!entry&&['starting','accepted','running','unknown'].includes(entry.status);
export const problem=(entry:Operation)=>entry.status==='failed'||entry.status==='partial';

export function beginSync(old:Operation|undefined, account:Account|undefined){
  // Retain the mounted card on retry. Only its latest request may settle it.
  const entry:Operation=old??{status:'starting'};
  const attempt=Symbol();
  Object.assign(entry,{
    attempt,status:'starting',baseline:signature(account),previousStart:account?.lastSync?.startedAt,
    kind:'sync',notified:false,result:null,live:null,startedAt:null,finishedAt:null,error:null,stopping:false
  } satisfies Operation);
  return {entry,attempt};
}

export function acceptSync(entry:Operation|undefined, attempt:symbol){
  if(entry?.attempt!==attempt||entry.status!=='starting')return false;
  entry.status='accepted';
  return true;
}

export function rejectSync(entry:Operation|undefined, error:SyncFailure, attempt:symbol){
  if(!entry||entry.attempt!==attempt||!pending(entry))return false;
  entry.status=error.uncertain?'unknown':'failed';
  entry.error=[error.message,error.failure?.nextAction].filter(Boolean).join(' ');
  return true;
}

function reconcileResult(entry:Operation, account?:Account){
  const result=account?.lastSync;
  if(account && result && (!entry.previousStart || result.startedAt!==entry.previousStart) &&
    result.status!=='running' && (entry.startedAt ? result.startedAt===entry.startedAt : signature(account)!==entry.baseline)){
    entry.status=result.status;
    entry.result=result;
    entry.error=account.lastFailure
      ? [account.lastFailure.message,account.lastFailure.nextAction].filter(Boolean).join(' ')
      : result.status==='failed'||result.status==='partial' ? account.lastError : null;
  }else if(!account){
    entry.status='failed';
    entry.error='邮箱连接已移除，无法继续核对。';
  }else if(entry.status==='running'){
    entry.status='unknown';
  }
}

// Binding tests without an account belong to the wizard, never to the sync list.
export function reconcileSyncs(rows:Map<string,Operation>, view:SyncView, forget:(id:string)=>void){
  const flights=[...(view.syncs??[]),...(view.connections??[]).filter((f):f is Flight=>!!f.accountId)];
  const seen=new Set<string>();
  let added=false;
  for(const live of flights){
    const id=live.accountId;
    let entry=rows.get(id);
    if(live.kind==='sync'&&live.startedAt&&(entry?.previousStart===live.startedAt||
      entry?.result?.startedAt===live.startedAt&&!pending(entry)))continue;
    seen.add(id);
    if(!entry){
      entry={status:'starting'};
      rows.set(id,entry);
      added=true;
    }
    if(entry.status!=='running'){
      entry.error=null;
      entry.result=null;
      entry.notified=false;
    }
    entry.status='running';
    entry.live=live;
    entry.kind=live.kind;
    entry.startedAt=live.startedAt;
  }
  for(const [id,entry] of rows){
    if(seen.has(id))continue;
    const account=view.accounts.find(a=>a.id===id);
    entry.live=null;
    if(!pending(entry)){
      if(!account)forget(id);
    }else if(entry.kind!=='sync'){
      entry.status='finished';
      forget(id);
    }else{
      reconcileResult(entry,account);
    }
  }
  return added;
}
