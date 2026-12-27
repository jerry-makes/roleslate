import {useState} from 'react';
import {flushSync} from 'react-dom';
import {mountView} from './mount-rows';
import type {Catalog} from './catalog-contract';
import type {Account} from './ConnectionDirectory';

const catalogErrors:Record<string,string>={missing_key:'无法读取连接密钥',authentication:'密钥未通过服务商验证',permission:'此账号或项目没有目录权限',
  rate_limit:'服务商限制刷新频率',unavailable:'服务商目录暂时不可用',network:'网络未能连接服务商',timeout:'读取服务商目录超时',
  unsupported:'此连接未提供已支持的目录',redirect:'服务商目录返回了跳转',invalid_response:'服务商目录格式异常',
  limit:'服务商目录超过读取上限',storage:'本机目录缓存暂时无法读取或保存',changed:'连接已变更，请重新打开当前页面'};

export function catalogFailure(error:string,count:number) {
  return (catalogErrors[error]??'暂时无法获取型号')+(count?'，当前显示已有选项。':'。');
}

function directoryLabel(owner:Account, count:number) {
  const dir=owner.directory;
  if(dir?.error && dir.error!=='unsupported')return catalogFailure(dir.error,count);
  if(!count)return '此连接暂未提供可用的文本模型。';
  const suggested=owner.provider==='qianwen'||(owner.provider==='qwen'&&!dir?.updatedAt);
  return (suggested?'推荐模型（':'可选模型（')+count+'）';
}

type CatalogRequest={action:'refreshCatalog';id:string;version?:number;force:true};
interface Detail {
  owner:Account;
  title:string;
  subtitle?:string;
  managed:boolean;
  unavailable:boolean;
  count():number;
  edit():void;
  remove(button:HTMLButtonElement):void;
  locked():boolean;
  preview():boolean;
  refresh(input:CatalogRequest):Promise<Catalog & {connectionId:string;version?:number}>;
  refreshPool():void;
}

function ServiceDetail({owner,title,subtitle,managed,unavailable,count,edit,remove,locked,preview,refresh,refreshPool}:Detail) {
  const [message,show]=useState(()=>directoryLabel(owner,count()));
  const allowRefresh=managed&&!owner.legacy&&!['custom','qianwen'].includes(owner.provider);
  const local=owner.localSimulation;

  async function load(button:HTMLButtonElement) {
    if(locked()||preview()||button.disabled)return;
    button.disabled=true;
    flushSync(()=>show('正在获取可用模型…'));
    try {
      const result=await refresh({action:'refreshCatalog',id:owner.id,version:owner.version,force:true});
      // A different account may now occupy the same panel. Never apply an
      // earlier connection or revision to its picker, even for the same model.
      if(!button.isConnected||locked()||result.connectionId!==owner.id||result.version!==owner.version)return;
      owner.directory=result;
      refreshPool();
      flushSync(()=>show(directoryLabel(owner,count())));
    } catch {
      if(button.isConnected)flushSync(()=>show('暂时无法刷新，已保留原有选项。'));
    } finally {
      button.disabled=owner.directory?.canRefresh===false;
    }
  }

  return <>
    <header className="ai-config-detail-head">
      <div className="ai-config-identity">
        <span className="ai-config-provider-mark" aria-hidden="true">{owner.provider.slice(0,1).toUpperCase()}</span>
        <div><h2>{title}</h2>{subtitle!==undefined&&<p>{subtitle}</p>}</div>
      </div>
      <div className="ai-config-actions">
        {managed&&<button type="button" data-write="" className="secondary small" onClick={edit}>编辑连接</button>}
        {allowRefresh&&<button type="button" className="secondary small" data-tour-anchor="refresh-models"
          disabled={owner.directory?.canRefresh===false} onClick={event=>void load(event.currentTarget)}>刷新模型</button>}
        {managed&&<button type="button" data-write="" className="danger small ai-setup-delete"
          onClick={event=>remove(event.currentTarget)}>删除服务商</button>}
      </div>
    </header>
    <p className="ai-config-note ai-config-directory-status" role="status">{message}</p>
    <dl className="ai-config-facts ai-config-connection-facts">
      <div><dt>{local?'服务模式':'接收地址'}</dt><dd>{local?'本机模拟（不联网、不计费）':owner.baseUrl}</dd></div>
      <div><dt>接口协议</dt><dd>{owner.protocol==='responses'?'Responses':'Chat Completions'}</dd></div>
      {unavailable&&<div><dt>凭据</dt><dd>密钥不可用</dd></div>}
    </dl>
  </>;
}

export function mountServiceDetail(host:HTMLElement,props:Detail) {
  return mountView(host,<ServiceDetail {...props}/>);
}
