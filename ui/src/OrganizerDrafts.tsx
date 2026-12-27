import {mountView} from './mount-rows';

import type {DraftPreview as SavedDraft} from '../../app/profile-checkpoint-contract';

type Draft = Pick<import('../../app/profile-checkpoint-contract').DraftRow,
  'keys' | 'displayLabel' | 'qualifiedLabel' | 'saved' | 'proposal'> & {label:string};

interface Drafts<T extends Draft> {
  rows: T[];
  importEntry: boolean;
  clock(value?: string): string;
  conflict(): void;
  active(): boolean;
  read(row:T): Promise<SavedDraft | undefined>;
  fallback(row:T, saved?:SavedDraft): string;
  open(title:string, text:string, preview:HTMLButtonElement): void;
  error(e:unknown): void;
  restore(row:T): Promise<unknown>;
  discard(row:T): Promise<unknown>;
}

function previewBody(saved: SavedDraft | undefined, text: string) {
  const edits=(saved?.edits??[]).filter(entry=>entry?.adopt!==false)
    .map(entry=>[entry.title,...Object.values(entry.text??{})].filter(Boolean).join('\n'));
  const paragraphs=[text || '这份草稿没有可预览的正文。'];
  if(edits.length)paragraphs.push('已保存的整理结果\n'+edits.join('\n\n'));
  return paragraphs.join('\n\n');
}

function DraftRow<T extends Draft>({row,view}: {row:T;view:Drafts<T>}) {
  const title=row.displayLabel??row.qualifiedLabel??row.label;
  const at=row.saved?.updatedAt??row.proposal?.createdAt;
  const valid=at && Number.isFinite(Date.parse(at));
  const file=row.saved?.filename;
  // A preview can read a large local payload or a versioned checkpoint.
  // Recheck the originating keys before the read and before displaying it.
  const observed=new Map(row.keys.map(key=>[key,localStorage.getItem(key)]));
  function fresh() {
    for(const [key,value] of observed) {
      if(localStorage.getItem(key)!==value){view.conflict();return false;}
    }
    return true;
  }
  async function preview(button: HTMLButtonElement) {
    if(!fresh())return;
    button.disabled=true;
    try {
      const saved=await view.read(row);
      if(!view.active()||!button.isConnected||!fresh())return;
      const text=saved?.material??(row.proposal?view.fallback(row,saved):'');
      view.open('草稿预览：'+(saved?.filename||title),previewBody(saved,text),button);
    } catch(error) {
      if(button.isConnected)view.error(error);
    } finally {
      button.disabled=false;
    }
  }
  return <section className="book-source book-draft-row">
    <div className="book-draft-info">
      <strong>{title}</strong>
      {view.importEntry && file && file!==title ? <span className="book-caption">{file}</span> : null}
      <time dateTime={valid?at:undefined}>{(view.importEntry&&valid?'保存于 ':'')+view.clock(at)}</time>
    </div>
    <div className="book-row-actions">
      {view.importEntry && <button type="button" className="secondary small"
        ref={b=>{if(b)b.onclick=()=>preview(b);}}>预览</button>}
      <button type="button" className={view.importEntry?'primary small':'secondary small'}
        ref={b=>{if(b)b.onclick=()=>{if(fresh())void view.restore(row);};}}>{view.importEntry?'继续编辑':'继续'}</button>
      <button type="button" className="secondary small"
        ref={b=>{if(b)b.onclick=()=>{if(fresh())void view.discard(row);};}}>舍弃草稿</button>
    </div>
  </section>;
}

export function mountDrafts<T extends Draft>(host: HTMLElement, view: Drafts<T>) {
  const rows=view.rows.map((row,i)=><DraftRow key={i} row={row} view={view}/>);
  return mountView(host,view.importEntry?<div className="book-import-draft-list">{rows}</div>:rows);
}
