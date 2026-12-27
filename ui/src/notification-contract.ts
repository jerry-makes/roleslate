// Accept both live counters and the archived arrays from previous versions.
type Quantity=number|unknown[];
export interface PoolResult {
  status:string;
  runId?:string;
  requestedSourceId?:string;
  startedAt?:string;
  finishedAt?:string;
  cached?:boolean;
  requests?:number;
  error?:unknown;
  failed?:number;
  failedSources?:unknown[];
  directory?:{failed?:number;failures?:unknown[]};
  found?:Quantity;
  processed?:Quantity;
  added?:number;
  imported?:Quantity;
  updated?:Quantity;
  changeCounts?:{imported?:number;updated?:number};
  resumedSourceCount?:number;
  unexecutedSources?:Quantity;
  onlyManualSources?:boolean;
  sources?:{status:string;skipReason?:string}[];
  sourceCount?:number;
  totalSources?:number;
  completedSources?:number;
  source?:unknown;
}
export interface Reminder {
  id:string;
  title:string;
  dueAt?:string|null;
  completed?:boolean;
}
type Scene=import('../../app/public/agent-scenes.mjs').Session;
export type ReplySession = Omit<Scene,'messages'> & {
  updatedAt:string;
  messages:(Scene['messages'][number] & {id:string;at:string;completionStatus?:string;text?:string})[];
};

// Transport rows contain summaries and navigation handles, never full messages.
export type NotificationKind = typeof import('../../app/notification-events.mjs').notificationKinds[number];

interface TimedStatus {
  status:string;
  startedAt?:string;
  finishedAt?:string;
  added?:number;
}
export interface SearchSummary extends TimedStatus {
  id:string;
  mode?:string;
  name?:string;
  found?:number;
  failed?:number;
  done?:number;
  checked?:number;
  total?:number;
  background?:boolean;
}
interface MailSync extends TimedStatus {
  recruitment?:number;
  processed?:number;
  total?:number;
}
export interface NoticeSnapshot {
  pool?: PoolResult | null;
  runs?: Array<TimedStatus & {id:string;title?:string;type:string;result?:{added?:number;updated?:number}}>;
  accounts?: Array<{id:string;email?:string;lastSync?:MailSync}>;
  mailEvents?: Array<{id:string;company?:string;category:string;handled?:boolean;review?:boolean;time:string;subject?:string}>;
  syncs?: Array<MailSync & {accountId:string;stopping?:boolean}>;
  upcoming?: Array<{id:string;title?:string;nextRunAt:string}>;
  sourceSearches?: SearchSummary[];
  calendar?: Array<{id:string;title:string;time:string;dueAt:string;allDay:boolean}>;
  replies?: Array<{id:string;title?:string;time:string;sessionId?:string}>;
  settings?: Partial<Record<NotificationKind,boolean>>;
}

export interface NoticeLinks {
  view?:string | null;
  done?:number;
  total?:number | null;
  eventTime?:string | null;
  mailId?:string;
  searchRun?:string | null;
  sessionId?:string;
  calendarId?:string;
  runId?:string;
}
export interface NoticeRow extends NoticeLinks {
  type:NotificationKind;
  id:string;
  title:string;
  status:string;
  time?:string;
  detail?:string;
}

export interface FeedEntry extends NoticeRow {
  label:string;
  clock:string;
  glyph:string;
  unread:boolean;
  phase:string;
  tone:'active'|'warn'|'good'|'neutral';
  open():void;
}

export interface MotionContext {
  key:string;
  settings:NonNullable<NoticeSnapshot['settings']>;
  isRead(id:string):boolean;
  consume?(row:NoticeRow):boolean | void;
}
export interface SignalRead extends MotionContext {
  time:number;
  readAt?:number;
  rows:NoticeRow[];
  quiet?:boolean;
  consumeSince?:number;
}
export type IdleClip = 'cycle' | 'basketball' | 'rope';
export type Clip = IdleClip | 'wave';
export interface ClipPlan {
  nodes:Array<[parent:number,tag:string,attributes:Record<string,string>]>;
  fields:Array<[node:number,attribute:string]>;
}
export interface ClipData {
  box:string;
  plans:ClipPlan[];
  frames:Array<[plan:number,...values:string[]]>;
}
