import {mountView} from './mount-rows';

interface ReviewIndex {
  edits:{title:string; adopt:boolean}[];
  selected:number;
  visit(index:number):void;
}

type Field = ReturnType<typeof import('../../app/public/experience-fields.mjs').experienceLayout>['fields'][number];
type Binding = {
  fields:Field[];
  changed(input:HTMLInputElement):void;
  ongoing(checked:boolean, end:HTMLInputElement):void;
};

function ReviewField({field,changed,ongoing}: Omit<Binding,'fields'> & {field:Field}) {
  const {key,label} = field;
  const month = ['start','end','expectedGraduation'].includes(key);
  const control = <input name={key} aria-label={label} data-meta="" maxLength={500}
    id={key==='end' ? 'organizer-end-month' : undefined}
    data-calendar-kind={month ? 'month' : undefined}
    ref={input=>{if(input)input.oninput=()=>changed(input);}}/>;
  if(key!=='end')return <label>{label}{control}</label>;
  return <div className="book-end-field">
    <div className="book-date-heading">
      <label htmlFor="organizer-end-month">{label}</label>
      <label className="book-ongoing">
        <input type="checkbox" data-organizer-ongoing="" ref={check=>{
          if(check)check.onchange=()=>ongoing(check.checked,check.closest('.book-end-field')!.querySelector<HTMLInputElement>('[name=end]')!);
        }}/>至今
      </label>
    </div>
    {control}
  </div>;
}

export const reviewView = {
  index(host:HTMLElement,{edits,selected,visit}:ReviewIndex) {
    return mountView(host,edits.map((edit,i)=>
      <button type="button" key={i} data-review-nav={i} className={i===selected?'selected':undefined}
        ref={button=>{if(button)button.onclick=()=>visit(i);}}>
        {edit.title+(edit.adopt?'':'（暂不采用）')}
      </button>));
  },
  kinds(host:HTMLElement, kinds:Record<string,string>, current:string, change:(key:string)=>void) {
    return mountView(host,Object.entries(kinds).map(([key,name])=>
      <button key={key} type="button" className={key===current?'selected':undefined} aria-pressed={key===current}
        ref={button=>{if(button)button.onclick=()=>change(key);}}>{name}</button>));
  },
  fields(host:HTMLElement,{fields,changed,ongoing}:Binding) {
    return mountView(host,fields.map(field=>
      <ReviewField key={field.key} field={field} changed={changed} ongoing={ongoing}/>));
  }
};
