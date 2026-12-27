import {mountView} from './mount-rows';
import type {CalendarRow as Item} from './career-contract';

interface Schedule {
  item: Item | null;
  choices: {key:string; company?:string; title:string}[];
  jobKey: string;
  date: string;
  type: string;
  stageId: string | null;
  types: Record<string,string>;
  scoped: boolean;
}

function Fields({item, choices, jobKey, date, type, stageId, types, scoped}: Schedule) {
  const current = choices.find(j=>j.key===jobKey) ?? choices.find(j=>
    j.key==='o:'+item?.jobOpportunityId || j.key==='w:'+item?.workspaceId);
  const historical = !!item && !current && !!(item.jobOpportunityId || item.workspaceId);
  const key = current?.key ?? (historical ? '__historical__' : '');
  const locked = !!item && item.origin!=='todo';
  const when = item?.dueAt?.includes('T') ? new Date(item.dueAt) : null;
  const minute = when ? [when.getHours(),when.getMinutes()].map(v=>String(v).padStart(2,'0')).join(':') : '';
  // Set live values only. Native pickers and the drawer restore drafts after mount.
  const initial = (value:string) => (el:HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement|null) => {
    if(el) el.value=value;
  };
  return <>
    <label>安排标题<input type="text" required maxLength={200} ref={initial(item?.title ?? '')}/></label>
    <div className="career-fields">
      <label>事项类型<select aria-label="事项类型" disabled={!!stageId} ref={initial(item?.type ?? type)}>
        {Object.entries(types).map(([id,name])=><option key={id} value={id}>{name}</option>)}
      </select></label>
      <label>关联岗位{scoped && !stageId && !locked &&
        <input type="search" maxLength={200} placeholder="搜索岗位或公司" aria-label="搜索关联岗位"/>}
        <select aria-label="关联岗位" disabled={!!stageId || locked} ref={initial(key)}>
          <option value="">不关联岗位</option>
          {choices.map(j=><option key={j.key} value={j.key}>{[j.company,j.title].filter(Boolean).join(' · ')}</option>)}
          {historical && <option value="__historical__">{item.jobTitle+'（岗位已移除）'}</option>}
        </select>
      </label>
      <label>日期<input type="date" ref={initial(date)}/></label>
      <label>时间<input type="time" ref={initial(minute)}/></label>
    </div>
    {locked && <p className="hint">日历调整不改写申请或岗位历史。</p>}
    <label className="schedule-note-field">备注<textarea maxLength={item?.sourceNoteId ? 10000 : 2000} ref={initial(item?.note ?? '')}/></label>
    <button type="submit">保存安排</button>
  </>;
}

export function mountSchedule(form: HTMLFormElement, props: Schedule) {
  mountView(form,<Fields {...props}/>);
  return {
    title:form.querySelector<HTMLInputElement>('input[type=text]')!,
    category:form.querySelector<HTMLSelectElement>('select[aria-label="事项类型"]')!,
    job:form.querySelector<HTMLSelectElement>('select[aria-label="关联岗位"]')!,
    search:form.querySelector<HTMLInputElement>('input[type=search]'),
    dateInput:form.querySelector<HTMLInputElement>('input[type=date]')!,
    time:form.querySelector<HTMLInputElement>('input[type=time]')!,
    note:form.querySelector('textarea')!
  };
}
