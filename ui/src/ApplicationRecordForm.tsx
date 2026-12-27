import type {ReactNode} from 'react';
import type {minutePicker} from '../../app/public/minute-picker.mjs';
import type {CurrentApplication, EditorState, EventRow, Mutation} from '../application-record-editor';
import {mountView} from './mount-rows';

export type RecordPage = {kind:'details'|'next'|'closure'} | {kind:'event'; item:EventRow|null};

type GroupProps = {name:string; paired?:boolean; children?:ReactNode};
type FieldProps = {
  name:string;
  type?:'text'|'url'|'textarea';
  maxLength:number;
  placeholder:string;
  required?:boolean;
};
type Choice = [value:string, label:string];

function Group({name, paired, children}:GroupProps) {
  return <section className={'record-field-group' + (paired ? ' record-field-pair' : '')}
    role="group" aria-label={name}>{children}</section>;
}

function Field({name, type='text', ...limits}:FieldProps) {
  return <label>{name}{type === 'textarea'
    ? <textarea aria-label={name} {...limits}/>
    : <input aria-label={name} type={type} {...limits}/>}</label>;
}

function Options({name, choices, required}: {name:string; choices:Choice[]; required?:boolean}) {
  return <label>{name}<select aria-label={name} required={required}>
    {choices.map(([value,label]) => <option key={value} value={value}>{label}</option>)}
  </select></label>;
}

const events:Choice[] = [['note','重要记录'],['assessment','笔试 / 测评'],['interview','面试'],['offer','Offer']];
const reasons:Choice[] = [
  ['withdrawn','主动放弃'], ['rejected','被拒绝'], ['position_closed','招聘结束'],
  ['no_response','长期无反馈'], ['other','其他'],
];

// Render the structure once. The native controls retain focus, browser validation,
// and their live values across queued writes and restoration of a paused draft.
export function mountRecordForm(body:HTMLElement, page:RecordPage, app:CurrentApplication,
  state:EditorState, autosave:boolean, picker:typeof minutePicker):()=>Mutation {
  function render(children:ReactNode) {
    state.dispose = mountView(body, children);
  }
  function control(name:string, initial='') {
    const field = body.querySelector<HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement>(
      `:is(input,textarea,select)[aria-label="${name}"]`)!;
    field.value = initial;
    return field;
  }
  function time(group:string, label:string, value:string|null) {
    const host = body.querySelector<HTMLElement>(`section[aria-label="${group}"]`)!;
    state.time = value;
    state.pickers.push(picker(host,{label,value,onChange:v=>{
      state.time = v;
      host.dispatchEvent(new Event('input',{bubbles:true}));
    }}));
  }
  switch (page.kind) {
    case 'details': {
      render(<>
        <Group name="投递链接"><Field name="投递链接" type="url" maxLength={2000} placeholder="https://"/></Group>
        <Group name="申请备注"><Field name="申请备注" type="textarea" maxLength={10000} placeholder="填写本次投递需要保留的信息"/></Group>
      </>);
      const url = control('投递链接', app.application_url ?? '');
      const notes = control('申请备注', app.notes);
      return () => ({operation:'record_details', data:{application_url:url.value,notes:notes.value}});
    }
    case 'next': {
      render(<>
        <Group name="下一步行动"><Field name="下一步行动" maxLength={500} placeholder="例如：确认面试安排"/></Group>
        <Group name="安排时间"/>
      </>);
      const text = control('下一步行动',app.next_action);
      time('安排时间','安排时间',app.next_action_due_at);
      // An empty action clears its date in the store. Keep an incomplete pair in the editor.
      state.validate = () => {
        text.required = !!state.time;
        text.setCustomValidity(state.time && !text.value.trim() ? '请填写下一步行动，或清除安排时间。' : '');
      };
      body.addEventListener('input',state.validate);
      state.validate();
      return () => ({operation:'next_action', data:{text:text.value, due_at:state.time}});
    }
    case 'closure': {
      state.force = true;
      render(<Group name="结束原因">
        <Options name="结束原因" choices={autosave ? [['','选择结束原因'],...reasons] : reasons} required={autosave}/>
      </Group>);
      const reason = control('结束原因', autosave ? '' : 'withdrawn');
      return () => ({operation:'status',data:{status:'closed',closed_reason:reason.value}});
    }
    case 'event': {
      const {item} = page;
      const key = item && ['start','status','stage_result','journey'].includes(item.type);
      const schedule = key ? '记录时间' : '链接与安排';
      render(<>
        {!key && <Group name="记录信息" paired={!item}>
          {!item && <Options name="记录类型" choices={events}/>}
          <Field name="记录标题" maxLength={200} required placeholder="例如：收到笔试通知"/>
        </Group>}
        <Group name="记录备注"><Field name="记录备注" type="textarea" maxLength={2000} placeholder="进展、反馈或沟通要点"/></Group>
        <Group name={schedule}>
          {!key && <Field name="记录链接" type="url" maxLength={2000} placeholder="https://"/>}
        </Group>
      </>);
      const kind = !item ? control('记录类型','note') : null;
      const title = !key ? control('记录标题',item?.title ?? '') : null;
      const note = control('记录备注',item?.note ?? '');
      const url = !key ? control('记录链接',item?.metadata?.url ?? '') : null;
      state.mustKeepTime = !!key;
      time(schedule, key ? '记录时间' : '安排时间', key ? item.occurred_at : item?.metadata?.calendar_scheduled_at ?? null);
      return () => {
        if (key && !state.time && !autosave) throw Error('关键进展记录需要保留时间。');
        return {operation:item ? 'edit_event' : 'add_event',data:{
          ...(item ? {event_id:item.id} : {type:kind!.value}),
          ...(title ? {title:title.value} : {}), note:note.value, ...(url ? {url:url.value} : {}),
          ...(state.time || item ? {occurred_at:key ? state.time : state.time ?? item!.occurred_at} : {}),
          ...(!key ? {due_at:state.time} : {}),
        }};
      };
    }
  }
}
