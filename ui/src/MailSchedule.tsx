import {createRef, type Ref} from 'react';
import type {MailTime} from '../../app/mail-suggestions.mjs';
import type {stageTime, localMinute, scheduleDueAt} from '../../app/public/stage-time.mjs';
import {mountView} from './mount-rows';

interface Round {
  id: string;
  label: string;
  type: string;
  time: Pick<ReturnType<typeof stageTime>, 'version'>;
}

interface Letter {
  id: string;
  subject: string;
  type: string;
  receivedAt: string;
  timeEvidence?: Partial<MailTime> | null;
  timeElapsed?: boolean;
  links?: string[];
  stages?: Round[];
  linkedTodoRevision?: number | null;
}

interface Clock {
  localMinute: typeof localMinute;
  scheduleDueAt: typeof scheduleDueAt;
}

function suggestion(mail: Letter, local: Clock['localMinute']) {
  const e = mail.timeEvidence;
  const note = mail.links?.join('\n') ?? '';
  const purpose = e?.purpose === 'unknown' ? '' : e?.purpose ?? '';
  const instant = e?.time && e.offsetMinutes != null
    ? Date.parse(e.date + 'T' + e.time + ':00Z') - e.offsetMinutes * 60000 : undefined;
  if (mail.timeElapsed || (instant !== undefined && Number.isFinite(e?.offsetMinutes) && instant <= Date.now())) {
    return {date: '', time: '', purpose: '', note: '', help: '邮件中的时间已过，请核对后重新填写。'};
  }
  if (e?.zoneNeedsConfirmation) {
    return {date: '', time: '', purpose, note, help: '邮件时区未确认，请核对后选择本地时间。'};
  }
  if (e?.purpose === 'unknown') {
    return {date: '', time: '', purpose, note, help: '时间用途未确认，请核对后填写。'};
  }
  if (instant !== undefined) {
    const original = new Date(instant).toISOString();
    const minute = local(original);
    return {date: minute.slice(0, 10), time: minute.slice(11), purpose, note, original};
  }
  return {date: e?.date ?? '', time: e?.time ?? '', purpose, note};
}

// The drawer can restore drafts after mount. Only initialize the live values.
const initial = (value: string) => (el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null) => {
  if (el) el.value = value;
};

function MailFields({mail, defaults, scope}: {
  mail: Letter;
  defaults: ReturnType<typeof suggestion>;
  scope: Ref<HTMLParagraphElement>;
}) {
  const type = mail.type === 'interview' ? 'interview' :
    ['assessment','written_test'].includes(mail.type) ? 'assessment' : 'todo';
  return <>
    <label>事项标题<input type="text" aria-label="事项标题" required ref={initial(mail.subject.slice(0, 150))}/></label>
    <label>事项类型<select aria-label="事项类型" ref={initial(type)}>
      <option value="interview">面试</option><option value="assessment">笔试 / 测评</option>
      <option value="followup">投递跟进</option><option value="todo">普通待办</option>
    </select></label>
    <div className="mail-field-pair">
      <label>日期<input type="date" aria-label="日期" ref={initial(defaults.date)}/></label>
      <label>时间<input type="time" aria-label="时间" ref={initial(defaults.time)}/></label>
    </div>
    <label hidden={!mail.stages?.length}>对应轮次<select aria-label="对应轮次" ref={initial('')}>
      <option value="">只安排日程</option>
      {mail.stages?.map(row => <option key={row.id} value={row.id}>{row.label}</option>)}
    </select></label>
    <label>时间用途<select aria-label="时间用途" ref={initial(defaults.purpose)}>
      <option value="">请选择</option><option value="start">开始时间</option><option value="deadline">截止时间</option>
    </select></label>
    <label>地点 / 链接 / 准备事项<textarea aria-label="地点 / 链接 / 准备事项" maxLength={1500} ref={initial(defaults.note)}/></label>
    {defaults.help && <p className="mail-helper">{defaults.help}</p>}
    <p className="mail-helper" ref={scope}>本次仅更新本轮开始时间。</p>
    <p className="mail-helper">{'时区：' + Intl.DateTimeFormat().resolvedOptions().timeZone}</p>
  </>;
}

export function mountMailSchedule(form: HTMLFormElement, mail: Letter, clock: Clock) {
  const defaults = suggestion(mail, clock.localMinute);
  const knownReceived = Number.isFinite(Date.parse(mail.receivedAt));
  const scope = createRef<HTMLParagraphElement>();
  mountView(form, <MailFields mail={mail} defaults={defaults} scope={scope}/>);
  const title = form.querySelector<HTMLInputElement>('input[type=text]')!;
  const day = form.querySelector<HTMLInputElement & {calendarCanClear(): boolean}>('input[type=date]')!;
  const time = form.querySelector<HTMLInputElement>('input[type=time]')!;
  const kind = form.querySelector<HTMLSelectElement>('select[aria-label="事项类型"]')!;
  const stage = form.querySelector<HTMLSelectElement>('select[aria-label="对应轮次"]')!;
  const purpose = form.querySelector<HTMLSelectElement>('select[aria-label="时间用途"]')!;
  const note = form.querySelector('textarea')!;
  const selected = () => mail.stages?.find(row => row.id === stage.value);
  const isStart = () => !!stage.value && purpose.value === 'start';
  day.calendarCanClear = () => !time.value;

  function bind(submit: HTMLButtonElement) {
    function update() {
      const start = isStart();
      title.closest('label')!.hidden = note.closest('label')!.hidden = start;
      title.required = !start;
      for (const [input, name] of [[day, '日期'], [time, '时间']] as const) {
        const label = start ? name + '（必填）' : name;
        input.required = start;
        input.closest('label')!.firstChild!.textContent = label;
        input.setAttribute('aria-label', label);
      }
      scope.current!.hidden = !start;
      submit.textContent = start ? '更新本轮开始时间' : '保存安排';
    }
    stage.onchange = () => {
      const round = selected();
      if (round) kind.value = round.type;
      update();
    };
    kind.onchange = () => {
      if (stage.value && selected()?.type !== kind.value) stage.value = '';
      update();
    };
    purpose.onchange = update;
    update();
  }

  function payload() {
    if (time.value && !day.value) throw Error('有具体时间时请填写日期。');
    if (stage.value && !purpose.value) throw Error('请选择开始时间或截止时间。');
    if (isStart() && !knownReceived) throw Error('邮件收件时间未记录，暂不能更新轮次开始时间。可选择“只安排日程”。');
    if (isStart() && (!day.value || !time.value)) throw Error('本轮开始时间需选择完整日期和分钟。');
    const round = selected();
    return {
      mailId: mail.id, title: title.value, type: kind.value,
      ...(stage.value ? {
        stageId: stage.value, timePurpose: purpose.value, timeVersion: round!.time.version,
        ...(mail.linkedTodoRevision ? {todoRevision: mail.linkedTodoRevision} : {})
      } : purpose.value ? {timePurpose: purpose.value} : {}),
      ...(day.value ? {dueAt: clock.scheduleDueAt(day.value, time.value, defaults.original)} : {}),
      ...(note.value.trim() ? {note: note.value.trim()} : {})
    };
  }

  return {
    bind, payload,
    message: () => isStart() ? '轮次开始时间已更新' : day.value ? '日程已安排' : '待办已保存'
  };
}
