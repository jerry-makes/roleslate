import type {PoolOptions} from './job-pool.mjs';
import type {StoredOpportunity} from './opportunity-record.ts';
import type {EvidenceProfile, LocalIndex, Feature, Membership, SelectionCriteria} from './matching-contract.ts';

export type Grade = 'extreme'|'high'|'medium'|'low';
export interface Assessment {
  fitLevel: Grade;
  reason: string;
  evidence: {id: string; quote: string}[];
  gaps: string[];
  unknowns: string[];
}
export interface Ranked extends Assessment {
  jobId: string;
  title: string;
  jdVersion?: number;
  assessedAt?: string;
}
export type Fact = EvidenceProfile['facts'][number] & {
  experienceId: string | null;
  field?: string;
  source?: 'experience_details';
};
export interface SearchProfile {
  revision: number;
  skills: {id:string; name:string; supportLost?:boolean; evidenceId?:string|null}[];
  experiences: {id: string; title: string; kind: string; resumeDetails?: Record<string,string>}[];
  evidence: (EvidenceProfile['facts'][number] & {origin: string; state: string; experienceId?: string})[];
  personalInformation?: {targetRole?: string; location?: string};
}
interface ProfileSnapshot extends Omit<SearchProfile, 'evidence'> { evidence: Fact[] }
interface State {
  globalMatches?: MatchRecord[];
  career?: import('./pool-match-results.mjs').MatchState['career'];
  profile: SearchProfile;
  jobOpportunities: StoredOpportunity[];
  jobOpportunityContexts?: PoolOptions['contexts'];
  jobActionPlans?: PoolOptions['plans'];
  opportunityDiscovery?: Pick<PoolOptions,'preferences'>;
}
export type Listing = Pick<StoredOpportunity, 'id' | 'company' | 'location' | 'title'>;
export type LoadJob = (id: string) => StoredOpportunity;
export type PendingJob = {id: string; unknowns: string[]} & (
  {job: StoredOpportunity; loadJob?: undefined} | {job: null; loadJob: LoadJob}
);
export interface Candidate extends Listing {
  employmentType: string;
  education?: string | null;
  experience?: string | null;
  salary?: string | null;
  description: string;
  contentVersion?: number;
  contentHash?: string;
  unknowns: string[];
  snapshot?: StoredOpportunity;
}
export interface Collection {
  candidates: Candidate[];
  excluded: {jobId:string; title:string; reasons:string[]}[];
  eligible: number;
  unknown: number;
  excludedTotal: number;
}
export interface Slice {offset:number; limit:number; ids?: ReadonlySet<string>}
export interface ScopeInput {legacy?:boolean; page?:number; ids?: Set<string>; signal?:AbortSignal}
interface Model {id:string; version:number; provider:string; modelId:string; name:string}
interface MatchBase {
  callLimit?:number;
  id: string;
  name: string;
  nameOrigin?: 'manual' | 'criteria';
  createdAt: string;
  updatedAt: string;
  finishedAt?: string;
  model: Model;
  status: 'running' | 'failed' | 'paused' | 'completed';
  stage: 'evaluating' | 'ranking' | 'completed';
  error: string | null;
  criteria: SelectionCriteria;
  profileHash: string;
  rows: Ranked[];
  ranking: string[] | null;
  eligible: number;
  unknown: number;
}
export interface FullMatch extends MatchBase, Collection {
  ruleVersion: 'global-fit-v1' | 'global-fit-v2-profile';
  profile: ProfileSnapshot;
  membership?: never;
  attempted?: never;
  roundNumber?: never;
  pendingReassessment?: never;
  retryIds?: never;
  profileReady: boolean;
  excludedTruncated: boolean;
}
export interface RoundMatch extends MatchBase {
  ruleVersion: 'bounded-match-v1';
  membership: Membership;
  candidates: {id:string; title:string; unknowns?:string[]}[];
  legacyCandidates?: Candidate[];
  profile: RoundProfile;
  attempted: string[];
  roundNumber: number;
  roundSize: number;
  roundReviewed: number;
  roundCalls: number;
  authorizedLimit: number;
  roundDefault?: number|string|null;
  pendingReassessment: string[];
  retryIds: string[];
}
export type MatchRecord = FullMatch | RoundMatch;
export interface StartInput {
  criteria?: Partial<SelectionCriteria>;
  page?: number;
  name?: string;
  previewFingerprint?: string;
  configurationSignature?: string;
}

