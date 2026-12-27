import type {ScheduleItem} from '../ui/src/career-contract';
import type {NoteAppearance} from './note-contract.mjs';
import type {EditableVariant} from './resume-editor-contract';
import type {SavedResume} from './application-write';

// Varying fields are checked in the order of the existing reader. In
// particular legacy todos need not carry a type, appearance or stage link.
interface Envelope {
  id:string;
  revision:number;
  createdAt:string;
  updatedAt:string;
  jobOpportunityId:string|null;
  workspaceId:string|null;
  jobTitle:string;
}
export interface Note extends Envelope {text:string; appearance?:NoteAppearance}
export interface Task extends Envelope {
  title:string;
  note:string;
  dueAt:string|null;
  completed:boolean;
  type?:string;
  sourceNoteId?:string;
  sourceResumeId?:string;
  sourceMailId?:string;
  stageId?:string;
  stageTimeOnly?:boolean;
  timePurpose?:string;
  timeHistory?:{changedAt:string;from:string|null;to:string|null;source?:string;mailId?:string}[];
}
export type Archive = Envelope & SavedResume & {
  content:SavedResume['content'] & {basics?:object};
  name:string;
  scope?:string;
  jdHash:string|null;
  jobText?:string|null;
  variantSnapshot?:EditableVariant;
};

export interface CareerRecords {
  todos:Task[];
  notes:Note[];
  resumes:Archive[];
  resumeLinks:{workspaceId:string;resumeId:string;jdHash:string}[];
  calendarOverrides?:(ScheduleItem & {hidden:boolean;sourceVersion:string})[];
  stageTimeLinks?:{jobKey:string;stageId:string;todoId:string;lastReceivedAt?:string}[];
  generalResume?:{variant?:EditableVariant;resumeEditorDraft?:{document:EditableVariant}};
  writeReceipts?:{id:string;hash:string}[];
  hiddenWorkspaceIds?:string[];
  matchHistory?:unknown;
}

export type DraftItem = Envelope & Partial<Note & Task>;
type Projection = import('../ui/src/career-contract').CareerState;
type Mail = {id:string;applicationId?:string|null;subject:string;sender?:string;receivedAt?:string;status:string;type:string;body?:string};
export type State = Omit<Projection,'career'> & {
  career?:CareerRecords;
};
export type ResourceState=State & {
  assistantData?:{
    messages:Mail[];
    accounts:{active:boolean;lastStatus?:string}[];
  };
};
export type ItemEdit = Partial<Pick<Note,'id'|'text'> & Pick<Task,'title'|'note'|'dueAt'|'completed'|'type'|'sourceResumeId'>> & {
  operation:string;
  stageId?:string|null;
  expectedRevision?:number;
  jobKey?:string|null;
  appearance?:Partial<NoteAppearance>;
  sourceVersion?:string;
};
export type LinkedJob = import('../ui/src/career-contract').JobBinding & {
  key:string;
  application?:Projection['applications'][number]|null;
};
