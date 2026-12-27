import {useLayoutEffect, useRef, useState} from 'react';
import {createPortal,flushSync} from 'react-dom';
import {mountDialogParts, type LibraryDialog} from './LibraryDialog';
import type {ResumeJobChoice as Job} from './resume-job-contract';
import {Highlight} from './ReferenceView';

interface Binding {
  identity:string;
  keys:string[];
  jobs:Job[];
  matches(job:Job,key:string):boolean;
  detail(job:Job):void;
  busy():boolean;
  save(keys:string[]):Promise<void>;
}

function initialRows(view:Binding) {
  const items=view.jobs.map(job=>({job,linked:view.keys.some(key=>view.matches(job,key))}));
  items.sort((a,b)=>Number(b.linked)-Number(a.linked));
  const removed=view.keys.filter(key=>!items.some(({job})=>view.matches(job,key)));
  const checked=items.map(item=>item.linked);
  const before=JSON.stringify([...items.filter(item=>item.linked).map(item=>item.job.key),...removed].sort());
  return {items,removed,checked,before};
}

// Read all title heights before changing any of the adjacent actions.
function measure(list:HTMLElement) {
  const visible=Array.from(list.querySelectorAll<HTMLElement>('.resume-binding-option:not([hidden]) .resume-job-choice'));
  const clipped=visible.map(row=>{
    const title=row.querySelector('strong')!;
    return title.scrollHeight>title.clientHeight+1;
  });
  visible.forEach((row,i)=>{(row.nextElementSibling as HTMLButtonElement).hidden=!clipped[i];});
}

type Slots={dialog:LibraryDialog; count:HTMLOutputElement; cancel:HTMLButtonElement; close:HTMLButtonElement};

