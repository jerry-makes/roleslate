import type {Source} from '../../app/public/source-priority.mjs';

export interface Listed extends Source {
  isNew?:boolean;
  createdAt?:string;
  registrationId?:string;
  defaultPinned?:boolean;
  coverage?:string;
  kind?:string;
  sourceUrl:string;
  automatic?:boolean;
  automaticEnabled?:boolean;
  lastRunAt?:string;
  lastSyncAt?:string;
  lastSuccessAt?:string;
  failureReason?:string;
  jobCount?:number;
}

export interface Options {
  automatic:boolean;
  pending:boolean;
  batch?:{reason?:string};
  failureId:string|null;
  syncLabels:Record<string,string>;
  aiState:Record<string,string>;
}

function statusText(source:Listed,{pending,aiState,syncLabels}:Options){
  if(source.removed)return '已删除';
  if(pending)return '待核验';
  if(!source.enabled)return '已停用';
  const key=source.status??'';
  const status=(source.kind==='ai'?aiState:syncLabels)[key];
  return status??(key==='unsupported'?'暂不覆盖':key==='never'?'尚未同步':'已登记');
}

export function add<K extends keyof HTMLElementTagNameMap>(parent:HTMLElement,tag:K,text='',cls=''){
  const node=document.createElement(tag);
  node.textContent=text;
  if(cls)node.className=cls;
  parent.append(node);
  return node;
}

function timeCell(card:HTMLTableRowElement,source:Listed){
  const cell=add(card,'td','','source-time');
  const latest=source.lastSyncAt||source.lastRunAt;
  add(cell,'p',latest?new Date(source.lastSyncAt??latest).toLocaleString('zh-CN'):'—');
  if(source.lastSuccessAt){
    add(cell,'p','成功：'+new Date(source.lastSuccessAt).toLocaleString('zh-CN'),'source-last-success');
  }
}

// The table reconciles detached rows by source ID. Live sync updates the same
// badge and controls in place, including while the focused row is moving.
export function renderSourceStatus(card:HTMLTableRowElement,source:Listed,options:Options){
  const {automatic,pending,batch}=options;
  const state=add(card,'td','','source-status');
  state.dataset.status=source.status??'';
  const badge=add(state,'span',statusText(source,options),'source-state-label');
  badge.dataset.state=source.removed?'removed':!source.enabled?'disabled':source.status??'never';
  const enabled=source.removed?'已删除':source.enabled?'已启用':source.activationState==='setup'?'未启用':'已停用';
  add(state,'span',enabled,'source-enabled-label').dataset.enabled=String(!!source.enabled&&!source.removed);
  timeCell(card,source);
  if(automatic&&source.verification?.status==='verified'&&Number.isFinite(source.jobCount)){
    add(state,'p','岗位池 '+source.jobCount+' 个');
  }
  const reason=source.failureReason;
  if(!source.searchOnly&&source.status!=='running'&&source.connection?.status!=='busy'&&reason&&
      (source.enabled||source.activationState==='setup')&&reason!==batch?.reason){
    add(state,'p',reason,'source-failure').title=reason==='网站协议限制自动读取。'?'网站限制自动读取':reason;
  }
  if(source.searchOnly&&!source.removed)add(state,'p','外部结果稍后显示');
  if(batch){
    add(state,'p','所选批次：'+(batch.reason||'读取失败'),'source-failure').dataset.batch=String(options.failureId);
  }
  if(source.removed)add(state,'p','恢复后保持停用');
  else if(pending||source.automatic&&!automatic)add(state,'p','下次更新时核验');
  else if(automatic&&!source.searchOnly&&!source.automaticEnabled)add(state,'p','请先在岗位池启用岗位更新。');
}
