import type {Application, JourneyEvent} from './journey-contract';

interface LegacyDraft {
  variant?:unknown;
  resumeEditorDraft?:unknown;
}

export interface FollowedJob {
  key:string;
  title:string;
  name?:string;
  company?:string;
  location?:string;
  workspace?:LegacyDraft & {id:string};
  opportunity?:{id:string};
  application?:(Application & {events:JourneyEvent[];next_action?:string})|null;
  plan?:{nextAction?:string};
}

export interface HomeEvent {
  id:string;
  title:string;
  name?:string;
  dueAt?:string;
  note?:string;
  jobTitle?:string;
  completed?:boolean;
}

interface Evidence {
  experienceId?:string;
  text:string;
}

interface Experience {
  version?:string;
  id:string;
  title?:string;
  organization?:string;
  role?:string;
  raw_text?:string;
  facts?:Evidence[];
  resumeDetails?:{institution?:string;role?:string;start?:string;end?:string};
}

interface ResumeItem {
  id:string;
  name?:string;
  title?:string;
  revision?:number;
  updatedAt?:string;
  savedAt?:string|null;
  draft?:{document?:unknown}|null;
  document?:unknown;
}

export interface ResumeCard extends ResumeItem {
  status:string;
  href:string;
  version:string;
}

interface MailItem {
  id:string;
  name?:string;
  relevant?:boolean;
  ignored?:boolean;
  status?:string;
  receivedAt?:string;
  syncedAt?:string;
  subject?:string;
  bodyPreview?:string;
  sender?:string;
}

// Home reads each section independently. Missing means unavailable, not an empty collection.
export interface HomeSources {
  career?:{jobs?:FollowedJob[];calendar?:HomeEvent[];career?:{generalResume?:LegacyDraft}};
  profile?:{profile?:{experiences?:Experience[];evidence?:Evidence[]}};
  resumes?:{library?:{items?:ResumeItem[]};legacyAvailable?:boolean;history?:ResumeItem[]};
  workbench?:{messages?:MailItem[];accounts?:{active?:boolean}[]};
}
