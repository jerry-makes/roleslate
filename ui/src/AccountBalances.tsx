import type {ServiceRecord} from './configuration-contract';
import {FactsList} from './ServiceFacts';
import {useReducer} from 'react';
import {flushSync} from 'react-dom';
import type {Balance} from '../../app/provider-balance-values.mjs';
import {mountView} from './mount-rows';

type Status = 'loading'|'failed'|'unsupported'|'empty'|'success'|'unqueried'|'unavailable';
interface State {
  revision?:number;
  status:Status;
  balances?:Balance[];
  at?:string;
  reason?:string;
  error?:string;
  errorCode?:string;
}
interface Result {
  status:'available'|'unsupported';
  balances?:Balance[];
  updatedAt?:string;
  reason?:string;
}
type Target = {connectionId:string} | {id:string};
interface Account {
  id:string;
  mark:string;
  name:string;
  provider?:string;
  consoleOnly:boolean;
  billing?:string;
  target?:Target;
  read():State;
  details():void;
}
interface Session {
  revision():number;
  entries:Map<string,State>;
  request(input:Target & {action:'balance';revision:number}):Promise<Result>;
  message(error:unknown):string;
  refresh():Promise<void>;
  redraw():void;
  time(value:string):string;
  status(status:Status,code?:string,reason?:string):string;
  hint(state:State):string|undefined;
}

async function queryBalance(button:HTMLButtonElement,account:Account,session:Session,paint:()=>void){
  const {id,read,target}=account;
  if(!target||read().status==='loading')return;
  const {entries}=session;
  const row=button.closest('tr');
  const revision=session.revision();
  const restore=document.activeElement===button;
  const previous=read();
  const pending:State={revision,status:'loading',balances:previous.balances??[],at:previous.at};
  entries.set(id,pending);
  paint();

  // A connection edit can replace the table and start a newer request.
  function changed(){
    if(session.revision()===revision)return false;
    if(entries.get(id)===pending)entries.delete(id);
    session.redraw();
    return true;
  }
  try{
    const result=await session.request({action:'balance',revision,...target});
    if(changed())return;
    const unsupported=result.status==='unsupported';
    entries.set(id,{
      revision,status:unsupported?'unsupported':result.balances?.length?'success':'empty',
      reason:result.reason,balances:unsupported?[]:result.balances??[],
      at:unsupported?undefined:result.updatedAt??new Date().toISOString()
    });
  }catch(error){
    if(changed())return;
    const code=(error as Error).message;
    if(code==='ai_configuration_changed'){
      entries.delete(id);
      await session.refresh();
      return;
    }
    entries.set(id,{revision,status:'failed',balances:[],at:new Date().toISOString(),
      error:session.message(error),errorCode:code});
  }finally{
    if(row?.isConnected){
      paint();
      if(restore&&document.activeElement===document.body&&!document.querySelector('dialog[open]')){
        button.focus({preventScroll:true});
      }
    }
  }
}

function Amount({state}:{state:State}){
  if(!state.balances?.length)return <span className="ai-config-balance-unknown">{state.status==='unsupported'?'暂不可查询':'—'}</span>;
  return state.balances.map((balance,index)=><div key={index}>
    {balance.kind==='available'&&<small className="ai-config-amount-label">可用余额</small>}
    <strong>{balance.total}</strong><span>{' '+balance.currency}</span>
  </div>);
}

