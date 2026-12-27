import type {BrowserWindow,Dialog,App} from 'electron';
// The desktop reader validates the archive before projecting these fields.
// This describes only the data read for counts, not the stored file format.
type Rows = readonly unknown[];
type Jobs = readonly {id: string}[];

export interface CountSource {
  profile: {experiences: Rows; evidence: Rows; skills: Rows};
  roles: {saved: Rows};
  discovery: {saved: Jobs; latest?: {results: Jobs} | null};
  jobOpportunities?: Jobs;
  workspaces: readonly {id: string; variant?: unknown}[];
  job?: unknown;
  variant?: unknown;
  applications: Rows;
  resumeLibrary?: {items: readonly {versions?: Rows; savedAt?: string | null}[]} | null;
  career?: {resumes: Rows; todos: Rows; notes: Rows} | null;
}

export type ReviewedArchive = {state: CountSource} & (
  | {large?: false}
  | {large: true; counts: {jobOpportunities: number; additionalLegacyOpportunities: number}}
);

interface SlotPreferences {
  provider: string;
  strength: 'basic' | 'standard' | 'strong';
}

export interface BackupPreferences {
  main: SlotPreferences;
  lightweight: SlotPreferences & {strategy: 'follow_main' | 'independent' | 'disabled'};
  aiUsage?: ReturnType<typeof import('../desktop/ai-usage.mjs').validateAiUsage>;
  ui?: import('../desktop/backup-records.mjs').NavigationPreferences;
}

type ArchiveUI = BackupPreferences['ui'];
interface ArchiveStatus {
  data_schema_version:number;
  last_backup_at:string|null;
  last_migration:{from:number;to:number;at:string}|null;
}

export interface BackupHost {
  window:BrowserWindow;
  fileDialogs:Pick<Dialog,'showOpenDialog'|'showSaveDialog'>;
  runtime:{preferences():{ui?:ArchiveUI};uiRestoreId():string|null};
  backup:{
    status():Promise<ArchiveStatus>;
    export(path:string,ui:ArchiveUI):Promise<unknown>;
    inspect(path:string):Promise<unknown>;
    restore(token:string,ui:ArchiveUI):Promise<unknown>;
    cancel(token?:string):{canceled:boolean};
  };
  remember(value:ArchiveStatus):void;
  maintain<T>(action:()=>Promise<T>):Promise<T>;
  restartAfterRestore?:()=>void;
  app:Pick<App,'quit'|'relaunch'>;
}

// IPC supports synchronous cancellation. The preload wraps all replies in
// promises. Derive the wire keys and input types from its existing contract.
type BackupBridge = import('./preload-contract').PreloadAPI['backup'];
export type BackupActions = {
  [K in keyof BackupBridge as `backup-${K}`]:
    (...args:Parameters<BackupBridge[K]>)=>unknown
};

// The streaming file holds a reviewed header and a compact database snapshot.
// Only fields used by the staging adapter cross this boundary.
export interface JobArchiveCounts {
  jobOpportunities: number;
  jobOpportunityContexts: number;
  jobActionPlans: number;
  additionalLegacyOpportunities: number;
}
export type ArchiveState = CountSource & StoredSections & {
  agent?: {sessions:Rows; documentDirectory?: string};
  jobOpportunityContexts?: Rows;
  jobActionPlans?: Rows;
};
interface StreamHeader {
  manifest: Record<string,unknown>;
  counts: JobArchiveCounts;
}
export interface ValidatedArchive {
  manifest: StreamHeader['manifest'];
  state: ArchiveState;
  settings: BackupPreferences;
  migrations: Rows;
}
type CleanSnapshot = (value:unknown, reject?:boolean) => unknown;
interface StreamLocations {
  path: string;
  directory: string;
  clean: CleanSnapshot;
}
export interface StreamExport extends StreamLocations {
  key: string;
  store: {
    exportJobDatabaseSnapshot(key:string, path:string):Promise<{
      state:ArchiveState;
      counts:Pick<JobArchiveCounts,'additionalLegacyOpportunities'>;
    }>;
  };
  header(state:ArchiveState, counts:JobArchiveCounts):StreamHeader;
}
export interface StreamImport extends StreamLocations {
  validateHeader(value:unknown):ValidatedArchive;
}

