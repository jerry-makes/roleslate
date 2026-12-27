import type {CalendarRow, JobBinding} from './career-contract';
import type {View} from './calendar-workspace';
import type {mountSchedule} from './ScheduleForm';
import type {createDrawer} from '../../app/public/workbench-drawer.mjs';

type JobChoice = Parameters<typeof mountSchedule>[1]['choices'][number];
export interface CalendarData {
  calendar?:CalendarRow[];
  jobs:JobChoice[];
  noteJobs?:JobChoice[];
  noteJobsScoped?:boolean;
  profileKey?:string;
  save(change:Request):Promise<unknown>;
}

export interface Values {
  title:string;
  note:string;
  date:string;
  time:string;
  type:string;
  completed:boolean;
  jobKey:string;
}

type Identity = Pick<CalendarRow, 'id'|'sourceVersion'>;
type Save = Pick<CalendarRow, 'title'|'note'|'dueAt'|'type'> & {
  operation:'save';
  completed:boolean;
  jobKey?:string|null;
  sourceResumeId?:string;
  stageId?:string;
};
type FormSave = Save & Partial<Identity> & {kind:'calendar'|'todos'};
type Request = {operation:'delete';kind:'calendar'} & Identity | FormSave;
export type Form = HTMLFormElement & {
  readValues():Values;
  restoreValues(value:Values):void;
  validate():boolean;
  matchesSaved(item:CalendarRow, value:Values):boolean;
  acceptSaved(item:CalendarRow):void;
  buildRequest(value:Values):FormSave;
};

export type EditItem = (item:CalendarRow|null, date?:string)=>void;
export type Action = (work:()=>Promise<unknown>)=>void;
export interface FormOptions {
  item?:CalendarRow|null;
  date?:string;
  jobKey?:string;
  type?:string;
  resumeId?:string|null;
  stageId?:string|null;
  mountSchedule:typeof mountSchedule;
}
export interface Agenda {
  row?:JobBinding & {workspace?:{id:string;origin_opportunity_id?:string|null}|null} | null;
  items?:CalendarRow[];
  editItem?:EditItem|null;
  mountSchedule:typeof mountSchedule;
}
export type Drawer = ReturnType<typeof createDrawer> & {
  feedback:HTMLElement;
  itemId?:string|null;
  returnDay?:string|null;
  focusAfterRefresh?:boolean;
  setSaving(value:boolean):void;
};
export type CalendarHost = HTMLElement & {calendarEditor?:Drawer};
export type State = Omit<View,'category'> & {category?:View['category']};
export interface CalendarOptions {
  workspace?:boolean;
  mountCalendarWorkspace: typeof import('./calendar-workspace').mountCalendarWorkspace;
  createDrawer:typeof createDrawer;
  mountSchedule:typeof mountSchedule;
}
