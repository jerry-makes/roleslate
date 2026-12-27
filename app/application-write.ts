import type {Application, JourneyEvent, Round} from '../ui/src/journey-contract';
import type {Variant} from './resume-variant-contract';
import type {applicationStatuses} from './applications.mjs';

export interface Workspace {
  id:string;
  updated_at:string;
  confirmed_job_text:string;
  job?:{session?:{committedAnalysis?:{stale?:boolean}}};
  variant?:Variant|null;
}
type RecordBody = {language:string; experiences:object[]; skills:object[]};
export interface Submission {
  id:string;
  captured_at:string;
  source_resume_variant_id:string;
  source_resume_variant_revision:number;
  content_hash:string;
  content:RecordBody;
}
export interface SavedResume {
  id:string;
  sourceVariantId:string;
  sourceVariantRevision:number;
  contentHash:string;
  content:RecordBody;
}

export interface History extends JourneyEvent {
  id:string;
  application_id:string;
  title:string;
  occurred_at:string;
  created_at:string;
  updated_at?:string;
  note:string;
  metadata:JourneyEvent['metadata'] & {
    closed_reason?:string|null;
    reason?:string;
    confirmed_job_text_hash?:string;
    due_at?:string|null;
    url?:string|null;
    format?:string;
    location?:string;
    calendar_scheduled_at?:string|null;
    previous_applied_at?:string|null;
    applied_at?:string|null;
    quick_apply?:{revision:number;previousChannel:string|null;previousUrl:string|null};
  };
}
export interface StoredApplication extends Application {
  id:string;
  job_workspace_id:string;
  revision:number;
  status:string;
  started_at:string;
  applied_at:string|null;
  closed_at:string|null;
  closed_reason:string|null;
  application_channel:string|null;
  application_url:string|null;
  next_action:string;
  next_action_due_at:string|null;
  notes:string;
  submitted_resume_snapshot:Submission|null;
  created_at:string;
  updated_at:string;
  confirmed_job_text_hash:string;
  events:History[];
}

type Progress = {
  status?:keyof typeof applicationStatuses;
  channel?:string;
  applied_at?:string|null;
  closed_reason?:string|null;
  resume_choice?:string;
  saved_resume_id?:string;
  occurred_at?:string;
};
type Result = {
  stage?:keyof typeof applicationStatuses;
  result?:'passed'|'failed'|'ongoing'|'unrecorded';
  occurred_at?:string;
};
type Action = {text?:string;due_at?:string|null};
type Plan = {progress?:Progress;next_action?:Action;stage_result?:Result};
export type Payload = Progress & Result & Action & Plan & {
  application_url?:string|null;
  note?:string;
  notes?:string;
  stages?:Round[];
  decisions?:{stageId:string;action:string;targetId?:string}[];
  event_id?:string;
  title?:string;
  type?:'note'|'assessment'|'interview'|'offer';
  url?:string;
  location?:string;
  format?:string;
};
export type Step = [keyof Plan,'status'|'next_action'|'stage_result',string[]];
export interface Request {
  application_id:string;
  job_workspace_id:string;
  expected_revision:number;
  expected_workspace_updated_at:string;
  operation:string;
  data?:Payload;
}
export type PoolAction = {operation:string;channel?:string;url?:string|null;expectedRevision?:number};
