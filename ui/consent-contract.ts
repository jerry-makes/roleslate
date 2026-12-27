import type {ProviderModel, Inspection, Risk, Reservation, WireRequest} from '../app/ai-governance/billing-contract';
import type {Plan, DesktopRoot, Later} from '../app/ai-governance/execution-contract';
import type {FactoryOptions, PlanRecord} from '../app/ai-governance/product-contract';
import type {Account} from '../app/ai-governance/ledger-contract';

export interface ConsentInput {
  runId: string;
  mode?: string;
  tokenBudget?: number;
}
export interface Proposal extends PlanRecord {
  retention: {directory: string; until: string; rawResponse: boolean};
  wires: WireRequest[];
  configurationHash?: string;
  stopConditions?: readonly string[];
  riskProposalForRequest?(request: Inspection): Risk;
}
export interface EstimateSnapshot {
  spec: Plan;
  quotes: Reservation[];
  accounts: Account[];
  retention: Proposal['retention'];
  wireHashes: string[];
  snapshotHash: string;
}
export interface Pending {
  input: ConsentInput;
  plan: Proposal;
  snapshot: EstimateSnapshot;
  expiresAt: number;
}
export interface NativeReview extends Pick<Plan,
  'provider'|'model'|'endpoint'|'mode'|'maxRequests'|'currency'|'expiresAt'|'budgets'|'bindings'> {
  quotes: Reservation[];
  riskAcceptance: false;
  stopConditions: readonly string[];
  retention: Proposal['retention'];
  dataFields: string[];
  promptSummary: string;
  schemaSummary: string;
}
export interface ConsentOptions {
  resolvePlan(input: ConsentInput): Later<Proposal>;
  confirmNative(review: NativeReview): Later<{response: number}>;
  verifyConfiguration?(expected?: string): Later<boolean>;
}
export interface ConsentHost extends DesktopRoot, ConsentOptions {
  rootPolicy: object;
  catalog: FactoryOptions['catalog'];
  now?: () => number;
}
export interface PilotOptions extends DesktopRoot {
  networkStub?: typeof fetch;
  getMockCredential?: () => Later<string>;
}
export interface Bootstrap extends DesktopRoot {
  env?: Record<string,string|undefined>;
  runtime?: {provider(stage: string): Later<ProviderModel & {getApiKey(): Later<string | undefined>}>};
  networkStub?: typeof fetch;
  fetchImpl?: typeof fetch;
  catalog?: FactoryOptions['catalog'];
  plans?: FactoryOptions['plans'];
  verifyPlan?: FactoryOptions['verifyPlan'];
  now?: () => number;
  consentOptions?: ConsentOptions;
}
