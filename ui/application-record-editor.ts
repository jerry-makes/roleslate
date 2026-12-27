import type {Autosave} from './autosave-contract';
import type {JourneyEvent, Application} from './src/journey-contract';
import type {minutePicker} from '../app/public/minute-picker.mjs';

export type EventRow = JourneyEvent & {
  id:string;
  occurred_at:string;
  metadata:JourneyEvent['metadata'] & {url?:string; calendar_scheduled_at?:string|null};
};
export type CurrentApplication = Application & {
  id:string;
  notes?:string;
  next_action?:string;
  next_action_due_at:string|null;
  submitted_resume_snapshot?:unknown;
  application_url?:string|null;
};
export type Fields = {
  event_id?:string; occurred_at?:string|null; due_at?:string|null;
  type?:string; title?:string; note?:string; url?:string;
  notes?:string; application_url?:string; text?:string;
  status?:string; closed_reason?:string;
};
export type Operation = 'record_details'|'next_action'|'status'|'edit_event'|'add_event'|'delete_event';
export interface Mutation {operation:Operation; data:Fields}
export interface EditorState {
  time:string|null;
  pickers:ReturnType<typeof minutePicker>[];
  validate?():void;
  dispose?():void;
  mustKeepTime?:boolean;
  force?:boolean;
}
export interface Receipt {
  saved_event_id?:string;
  events:EventRow[];
}
export interface Options {
  renderFields?:typeof import('./src/ApplicationRecordForm').mountRecordForm;
  profileKey?:string|null;
  autosave?:boolean;
  register?(controller:Autosave):void;
  forgetRequest?(id:string):void;
  guard?():Promise<boolean>;
  onClose?():void;
  edit(operation:Operation,fields:Fields,requestId?:string,signal?:AbortSignal):Promise<Receipt>;
}
export type {RecordPage} from './src/ApplicationRecordForm';
export type FormControl = HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement|HTMLButtonElement;