function BindingForm({view,slots}:{view:Binding;slots:Slots}) {
  const [{items,removed,checked,before}]=useState(()=>initialRows(view));
  const [selected,setSelected]=useState(checked);
  const [only,setOnly]=useState(false);
  const [review,setReview]=useState(false);
  const [query,setQuery]=useState('');
  const [saving,setSaving]=useState(false);
  const list=useRef<HTMLDivElement>(null);
  const active=useRef<HTMLButtonElement>(null);
  const keys=items.filter((_,i)=>selected[i]).map(({job})=>job.key);
  const added=items.filter(({linked},i)=>selected[i]&&!linked).length;
  const dropped=removed.length+items.filter(({linked},i)=>!selected[i]&&linked).length;
  const changes=added+dropped>0;
  const reviewing=review&&changes;
  const changed=JSON.stringify([...keys].sort())!==before;
  const visible=items.map(({job,linked},i)=>reviewing?linked!==selected[i]:
    (!only||selected[i])&&[job.title,job.company,job.location].join(' ').toLowerCase().includes(query));
  const anyShown=visible.includes(true)||(reviewing&&removed.length>0);
  const empty=!items.length?'还没有加入我的岗位。':only&&!keys.length?'还未选择岗位。':'没有符合条件的岗位。';
  const {dialog,count,cancel,close}=slots;

  useLayoutEffect(()=>{
    const host=list.current!;
    const observer=new ResizeObserver(()=>measure(host));
    observer.observe(host);
    const stop=()=>observer.disconnect();
    dialog.d.addEventListener('close',stop,{once:true});
    return ()=>{stop();dialog.d.removeEventListener('close',stop);};
  },[dialog]);

  useLayoutEffect(()=>{
    count.textContent='已选 '+keys.length+' 个岗位';
    cancel.disabled=close.disabled=saving;
    measure(list.current!);
  });

  function choose(i:number,control:HTMLInputElement) {
    const hadFocus=document.activeElement===control;
    const next=selected.slice();
    next[i]=control.checked;
    flushSync(()=>{
      setSelected(next);
      if(!removed.length&&next.every((value,index)=>value===checked[index]))setReview(false);
    });
    if(hadFocus&&control.closest('label')?.hidden)active.current?.focus({preventScroll:true});
  }
  async function save() {
    if(view.busy())return;
    flushSync(()=>setSaving(true));
    try {await view.save(keys);}
    finally {setSaving(false);}
  }
  const filter=(showSelected:boolean)=>{setOnly(showSelected);setReview(false);};
  return <>
    <p className="resume-binding-identity">{view.identity}</p>
    <div className="resume-binding-toolbar">
      <label className="resume-binding-search">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.7"/>
          <path d="m16 16 5 5" fill="none" stroke="currentColor" strokeWidth="1.7"/>
        </svg>
        <input type="search" placeholder="搜索岗位或公司" aria-label="搜索岗位" disabled={saving||reviewing}
          onInput={e=>setQuery(e.currentTarget.value.trim().toLowerCase())}/>
      </label>
      <div className="resume-binding-filters" role="group" aria-label="岗位范围">
        <button type="button" className="secondary" disabled={saving} aria-pressed={!reviewing&&!only}
          ref={!reviewing&&!only?active:null} onClick={()=>filter(false)}>全部</button>
        <button type="button" className="secondary" disabled={saving} aria-pressed={!reviewing&&only}
          ref={!reviewing&&only?active:null} onClick={()=>filter(true)}>{'已选 '+keys.length}</button>
        <button type="button" className="secondary" disabled={saving} aria-pressed={reviewing} hidden={!changes}
          ref={reviewing?active:null} onClick={()=>setReview(!reviewing)}>{'新增 '+added+' ／ 解除 '+dropped}</button>
      </div>
    </div>
    <div className="resume-binding-list" ref={list}>
      {items.map(({job,linked},i)=>{
        const on=selected[i];
        const term=reviewing?'':query;
        return <div key={i} className="resume-binding-option" hidden={!visible[i]}>
          <label hidden={!visible[i]} className="resume-job-choice" data-selected={String(on)}>
            <input type="checkbox" checked={on} disabled={saving} aria-label={'关联 '+job.title}
              onChange={e=>choose(i,e.currentTarget)}/>
            <div>
              <strong><Highlight text={job.title??''} query={term}/></strong>
              <small><Highlight text={[job.company,job.location].filter(Boolean).join(' · ')} query={term}/></small>
            </div>
            <small className="resume-bound-tag" hidden={!linked&&!on}>{linked?(on?'已关联':'待解除'):'待关联'}</small>
          </label>
          <button type="button" className="resume-binding-full" hidden aria-label={'查看完整岗位名：'+job.title}
            onClick={()=>view.detail(job)}>全名</button>
        </div>;
      })}
      {removed.map((key,i)=><div key={i} className="resume-binding-option" hidden={!reviewing}>
        <div><strong>{key}</strong><small className="resume-bound-tag">待解除</small></div>
      </div>)}
      <p className="resume-binding-empty" hidden={anyShown}>{anyShown?'':empty}</p>
      {!items.length&&<div className="resume-job-empty-actions"><a href="/opportunities">前往岗位池</a></div>}
    </div>
    {createPortal(<button type="button" className="resume-primary" disabled={saving||!changed||view.busy()}
      onClick={save}>{saving?'保存中…':'保存关联'}</button>,dialog.footer)}
  </>;
}

export function mountResumeBindings(dialog:LibraryDialog,view:Binding) {
  const {d,footer}=dialog;
  const count=document.createElement('output');
  count.className='resume-binding-count';
  count.setAttribute('aria-live','polite');
  footer.prepend(count);
  const cancel=footer.querySelector('button')!;
  const close=d.querySelector<HTMLButtonElement>('header>button')!;
  const dismiss=()=>{if(!view.busy())d.close();};
  close.onclick=cancel.onclick=dismiss;
  d.addEventListener('cancel',e=>{e.preventDefault();dismiss();});
  mountDialogParts(dialog,<BindingForm view={view} slots={{dialog,count,cancel,close}}/>,null);
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    if(d.open)d.style.height=Math.ceil(d.getBoundingClientRect().height)+'px';
  }));
}
