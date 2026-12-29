import {titleMatches, titleText} from './TitleFlow';
import {Wayfinding, type MarkName} from './Wayfinding';
import {FactCorrections} from './FactCorrections';
import {Fragment} from 'react';
import {mountView} from './mount-rows';

import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import {savedFor,retainedFor,notebookView,directionSummary,removal,type Direction,type Fact,type Entry} from './direction-records';

interface IndexProps {
  rows: Entry[];
  selectedId: string | null;
  busy: boolean;
  empty: string;
  summary(d: Direction): string;
  titleParts(text: string): {text: string; match: boolean}[];
  overflow(control: HTMLElement, text: HTMLElement): void;
  select(entry: Entry, button: HTMLButtonElement): void;
}

function IndexEntry({entry,view}: {entry: Entry; view: IndexProps}) {
  const {direction,saved}=entry;
  const summary=view.summary(direction);
  return <button type="button" className="roles-direction-item" data-direction-id={direction.id}
    aria-pressed={direction.id===view.selectedId} disabled={view.busy}
    ref={b=>{
      if(!b)return;
      b.onclick=()=>view.select(entry,b);
      view.overflow(b,b.querySelector('strong')!);
    }}>
    <span className="roles-index-title">
      <strong>{titleMatches(view.titleParts(direction.name))}</strong>
      {saved && <span className="roles-saved-badge">已保存</span>}
    </span>
    <small className="opportunity-clamp">{titleMatches(view.titleParts(saved?summary:'本次探索：'+summary))}</small>
  </button>;
}

function mountIndex(host: HTMLElement, view: IndexProps) {
  const empty=<section className="roles-index-empty">
    <span className="roles-index-empty-mark" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M5 3h14v18H5zM8 8h8M8 12h8M8 16h5"/>
      </svg>
    </span>
    <strong>{view.empty}</strong>
  </section>;
  return mountView(host,view.rows.length ? view.rows.map((entry,i)=>
    <IndexEntry key={i} entry={entry} view={view}/>) : empty);
}

function Items({values}: {values: string[]}) {
  return <ul className="roles-text-list">{values.map((value,i)=><li key={i}>{value}</li>)}</ul>;
}

function Topic({title,mark,values}: {title: string; mark: MarkName; values?: string[]}) {
  if(!values?.length)return null;
  return <section className="roles-document-section">
    <h3><Wayfinding name={mark}/>{title}</h3>
    {title==='下一步' && values.length===1 ? <p className="roles-next-step">{values[0]}</p> : <Items values={values}/>}
  </section>;
}

function Quote({fact,text}: {fact?: Fact; text: string}) {
  return <div className="roles-source-row">
    {fact?.experience_title ? <h4>{fact.experience_title}</h4> : null}
    <blockquote>{text}</blockquote>
  </div>;
}

function Report({entry}: {entry: Entry}) {
  const d=entry.direction;
  const facts=d.dependencies?.evidence??[];
  const supported=new Set(d.supporting_evidence_ids??[]);
  const known=facts.filter(f=>supported.has(f.id));
  const skills=[...new Set((d.dependencies?.skills??[]).map(item=>item.name))];
  const printed=new Set(known.map(f=>f.id));
  // Only a complete, verbatim quote accounts for the underlying source fact.
  const gaps=(d.explicit_gaps??[]).map((gap,i)=>{
    const fact=facts.find(item=>item.id===gap.evidence_id);
    const text=gap.source_quote;
    const repeat=fact && printed.has(fact.id) && fact.raw_text===text;
    if(text && fact && text===fact.raw_text)printed.add(fact.id);
    return <Fragment key={i}>
      {gap.description && gap.description!==text ? <p>{gap.description}</p> : null}
      {text && !repeat ? <Quote fact={fact} text={text}/> : null}
    </Fragment>;
  });
  const remaining=facts.filter(item=>!printed.has(item.id));
  const notes=entry.saved?.notes??entry.retained?.notes??d.notes;
  return <>
    <p className="roles-document-lead">{d.overview}</p>
    <Topic mark="jobs" title="这个方向做什么" values={d.typical_work}/>
    <Topic mark="opportunities" title="为什么值得了解" values={d.why_explore?.map(why=>why.basis==='interest'?'你主动想了解：'+why.text:why.text)}/>
    <div className="roles-evidence-columns">
      {known.length||skills.length ? <section className="roles-document-section">
        <h3><Wayfinding name="foundation"/>已有基础</h3>
        {known.map((f,i)=><Quote key={i} fact={f} text={f.raw_text}/>)}
        {skills.length ? <><h4>技能声明</h4><Items values={skills}/></> : null}
      </section> : null}
      <Topic mark="verify" title="还需要验证" values={d.unknown_or_to_validate}/>
    </div>
    {gaps.length ? <section className="roles-document-section"><h3><Wayfinding name="verify"/>明确提到的缺口</h3>{gaps}</section> : null}
    {remaining.length ? <section className="roles-document-section">
      <h3><Wayfinding name="materials"/>原始经历依据</h3>
      {remaining.map((f,i)=><Quote key={i} fact={f} text={f.raw_text}/>)}
    </section> : null}
    <Topic mark="follow" title="下一步" values={d.next_steps}/>
    {d.context ? <Topic mark="events" title="当时的探索背景" values={[d.context]}/> : null}
    {notes ? <section className="roles-document-section">
      <h3><Wayfinding name="notes"/>探索备注</h3><p className="roles-note-summary">{notes}</p>
    </section> : null}
  </>;
}