function BalanceRow({account,session}:{account:Account;session:Session}){
  const [,render]=useReducer(n=>n+1,0);
  const {id,name,provider,mark,consoleOnly,billing}=account;
  const state=account.read();
  const loading=state.status==='loading';
  const hint=consoleOnly||state.status==='unqueried'||(state.status==='unsupported'&&state.reason==='not_integrated')
    ?'':session.hint(state);
  const status=consoleOnly?'在官方账单查看':session.status(state.status,state.errorCode,state.reason);
  return <tr className="ai-config-balance-row" data-balance-id={id} aria-label={name}>
    <td><div className="ai-config-identity">
      <span className="ai-config-provider-mark" aria-hidden="true">{mark}</span>
      <div><h3>{name}</h3>{provider!==undefined&&<p>{provider}</p>}</div>
    </div></td>
    <td>
      <div className="ai-config-balance-amount">{consoleOnly?<span className="ai-config-balance-unknown">—</span>:<Amount state={state}/>}</div>
      <small className="ai-config-balance-time" hidden={!state.at}>{state.at?'查询于 '+session.time(state.at):''}</small>
    </td>
    <td>
      <span className="ai-config-balance-status" role="status" data-status={consoleOnly?undefined:state.status}>{status}</span>
      <small className="ai-config-balance-hint" hidden={!hint}>{hint}</small>
    </td>
    <td><div className="ai-config-actions ai-config-balance-actions">
      {!consoleOnly&&<button type="button" className="secondary small"
        onClick={e=>void queryBalance(e.currentTarget,account,session,()=>flushSync(render))}
        hidden={state.status==='unsupported'} disabled={!account.target||loading} aria-busy={loading}>
        {loading?'查询中…':state.status==='failed'?'重试':'查询'}
      </button>}
      <BillingLink url={billing} label="官方账单"/>
      {!consoleOnly&&<button type="button" className="secondary small ai-config-balance-details"
        disabled={loading} onClick={account.details}>详情</button>}
    </div></td>
  </tr>;
}

export function mountBalanceTable(host:HTMLElement,items:Account[],session:Session){
  return mountView(host,<table className="ai-config-balance-table" aria-label="账户余额">
    <thead><tr>{['服务账户','账户余额','查询状态','操作'].map(title=><th key={title} scope="col">{title}</th>)}</tr></thead>
    <tbody>{items.map((account,i)=><BalanceRow key={i} account={account} session={session}/>)}</tbody>
  </table>);
}

const errors: Record<string,string> = {
  ai_balance_auth_failed:'认证失败',
  ai_balance_forbidden:'访问被拒绝',
  ai_balance_payment_required:'账户计费受限',
  ai_rate_limited:'请求受限',
  ai_balance_request_invalid:'请求格式错误',
  ai_balance_timeout:'查询超时',
  ai_balance_network_failed:'连接失败',
  ai_balance_service_unavailable:'服务暂时异常',
  ai_balance_invalid_response:'返回数据无效',
  ai_balance_endpoint_unavailable:'接口暂不可用',
  ai_key_required:'密钥不可用',
  ai_encryption_unavailable:'密钥不可用',
};

function balanceStatus(status:Status,code?:string,reason?:string) {
  if (status==='unsupported') return reason==='custom_endpoint'?'当前地址未接入':'尚未接入查询';
  if (status==='failed') return errors[code ?? ''] ?? '查询失败';
  return {unqueried:'尚未查询',loading:'正在查询',success:'已更新',unavailable:'连接不可用',empty:'未返回余额'}[status];
}

const unsupported:Record<string,string> = {
  gateway:'此网关未接入余额查询，请到网关控制台查看。',
  custom_endpoint:'当前服务地址未接入余额查询，请核对连接地址或到服务商控制台查看。',
  not_integrated:'请在官方账单查看账户余额。',
};
const hints:Partial<Record<Status,string>> = {
  unqueried:'点击「查询」获取账户余额。',
  unavailable:'请先在服务连接检查账户配置。',
  empty:'服务商未返回余额，请到服务商控制台核对。',
};

function balanceHint(state:State) {
  if (state.status==='unsupported') return unsupported[state.reason ?? ''];
  if (state.status==='failed') return state.error;
  return hints[state.status] ?? '';
}

function balanceTime(time:string) {
  return Number.isFinite(Date.parse(time)) ? new Date(time).toLocaleString('zh-CN',{
    month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false,
  }) : '时间未知';
}

type Service = ServiceRecord & {connectionId?:string};
interface BalanceScreen extends Omit<Session,'time'|'hint'|'status'> {
  empty():void;
  source(): {connections?:Service[];models:Service[]};
  channel(service:Service):string;
  billing(service:Service):string|null;
  title(service:Service):string;
  provider(service:Service):string;
  sameName(a:string,b:string):boolean;
  open():{fields:HTMLElement;releaseAfterExit(dispose:()=>void):void;open():void};
}

