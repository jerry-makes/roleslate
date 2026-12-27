import type {RecordedUsage, usageReport} from '../../app/ai-model-values.mjs';
import {mountView} from './mount-rows';

export type Totals = ReturnType<typeof usageReport>['summary'];
type NumberText = (value: number|null) => string;
export interface Receipt extends RecordedUsage {
  feature: string;
}

function Metric({label,value,change,format}:{
  label:string; value:number|null; change?:number|null; format:NumberText;
}){
  return <section>
    <small>{label}</small><strong>{format(value)}</strong>
    {change!==undefined&&<span>{change===null?'—':
      '较昨日 '+(change>0?'+':change<0?'−':'')+format(Math.abs(change))}</span>}
  </section>;
}

function tokenLine(group:Totals['current'],period:string){
  return {
    label:period+(group.unknown&&group.unknown<group.calls?'已知 Token':' Token'),
    value:group.calls&&group.calls===group.unknown?null:group.tokens
  };
}
export function renderUsageSummary(host:HTMLElement,totals:Totals,format:NumberText){
  return mountView(host,<UsageSummary totals={totals} format={format}/>);
}

export function UsageSummary({totals,format}:{totals:Totals;format:NumberText}){
  const {current,previous,total,baseline} = totals;
  const comparable=baseline&&!current.unknown&&!previous.unknown;
  return <>
    <Metric {...tokenLine(current,'今日')} format={format} change={comparable?current.tokens-previous.tokens:null}/>
    <Metric label="今日调用次数" value={current.calls} format={format} change={baseline?current.calls-previous.calls:null}/>
    <Metric {...tokenLine(total,'累计')} format={format}/>
    <Metric label="累计调用次数" value={total.calls} format={format}/>
  </>;
}

interface UsagePage<T extends Receipt> {
  page:number;
  size:number;
  rows:readonly T[];
  format:NumberText;
  label(feature:string):string;
  detail(row:T):void;
  move(action:'previous'|'next'):void;
}
export const labels:Record<string,string>={success:'成功',failed:'失败',cancelled:'已取消'};

function ReceiptRow<T extends Receipt>({row,view}:{row:T;view:UsagePage<T>}){
  const date=new Date(row.time);
  return <tr>
    <td><strong>{view.label(row.feature)}</strong><small>{row.modelId}</small></td>
    <td className="ai-usage-value" data-label="Token">{view.format(row.totalTokens)}</td>
    <td><span className="ai-config-badge" data-status={row.status==='success'?'verified':row.status}>
      {labels[row.status]??'未知'}
    </span></td>
    <td className="ai-config-time-col">
      <time dateTime={Number.isFinite(date.valueOf())?date.toISOString():undefined}>
        {date.toLocaleString('zh-CN',{hour12:false})}
      </time>
    </td>
    <td><button type="button" className="secondary small"
      ref={b=>{if(b)b.onclick=()=>view.detail(row);}}>详情</button></td>
  </tr>;
}

export function renderUsagePage<T extends Receipt>(viewport:HTMLElement,view:UsagePage<T>){
  const {rows,page,size,move}=view, end=(page+1)*size;
  return mountView(viewport,<>
    <table className="ai-config-usage-table">
      <thead><tr>{['用途 / 模型','总 Token','结果','时间','操作'].map(label=>
        <th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody>{rows.slice(page*size,end).map((row,index)=>
        <ReceiptRow key={index} row={row} view={view}/>)}</tbody>
    </table>
    {rows.length>size&&<nav className="ai-usage-pagination" aria-label="用量分页">
      <button type="button" className="secondary small" disabled={page===0}
        ref={b=>{if(b)b.onclick=()=>move('previous');}}>上一页</button>
      <span tabIndex={-1} aria-live="polite">{'第 '+(page+1)+' / '+Math.ceil(rows.length/size)+' 页'}</span>
      <button type="button" className="secondary small" disabled={end>=rows.length}
        ref={b=>{if(b)b.onclick=()=>move('next');}}>下一页</button>
    </nav>}
  </>);
}
