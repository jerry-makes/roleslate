import type {DocumentEdit} from '../../app/experience-document.mjs';
import {Fragment} from 'react';
import {mountView} from './mount-rows';

type Layout = ReturnType<typeof import('../../app/public/experience-fields.mjs').experienceLayout>;
type Field = Layout['fields'][number];
type Question = import('../experience-contract').Evidence;

interface Edit {
  draft: Required<Pick<DocumentEdit,'title'|'kind'|'details'|'content'>> & Pick<DocumentEdit,'confirmPending'>;
  layout: Layout;
  kinds: Record<string,string>;
  facts: Question[];
  normalize(month: string): string;
}

export type ExperienceDraft = Edit['draft'];

function Detail({field, draft, normalize}: Pick<Edit,'draft'|'normalize'> & {field: Field}) {
  const {key,label} = field;
  const raw = draft.details[key] ?? '';
  const period = key === 'start' || key === 'end';
  const value = period ? normalize(raw) : raw;
  const month = period && (!raw || /^\d{4}-\d{2}$/.test(value));
  const input = <input id={key==='end' ? 'book-end-month' : undefined}
    data-detail="" data-calendar-kind={period || key==='expectedGraduation' ? 'month' : undefined}
    name={key} aria-label={label} type={month ? 'month' : 'text'} maxLength={500} defaultValue={value}/>;
  if (key !== 'end') return <label>{label}{input}</label>;
  return <div className="book-end-field">
    <div className="book-date-heading">
      <label htmlFor="book-end-month">结束年月</label>
      <label className="book-ongoing"><input type="checkbox" name="ongoing" defaultChecked={raw==='至今'}/>至今</label>
    </div>
    {input}
  </div>;
}

function Editor({draft, layout, kinds, facts, normalize}: Edit) {
  const pending = facts.filter(f => f.state==='pending' || f.resumeReviewState==='needs_review');
  return <>
    <label>{layout.title}<input name="title" aria-label={layout.title} type="text" maxLength={500} defaultValue={draft.title}/></label>
    <div className="book-choices" role="group" aria-label="经历类型">
      {Object.entries(kinds).map(([id,name])=>
        <button key={id} type="button" className={draft.kind===id ? 'selected' : ''}
          data-book-action="edit-kind" data-kind={id} aria-pressed={draft.kind===id}>{name}</button>)}
    </div>
    <div className="book-fields">
      {layout.fields.map(field=><Detail key={field.key} field={field} draft={draft} normalize={normalize}/>)}
    </div>
    <label>经历内容<textarea name="content" rows={10} maxLength={100000}
      placeholder="记录你做过的事 每个要点换一行" defaultValue={draft.content.replace(/^\r?\n|^\r/,'')}/></label>
    {pending.length>0 && <section className="book-question">
      <h3>需要核对的内容</h3>
      {pending.map((fact,i)=><Fragment key={i}>
        <blockquote>{fact.organizationQuote ?? fact.sourceQuote ?? fact.text}</blockquote>
        {fact.question && <p>{fact.question}</p>}
      </Fragment>)}
      <label className="book-ongoing"><input type="checkbox" name="confirmPending" defaultChecked={!!draft.confirmPending}/>确认这段经历的待核对内容</label>
    </section>}
  </>;
}

export function mountExperienceEditor(host: HTMLFormElement, view: Edit) {
  return mountView(host,<Editor {...view}/>);
}
