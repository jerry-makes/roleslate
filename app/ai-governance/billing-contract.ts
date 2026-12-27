/** Wire data and snapshots are still validated at runtime before funds can be reserved. */
export interface ProviderModel {
  provider: string;
  model: string;
  endpoint: string;
}
interface Revision extends Pick<ProviderModel, 'provider' | 'model'> {
  id: string;
  modelRevision: string;
}
export interface Price extends Revision {
  currency: string;
  unit: string;
  validFrom: string;
  validUntil: string;
  verificationMaxAgeMs: number;
  rates: Record<string, string>;
  evidence: { method: string; url: string; verifiedAt: string; contentHash: string };
  peakPolicy: unknown;
  extraChargesKnown: boolean;
}
export interface BillingRule extends Revision {
  protocol: string;
  endpoint: string;
  outputUsageIncludesReasoning: boolean;
  outputCapIncludesReasoning: boolean | null;
  inputBoundEvidence?: string | null;
  evidenceType: string;
  evidenceReference: string;
}
export interface CatalogOptions {
  prices?: readonly Price[];
  rules?: readonly BillingRule[];
  trustedEvidence?: readonly string[];
  allowMock?: boolean;
  now?: () => number;
}
export interface WireRequest extends Pick<ProviderModel, 'provider' | 'endpoint'> {
  serializedBody: string;
  serializerVersion: string;
}
export interface Inspection extends ProviderModel {
  serializerVersion: string;
  bodyHash: string;
  requestHash: string;
  bytes: number;
  outputCap: number;
  thinkingMode: unknown;
  stream: unknown;
}
export interface Meter {
  kind: string;
  inputTokens: number;
  version: string;
  requestHash: string;
  evidenceReference: string;
  coversSchema?: boolean;
  coversMessages?: boolean;
  coversThinking?: boolean;
}
export interface Risk {
  accepted: boolean;
  reference: string;
  versionHash: string;
  requestHash: string;
  expiresAt: string;
  marginNano: string;
  reasoningTokenEstimate?: number;
}
export interface Estimate {
  request: Inspection;
  priceId: string;
  ruleId: string;
  modelRevision: string;
  meter?: Meter | null;
  mode?: string;
  riskAcceptance?: Risk;
}
export interface Offer extends Omit<Estimate, 'riskAcceptance'> {
  riskProposal?: Risk;
}
export interface Blocked {
  status: 'BLOCKED';
  reasons: string[];
  reserveNano: null;
  estimateNano: null;
  boundNano: null;
}
export interface Reservation {
  status: 'PROPOSED' | 'QUOTED';
  mode: string;
  currency: string;
  versions: { price: Price; rule: BillingRule; versionHash: string };
  requestHash: string;
  meter: Meter;
  outputCap: number;
  reserveNano: string;
  estimateNano: string | null;
  boundNano: string | null;
  outputBoundVerified: boolean;
  providerAbsoluteCap: false;
}
export interface Usage {
  input_tokens: number;
  output_tokens: number;
  total_tokens?: number;
  input_tokens_details?: { cached_tokens?: number };
  output_tokens_details?: { reasoning_tokens?: number };
}
export interface Settlement {
  quote: Reservation;
  responseModel: string;
  usage?: Usage | null;
}

export type Receipt = {
  status: 'UNKNOWN';
  reason: string;
  actualNano: null;
  heldNano: string;
  stopFurtherRequests: true;
} | {
  status: 'OVER_RESERVATION' | 'RECONCILED';
  currency: string;
  actualNano: string;
  releasedNano: string;
  estimateErrorNano: string | null;
  usage: Usage;
  rateCertainty: 'CONSERVATIVE_UNCACHED' | 'LOCKED_RATE_VERSION';
  stopFurtherRequests: boolean;
  providerInvoiceVerified: false;
};
