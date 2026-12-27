import {mountRows} from './mount-rows';

export type ImportKind='docx'|'pdf'|null;
export interface Original {
  file:File;
  kind:ImportKind;
  code?:string;
  text?:string;
  body?:string;
  unreadablePages?:number[];
  ocrPages?:number[];
}
interface Options {
  files:Original[];
  errors:Record<string,string>;
  idle:()=>boolean;
  current:(row:Original)=>boolean;
  choosePhoto:(bytes:ArrayBuffer,kind:NonNullable<ImportKind>)=>Promise<void>;
  failed:()=>void;
  changed:()=>void;
  fallback:HTMLButtonElement;
  removed:(name:string)=>void;
}

function status({code,unreadablePages=[],ocrPages=[]}:Original,errors:Options['errors']) {
  if(code)return errors[code];
  if(unreadablePages.length)return '第 '+unreadablePages.join('、')+' 页有文字没读到';
  return ocrPages.length?'已读取 · 含本机文字识别':'已读取';
}

// The list is repainted as one snapshot, including when a pending read settles.
// Keep the original focus rule: next, last, or the file chooser when empty.
export function importedFiles(list:HTMLUListElement,options:Options) {
  const {files}=options;
  let dispose:(()=>void)|undefined;
  async function photo(row:Original,button:HTMLButtonElement) {
    if(!row.kind)return;
    button.disabled=true;
    try {
      const bytes=await row.file.arrayBuffer();
      if(options.current(row))await options.choosePhoto(bytes,row.kind);
    } catch {
      if(options.current(row))options.failed();
    } finally {
      if(button.isConnected)button.disabled=false;
    }
  }
  function clear(row:Original) {
    const index=files.indexOf(row);
    if(!options.idle()||index<0)return;
    files.splice(index,1);
    options.changed();
    paint();
    const next=list.children[Math.min(index,files.length-1)]?.querySelector<HTMLButtonElement>('.book-import-file-clear');
    (next??options.fallback).focus({preventScroll:true});
    options.removed(row.file.name);
  }
  function paint() {
    dispose?.();
    list.hidden=!files.length;
    const count=files.filter(row=>row.kind).length;
    dispose=mountRows(list,files,(row,index)=>{
      const name=row.file.name,warning=row.code||row.unreadablePages?.length;
      return <li key={index} className="book-import-file">
        <div className="book-import-file-meta" role={row.code?'alert':undefined}>
          <span className="book-import-file-name" title={name}>{name}</span>
          <span className={'book-import-file-state'+(warning?' has-warning':'')}>{status(row,options.errors)}</span>
        </div>
        {row.kind&&<div className="book-import-file-actions">
          <button type="button" className="secondary small"
            aria-label={count===1?'从简历选取头像':'从 '+name+' 选取头像'}
            onClick={event=>void photo(row,event.currentTarget)}>选取头像</button>
        </div>}
        <button type="button" className="secondary small book-import-file-clear"
          aria-label={'清空 '+name} onClick={()=>clear(row)}>清空</button>
      </li>;
    });
  }
  return {paint,dispose:()=>dispose?.()};
}
