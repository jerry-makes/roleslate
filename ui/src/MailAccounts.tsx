import type {ReactNode} from 'react';
import {mountView} from './mount-rows';
import {providerNames} from './MailConnection';
import type {Account} from './MailSyncState';
import type {Message} from './workbench-contract';

type Flight={accountId:string|null};
interface MailView {
  accounts:Account[];
  messages:Pick<Message,'accountId'|'relevant'|'ignored'|'status'>[];
  connections?:Flight[];
  syncs?:Flight[];
  mailRunning:string[];
}
type Bind=(box:HTMLInputElement,id:string)=>void;
interface Actions {
  date(instant:string):string;
  labels:Record<string,string>;
  bind:Bind;
  open(account?:Account,reauthorize?:boolean):void;
  settings(account:Account,button:HTMLButtonElement):void;
  disconnect(account:Account):void;
  test(id:string,button:HTMLButtonElement):void;
  sync(id:string,button:HTMLButtonElement):void;
  progress():void;
}

function StartupOption({id,bind}:{id:string;bind:Bind}){
  return <label className="mail-on-open" data-transient-control="">
    <input type="checkbox" data-mail-on-open={id} ref={n=>{if(n)bind(n,id);}}/>
    <span>每次打开工作台时自动同步此邮箱</span>
  </label>;
}

function Action({label,perform,children=label,className='secondary',disabled=false,icon=false}:{
  label:string;perform(button:HTMLButtonElement):void;children?:ReactNode;
  className?:string;disabled?:boolean;icon?:boolean;
}){
  // Keep native button handlers for the shared drawer, which temporarily
  // moves its panel between the page and the open dialog.
  return <button type="button" disabled={disabled} className={className||undefined}
    aria-label={icon?label:undefined} title={icon?label:undefined}
    ref={node=>{if(node)node.onclick=()=>perform(node);}}>{children}</button>;
}

function AccountControls({account:a,active,actions}:{account:Account;active:boolean;actions:Actions}){
  const retry=['connection_failed','failed','untested','interrupted'].includes(a.lastStatus);
  const more=a.hasMore||['partial','cancelled','sync_failed'].includes(a.lastStatus);
  return <div className="mail-account-actions">
    <Action label="同步设置" className="secondary mail-sync-gear" icon perform={button=>actions.settings(a,button)}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d="M9.5 3.5 10 2h4l.5 1.5 1.8 1 1.6-.3 2 3.5-1 1.2v2.2l1 1.4-2 3.5-1.7-.3-1.7 1-.5 1.8h-4l-.5-1.8-1.7-1-1.7.3-2-3.5 1-1.4V9l-1-1.3 2-3.5 1.6.3z" transform="translate(0 1)"/><circle cx="12" cy="11.5" r="3"/></svg>
    </Action>
    {!a.authorized||a.lastStatus==='reauthorize'
      ? <Action label="重新连接" perform={()=>actions.open(a,true)}/>
      : retry
        ? <Action label="重新测试" perform={button=>actions.test(a.id,button)}/>
        : active
          ? <Action label="查看同步详情" perform={actions.progress}/>
          : <Action label={more?'继续同步':'同步邮件'} perform={button=>actions.sync(a.id,button)}/>}
    <Action label="编辑连接" disabled={active} perform={()=>actions.open(a)}/>
    <Action label="断开连接" className="secondary mail-disconnect-action" disabled={active} perform={()=>actions.disconnect(a)}/>
  </div>;
}

function AccountCard({account:a,view,active,actions}:{
  account:Account;view:MailView;active:boolean;actions:Actions;
}){
  const label=view.mailRunning.includes(a.id)?'正在同步':!a.authorized?'需要重新授权':
    a.lastStatus==='completed'?'连接成功':actions.labels[a.lastStatus]??'尚未测试';
  const tone=!a.authorized||a.lastFailure?'pending':a.lastStatus==='connected'?'done':'quiet';
  const partial=a.lastSync?.status==='partial'&&a.lastSync.finishedAt;
  const cached=a.mailCounts?.all??view.messages.filter(m=>m.accountId===a.id).length;
  const pending=a.mailCounts?.pending??view.messages.filter(m=>m.accountId===a.id&&m.relevant&&!m.ignored&&m.status==='pending').length;
  return <article className="mail-account" data-account-id={a.id}>
    <header className="mail-account-heading">
      <span className="mail-account-mark" aria-hidden="true">{a.provider==='custom'?'@':a.provider==='qq'?'QQ':a.provider}</span>
      <div className="mail-account-identity"><h3>{providerNames[a.provider]}</h3><span>{a.email}</span></div>
      <span className={'mail-status '+tone}>{label}</span>
    </header>
    <dl className="mail-account-metrics">
      <div><dt>{partial?'最近部分同步':'最近同步'}</dt><dd>{partial?actions.date(partial):a.lastSyncedAt?actions.date(a.lastSyncedAt):'尚未同步'}</dd></div>
      <div><dt>已缓存</dt><dd>{cached+' 封'}</dd></div>
      <div><dt>待处理</dt><dd>{pending+' 封'}</dd></div>
    </dl>
    {a.hasMore && <p className="mail-account-note">仍有邮件未同步，可继续读取。</p>}
    {a.lastFailure
      ? <div className="mail-failure" role="alert">
          <strong>{a.lastFailure.message??'连接未完成，请重试。'}</strong>
          {a.lastFailure.nextAction && <p>{a.lastFailure.nextAction}</p>}
        </div>
      : a.lastError && <p className="mail-account-note">{a.lastError}</p>}
    <StartupOption id={a.id} bind={actions.bind}/>
    <AccountControls account={a} actions={actions} active={active}/>
  </article>;
}

export function mountMailAccounts(host:HTMLElement,view:MailView,actions:Actions){
  const active=new Set([...(view.syncs??[]),...(view.connections??[])].map(f=>f.accountId));
  return mountView(host,<>
    <div className="mail-accounts-toolbar">
      <strong>{view.accounts.length+' 个邮箱'}</strong>
      <Action label="添加邮箱" perform={()=>actions.open()}/>
    </div>
    {view.accounts.map(a=><AccountCard account={a} key={a.id} view={view} actions={actions} active={active.has(a.id)}/>)}
  </>);
}

export function mountConnectedAccount(host:HTMLElement,id:string,email:string,actions:{
  bind:Bind;now():void;later():void
}){
  return mountView(host,<>
    <h3>{'已连接 '+email}</h3>
    <p className="workbench-muted">首次读取收件箱最近 30 天，默认最多 200 封；仅读取，不发送、不删除、不改变已读状态。</p>
    <StartupOption id={id} bind={actions.bind}/>
    <div className="workbench-actions mail-connection-success">
      <Action label="开始同步邮件" className="" perform={actions.now}/>
      <Action label="稍后同步" perform={actions.later}/>
    </div>
  </>);
}
