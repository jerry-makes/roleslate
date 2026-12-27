import {useLayoutEffect,useRef,useState} from 'react';
import {flushSync} from 'react-dom';
import type {Pool,SavedModel} from './ConnectionDirectory';
import type {createConnectionTransactions} from './ConnectionTransactions';

type Transactions=ReturnType<typeof createConnectionTransactions>;
type Snapshot=Awaited<ReturnType<Transactions['send']>>;
type Assignment={action:'assignSearch';revision:number;id:string|null;connectionId?:string};
export interface SearchSession extends Pick<Pool,'owns'|'all'|'uniqueName'>{
  form:HTMLFormElement;
  current?:SavedModel;
  transactions:Transactions;
  read():Snapshot;
  replace(next:Snapshot):void;
}
function selected(snapshot:Snapshot){
  return snapshot.searchModelId?'model:'+snapshot.searchModelId:'';
}
function needsHelp({read,current}:SearchSession) {
  const {models,searchModelId}=read();
  return !(searchModelId?models.find(m=>m.id===searchModelId):current)?.sourceSearchAvailable;
}
function choices(session:SearchSession,assigned:string) {
  const {all,uniqueName,owns}=session;
  const {models}=session.read();
  const options=[['','跟随当前模型']];
  for(const owner of all){
    const rows=models.filter(m=>owns(owner,m)&&m.sourceSearchAvailable);
    for(const m of rows)options.push(['model:'+m.id,uniqueName(owner)+' · '+m.modelId]);
    if(!rows.length&&owner.canAddSearchModel&&!owner.keyUnavailable)
      options.push(['connection:'+owner.id,uniqueName(owner)+' · DeepSeek Flash']);
  }
  if(!options.some(([value])=>value===assigned))options.push([assigned,'原搜索模型不可用，请重新选择']);
  return options;
}

// Updating the independent search assignment must retain unfinished work
// in the primary model picker, including manual input and native focus.
export function SearchChoice({session}:{session:SearchSession}){
  const control=useRef<HTMLSelectElement>(null);
  const [initial]=useState(()=>selected(session.read()));
  const [options]=useState(()=>choices(session,initial));
  const [help,setHelp]=useState(()=>needsHelp(session));
  useLayoutEffect(()=>{
    const search=control.current!;
    const {read,replace,transactions,form}=session;
    let assigned=initial;
    search.value=assigned;
    search.closest('label')!.title=search.selectedOptions[0]?.textContent??'';
    search.onchange=async()=>{
      const value=search.value;
      const input:Assignment={action:'assignSearch',revision:read().revision,id:value.startsWith('model:')?value.slice(6):null};
      if(value.startsWith('connection:'))input.connectionId=value.slice(11);
      await transactions.change(async()=>{
        const next=await transactions.send(input);
        if(!form.isConnected)return;
        replace(next);
        assigned=selected(next);
        if(input.connectionId)search.selectedOptions[0].value=assigned;
        flushSync(()=>setHelp(needsHelp(session)));
      },'搜索模型已保存',false);
      if(search.isConnected)search.value=assigned;
    };
    return ()=>{search.onchange=null;};
  },[session,initial]);
  return <>
    <label className="ai-config-field">
      <span className="sr-only">搜索模型</span>
      <select ref={control} name="searchModelId" aria-label="搜索模型" data-write="" disabled={options.length===1}>
        {options.map(([value,text])=><option key={value} value={value}>{text}</option>)}
      </select>
    </label>
    {help&&<p className="ai-config-note">AI 搜索来源需要支持联网检索的连接。可选择 DeepSeek 官方 Flash（Responses）。</p>}
  </>;
}