// Storage still owns validation and migration. These projections describe the
// subset the desktop needs to prepare, inspect, apply or roll back a snapshot.
interface ArchiveTask {
  status?: string;
  job_workspace_id?: string;
}
export type StoredSections = Record<string,unknown> & {
  task?: ArchiveTask | null;
  workspaces?: {task?: ArchiveTask | null}[];
  data_schema_version?: number;
};
export interface AnalysisLinks {
  task?: ArchiveTask | null;
  job?: ArchivedJob | null;
  workspaces: {id:string; task?:ArchiveTask | null; job?:ArchivedJob | null}[];
  discovery: {
    saved: {converted_workspace_id?:string}[];
    latest?: {results:{converted_workspace_id?:string}[]} | null;
  };
}
interface ArchivedJob {
  sources: {id:string; source:string; raw_text:string}[];
  session?: {
    committedAnalysis?: {
      jdText:string;
      requirements: {requirement_id:string; classification:string; jd_source_quote:string}[];
      candidateAnalysis?: {
        assessments?: {
          requirement_id:string;
          status:string;
          candidate_evidence?: {source:string; source_id:string; source_quote:string}[];
        }[];
      };
      systemFollowUps?: {requirement_ids?:string[]}[];
      durationChoices?: Record<string,string>;
    } | null;
  } | null;
}
interface RawManifest extends Record<string,unknown> {
  product: string;
  format?: string;
  format_version: number;
  compression?: string;
  data_schema_version:number;
  app_version:string;
  platform:string;
  created_at:string;
  included_sections:unknown;
  excluded_sensitive_sections:unknown;
  secrets_included:boolean;
}
// Candidate fields are read only by the validator. Not an accepted archive.
export interface StreamCandidate {
  manifest: RawManifest;
  state: StoredSections & Partial<Record<keyof JobArchiveCounts,Rows>>;
  settings: BackupPreferences;
  counts: JobArchiveCounts;
  checksums: Record<string,string>;
}
export type ReviewedFile = ValidatedArchive & (
  | {large?:false;dispose?:never}
  | {large:true;counts:JobArchiveCounts;databasePath:string;databaseSHA256:string;dispose():Promise<void>}
);
export type RecoveryRecord = {settings:BackupPreferences} & (
  | {format:3;previousArchive:string}
  | {format?:never;previous:StoredSections}
);
export interface LogicalCandidate {
  manifest: RawManifest;
  data: {state: StoredSections; settings: BackupPreferences};
  checksums: Record<string,string>;
}
export type RolledBack = {
  state: ArchiveState;
  settings: BackupPreferences;
  large?:false;
  dispose?:never;
};
export type Restorable = ReviewedFile | RolledBack | Awaited<ReturnType<typeof import('../desktop/large-backup.mjs').stageLogicalArchive>>;
type DataState = ArchiveState & StoredSections;
export interface BackupServiceInput {
  directory: string;
  appVersion?:string;
  largeThreshold?:number;
  write?(path:string,value:unknown):Promise<void>;
  writeArchive?(path:string,bytes:Buffer):Promise<void>;
  store: StreamExport['store'] & {
    snapshot(key:string):Promise<DataState>;
    snapshotBase?(key:string):Promise<DataState>;
    rawSnapshot(key:string):Promise<StoredSections|null>;
    rawBaseSnapshot?(key:string):Promise<StoredSections|null>;
    storageDiagnostics(key:string, options?:{backgroundReadyIntegrity:boolean}):Promise<{jobCount:number}>;
    replaceSnapshot(key:string,state:StoredSections):Promise<unknown>;
    replaceDatabaseSnapshot(key:string,path:string,state:ArchiveState):Promise<unknown>;
    readAgent?(key:string):Promise<{documentDirectory?:string} | null>;
  };
  runtime: {
    profileKey:string;
    preferences():BackupPreferences;
    restorePreferences(preferences:BackupPreferences):Promise<unknown>;
  };
}
