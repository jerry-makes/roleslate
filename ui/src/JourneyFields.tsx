import {mountProgression} from './JourneyProgression';
import {mountView} from './mount-rows';
import type {EditorState} from './JourneyWrite';
import type {stageTime} from '../../app/public/stage-time.mjs';

type Choice = [value: string, label: string];
interface Field {
  title: string;
  options: Choice[];
  value: string;
  change(value: string): void;
}

function Field({title, options, value, change}: Field) {
  // The local form controller owns draft changes. An absent value must leave
  // the native select unselected, even when an option has disappeared.
  return <label>{title}<select aria-label={title} ref={control => {
    if (!control) return;
    control.value = value;
    control.onchange = () => change(control.value);
  }}>
    {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
  </select></label>;
}

type Applied = {
  state: Pick<EditorState, 'channel' | 'resumeChoice'>;
  snapshot: boolean;
  workspace?: {id: string; jdHash: string; variant?: {status: string} | null} | null;
  career: {
    resumeLinks: {workspaceId: string; resumeId: string; jdHash: string}[];
    resumes: {id: string; name: string}[];
  };
  changed(): void;
};

function ResumeVersion({state, snapshot, workspace, career, changed}: Applied) {
  if (snapshot) return <p>投递简历版本：已保存投递时快照</p>;
  const link = career.resumeLinks.find(l => l.workspaceId === workspace?.id);
  const resume = career.resumes.find(r => r.id === link?.resumeId);
  const choices: Choice[] = [['unrecorded', '暂不记录版本']];
  if (resume && link && link.jdHash === workspace?.jdHash) choices.push(['saved:' + resume.id, resume.name]);
  if (workspace?.variant?.status === 'reviewed') choices.push(['current', '当前已检查的岗位简历']);
  return <Field title="投递简历版本" value={state.resumeChoice} options={choices}
    change={value => { state.resumeChoice = value; changed(); }}/>;
}

function mountApplied(host: HTMLElement, view: Applied) {
  const options: Choice[] = [['', '未记录']];
  for (const channel of ['官网', '招聘平台', '内推', '邮箱', '线下', '其他']) options.push([channel, channel]);
  return mountView(host, <>
    <Field title="投递渠道" value={view.state.channel} options={options}
      change={value => { view.state.channel = value; view.changed(); }}/>
    <ResumeVersion {...view}/>
  </>);
}

interface Schedules {
  time: EditorState['times'][string];
  candidates: (ReturnType<typeof stageTime>['candidates'][number] & {title: string})[];
  repaint(): void;
  changed(): void;
}

function mountSchedules(host: HTMLElement, {time, candidates, repaint, changed}: Schedules) {
  const options: Choice[] = [['', '请选择安排']];
  for (const item of candidates) options.push([item.id, item.title + ' · ' + (item.dueAt ?? '未设置时间')]);
  return mountView(host, <>
    <p className="journey-time-ambiguous">本轮有多个安排，请选择对应日程。</p>
    <Field title="本轮时间关联日程" value={time.todoId ?? ''} options={options}
      change={id => {
        const chosen = candidates.find(t => t.id === id);
        time.todoId = id || null;
        time.value = chosen?.dueAt ?? null;
        repaint();
        changed();
      }}/>
  </>);
}

export const journeyFields = {mountApplied, mountSchedules, mountProgression};
