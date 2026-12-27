import type { IncomingMessage, ServerResponse } from 'node:http';
import type { PoolJob } from '../app/job-pool.mjs';
import type { RiskInput } from '../app/job-risk.mjs';
import type { IndexRequest, SaveRequest } from '../app/job-index-search.mjs';
import type { createProfileStore } from '../app/profile-store.mjs';
import type { createSourceInspector } from '../app/source-adapters.mjs';
import type { createOpportunityDiscovery } from '../app/opportunity-discovery.mjs';
import type { createRecruitmentRecheck } from '../app/recruitment-verification.mjs';
import type { readJson } from '../app/workbench-http.mjs';

interface Snapshot { content:RiskInput; contentHash:string }
export type Job = PoolJob & {
  contentHistory: (Snapshot & { version:number })[];
  pendingSourceUpdate?: Snapshot | null;
};
export interface Listing { items: PoolJob[] }
type Store = ReturnType<typeof createProfileStore>;
type Discovery = ReturnType<typeof createOpportunityDiscovery>;
export type DiscoveryState = Awaited<ReturnType<Store['readDiscoveryPreferences']>>;

// The store's shared write queue does not yet infer its callback result.
// Declare just the results the route consumes, keeping the real call signatures.
type JobResults = {
  readJobOpportunity: Job | null;
  updateRecruitmentVerification: Job;
  saveJobOpportunities: Job[];
  updateJobOpportunity: Job;
};
type Operations = Pick<Store,
  'readListingPreferences' | 'readDiscoveryPreferences' | 'saveSharedArticle' |
  'queryCompanyOpportunities' | 'queryRecentOpportunities' | 'queryJobOpportunities' |
  'readJobComparison' | 'readPoolMatchAssessment' | 'editJobOpportunityContext' |
  'readJobActionPlan' | 'editJobActionPlan' | 'readJobOpportunityContext' |
  'read' | 'deleteJobOpportunity' | 'editJobOpportunity' | 'convertJobOpportunity'
> & {
  [K in keyof JobResults]: (...args: Parameters<Store[K]>) => Promise<JobResults[K]>;
};

export type TableInput = { url:string; text:string; format:string };
export type PageInput = { url:string; readId?:string };
type Inspector = Pick<ReturnType<typeof createSourceInspector>,
  'pageProgress' | 'readArticlePoster' | 'posterOcr' | 'saveBatch' | 'inspect' | 'save'
> & {
  inspectPage(key:string, url:string, options:{signal:AbortSignal; copiedTable?:TableInput; readId?:string}): Promise<unknown>;
};
export type { IndexRequest, SaveRequest, PoolJob };

export interface RequestContext {
  request: IncomingMessage & {url:string};
  response?: Pick<ServerResponse, 'once' | 'destroyed' | 'removeListener'>;
  key:string;
  store:Operations;
  readJson:typeof readJson;
  sourceInspector:Inspector;
  opportunityDiscovery?: Pick<Discovery, 'jobSearch' | 'reviewJobRadar'>;
  checkRecruitment?:ReturnType<typeof createRecruitmentRecheck>;
}
