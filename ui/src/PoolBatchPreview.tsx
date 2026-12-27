import {useState} from 'react';
import {flushSync} from 'react-dom';
import {createRoot, type Root} from 'react-dom/client';

interface Preview {
  previewToken:string;
  title:string;
  existingId?:string|null;
  saveable:boolean;
  company?:string;
  location?:string;
  description?:string;
  jobUrl?:string;
}
interface Candidate {
  title:string;
  status:string;
  reason?:string;
  evidence?:string;
  sourceUrl?:string;
  noticeUrl?:string;
  preview?:Preview;
}
interface Batch {
  found:number;
  read:number;
  failed:number;
  unsupported:number;
  duplicates:number;
  limited?:boolean;
  rows:Candidate[];
}
interface Actions {
  noticeHref(raw:string):string|undefined;
  inspect(preview:Preview):void;
  readNotice(url:string):void;
  save(tokens:string[]):void;
  paint():void;
}
interface Props extends Actions {
  batch:Batch;
  materials?: (element:HTMLDivElement)=>void;
}

function sourceHref(raw?:string) {
  if(!raw)return;
  try{
    const url=new URL(raw);
    if(['http:','https:'].includes(url.protocol))return url.href;
  }catch{
    // A source may be just a title.
  }
}

function selectable({preview}:Candidate) {
  return !!preview?.saveable&&!preview.existingId;
}

function choices(rows:Candidate[]) {
  return rows.map(selectable);
}

function BatchPreview({batch,materials,noticeHref,inspect,readNotice,save,paint}:Props){
  // Selection is positional. Identical titles and repeated tokens never
  // collapse into a single selection, and intervening errors have no checkbox.
  const [checked,select]=useState(()=>choices(batch.rows));
  const count=checked.filter(Boolean).length;
  const update=(next:boolean[])=>{
    flushSync(()=>select(next));
    paint(); // The existing wizard mirrors the just-committed controls.
  };
  let previewIndex=0;
  return <>
    <h3>{batch.read?'选择要保存的岗位':'岗位读取结果'}</h3>
    <p className="source-batch-summary">{`发现候选 ${batch.found}、已读取 ${batch.read}、失败 ${batch.failed}、未处理或不支持 ${batch.unsupported}、已去重 ${batch.duplicates}`}</p>
    {batch.limited&&<p className="source-batch-note">部分候选未能读取，可查看具体原因或单独读取原链接。</p>}
    {materials&&<div ref={materials}/>}
    <div className="source-batch-list">{batch.rows.map((row,index)=>{
      const {preview,noticeUrl}=row;
      const id=preview?'source-batch-state-'+previewIndex++:undefined;
      const original=sourceHref(row.sourceUrl);
      const application=preview?.jobUrl&&preview.jobUrl!==row.sourceUrl?noticeHref(preview.jobUrl):undefined;
      return <article key={index} className="source-batch-item" data-state={row.status}>
        <div className="source-batch-heading">
          <h4>{row.title}</h4>
          {preview?.existingId&&<span className="source-batch-state" id={id}>已在岗位池</span>}
        </div>
        {preview?<><p>{[preview.company||'公司未说明',preview.location||'地点未说明'].join(' · ')}</p>
          <label><input type="checkbox" value={preview.previewToken}
            aria-label={'选择岗位：'+row.title} disabled={!selectable(row)}
            aria-describedby={preview.existingId?id:undefined}
            checked={checked[index]} onChange={event=>{
              const next=checked.slice();
              next[index]=event.currentTarget.checked;
              update(next);
            }}/>{!preview.existingId&&(preview.saveable?'保存此岗位':'信息不完整，请核对补充')}</label>
          <details><summary>查看原文</summary><p className="source-batch-description">{preview.description}</p></details>
          <button type="button" className="secondary source-batch-inspect" onClick={()=>inspect(preview)}>核对信息</button>
        </>:<>
          <p>{row.reason||'未取得可保存的岗位信息'}</p>
          {row.evidence&&<details><summary>查看原文</summary><p>{row.evidence}</p></details>}
        </>}
        {noticeUrl&&<button type="button" className="secondary" onClick={()=>readNotice(noticeUrl)}>读取此公告</button>}
        {application&&<a className="workbench-text-link" href={application} rel="noopener noreferrer" target="_blank">投递入口</a>}
        {original&&<a className="workbench-text-link" href={original} target="_blank" rel="noopener noreferrer">原始岗位链接</a>}
      </article>;
    })}</div>
    <div className="source-batch-actions">
      <button type="button" className="secondary" disabled={!batch.rows.some(selectable)} onClick={()=>update(choices(batch.rows))}>全选可保存岗位</button>
      <button type="button" className="secondary" onClick={()=>update(checked.map(()=>false))}>清空选择</button>
      <button type="button" className="secondary source-batch-save" disabled={!count}
        onClick={()=>{
          const tokens=batch.rows.flatMap((row,i)=>checked[i]&&row.preview&&selectable(row)?[row.preview.previewToken]:[]);
          if(tokens.length)save(tokens);
        }}>{`保存所选（${count}）`}</button>
    </div>
  </>;
}

export function createBatchPreview(panel:HTMLElement,actions:Actions){
  let root:Root|undefined;
  let generation=0;
  return (batch:Batch,materials?:Props['materials'])=>{
    const view=root??=createRoot(panel);
    panel.toggleAttribute('data-no-read',!batch.read);
    panel.hidden=false;
    flushSync(()=>view.render(<BatchPreview key={++generation} {...actions} batch={batch} materials={materials}/>));
    actions.paint();
  };
}