interface MatchView {
  matchView: true;
  membership: Membership;
  grades: [string,number,boolean][];
  bucket: string;
  params: string;
  profile: SearchProfile;
  preferences?: PoolOptions['preferences'];
}
export interface MatchingStore {
  snapshot(key:string):Promise<State>;
  snapshotBase(key:string):Promise<State>;
  snapshotWorkflow?(key:string):Promise<State>;
  readGlobalMatches(key:string, options?:{runningOnly:boolean}):Promise<MatchRecord[]>;
  editGlobalMatches(key:string, edit:(records:MatchRecord[])=>MatchRecord[]):Promise<MatchRecord[]>;
  visitJobOpportunities?(key:string, collect:(job:StoredOpportunity,load?:LoadJob)=>void, scope:{scope:SelectionCriteria['scope']}):Promise<void>;
  readMatchingScope(key:string, criteria:SelectionCriteria, options:Slice, signal?:AbortSignal):Promise<Collection>;
  readMatchingScope(key:string, criteria:SelectionCriteria, options:MatchView):Promise<{
    items: {id:string}[];
    matchRows?: Record<string,Ranked>;
  }>;
  readMatchingLimit?(key:string,explicitOnly?:boolean):Promise<number|string|undefined>;
  readMatchingScope(key:string, criteria:SelectionCriteria, options:{terms:Feature[]}, signal?:AbortSignal):Promise<Membership>;
  readMatchingJobs(key:string, ids:string[], scope?:SelectionCriteria['scope']):Promise<(StoredOpportunity | null)[]>;
}

export interface MatchingModels {
  selected(key:string, feature:'matching', id?:string):Promise<Model & {matchingCapacity?:Capacity; connection?:{capabilities:string[]}}>;
  describe(key:string, feature:'matching', id:string):Promise<{configurationSignature:string}>;
  request(key:string, payload:{
    feature:'matching'; id:string; taskId:string; signal:AbortSignal; requireCapability:'structured'; configurationSignature?:string;
    messages:{role:'system'|'user';content:string}[]; format:object;
  }):Promise<Reply>;
}
export interface MatchingOptions {
  store:MatchingStore;
  models:MatchingModels;
  now?:()=>number;
}

export interface Capacity {contextTokens?:number; outputTokens?:number}
export interface Budget {context:number; output:number; perResult:number}
export interface Reply {text:string; outputLimited?:boolean; usage?:{outputTokens?:number}}
export type RoundProfile = EvidenceProfile & {location:string};
export interface RoundInput {
  id?: string;
  criteria?: Partial<SelectionCriteria>;
  limit?: number|string;
  resumeLimit?: number|string;
  allSelected?: boolean;
  reassess?: boolean;
  previewFingerprint?: string;
  configurationSignature?: string;
}
export interface RoundPlan {
  fingerprint: string;
  criteria: SelectionCriteria;
  ids: string[];
  hashes: (string|undefined)[];
  membership: Membership;
  p: RoundProfile;
  index: LocalIndex;
  limit: number|string;
  allSelected?: boolean;
  resumeDefault?: number|string|null;
  reassess: boolean;
  pending: string[];
  oldId: string|null;
  revision?: number;
  created: number;
}
export type JobRef = Pick<StoredOpportunity,'id'|'contentHash'>;
export interface PromptJob {
  data: Pick<StoredOpportunity,'id'|'title'|'company'|'location'|'education'|'experience'|'salary'|'description'|'requirements'> &
    {type:string;factIds?:string[]};
  ids:Set<string>;
  skills:Set<string>;
  title:string;
  version?:number;
}
export interface RoundRuntime extends Required<MatchingOptions> {
  runs: Map<string,{id:string;controller:AbortController}>;
  starting: Set<string>;
  edit(key:string, id:string, change:(record:RoundMatch)=>void):Promise<MatchRecord[]>;
}
