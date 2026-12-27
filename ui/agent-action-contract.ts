import type {CareerState} from './src/career-contract';
import type {StoredAgent} from './src/agent-store-contract';
import type {Records} from './work-action-contract';

export interface SearchConstraints {
  maxNewJobs?:number;
  query?:string;
  cities?:string[];
  recentDays?:number;
  searchLimit?:number;
  mailTypes?:string[];
  syncFirst?:boolean;
}

export interface Instruction {
  title?:string;
  id?:string;
  type?:string;
  enabled?:boolean;
  status?:string;
  channel?:string;
  evidence?:string;
  dueAt?:string;
  jobId?:string;
  accountId?:string;
  aiModelId?:string;
  conditions?:SearchConstraints;
  time?:string;
  timeZone?:string;
  triggers?:string[];
  frequency?:string;
  dailyTime?:string;
  weeklyTime?:string;
  weekdays?:number[];
}

export type Context = {
  page?:string;
  timeZone?:string;
  jobOpportunityId?:string;
  workspaceId?:string;
  applicationId?:string;
};

export interface BoundAction {
  name:string;
  args:unknown;
  target?:string;
  onceAt?:string;
  localCheck?:boolean;
}
export type ActionState = CareerState & {assistantData?:Pick<Records, 'accounts'|'automations'>};
export type Conversation = {agent?:Pick<StoredAgent,'sessions'>};
export interface JobLookup {
  queryJobOpportunities(key:string, params:URLSearchParams):Promise<{
    total:number;
    items:{id:string;location:string;title:string}[];
  }>;
}
