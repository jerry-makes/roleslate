import type { Estimate, Inspection, Receipt, Reservation, Usage, WireRequest } from './billing-contract';
import type { Binding, TaskIntent } from './execution-contract';

export interface DatabaseOptions {
  root: string;
  now?: () => number;
  migrationCheck?(): void;
  rootPolicy?: object;
}
export interface TaskClaim {
  authorizationId: string;
  sampleId: string;
  taskId: string;
  intentId: string;
}
export interface Reserve {
  authorizationId: string;
  intent: TaskIntent;
  inspection: Inspection;
  quote: Reservation;
}
export interface LedgerGrant {
  id: string;
  body: string;
  hash: string;
  status: 'ACTIVE' | 'PAUSED' | 'REVOKED';
}
export interface Claimed {
  task_id: string;
  sample_id: string;
  intent_id: string;
}
export interface LedgerRow {
  id: string;
  grant_id: string;
  batch_id: string;
  intent_id: string;
  task_id: string;
  principal_id: string;
  capability: string;
  sample_id: string;
  input_hash: string;
  state: 'CREATED' | 'AUTHORIZED' | 'RESERVED' | 'DISPATCHING' | 'SUCCEEDED' | 'FAILED' | 'UNKNOWN' | 'CANCELLED_UNSENT';
  billing_state: 'UNRESERVED' | 'HELD' | 'SETTLED' | 'UNKNOWN' | 'RELEASED';
  owner: string | null;
  body: string;
  created_at: number;
  updated_at: number;
}
export interface Charge {
  inspection: Inspection;
  quote: Reservation;
  binding: Binding;
  trigger: string;
  reservationDay: string;
  priceVersion: string;
  billingRuleVersion: string;
  mode: string;
  usage: Usage | null;
  actualNano: string | null;
  failureReason: string | null;
  receipt?: Receipt;
}
export interface Account {
  id: string;
  scope: string;
  currency: string;
  limit_nano: string;
  held_nano: string;
  spent_nano: string;
  attempts: number;
  max_requests: number;
}
export interface Hold extends Pick<Account,'held_nano'|'spent_nano'|'limit_nano'> {
  account_id: string;
  request_id: string;
  amount_nano: string;
}
export interface AuditRow {
  seq: number;
  request_id: string | null;
  event: string;
  at: number;
  metadata: string;
}
export type {Receipt};
export interface CoordinatorPorts {
  authority: ReturnType<typeof import('./context.mjs').createContextAuthority>;
  catalog: ReturnType<typeof import('./accounting.mjs').createAccountingCatalog>;
  ledger: ReturnType<typeof import('./ledger.mjs').openGovernanceLedger>;
  now?: () => number;
}
export interface Prepare extends Omit<Estimate, 'request' | 'mode'> {
  intent: object;
  authorizationId: string;
  wire: WireRequest;
}
export interface Attempt {
  id: string;
  intent: object;
  quote: Reservation;
  quoteInput: Estimate;
  state: string;
}
export interface Outcome {
  responseModel: string;
  usage?: Usage | null;
  success: boolean;
  failureReason?: string | null;
}
