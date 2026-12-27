import type {FlowStage, JourneyEvent, TimelineEntry} from './journey-contract';
import type {ReactNode} from 'react';
import {mountRows, mountView} from './mount-rows';

const stageLabels = {
  current:'当前阶段', visited:'已记录', failed:'未通过', passed:'已完成', declined:'未接受 Offer',
  unrecorded:'未记录', skipped:'已跳过', not_entered:'未进入'
};
type Stage = Pick<FlowStage, 'id' | 'label' | 'current' | 'state'>;
type Display = (timestamp: string) => string;
interface Progress {
  title?: string;
  occurred_at: string;
}
type Event = JourneyEvent & Progress & {id: string};
type Entry<T extends Event> = TimelineEntry<T>;

function StageButton({stage, position, selected, embedded, visit}: {
  stage: Stage; position: number; selected: boolean; embedded: boolean; visit: (id: string) => void;
}) {
  const {id, state, current} = stage;
  const mark = !current && (state === 'visited' || state === 'passed') ? '✓'
    : state === 'skipped' ? '–' : state === 'failed' ? '!' : String(position);
  const description = !embedded && state === 'visited' ? '已记录经过' : stageLabels[state];
  const copy = <><strong>{stage.label}</strong><small>{description}</small></>;
  return <button type="button" className="secondary job-stage-node" data-stage={id} data-state={state}
    aria-pressed={selected} aria-current={current ? 'step' : undefined} onClick={() => visit(id)}>
    {embedded ? <>
      <span className="journey-step-mark" aria-hidden="true">{mark}</span>
      <span className="journey-stage-copy">{copy}</span>
    </> : copy}
  </button>;
}

export function mountStageFlow(host: HTMLElement, stages: Stage[], selected: string,
  embedded: boolean, visit: (id: string) => void) {
  return mountRows(host, stages, (stage, i) => <StageButton key={stage.id} stage={stage}
    position={i + 1} selected={stage.id === selected} embedded={embedded} visit={visit} />);
}

function Time({event, display}: {event: Progress; display: Display}) {
  return <time dateTime={event.occurred_at}>{display(event.occurred_at)}</time>;
}

const recentRoots = new WeakMap<HTMLElement, () => void>();
export function renderRecentRows(list: HTMLElement, events: Progress[], display: Display) {
  recentRoots.get(list)?.();
  recentRoots.set(list, mountRows(list, events, (event, index) => <li key={index}>
    <strong>{event.title || '进度更新'}</strong><Time event={event} display={display} />
  </li>));
}

function RecordHeading({integrated, children}: {integrated: boolean; children: ReactNode}) {
  return integrated ? <header className="record-event-heading">{children}</header> : children;
}

interface RecordProps<T extends Event> {
  integrated: boolean;
  display: Display;
  actions: (event: T, row: HTMLLIElement) => void;
}

function RecordList<T extends Event>({entries, integrated, display, actions}: RecordProps<T> & {entries: Entry<T>[]}) {
  return <ol className="managed-event-list" aria-label="投递与进度记录">
    {entries.map(({event, transition}, index) => {
      const meta = transition?.metadata;
      return <li key={index} data-event-id={event.id} ref={row => { if (row) actions(event, row); }}>
        <RecordHeading integrated={integrated}>
          <strong>{meta?.to_stage_label ?? event.title}</strong>
          <Time event={event} display={display} />
        </RecordHeading>
        {meta?.stage_label && <p className="record-event-transition">
          {'上一阶段：' + meta.stage_label + (meta.skipped_stage_ids?.length ? '（跳过未经历阶段）' : '')}
        </p>}
        {event.note && <p>{event.note}</p>}
        {transition?.note && transition.note !== event.note && <p>{transition.note}</p>}
      </li>;
    })}
  </ol>;
}

export function mountApplicationRecords<T extends Event>(host: HTMLElement, entries: Entry<T>[],
  notes: string | null, props: RecordProps<T>) {
  const note = notes && <p>{notes}</p>;
  return mountView(host, <>
    {!props.integrated && <h3>投递与进度记录</h3>}
    {props.integrated && note ? <section className="record-notes"><h4>申请备注</h4>{note}</section> : note}
    <RecordList {...props} entries={entries} />
  </>);
}
