import {useLayoutEffect, useRef} from 'react';
import {mountView} from './mount-rows';

interface AnswerFields {
  education: {known: string; id: string}[];
  heading?: string;
  duration: boolean;
  proactive: boolean;
  previousChoice?: string;
  previousRawText?: string;
  fromHistory(): boolean;
  skip(): void;
}
type Controls = {educationSelect: HTMLSelectElement; select: HTMLSelectElement; text: HTMLTextAreaElement};

// Keep the fields uncontrolled. The host's native submit, validation and
// draft handlers read them synchronously, including during navigation.
function Fields({form,fields,ready}: {form: HTMLFormElement; fields: AnswerFields; ready(c: Controls): void}) {
  const school=useRef<HTMLSelectElement>(null);
  const answer=useRef<HTMLSelectElement>(null);
  const fact=useRef<HTMLTextAreaElement>(null);
  const {education,heading,duration,proactive,previousChoice,previousRawText,fromHistory,skip}=fields;
  const options=education.length ? [['yes','是，全日制'],['no','否'],['unknown','暂不确定']]
    : duration ? [['yes','是'],['no','否'],['unknown','不确定']]
    : [['facts','补充相关事实'],['none',proactive?'没有这部分经历':'没有相关经历'],['unknown','暂不确定']];

  useLayoutEffect(()=>{
    const select=answer.current!,text=fact.current!;
    function displayText() {
      text.closest('label')!.hidden=select.value!=='facts';
      text.required=select.value==='facts';
    }
    function restoreAnswer() {
      if(!fromHistory()||form.dataset.historyEdited!==undefined||!previousChoice||
        ![...select.options].some(option=>option.value===previousChoice))return;
      select.value=previousChoice;
      text.value=previousRawText??'';
      displayText();
    }
    select.onchange=displayText;
    restoreAnswer();
    const disclosure=previousChoice ? form.closest('details') : null;
    disclosure?.addEventListener('toggle',restoreAnswer);
    ready({educationSelect:school.current!,select,text});
    return ()=>{
      disclosure?.removeEventListener('toggle',restoreAnswer);
      select.onchange=null;
    };
  },[form,fromHistory,previousChoice,previousRawText,ready]);

  return <>
    <label hidden={!education.length}>对应教育经历<select ref={school} aria-label="对应教育经历">
      {education.map((row,i)=><option key={i} value={row.id}>{row.known}</option>)}
    </select></label>
    {heading!==undefined && <h4>{heading}</h4>}
    <label>回答方式<select ref={answer} aria-label="回答方式" required>
      <option value="">请选择</option>
      {options.map(([value,label])=><option key={value} value={value}>{label}</option>)}
    </select></label>
    <label hidden>补充事实<textarea ref={fact} aria-label="补充事实" rows={3} placeholder="写下你做过的事"/></label>
    <div className="actions">
      <button className="primary small" type="submit">提交回答</button>
      {!proactive && <button className="secondary small" type="button" onClick={skip}>稍后再说</button>}
    </div>
  </>;
}

export function mountAnalysisAnswer(form: HTMLFormElement, fields: AnswerFields) {
  let controls!: Controls;
  mountView(form,<Fields form={form} fields={fields} ready={refs=>{controls=refs;}}/>);
  return controls;
}
