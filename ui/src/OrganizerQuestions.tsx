import {createRef} from 'react';
import type {Group, Owner} from '../../app/public/organization-questions.mjs';
import {mountView} from './mount-rows';

const shortQuestionFields = new Set<string | undefined>(['institution','role','start','end','major','degree','location']);

interface Questions {
  pending: Group[];
  owners: Owner[];
  layout: 'cards' | 'sheet';
  busy: boolean;
  read(group: Group): string;
  write(group: Group, answer: string): void;
  dropdownChevron(): SVGElement;
}

interface Row {
  group: Group;
  index: number;
  options: Questions;
}

function bind(group: Group, options: Questions, value: string) {
  return (field: HTMLInputElement | HTMLTextAreaElement | null) => {
    if (!field) return;
    // Values live in the existing checkpoint map. Keep the native default
    // value empty and preserve the order of input and draft change events.
    field.value = value;
    field.oninput = () => options.write(group, field.value);
  };
}

function SheetRow({group, index, options}: Row) {
  const id = 'book-organizer-answer-' + index;
  const saved = options.read(group);
  const short = shortQuestionFields.has(group.field) && !/[\r\n]/.test(saved);
  const month = group.field === 'start' || group.field === 'end' || group.field === 'expectedGraduation';
  const source = createRef<HTMLDetailsElement>();
  const props = {
    id, ref:bind(group,options,saved),
    'data-question':group.question, 'data-question-key':group.key,
  };
  return <div className="sheet-row">
    <div className="sheet-fields">
      <label htmlFor={id}>{group.displayQuestion ?? group.question}</label>
      {short
        ? <input {...props} data-calendar-kind={month?'month':undefined}/>
        : <textarea {...props} rows={2}/>}
      {group.source_quote && <button type="button" className="small sheet-source-toggle"
        aria-expanded="false" aria-controls={id+'-source'} ref={button=>{
          if (!button) return;
          button.append(options.dropdownChevron());
          button.onclick=()=>{
            const details = source.current!;
            details.open = !details.open;
            button.setAttribute('aria-expanded',String(details.open));
          };
        }}>查看原文</button>}
    </div>
    {group.source_quote && <details className="sheet-source" id={id+'-source'} ref={source}>
      <summary hidden>查看原文</summary>
      <blockquote>{group.source_quote}</blockquote>
    </details>}
  </div>;
}

function keepTitleVisible(event: FocusEvent) {
  const target = event.target as HTMLElement;
  const group = target.closest<HTMLElement>('.sheet-group');
  const title = group?.querySelector<HTMLElement>('.sheet-title');
  if (!group || !title) return;
  const scroll = (event.currentTarget as HTMLFormElement).closest('.dialog-body');
  if (!scroll) return;
  group.style.setProperty('--sheet-heading-height', title.offsetHeight+'px');
  const top=target.getBoundingClientRect().top, limit=title.getBoundingClientRect().bottom+6;
  if (top<limit) scroll.scrollTop-=limit-top;
}

function Sheet({options}: {options:Questions}) {
  const byOwner = new Map<string,Row[]>();
  for (const [index,group] of options.pending.entries()) {
    let rows = byOwner.get(group.experienceId);
    if (!rows) {
      rows=[];
      byOwner.set(group.experienceId,rows);
    }
    rows.push({group,index,options});
  }
  return <form className="question-sheet" aria-label="补充关键信息" ref={form=>{
    if (!form) return;
    form.onsubmit=event=>event.preventDefault();
    form.addEventListener('focusin',keepTitleVisible);
    return ()=>form.removeEventListener('focusin',keepTitleVisible);
  }}>
    {Array.from(byOwner,([id,rows])=>{
      const owner=options.owners.find(item=>item.id===id);
      return <section key={id} className="sheet-group">
        {owner && <h3 className="sheet-title">{owner.title}</h3>}
        {rows.map(row=><SheetRow {...row} key={row.index}/>)}
      </section>;
    })}
  </form>;
}

function Card({group,options}: Pick<Row,'group'|'options'>) {
  const owner=options.owners.find(item=>item.id===group.experienceId);
  return <section className="book-question">
    {owner && <p className="book-caption">{owner.title}</p>}
    <h3>{group.displayQuestion}</h3>
    {group.source_quote && <blockquote>{group.source_quote}</blockquote>}
    <label>你的补充<textarea aria-label="你的补充" disabled={options.busy} rows={2}
      data-question={group.question} data-question-key={group.key}
      ref={bind(group,options,options.read(group))}/></label>
  </section>;
}

export function mountQuestions(host: HTMLElement, options: Questions) {
  return mountView(host,options.layout==='sheet'
    ? <Sheet options={options}/>
    : options.pending.map((group,index)=><Card key={index} group={group} options={options}/>));
}
