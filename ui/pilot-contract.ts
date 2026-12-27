import type { Profile } from '../app/profile-contract';
import type { StoredOpportunity } from '../app/opportunity-record';
import type { Plan } from '../app/ai-governance/execution-contract';
import type { ProviderModel, WireRequest } from '../app/ai-governance/billing-contract';
import type { Proposal } from './consent-contract';

export interface Query {
  preview(): Promise<{runId: string; rows: {jobId: string}[]}>;
  plan(input: {runId: string; mode: string; tokenBudget: number}, provider: ProviderModel): Promise<ScreeningPlan>;
}
export interface ScreeningPlan extends Proposal {
  bindings: Plan['bindings'];
  provider: ProviderModel;
  inputDigest: string;
  dataFields: string[];
  wires: WireRequest[];
}
export interface FixtureOptions {
  root: string;
  key: string;
  fixtureId: string;
  reuse?: boolean;
  store: {
    sourceCacheDirectory: string;
    read(key: string): Promise<Profile>;
    readJobOpportunities(key: string): Promise<StoredOpportunity[]>;
    save(key: string, profile: Profile, expected: number): Promise<unknown>;
    saveJobOpportunities(key: string, rows: StoredOpportunity[]): Promise<unknown>;
  };
}
export type Snapshot = Awaited<ReturnType<Awaited<ReturnType<
  typeof import('../desktop/pilot-synthetic-preparation.mjs').loadPilotSynthetic
>>['snapshot']>>;

export interface ProposedBudget extends ProviderModel {
  status: string;
  currency: string;
  budget: ReturnType<typeof import('../desktop/pilot-execution.mjs').pilotExecutionBudget>;
  retry: number;
  concurrency: number;
  liveApproved: boolean;
  grant: unknown;
}

export interface ReviewInput {
  snapshot: Snapshot;
  budgetProposal: ProposedBudget;
  reason: string;
}
export interface Preparation {
  snapshot: Snapshot;
  plan: ScreeningPlan;
  bundle: ReturnType<typeof import('../desktop/budget-config.mjs').createBudgetConfiguration>;
  now?: () => number;
}

export interface ReopenOptions {
  sessionId?: string;
  remember?: boolean;
  allowIsolatedCredential?: boolean;
}

// JSON.parse coerces a Buffer using its original text representation.
// These shapes describe the files inspected by the existing admission checks.
export interface BudgetMaterial {
  kind: string;
  instanceId: string;
  currency: string;
  limit: number;
  expiresAt: number;
  attempt: number;
  retry: number;
  concurrency: number;
  liveApproved: boolean;
  grant: unknown;
}
export interface EvidenceMaterial {
  kind: string;
  instanceId: string;
  liveApproved: boolean;
  grant: unknown;
  configContentHash: string;
  providerPricingEvidence: boolean;
  providerMeterEvidence: boolean;
  nativeConsentGranted: boolean;
}
export type FileReader<T> = typeof JSON.parse & ((bytes: Buffer) => T);

export type LiveReview =
  | ReturnType<typeof import('../desktop/pilot-execution.mjs').createPilotExecutionReview>
  | ReturnType<typeof import('../desktop/pilot-execution.mjs').createPilotExecutionProposal>;
