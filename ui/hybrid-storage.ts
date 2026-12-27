/** Only the hybrid coordinator owns transaction recovery and storage activation.
 * Domain-specific values stay opaque here. Profile validators decode them.
 */
export type JobField = 'jobOpportunities' | 'jobOpportunityContexts' | 'jobActionPlans';
export type Projection = Partial<Record<JobField, unknown[]>>;
export type StoredBase = Projection & Record<string,unknown> & {
  data_schema_version?:number;
  job_storage?:string;
  profile?: import('../app/job-personal-screening.mjs').ScreeningProfile;
  opportunityDiscovery?: import('./src/announcement-contract').NoticeSnapshot & {preferences:ReturnType<typeof import('../app/discovery-preferences.mjs').emptyDiscoveryPreferences>; revision?:number};
};
export type IntegrityStatus = 'valid' | 'invalid' | 'unavailable';
export interface StoragePorts {
  pathFor:(key:string)=>string;
  writeJson:(key:string,value:StoredBase)=>Promise<unknown>;
  empty:()=>StoredBase;
  validate:(input:unknown)=>StoredBase;
  onIntegrityCheck?:(status:IntegrityStatus)=>void;
}
export interface ReadOptions { backgroundReadyIntegrity?:boolean; metadataOnly?:boolean }
export interface ReadSnapshot {value:StoredBase;cached:boolean}
export interface PendingRead {
  key:string;
  mask:number;
  promise:Promise<ReadSnapshot>;
  shared:boolean;
}
export interface CachedViews {
  key:string;
  bytes:Buffer;
  views:Map<number,StoredBase>;
}
export type WorkflowVersions = Record<JobField,Record<string,string>>;
export type ReadScope = 'agent' | 'assistantData';
export type EditField = 'analysisHistory' | 'aiLedger' | 'globalMatches';
export interface Journal {previousJson:StoredBase|null}
export interface JobMetadata {
  format: {engine:string;schema:number;createdAt:string};
  projection_version: string;
  activation: {ready:boolean;restoredFrom?:string};
  transaction: Journal & {kind?:'database'; undo?:unknown[]};
}
export type MetadataRead = <K extends keyof JobMetadata>(key:K)=>JobMetadata[K]|null;
export type Repository = ReturnType<typeof import('../app/job-sqlite.mjs').openJobRepository>;
export type FullRepository = Extract<Repository, {snapshot:unknown}>;
export type Reader = ReturnType<typeof import('../app/company-query-worker.mjs').createCompanyQueryReader>;

export interface Storage {
  use<T>(key:string, action:(db: FullRepository)=>T|Promise<T>, options?:Omit<ReadOptions,'metadataOnly'>):Promise<T>;
  readMatchingScope:(key:string,criteria:unknown,window:unknown,signal?:AbortSignal)=>ReturnType<Reader['read']>;
  readCompanyView:(key:string,query:URLSearchParams|string,options:object,signal?:AbortSignal)=>ReturnType<Reader['read']>;
  readRecentView:Storage['readCompanyView'];
  warmCompanyReads:Reader['warm'];
  waitForCompanyReads:Reader['idle'];
  rawBase:(key:string)=>Promise<StoredBase|null>;
  replaceDatabase:(key:string,path:string,value:StoredBase)=>Promise<StoredBase>;
  commitWorkflow:(key:string,value:StoredBase,baseline:WorkflowVersions)=>Promise<StoredBase>;
  updateBaseField:(key:string,field:EditField,edit:(rows:unknown[])=>unknown[])=>Promise<void>;
  commitBase:(key:string,value:StoredBase)=>Promise<StoredBase>;
  readBase(key:string,include?:readonly ReadScope[]):Promise<StoredBase>;
  readBase<T>(key:string,include:readonly ReadScope[],select:(value:StoredBase)=>T):Promise<T>;
  replace:(key:string,value:StoredBase)=>Promise<StoredBase>;
  read:(key:string)=>Promise<StoredBase>;
  commit:(key:string,value:StoredBase)=>Promise<StoredBase>;
  raw:(key:string)=>Promise<StoredBase|null>;
}

// While building a practice snapshot all edits are synchronous and local.
// The staging store never runs the background readers or recovery journal.
export interface SeedStorage {
  use<T>(key:string, action:(db:FullRepository)=>T):T;
  readBase(key:string, include:string[]):StoredBase;
  readBase<T>(key:string, include:string[], select:(value:StoredBase)=>T):T;
  read(key:string):Record<string,unknown>;
  commitBase(key:string, value:Record<string,unknown>):Record<string,unknown>;
  updateBaseField(key:string, field:string, edit:(previous:unknown)=>unknown):void;
  commitWorkflow(key:string, value:Record<string,unknown>, baseline:WorkflowVersions):Record<string,unknown>;
}
export type SeedStorageFactory = (directory:string, ports:StoragePorts) => SeedStorage;
