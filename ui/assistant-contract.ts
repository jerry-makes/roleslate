import type {Schedule} from '../app/public/automation-schedule.mjs';
import type {BodyStatus} from '../app/mail-content-status.mjs';
import type {Conditions} from './src/automation-conditions';
import type {Run} from './src/workbench-contract';

export interface AccountInput {
  id?: string;
  provider: string;
  email: string;
  host: string;
  port?: number;
}

interface InboxAccount {
  id: string;
  email: string;
  host: string;
  port: number;
  cursor: number;
  manualSyncLimit?: number;
  active: boolean;
}

interface InboxMessage extends BodyStatus {
  id: string;
  accountId?: string | null;
  identity: string;
  subject: string;
  body: string;
  type: string;
  status: string;
  bodyTextVersion?: number;
  bodyFormat?: string;
  ignored?: boolean;
  readAt?: string;
  createdWorkspaceId?: string;
}

type StoredTask = Schedule & {
  id: string;
  title: string;
  type: string;
  enabled: boolean;
  revision: number;
  conditions?: Partial<Conditions>;
  nextRunAt: string | null;
  aiModelId?: string;
  summaryRetryFrom?: string;
  summaryCompletedJobIds?: string[];
  aiConsent?: {configurationSignature:string;planSignature:string;createdAt:string};
};

// Only fields checked at this boundary. Do not infer that a historical run
// must contain a display title or that an imported message has an account.
export interface AssistantSnapshot {
  revision: number;
  accounts: InboxAccount[];
  messages: InboxMessage[];
  automations: StoredTask[];
  runs: Array<Pick<Run,'id'> & {status:string; startedAt:string}>;
}
