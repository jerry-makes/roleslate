import type {AssistantSnapshot} from './assistant-contract';
import type {PlanInput} from '../app/automation-edits.mjs';
import type {currentScheduleModel,taskConfirmation} from '../app/automation-tasks.mjs';
import type {Application} from './src/journey-contract';
import type {Career} from '../app/stage-times.mjs';

type Setup = NonNullable<Parameters<typeof currentScheduleModel>[0]>;
export type Plan = AssistantSnapshot['automations'][number] & {
  accountId?:string|null; lastStatus?:string; lastRunAt?:string; lastCheckedAt?:string;
  scheduleDestination?:string;
};
export type Message = AssistantSnapshot['messages'][number] & {
  actionRevision?:number; applicationId?:string|null; todoId?:string; receivedAt:string;
  correctedKind?:string;
};
export interface Records {
  revision:number;
  messages:Message[];
  accounts:AssistantSnapshot['accounts'];
  automations:Plan[];
  runs:(AssistantSnapshot['runs'][number] & {taskId?:string;title?:string})[];
}
interface Workspace {
  id:string;
  title:string;
  company:string;
  jdText?:string;
  confirmed_job_text?:string;
  location?:string;
  source_url?:string|null;
  origin_opportunity_id?:string;
  origin_opportunity_version?:number;
  origin_opportunity_hash?:string;
  job?:unknown;
  variant?:unknown;
  task?:unknown;
  created_at?:string;
  updated_at?:string;
}
export interface Snapshot {
  assistantData?:Records;
  aiSettings?:Setup;
  jobOpportunityContexts?:{inMyJobs?:boolean;jobOpportunityId:string}[];
  workspaces:Workspace[];
  jobOpportunities:{
    id:string; company:string; title:string; description?:string; normalizedContent?:string;
    contentHash?:string; contentVersion?:number; location?:string; sourceUrl?:string|null;
    metadata?:{workspaceId?:string};
  }[];
  applications:(Application & {id:string; revision?:number; job_workspace_id?:string})[];
  career?:Career & {hiddenWorkspaceIds?:string[]};
}

export interface MailFields {
  mailId?:string;
  applicationId?:string;
  opportunityId?:string;
  workspaceId?:string;
  company?:string;
  body?:string;
  ignored?:boolean;
  handled?:boolean;
  kind?:string;
  stageId?:string;
  timePurpose?:string;
  timeVersion?:string;
  todoRevision?:number;
  note?:string;
  dueAt?:string|null;
}

export type Arguments = Partial<PlanInput> & MailFields & {
  ids?:string[];
  revision?:number;
  count?:number;
};
export interface Proposal {
  action:string;
  args:Arguments;
  expectedRevision:string|number;
  targetVersion?:string;
  scheduleDestination?:string|null;
  scheduleConfirmation?:ReturnType<typeof taskConfirmation>;
  nextRunAt?:string|null;
  todo?:{
    operation:'save'; title:string; type:string; dueAt:string|null;
    note:string; jobKey:string|null; stageId?:string;
  };
}
export type VersionTask = Pick<Plan,'id'|'title'|'type'|'enabled'> & Partial<Pick<Plan,'lastRunAt'|'lastStatus'|'lastCheckedAt'|'nextRunAt'|'summaryRetryFrom'|'summaryCompletedJobIds'|'accountId'>>;
export type ValidatedPlan = PlanInput;
export type StartTime = Parameters<typeof import('../app/stage-times.mjs').saveMailStageTime>[2];
export type Stage = ReturnType<typeof import('../app/stage-times.mjs').mailStages>['stages'][number];
export type AccountKey = {id:string; email:string; provider?:string; host?:string; port?:number; active?:boolean};
export interface Receipt {
  saved:true;
  readAt?:string;
  targetVersion?:string;
  applicationId?:string;
  todoId?:string;
  automationId?:string;
}
