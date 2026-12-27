import type {stageTime} from '../app/public/stage-time.mjs';
import type {Application, FlowStage} from './src/journey-contract';
import type {EditorState, journeyWrite} from './src/JourneyWrite';
import type {journeyFields} from './src/JourneyFields';
import type {mountStageFlow} from './src/JourneyRecords';

type Applied = Parameters<typeof journeyFields.mountApplied>[1];
type Workspace = NonNullable<Applied['workspace']> & {job?:unknown};
type RecordState = Application & {
  id:string;
  revision:number;
  events: NonNullable<Application["events"]>;
  application_channel?:string;
  submitted_resume_snapshot?:unknown;
};
type Stage = Pick<FlowStage,'id'|'type'|'label'>;
export interface Row {
  key:string;
  opportunity?: {id:string;sourceUrl?:string} | null;
  sourceUrl?:string;
  location?:string;
  company?:string;
  workspace?: Workspace | null;
  application?: RecordState | null;
}
export type Data = {career: Applied['career'] & Parameters<typeof stageTime>[0]};
export type Decision = EditorState['decisions'][number];
export interface StageChange {
  from: string|null;
  to: string;
  decision?: Decision;
  rounds?: {dialog:HTMLDialogElement;tools:HTMLElement;rows:HTMLElement};
  keyboard:boolean;
}
export type OldStep = {id:string|null;background:string|null};
export interface Swap {
  target:string;
  transition:ViewTransition;
  resize?:Animation;
}
export interface EditorSnapshot {
  initial: EditorState;
  state: EditorState;
  original: Pick<Row,'application'|'workspace'>;
  selected:string|null;
  viewState?: {recordScroll:number;flowScroll:number;questionScroll:number;pane?:string};
  dispose?():void;
}
export interface Resources {
  stageKnown:boolean;
  schedules:unknown[];
  mail:{connection:string;messages:{subject?:string}[]};
}
export interface Options {
  embedded?:boolean;
  mountStageFlow:typeof mountStageFlow;
  journeyWrite:typeof journeyWrite;
  journeyFields:typeof journeyFields;
  onChange(dirty:boolean):void;
  onSave(editor:EditorSnapshot & {payload():ReturnType<typeof journeyWrite.payload>}):void;
  onOpenTask(task:string,stage?:Stage):void;
  readResources?(stage:Stage):Promise<Resources|null>;
  renderResumeAction?(host:HTMLElement):HTMLElement|null|undefined;
}
