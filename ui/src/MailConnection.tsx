import {createRef, useImperativeHandle, useState, type Ref} from 'react';
import {flushSync} from 'react-dom';
import {mountView} from './mount-rows';
import type {AccountInput} from '../assistant-contract';

type Account = AccountInput & {id:string; authorized:boolean};
export const providerNames:Record<string,string> = {gmail:'Gmail',qq:'QQ 邮箱','163':'网易 163 邮箱','126':'网易 126 邮箱',custom:'其他邮箱'};

const neteaseHelp = 'https://help.mail.126.com/faqDetail.do?code=d7a5dc8471cd0c0e8b4b8f4f8e49998b374173cfe9171305fa1ce630d7f67ac286624f309a1a7089';
const links:Record<string,[string,string,string]> = {
  gmail:['https://mail.google.com/','Google 应用密码帮助','https://support.google.com/mail/answer/185833?hl=zh-Hans'],
  qq:['https://mail.qq.com/','QQ 官方帮助（查找授权码）','https://help.mail.qq.com/detail/106/985'],
  '163':['https://mail.163.com/','查看官方设置教程',neteaseHelp],
  '126':['https://mail.126.com/','查看官方设置教程',neteaseHelp]
};
const domains:Record<string,string> = {'qq.com':'qq','foxmail.com':'qq','163.com':'163','126.com':'126','gmail.com':'gmail','googlemail.com':'gmail'};

function AuthorizationGuide({initial,ref}:{initial:string;ref:Ref<(provider:string)=>void>}) {
  const [provider,change]=useState(initial);
  useImperativeHandle(ref,()=>change,[]);
  const site=links[provider];
  return <details className="mail-tutorial">
    <summary>获取授权码教程</summary>
    <div className="mail-help" key={provider}>
      {provider!=='gmail' && <p>先在邮箱官网开启第三方客户端服务并取得授权码；本软件无法代为开启。</p>}
      {provider==='163'||provider==='126'
        ? <p>登录网页版邮箱 → 设置 → POP/SMTP/IMAP → 开启 IMAP，按官网要求验证并生成客户端授权码。</p>
        : provider==='gmail'
          ? <><p>在 Google 账号中开启两步验证，再为本应用生成应用密码。填写完整 Gmail 地址和应用密码。</p>
            <p>若账号没有应用密码入口，可能受到组织或账号安全策略限制，当前无法连接；请勿填写 Google 登录密码。</p></>
          : provider==='qq'
            ? <p>登录 QQ 邮箱 → 右上角头像 → 设置 → 账号与安全 → 安全设置 → 开启服务 → 生成授权码。</p>
            : <p>向邮箱服务商确认 IMAP 地址及应用密码。若只能使用 OAuth 登录，当前无法连接。</p>}
      <p className="workbench-muted">如需手机或安全验证，请在邮箱官网完成。</p>
      <div className="workbench-actions">{site && <>
        <a className="ui-action-link secondary" href={site[0]} target="_blank" rel="noopener noreferrer">打开邮箱官网</a>
        <a className="ui-action-link secondary" href={site[2]} target="_blank" rel="noopener noreferrer">{site[1]}</a>
      </>}</div>
    </div>
  </details>;
}

