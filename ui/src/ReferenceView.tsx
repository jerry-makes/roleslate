import {Fragment,createRef,type RefObject} from 'react';
import {mountView} from './mount-rows';
import {searchTextParts} from '../../app/public/search-highlight.mjs';

export interface Choice {
  title: string;
  description?: string;
  group?: string;
  sourceId?: string;
  photo?: string;
  check?: HTMLInputElement;
  referenced?: boolean;
  replace?: boolean;
}

export function Highlight({text, query}: {text: string; query: string}) {
  return searchTextParts(text, query).map((part,i)=>part.match ?
    <mark className="workbench-search-match" key={i}>{part.text}</mark> : part.text);
}

function Description({choice,query}: {choice: Choice; query: string}) {
  const description = choice.description ?? '';
  const pieces = description.match(/^当前简历：([\s\S]*?)\n我的经历：([\s\S]*)$/);
  return <>
    <h3><Highlight text={choice.title} query={query}/></h3>
    {pieces ? <div className="resume-reference-diff">
      {['当前简历','我的经历'].map((title,i)=>{
        const text = pieces[i+1];
        return <section key={title}>
          <h4>{title}</h4>
          <p><Highlight text={text || '未填写'} query={text ? query : ''}/></p>
        </section>;
      })}
    </div> : <p><Highlight text={description} query={query}/></p>}
    {choice.photo && <img src={choice.photo} alt="来源照片" className="resume-reference-avatar"/>}
  </>;
}

interface Choices {
  choices: Choice[];
  visible: Choice[];
  query: string;
  connect(row: HTMLDivElement, button: HTMLButtonElement, choice: Choice, index: number): void;
}

function Rows({choices,visible,query,connect}: Choices) {
  let group: string | undefined;
  return visible.map((choice,index)=>{
    const heading = choice.group && group!==choice.group;
    if (heading) group=choice.group;
    const locked = !choice.check && choice.referenced && choice.sourceId;
    const source = choices.indexOf(choice);
    return <Fragment key={index}>
      {heading && <h3 className="resume-reference-group">{group}</h3>}
      <div className={'resume-reference-row'+(choice.check?.checked ? ' is-selected' : '')}
        data-source-id={locked || undefined} ref={row=>{
          if (!row) return;
          // Reuse the controller's native checkbox across filtering and selection changes.
          if (choice.check) row.prepend(choice.check);
          connect(row,row.querySelector('button')!,choice,index);
        }}>
        {locked && <input type="checkbox" ref={el=>{if(el) el.checked=true;}} disabled aria-label={'已引用 '+choice.title}/>}
        <button type="button" data-choice={source}><Highlight text={choice.title} query={query}/></button>
        {choice.referenced ? <small>已引用</small> : choice.replace ? <small>可更新</small> : null}
      </div>
    </Fragment>;
  });
}

function SelectionToolbar({label,search,toggle}:{
  label:string;
  search:RefObject<HTMLInputElement | null>;
  toggle:RefObject<HTMLButtonElement | null>;
}) {
  return <>
    <label className="resume-reference-search">{label}<input type="search" placeholder="名称或内容" aria-label={label} ref={search}/></label>
    <button type="button" className="secondary" aria-pressed="false" ref={toggle}>只看已选</button>
  </>;
}

function toolbar(host:HTMLElement,label:string) {
  const search=createRef<HTMLInputElement>();
  const toggle=createRef<HTMLButtonElement>();
  const dispose=mountView(host,<SelectionToolbar label={label} search={search} toggle={toggle}/>);
  return {search:search.current!, toggle:toggle.current!, dispose};
}

export const referenceView = {
  toolbar,
  rows: (host: HTMLElement, view: Choices) => mountView(host,<Rows {...view}/>),
  preview: (host: HTMLElement, choice: Choice, query: string) => mountView(host,<Description choice={choice} query={query}/>)
};
