import type {PublicAccount,PublicModel} from './configuration-contract';
import {useState} from 'react';
import {flushSync} from 'react-dom';
import {mountView} from './mount-rows';

export type SavedModel = PublicModel;
export interface Account extends PublicAccount {
  legacy?:SavedModel;
  localSimulation?:boolean;
}
export interface Pool {
  data:{models:SavedModel[];localModelOnly?:boolean};
  all:Account[];
  owns:(account:Account,model:SavedModel)=>boolean;
  onModelChoice?:((...args:never[])=>unknown)|null;
  unavailable:(account:Account)=>boolean;
  providerName:(account:Account)=>string;
  uniqueName:(account:Account)=>string;
  providerGuides:Record<string,unknown>;
}
interface Sources {
  models:()=>SavedModel[];
  connections?:Account[];
  current?:SavedModel;
  editingId?:string;
  accountName:(account:Account)=>string;
  providerName:(account:Account)=>string;
  sameName:(a:string,b:string)=>boolean;
}

// Keep the selected route and the open detail independent. Legacy standalone
// models use their saved record id, not the provider's model identifier.
export function connectionIndex({models,connections,current,editingId,accountName,providerName,sameName}:Sources){
  const legacy=models().filter(m=>!m.connectionId).map(m=>({...m,id:'legacy:'+m.id,legacy:m}));
  const all:Account[]=[...(connections??[]),...legacy];
  const owns=(owner:Account,model:SavedModel)=>owner.legacy
    ? model.id===owner.legacy.id : model.connectionId===owner.id;
  const unavailable=(owner:Account)=>owner.keyUnavailable||
    models().some(m=>owns(owner,m)&&m.connection?.status==='unavailable');
  const active=all.find(owner=>current&&owns(owner,current));
  const initial=all.find(owner=>owner.id===editingId)??active??all[0];
  function uniqueName(owner:Account) {
    const name=accountName(owner);
    const peers=all.filter(other=>accountName(other)===name);
    return name+(peers.length>1?' · '+(peers.indexOf(owner)+1):'');
  }
  function describe(owner:Account) {
    if(unavailable(owner))return '连接不可用';
    if(owner.localSimulation)return '本机模拟 · 无需密钥';
    if(owner.legacy)return '原有独立连接';
    const count=models().filter(model=>owns(owner,model)).length;
    if(!count)return '已配置 · 未选模型';
    const provider=providerName(owner);
    return (sameName(accountName(owner),provider)?'':provider+'，')+count+' 个模型 · 已配置';
  }
  const rows=all.map(owner=>({
    id:owner.id,mark:owner.provider.slice(0,1).toUpperCase(),name:uniqueName(owner),description:describe(owner)
  }));
  return {all,active,initial,owns,unavailable,uniqueName,rows};
}

type Choice = {
  rows:ReturnType<typeof connectionIndex>['rows'];
  initial:number;
  locked:()=>boolean;
  onChoose:(next:number,reverse:boolean)=>void;
};

function ServiceRows({rows,initial,locked,onChoose}:Choice){
  const [selection,setSelection]=useState(initial);
  return rows.map((row,index)=><button type="button" className="ai-config-connection ai-service-row"
    key={row.id} data-connection-id={row.id} aria-pressed={selection===index}
    onClick={event=>{
      if(locked()||selection===index)return;
      flushSync(()=>setSelection(index));
      onChoose(index,selection>index);
      event.currentTarget.focus({preventScroll:true});
    }}>
    <span className="ai-config-provider-mark" aria-hidden="true">{row.mark}</span>
    <span className="ai-config-connection-copy"><strong>{row.name}</strong><small>{row.description}</small></span>
  </button>);
}

export function mountServiceRows(host:HTMLElement,props:Choice){
  return mountView(host,<ServiceRows {...props}/>);
}
