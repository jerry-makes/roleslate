import type { IncomingMessage } from 'node:http';
import type { Profile } from '../profile-contract';
import type { Meter, ProviderModel, WireRequest, Inspection, Risk } from './billing-contract';
import type { Plan, Later } from './execution-contract';
import type { CoordinatorPorts } from './ledger-contract';

export type ScreeningRequest = IncomingMessage & { method: string; url: string };
export interface Input {
  mode: 'economy' | 'balanced' | 'coverage';
  runId: string;
  confirmed: boolean;
  tokenBudget?: number;
}
export interface PlanRecord {
  spec: Plan;
  providerMetadata?: ProviderModel;
  priceId: string;
  ruleId: string;
  modelRevision: string;
  contentDigest?: string;
  meterForRequest?(request: Inspection): Meter | null;
  riskForRequest?(request: Inspection): Risk | undefined;
}
type Transport = ReturnType<typeof import('./live-transport.mjs').createLocalLiveTransport>;
type ContentBinding = ReturnType<typeof import('./controller.mjs').describeWireRequest>['binding'];
export interface Preview {
  wires: WireRequest[];
  bindings: ContentBinding[];
  contentDigest: string;
}
export interface FactoryOptions {
  root: string;
  catalog: CoordinatorPorts['catalog'];
  plans?: readonly PlanRecord[];
  getPlans?(): readonly PlanRecord[];
  verifyPlan?(plan: Plan): Later<boolean>;
  installationId?: string;
  now?: () => number;
  migrationCheck?(): void;
  executionKind?: string;
  rootPolicy?: object;
  allowDeniedTasks?: boolean;
  mockTransport?: Transport;
  localLiveTransport?: Transport;
  observePreflight?(info: {
    inspection: Inspection; binding: ContentBinding; taskId: string;
    authorizationId: string | null; liveApproved: boolean; phase: string; blocked: boolean;
  }): void;
}
export interface Services {
  authenticateLocal(request: ScreeningRequest): { token: string; state: {expiresAt: number} } | null;
  store: { sourceCacheDirectory: string; read(key: string): Promise<Profile> };
  planScreening(key: string, input: Input, metadata: ProviderModel): Promise<Preview>;
}
export interface Task {
  task_id: string;
  task_type: string;
  owner: string;
  governance?: unknown;
}
export interface Selection {
  key: string;
  input: Input;
  run: { rows: readonly unknown[] };
}
interface RequestState {
  principal: object;
  request: ScreeningRequest;
  key: string;
  chunks: string[];
}
export interface Allowed extends RequestState {
  spec: Plan;
  record: PlanRecord;
  input: Input;
  contentDigest?: string;
}
export interface Refused extends RequestState {
  spec: null;
  record: null;
}
export type Admission = Allowed | Refused;
interface Activity {
  active: boolean;
  owner: string;
  inflight: number;
  metadata: {version: number; authorizationId: string | null; taskId: string; action: string};
  tickets: object[];
  intents: Map<string, object>;
}
export type Entry = Admission & Activity;
export type Runnable = Allowed & Activity;
export interface Preparation {
  stage: string;
  provider: {provider: string; id?: string} | {id: string; provider?: string};
  endpoint: string;
  serializedBody: string;
  attempt: number;
}
export interface Ticket {
  sent: boolean;
  finished: boolean;
  requestId?: string;
  entry: Entry;
  ticket: object;
  wire: WireRequest;
}
export type Sent = Ticket & {sent: true; requestId: string};