function planHelp(service:Service, billing:string|null) {
  if (!billing) return;
  if (service.provider === 'zhipu') return 'https://docs.bigmodel.cn/cn/coding-plan/overview';
  if (service.provider === 'minimax') return new URL(service.baseUrl).hostname === 'api.minimax.io'
    ? 'https://platform.minimax.io/docs/m-plan/faq' : 'https://platform.minimax.cn/docs/m-plan/faq';
}

function BillingLink({url,label}:{url?:string|null;label:string}) {
  return url ? <a className="ui-action-link secondary small ai-config-balance-billing"
    href={url} target="_blank" rel="noopener noreferrer">{label}</a> : null;
}

function mark(service:Service) {
  return (service.provider ?? '?').slice(0,1).toUpperCase();
}

function BalanceDetail({service,screen,state}:{service:Service;screen:BalanceScreen;state:State}) {
  const billing = screen.billing(service);
  const amounts = state.balances?.length
    ? state.balances.map(b => [b.kind==='available'?'可用余额':'', b.total, b.currency].filter(Boolean).join(' ')).join(' / ')
    : '尚无可用结果';
  const hint = balanceHint(state);
  return <>
    <div className="ai-config-identity ai-config-balance-detail-identity">
      <span className="ai-config-provider-mark" aria-hidden="true">{mark(service)}</span>
      <div><h3>{screen.title(service)}</h3></div>
    </div>
    <span className="ai-config-balance-status" data-status={state.status}>
      {balanceStatus(state.status,state.errorCode,state.reason)}
    </span>
    <FactsList className="ai-config-balance-facts" values={[
      ['服务商',screen.provider(service)],
      ['余额',amounts],
      ['最近查询',state.at?balanceTime(state.at):'尚未查询'],
    ]}/>
    {hint && <p className="ai-config-note">{hint}</p>}
    <BillingLink url={billing} label="打开官方账单"/>
    <BillingLink url={planHelp(service,billing)} label="套餐余量说明"/>
  </>;
}

function accountFor(c:Service, model:Service|undefined, screen:BalanceScreen):Account {
  const shared = () => (screen.source().connections ?? []).some(entry=>entry.id===c.id);
  const byConnection = shared();
  const name = screen.title(c);
  const provider = screen.provider(c);
  function read(canQuery:boolean):State {
    const route = screen.channel(c);
    if (route !== 'query') return {status:'unsupported',reason:route};
    const saved = screen.entries.get(c.id);
    return saved && saved.revision === screen.revision()
      ? saved : {status:canQuery?'unqueried':'unavailable'};
  }
  return {
    id:c.id, name, mark:mark(c),
    provider:screen.sameName(name,provider)?undefined:provider,
    consoleOnly:screen.channel(c)==='billing_console',
    billing:screen.billing(c) ?? undefined,
    target:byConnection?{connectionId:c.id}:model?{id:model.id}:undefined,
    read:()=>read(byConnection||!!model),
    details(){
      const state = read(!!model || shared());
      const dialog = screen.open();
      dialog.releaseAfterExit(mountView(dialog.fields,<BalanceDetail service={c} screen={screen} state={state}/>));
      dialog.open();
    },
  };
}

export function mountAccountBalances(host:HTMLElement,screen:BalanceScreen) {
  const {connections,models} = screen.source();
  const accounts = [
    ...(connections ?? []).map(service => ({service,model:models.find(m => m.connectionId === service.id)})),
    ...models.filter(m => !m.connectionId).map(model => ({service:model,model})),
  ];
  if (!accounts.length) {
    screen.empty();
    return;
  }
  const panel = document.createElement('div');
  panel.className = 'ai-config-panel ai-config-balances-panel';
  host.append(panel);
  const rows = accounts.map(({service,model})=>accountFor(service,model,screen));
  return mountBalanceTable(panel,rows,{
    ...screen, status:balanceStatus, hint:balanceHint, time:balanceTime,
  });
}
