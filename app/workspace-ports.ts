import type {Envelope,Workspace,editWorkspaceRecord} from './profile-workspaces.mjs';
import type {DiscoveryStorage,Roles,SavedResults} from './discovery-contract';

type WorkspaceState = Envelope & {
  applications: {job_workspace_id:string}[];
  jobOpportunities: {metadata:{workspaceId?:string}}[];
  discovery: SavedResults;
};
export interface WorkspaceStorage {
  serializeWrite:DiscoveryStorage['serializeWrite'];
  readCoreEnvelope(key:string):Promise<Envelope>;
  readEnvelope(key:string):Promise<WorkspaceState>;
  atomicWrite(key:string,next:WorkspaceState):Promise<unknown>;
}

export type WorkspaceEdit = Parameters<typeof editWorkspaceRecord>[1];
type Payload = WorkspaceEdit & {workspace_id:string;role_direction_id?:string};
type Routes = ReturnType<typeof import('./workspace-store.mjs').createWorkspaceStore>;

export interface WorkspacePorts {
  key:string;
  store:Pick<Routes,'migrate'|'editWorkspace'|'deleteWorkspace'|'createWorkspace'> & {
    readRoles(key:string):Promise<Roles>;
  };
  readJson():Promise<Payload>;
  inWorkspace(id:string,operation:()=>Promise<void>):Promise<void>;
  claimProfileOperation(key:string):unknown;
  forgetJob(key:string):void;
  respond(status:200|201|400,data:{workspace:Workspace}|{workspaces:unknown[]}|{deleted:true}|{error:string}):void;
}

// Only the revision fields consumed by the existing storage checks are modeled here.
type Historical = import('./analysis-history-contract').Workspace;
type Job = import('./analysis-history-contract').Job & import('./profile-workspaces.mjs').Job;
type Task = {task_id:string;job_workspace_id:string;status:string};
type Variant = import('./profile-workspaces.mjs').Variant & {revision:number};
export type Resource = Partial<Job & Task & Variant>;
type StoredWorkspace = Omit<Workspace,'task'|'job'|'variant'|'aiRiskReview'> & Historical & {
  confirmed_job_text:string;
  origin_opportunity_hash?:string|null;
  job?:Job|null;
  variant?:Variant|null;
  task?:Task|null;
  aiRiskReview?:{operationId?:string}|null;
};
type RevisionState = {
  workspaces: StoredWorkspace[];
  profile: {revision:number};
  career?: Pick<import('./career-storage').CareerRecords,'resumes'>;
  jobOpportunities:{id:string}[];
  analysisHistory?: import('./analysis-history-contract').HistoryRow[];
};
export interface RevisionStorage {
  serializeWrite: WorkspaceStorage['serializeWrite'];
  readEnvelope(key:string):Promise<RevisionState>;
  atomicWrite(key:string,next:RevisionState):Promise<unknown>;
}
export interface RiskGuard {
  expectedJdHash?:string;
  expectedOperationId?:string;
  isCurrent?():boolean;
}

// The scoped proxy substitutes only these resources. A profile without a
// workspace still calls the underlying single-job store with its own receiver.
export interface WorkspaceProfile {
  revision: number;
  resumeText: string;
  evidence: readonly unknown[];
  experiences: readonly unknown[];
  skills: readonly unknown[];
}
type RevisionMethods = ReturnType<typeof import('./workspace-revisions.mjs').createWorkspaceRevisions>;
export type ScopedJob = Job & {
  session: {committedAnalysis: {evidenceSnapshotId?: string}};
};
export interface JobResources {
  readJob(key: string): Promise<ScopedJob | null | undefined>;
  readVariant(key: string): Promise<Variant | null | undefined>;
  readTask(key: string): Promise<Task | null | undefined>;
  saveJob(key: string, value: ScopedJob, profileRevision: number): Promise<unknown>;
  saveVariant(key: string, value: Variant, revision: number, profileRevision: number): Promise<unknown>;
  saveTask(key: string, value: Task, previous: string | null): Promise<unknown>;
  save(key: string, profile: WorkspaceProfile, revision: number, job?: ScopedJob | null, workspace?: string): Promise<unknown>;
  readWorkspace: Routes['readWorkspace'];
  saveWorkspaceResource: RevisionMethods['saveWorkspaceResource'];
}
