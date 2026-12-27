import type {Application, JourneyEvent} from './journey-contract';

// Read projections only. Stored records carry additional fields which are
// forwarded by reference or spread, never reconstructed from these types.
interface Opportunity {
  id:string;
  metadata:{workspaceId?:string|null};
  title:string;
  company?:string;
  location?:string;
  status?:string;
  sourceType:string;
  source?:string;
  sourceName?:string;
  sourceUrl?:string|null;
}

interface Workspace {
  origin_opportunity_id?:string|null;
  id:string;
  title:string;
  company?:string;
  location?:string;
  source_url?:string|null;
  confirmed_job_text:string;
  updated_at?:string;
}

interface ScheduledEvent extends JourneyEvent {
  id:string;
  title:string;
  occurred_at:string;
  metadata:JourneyEvent['metadata'] & {
    calendar_scheduled_at?:string|null;
    due_at?:string|null;
  };
}

interface FollowUp extends Application {
  revision?:number;
  applied_at?:string|null;
  submitted_resume_snapshot?:object|null;
  updated_at:string;
  id:string;
  job_workspace_id:string;
  next_action?:string;
  next_action_due_at?:string|null;
  events:ScheduledEvent[];
}

export interface JobBinding {
  title?:string;
  company?:string;
  opportunity?:{id:string}|null;
  workspace?:{id:string}|null;
}

export interface ScheduleItem {
  id:string;
  title:string;
  type:string;
  dueAt?:string|null;
  completed?:boolean;
  note?:string|null;
  jobTitle?:string;
  jobOpportunityId?:string|null;
  workspaceId?:string|null;
  sourceNoteId?:string;
  sourceMailId?:string|null;
}

export interface CalendarRow extends ScheduleItem {
  origin:'todo'|'application';
  sourceVersion?:string;
  sourceSignature?:string;
  recordId?:string;
  applicationId?:string;
  eventId?:string;
  stageId?:string;
}

export interface CareerIndex {
  hiddenWorkspaceIds?:string[];
  todos:(Omit<ScheduleItem,'type'> & {
    revision:number;
    type?:string;
    stageTimeOnly?:boolean;
  })[];
  calendarOverrides?:(ScheduleItem & {sourceVersion:string;hidden?:boolean})[];
}

interface JobEntry {
  jobOpportunityId: string;
  createdAt: string;
  updatedAt: string;
}

export interface JobContext extends JobEntry {
  tags: string[];
  note: string;
  favorite?: boolean;
  inMyJobs?: boolean;
}

export interface JobPlan extends JobEntry {
  nextAction: string;
  checklist: {id: string; title: string; completed: boolean}[];
  dueDate: string | null;
}

export type ContextChange = Partial<Pick<JobContext, 'tags'|'note'|'favorite'|'inMyJobs'>>;
export type PlanChange = Partial<Pick<JobPlan, 'nextAction'|'checklist'|'dueDate'>>;

export interface CareerState {
  jobOpportunityContexts:(Pick<JobContext,'jobOpportunityId'> & ContextChange)[];
  workspaces:Workspace[];
  jobOpportunities:Opportunity[];
  applications:FollowUp[];
  jobActionPlans:(Pick<JobPlan,'jobOpportunityId'|'nextAction'> & Pick<PlanChange,'dueDate'>)[];
  career?:CareerIndex|null;
}
