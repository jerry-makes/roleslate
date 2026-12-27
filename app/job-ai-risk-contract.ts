import type {SemanticRequest} from './semantic-execution';

export type ReviewStatus = 'running' | 'suspected' | 'no_signal' | 'insufficient' |
  'failed' | 'cancelled' | 'not_checked' | 'skipped_local';

export interface RiskFinding {
  reason: string;
  quote: string;
}

export interface Review {
  status: ReviewStatus;
  summary?: string;
  findings?: RiskFinding[];
  unknowns?: string[];
  checkedAt?: string;
  cached?: boolean;
}

export type Conclusion = Required<Pick<Review,'findings' | 'unknowns' | 'summary'>> & {
  status: 'suspected' | 'insufficient' | 'no_signal';
};
type RiskModel = {id: string; name: string; version: number; signature: string; configured: boolean};
export type Evaluation = Review & {
  version?: string;
  fingerprint?: string;
  model?: Pick<RiskModel, 'id' | 'name' | 'version'>;
  error?: string;
  localRulesVersion?: string;
};
export interface RiskContext {
  jdText: string;
  operationId: string;
  jobId?: string | null;
  now?: () => number;
}
export type StoredRisk = Evaluation & {
  version: string;
  jdHash: string;
  operationId: string;
  checkedAt: string;
  jobId: string | null;
};
export interface RiskRequest {
  key: string;
  workspaceId: string;
  jobId?: string | null;
  jdText: string;
  title?: string;
  company?: string;
  localRisk?: {findings?: {level: string; title: string; evidence: {quote: string}}[]} | null;
  previous?: Evaluation | null;
  signal?: AbortSignal;
}
export interface RiskPorts {
  resolveModel(key: string): Promise<RiskModel>;
  execute(request: SemanticRequest, model: RiskModel): Promise<
    {ok: true; value: Conclusion; error?: never} | {ok: false; error: string}
  >;
  now?: () => number;
}
