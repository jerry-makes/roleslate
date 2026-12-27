import type {PoolJob} from './job-pool.mjs';
import type {JobContext,JobPlan} from '../ui/src/career-contract';
import type {JobField,MetadataRead,StoredBase} from '../ui/hybrid-storage';

export type JobRecords = {
  jobOpportunities:PoolJob[];
  jobOpportunityContexts:JobContext[];
  jobActionPlans:JobPlan[];
};
type TableName = 'job_opportunities'|'job_user_contexts'|'job_action_plans';
type JobRow = JobRecords[JobField][number];
type Identifier = 'id'|'jobOpportunityId';
export type JobTable = readonly [
  field:JobField, table:TableName, key:Identifier, write:(item:JobRow)=>unknown
];
export type Body = {body:string;seq:number};
export interface WorkflowChange {
  item:JobRow;
  write:JobTable[3];
  table:TableName;
  key:Identifier;
  seq?:number;
}
export type Undo = {field:JobField;id:string;item:JobRow|null;seq:number};
export interface WorkflowPorts {
  metadata:MetadataRead;
  setMetadata(key:'transaction',value:{previousJson:StoredBase|null;undo:Undo[]}):void;
  sequence(table:TableName):number;
  all(table:'job_user_contexts'):JobContext[];
  all(table:'job_action_plans'):JobPlan[];
  groups:readonly JobTable[];
}

export type JournalEntry =
  | {field:JobField;item:JobRow;id?:string;seq:number}
  | {field:JobField;item:null;id:string;seq:number};
export type RowJournal = {previousJson:StoredBase|null;undo:JournalEntry[]};
export interface SnapshotPorts {
  groups:readonly JobTable[];
  databaseTables:readonly string[];
  metadata:MetadataRead;
  setMetadata(key:'transaction',value:RowJournal|{kind:'database';previousJson:StoredBase|null}):void;
  limit:number;
}

// Keep the per-table column and writer together before passing groups to
// the generic snapshot, workflow and archive scans.
export type StoredJob = import('./opportunity-record').StoredOpportunity & {
  recruitmentVerification?: {checkedAt?:string}
};
export type TableRows = {
  job_opportunities: StoredJob;
  job_user_contexts: JobContext;
  job_action_plans: JobPlan;
};
export type BoundTable =
  | ['jobOpportunities','job_opportunities','id',(row:StoredJob)=>unknown]
  | ['jobOpportunityContexts','job_user_contexts','jobOpportunityId',(row:JobContext)=>unknown]
  | ['jobActionPlans','job_action_plans','jobOpportunityId',(row:JobPlan)=>unknown];
