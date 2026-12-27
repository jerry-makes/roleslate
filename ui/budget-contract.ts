import type {Price, BillingRule, CatalogOptions, ProviderModel, Inspection, Meter, Risk} from '../app/ai-governance/billing-contract';

export interface BudgetInput extends ProviderModel {
  currency: string;
  price: Price;
  rule: BillingRule;
  meter: { kind: string; version: string; evidenceReference: string; requests: Record<string, number> };
  budget: {
    maxSpendNano: string;
    maxRequestSpendNano: string;
    riskBufferNano: string;
    maxAttempts: number;
    expiresAt: number;
    stopConditions: string[];
  };
  screening?: { mode: string; tokenBudget: number };
}
export interface Options extends Pick<CatalogOptions, 'trustedEvidence'|'allowMock'|'now'> {
  metadata?: ProviderModel;
}
export interface Metering {
  meterForRequest(inspection: Inspection): Meter | null;
  riskProposalForRequest(inspection: Inspection): Risk;
}
export interface ReferenceOptions extends Pick<Options, 'metadata'|'now'> {
  limits?: unknown;
}
export interface EvidenceRecord {
  kind: string;
  file: string;
  sourceUrl: string;
  contentHash: string;
}
export interface Review {
  binding: ProviderModel & {modelRevision: string; pricingVersion: string; meterVersion: string};
  evidence: (Omit<EvidenceRecord, 'file'> & {data: unknown})[];
  verification: Price['evidence'];
  budget: BudgetInput['budget'];
}
export interface ReviewOptions {
  now?: () => number;
  confirmNative?(review: Review): Promise<{response: number}>;
}
export interface EvidenceRequest {
  directory?: string;
  metadata?: ProviderModel;
  allowReview?: boolean;
}
