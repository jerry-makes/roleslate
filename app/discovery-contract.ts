import type {RoleEdit,RoleState,RoleProfile,RoleOutput,RoleInput as ExplorationInput} from './role-contract';
// Search adapters may receive a query and supported filters. Keep the
// selected direction on the result side, outside the adapter request.
export interface Direction { id: string; name?: string }
export interface SourceJob {
  source_url: string;
  source_external_id?: string | null;
  title?: string | null;
  company?: string | null;
  location?: string | null;
  employment_type?: string | null;
  published_at?: string | null;
  published_at_source?: string | null;
  source_snippet?: string | null;
}
export interface SourceRef {
  id?: string;
  name: string;
  url: string;
  external_id?: string | null;
}
export interface Opportunity extends SourceJob {
  id: string;
  source_id?: string;
  source_name: string;
  canonical_url: string;
  source_refs?: SourceRef[];
  discovered_at: string;
  job_text_status: string;
  raw_job_text?: string|null;
  fetched_url?: string;
  saved?: boolean;
  created_at?: string;
  updated_at?: string;
  role_direction_id?: string|null;
  role_direction_name?: string|null;
  converted_workspace_id?: string|null;
}
export interface Discovery {
  saved: Opportunity[];
  latest: {results: Opportunity[]} | null;
}
export interface SearchOptions {
  name?: string;
  filters?: string[];
  timeoutMs?: number;
  searchJobs?(request: {query: string; location: string; filters: Record<string, never>; limit: 20},
    context: {signal: AbortSignal}): SourceJob[] | Promise<SourceJob[]>;
}

export interface LocalFilters { location?: string; source?: string; job_type?: string }
export interface LocalQuery extends LocalFilters {
  query?: string;
  keyword?: string;
  refresh?: boolean;
  page?: number;
}
export interface SearchPage { results: unknown[]; next_page?: unknown }
export interface LocalAdapter {
  id: string;
  name: string;
  capabilities: {search: boolean; job_type?: boolean; location?: boolean};
  minimumIntervalMs?: number;
  timeoutMs?: number;
  search(request: {keyword: string; location: string; job_type: string; page: number},
    context: {signal: AbortSignal}): SearchPage | Promise<SearchPage>;
  normalize(value: unknown): SourceJob;
}
export interface RegisteredSource {
  id: string;
  name: string;
  sourceUrl: string;
  adapterId: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
  lastRunAt: string | null;
  lastSuccessAt: string | null;
  lastResultSummary: Record<'duplicate' | 'failed' | 'found' | 'new', number> | null;
  isNew?: boolean;
  automatic?: boolean;
  removedAt?: string | null;
  jobCount?: number;
  foundFrom?: string;
  verification?: {status: 'pending' | 'verified' | 'failed'; checkedAt: string | null;
    reason: string | null; sampleJobs: number};
  migration?: {originalId: string; employer: string; method: 'tenant' | 'redirect';
    tenantId: string | null; at: string; urls: string[]};
}

// The server owns authentication and request parsing. Keep the scope of a
// discovery operation separate from role exploration and workspace creation.
type Path = {method?:string;url:string};
export type DiscoveryPage = {
  id:string;
  query:string;
  location:string;
  source_filter?:string;
  results:Opportunity[];
};
export type SavedResults = {latest:DiscoveryPage|null;saved:Opportunity[]};
export type Roles = RoleState;
export type WorkspaceInput = {title?:string;company?:string};
type DiscoveryStore = {
  readRoles(key:string):Promise<Roles>;
  readDiscovery(key:string):Promise<SavedResults>;
  commitSearch(key:string,latest:DiscoveryPage):Promise<SavedResults & {latest:DiscoveryPage}>;
  editOpportunity(key:string,id:string,operation:'save'|'delete'|'unavailable'|'preview',data?:unknown):Promise<{discovery:SavedResults;opportunity:Opportunity}>;
  convertOpportunity(key:string,id:string,jd:string,details:WorkspaceInput):Promise<unknown>;
  createWorkspace(key:string,item:WorkspaceInput & {jdText:string}):Promise<unknown>;
};
interface DiscoveryInput extends LocalQuery, WorkspaceInput {
  role_direction_id?:string;
  id?:string;
  url?:string;
  confirmed?:unknown;
  jd_text?:unknown;
}
export interface DiscoveryRequest {
  request:Path;
  key:string;
  store:DiscoveryStore;
  source:{
    name?:string|null;
    configured:boolean;
    filters:string[];
    sources?:unknown[];
    search(input:DiscoveryInput,direction:Direction|null):Promise<DiscoveryPage>;
  };
  fetchSource(url:string):Promise<unknown>;
  readJson(request:Path):Promise<DiscoveryInput>;
  rateAllowed():boolean;
}

export type RoleInput = {operation?:string;data?:RoleEdit;context?:string;requested_direction?:string};
type RoleResult = {ok:false;attempts?:number} | {ok:true;value:RoleOutput;input:ExplorationInput};
type RoleSnapshot = ReturnType<typeof import('./role-exploration.mjs').explorationSnapshot>;
export type Latest = ReturnType<typeof import('./role-exploration.mjs').explorationFromOutput>;
export interface RoleRequest {
  request:Path;
  key:string;
  store:{
    readRoles(key:string):Promise<Roles>;
    read(key:string):Promise<RoleProfile>;
    editRoles(key:string,operation:string|undefined,data:RoleInput['data']):Promise<Roles>;
    commitExploration(key:string,latest:Latest,snapshot:RoleSnapshot):Promise<Roles>;
  };
  readJson(request:Path):Promise<RoleInput>;
  exploreRoles(profile:RoleProfile,options:RoleInput):Promise<RoleResult>;
  claimProfileOperation(key:string,domain:'exploration'):()=>boolean;
  respond(status:200|404|409|502,data:{roles:unknown}|{error:string;attempts?:number}):void;
}

// Storage operations always run against a complete envelope. The public
// discovery snapshot deliberately omits workspace and profile fields.
export type DiscoveryEnvelope = import('./profile-workspaces.mjs').Envelope & {
  profile: RoleProfile;
  discovery: SavedResults;
  roles: Roles;
};
export interface DiscoveryStorage {
  serializeWrite: ReturnType<typeof import('./profile-writes.mjs').createProfileWrites>['serializeWrite'];
  readCoreEnvelope(key:string):Promise<Pick<DiscoveryEnvelope,'discovery'|'roles'>>;
  readEnvelope(key:string):Promise<DiscoveryEnvelope>;
  atomicWrite(key:string,next:DiscoveryEnvelope):Promise<unknown>;
}