interface DetailProps {
  entry: Entry;
  corrections?: Direction['factChanges'];
  overflow(title: HTMLElement): void;
  openJD(): void;
  save(): void;
  revoke(): void;
  explore(): void;
  remove(): void;
}

function mountDetail(host: HTMLElement, controls: DetailProps) {
  const {entry,corrections}=controls;
  const {direction:d,saved}=entry;
  const link='/opportunities?'+new URLSearchParams({q:d.name,from:'direction'});
  function button(label: string, action: ()=>void, style='') {
    return <button type="button" className={style||undefined} ref={b=>{if(b)b.onclick=action;}}>{label}</button>;
  }
  return mountView(host,<>
    <header className="roles-document-identity">
      <div className="opportunity-full-title">
        <h2 className="opportunity-clamp" ref={n=>{if(n)controls.overflow(n);}}>{titleText(d.name)}</h2>
        {d.name.length>80 && <button type="button" className="compact" aria-expanded="false" ref={b=>{
          if(b)b.onclick=()=>{
            const open=b.getAttribute('aria-expanded')!=='true';
            b.previousElementSibling!.classList.toggle('opportunity-clamp',!open);
            b.setAttribute('aria-expanded',String(open));
            b.textContent=open?'收起名称':'展开完整名称';
          };
        }}>展开完整名称</button>}
      </div>
    </header>
    <div className="roles-result-actions">
      <a className="ui-action-link ui-primary primary" href={link}>去岗位池找</a>
      {button('粘贴岗位验证',controls.openJD,'secondary')}
      {saved ? button('取消保存',controls.revoke,'secondary') : button('保存方向',controls.save,'secondary')}
      {saved?.stale&&!d.stale && button('更新已保存方向',controls.save)}
      {d.stale && button('重新探索',controls.explore,'compact')}
      {button('删除方向',controls.remove,'danger roles-remove-action')}
    </div>
    {corrections ? <>
      <section className="fact-correction-panel roles-document-section">
        <FactCorrections changes={corrections}/>
      </section>
      <details className="roles-document-section">
        <summary>查看当时的方向报告</summary>
        <Report entry={entry}/>
      </details>
    </> : <Report entry={entry}/>}
  </>);
}

const focusOptions=['了解日常工作','梳理经历依据','明确验证行动'];

function mountFocusChoices(host: HTMLElement) {
  const root=createRoot(host);
  let selected='';
  // Keep focus on the same native button while the draft is edited and
  // whenever the drawer restores the previous value after discard.
  function select(value: string) {
    selected=value;
    flushSync(()=>root.render(focusOptions.map(option=>
      <button key={option} type="button" className="compact" aria-pressed={value===option}
        ref={button=>{if(button)button.onclick=()=>select(selected===option?'':option);}}>
        {option}
      </button>
    )));
  }
  select('');
  return {get value(){return selected;},select};
}

export const directionViews={mountIndex,mountDetail,mountFocusChoices,savedFor,retainedFor,notebookView,directionSummary,removal};