// Keep the authorization code in a native field only. Updating the help text
// must not replace any of the inputs used by the drawer and its dirty tracker.
export function mountMailConnection(box:HTMLDivElement, account:Account|null, reauthorize:boolean, secure:boolean) {
  const formRef=createRef<HTMLFormElement>();
  const providerRef=createRef<HTMLSelectElement>();
  const emailRef=createRef<HTMLInputElement>();
  const serverRef=createRef<HTMLDetailsElement>();
  const hostRef=createRef<HTMLInputElement>();
  const codeRef=createRef<HTMLInputElement>();
  const reuseRef=createRef<HTMLInputElement>();
  const revealRef=createRef<HTMLButtonElement>();
  const guideRef=createRef<(value:string)=>void>();
  const resultRef=createRef<HTMLDivElement>();
  const busyRef=createRef<HTMLParagraphElement>();
  const connectRef=createRef<HTMLButtonElement>();
  const cancelRef=createRef<HTMLButtonElement>();
  const stopRef=createRef<HTMLButtonElement>();
  const initial=account?.provider??'qq';
  const unmount=mountView(box,<form ref={formRef} className="mail-connect-form">
    <label>邮箱服务商<select ref={providerRef} aria-label="邮箱服务商">
      {Object.entries(providerNames).map(([id,name])=><option value={id} key={id}>{name}</option>)}
    </select></label>
    <label>邮箱地址<input type="email" aria-label="邮箱地址" required autoComplete="username" ref={emailRef}/></label>
    <AuthorizationGuide initial={initial} ref={guideRef}/>
    <details className="mail-custom-server" ref={serverRef} open>
      <summary>服务器设置</summary>
      <label>IMAP 服务器<input aria-label="IMAP 服务器" type="text" ref={hostRef}/></label>
      <label>加密端口<input aria-label="加密端口" type="number" readOnly defaultValue="993"/></label>
      <p className="workbench-muted">TLS 安全连接。仅支持 993 端口及授权码 / 应用密码，暂不支持仅 OAuth 登录的邮箱。</p>
    </details>
    {account && <label className="mail-reuse-credential"><input type="checkbox" aria-label="沿用已安全保存的授权码" ref={reuseRef}/>沿用已安全保存的授权码</label>}
    <label className="mail-code-field">邮箱授权码<div className="mail-code-controls">
      <input aria-label="邮箱授权码" type="password" ref={codeRef} data-mail-secret="" autoComplete="new-password" maxLength={4096}/>
      <button type="button" ref={revealRef} className="secondary mail-code-toggle">显示授权码</button>
    </div></label>
    <div ref={resultRef} className="mail-connection-result" tabIndex={-1} aria-live="polite">
      {!secure && <p>请使用正常桌面应用连接邮箱；本机安全存储不可用，不能保存授权码。</p>}
    </div>
    <div className="workbench-actions">
      <button ref={connectRef} type="submit" className="primary" disabled={!secure}>测试并连接</button>
      <button ref={cancelRef} type="button" className="secondary">取消</button>
    </div>
    <p ref={busyRef} className="workbench-muted" role="status"/>
    <button type="button" hidden ref={stopRef} className="secondary">停止当前任务</button>
  </form>);
  const provider=providerRef.current!, email=emailRef.current!, host=hostRef.current!;
  const code=codeRef.current!, show=revealRef.current!, reuse=reuseRef.current;
  const advanced=serverRef.current!;
  let overridden=!!account;
  provider.value=initial;
  email.value=account?.email??'';
  host.value=account?.host??'';
  if(reuse && account){
    reuse.value='';
    reuse.checked=account.authorized&&!reauthorize;
  }

  function credentialState(){
    const same=account&&email.value.trim().toLowerCase()===account.email.toLowerCase()
      &&provider.value===account.provider&&(provider.value!=='custom'||host.value.trim().toLowerCase()===account.host);
    if(reuse){
      reuse.disabled=!same||!account?.authorized;
      if(reuse.disabled)reuse.checked=false;
    }
    const existing=!!reuse?.checked;
    code.disabled=show.disabled=existing;
    code.required=!existing;
  }
  function update(){
    const custom=provider.value==='custom';
    advanced.hidden=!custom;
    host.required=custom;
    flushSync(()=>guideRef.current!(provider.value));
    credentialState();
  }
  show.onclick=()=>{
    code.type=code.type==='password'?'text':'password';
    show.textContent=code.type==='password'?'显示授权码':'隐藏授权码';
  };
  provider.onchange=()=>{overridden=true;update();};
  email.oninput=()=>{
    if(!overridden){
      const candidate=domains[email.value.trim().split('@')[1]?.toLowerCase()];
      if(candidate&&candidate!==provider.value){provider.value=candidate;update();}
    }
    credentialState();
  };
  host.oninput=credentialState;
  if(reuse)reuse.onchange=credentialState;
  update();
  function payload(){
    return {
      ...(account?{id:account.id}:{}),
      provider:provider.value,email:email.value.trim(),
      ...(provider.value==='custom'?{host:host.value.trim()}:{}),port:993,
      ...(!reuse?.checked?{authorizationCode:provider.value==='gmail'?code.value.replace(/\s/g,''):code.value}:{})
    };
  }
  return {
    form:formRef.current!, email, code, show, result:resultRef.current!, connect:connectRef.current!,
    busyNote:busyRef.current!, cancel:cancelRef.current!, stopCurrent:stopRef.current!,
    credentialState, payload, unmount
  };
}
