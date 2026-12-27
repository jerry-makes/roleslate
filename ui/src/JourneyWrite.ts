import type {Round, StageTimeChange} from './journey-contract';
import type {stageTime} from '../../app/public/stage-time.mjs';

type Decision = {stageId: string; action: string; targetId?: string};
type TimeField = Pick<StageTimeChange, 'value' | 'todoId' | 'expectedVersion'>;
export interface EditorState {
  stages: Round[];
  decisions: Decision[];
  times: Record<string, TimeField>;
  channel: string;
  appliedAt: string | null;
  resumeChoice: string;
}

type Selection = {application_channel?: string; applied_at?: string | null} | null | undefined;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function payload(state: EditorState, initial: EditorState) {
  const times: StageTimeChange[] = state.stages.flatMap(({id}) => {
    const value = state.times[id];
    return value && !same(value, initial.times[id]) && (value.value !== null || value.todoId)
      ? [{stageId: id, ...value}] : [];
  });
  const recorded = state.decisions.some(d => d.stageId === 'preparing' && d.action === 'advance');
  const saved = state.resumeChoice !== initial.resumeChoice && state.resumeChoice.startsWith('saved:');
  return {
    ...(times.length ? {stage_times: times} : {}),
    ...(state.appliedAt !== initial.appliedAt || recorded ? {applied_at: state.appliedAt} : {}),
    stages: structuredClone(state.stages),
    decisions: structuredClone(state.decisions),
    ...(state.channel !== initial.channel ? {channel: state.channel} : {}),
    ...(state.resumeChoice !== initial.resumeChoice ? {
      resume_choice: saved ? 'saved' : state.resumeChoice,
      ...(saved ? {saved_resume_id: state.resumeChoice.slice(6)} : {}),
    } : {}),
  };
}

// A pending edit may contain newer input by the time a write completes. Accept
// the confirmed fields only where they still match the submitted snapshot.
function accept(state: EditorState, initial: EditorState, submitted: EditorState, app: Selection,
                readTime: (id: string) => ReturnType<typeof stageTime>) {
  const clean = structuredClone(submitted);
  clean.decisions = [];
  clean.channel = app?.application_channel ?? clean.channel;
  clean.appliedAt = app?.applied_at ?? clean.appliedAt;
  for (const stage of clean.stages) {
    if (!['assessment', 'interview'].includes(stage.type)) continue;
    const {value, todoId, version} = readTime(stage.id);
    clean.times[stage.id] = {value, todoId, expectedVersion: version};
  }
  function confirm<K extends keyof EditorState>(key: K) {
    if (key === 'decisions') state.decisions = state.decisions.slice(submitted.decisions.length);
    else if (same(state[key], submitted[key])) state[key] = structuredClone(clean[key]);
  }
  (Object.keys(clean) as (keyof EditorState)[]).forEach(confirm);
  for (const [id, {todoId, expectedVersion}] of Object.entries(clean.times)) {
    if (state.times[id]) Object.assign(state.times[id], {todoId, expectedVersion});
  }
  Object.assign(initial, structuredClone(clean));
  return clean;
}

interface Target {
  application?: {id: string; revision: number} | null;
  workspace?: {id: string; updated_at: string};
}

// Keep the workspace and revision lookup inside the serialized write queue.
function request(key: string, target: Target, data: ReturnType<typeof payload>, timesOnly: boolean, mutationId?: string) {
  const {application, workspace} = target;
  const mutation = mutationId === undefined ? {} : {mutationId};
  if (application) {
    return {application: true, body: {
      application_id: application.id, job_workspace_id: workspace!.id,
      expected_revision: application.revision, expected_workspace_updated_at: workspace!.updated_at,
      operation: 'journey', data, ...mutation,
    }};
  }
  return {application: false, body: timesOnly
    ? {operation: 'stage_times', jobKey: key, changes: data.stage_times, ...mutation}
    : {operation: 'prepare', jobKey: key, confirmed: true, initialJourney: data, ...mutation}};
}

export const journeyWrite = {payload, accept, request};
