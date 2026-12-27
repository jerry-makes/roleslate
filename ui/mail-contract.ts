import type { AssistantSnapshot } from './assistant-contract';
import type { Identity } from '../app/mail-startup.mjs';
import type { Flight } from '../app/workbench-queries.mjs';
import type { Timeouts, mailDeadline } from '../app/mail-connection.mjs';
import type { BodyStatus } from '../app/mail-content-status.mjs';

type Stored = AssistantSnapshot['messages'][number];
export type MailAccount = AssistantSnapshot['accounts'][number] & Identity & {
  uidValidity?: string | null;
  historyUid?: number;
  legacyMailSince?: number | null;
  hasMore?: boolean;
  lastStatus?: string;
  lastSyncedAt?: string | null;
  lastConnectedAt?: string;
  createdAt?: string;
  lastSync?: Partial<MailCounts> & {status:string; startedAt?:string; finishedAt?:string};
  lastResult?: MailCounts & {status:string} | null;
  lastError?: string | null;
  lastFailure?: ReturnType<typeof import('../app/mail-connection.mjs').mailFailure> | null;
};
export type MailMessage = Stored & {
  syncedAt?: string;
  alertEligible?: boolean;
  sender?: string;
  receivedAt?: string | null;
  bodyReadAt?: string;
  messageId?: string | null;
  origin?: string;
  applicationId?: string | null;
  todoId?: string | null;
} & (
  | { mailbox: 'INBOX'; accountId: string; uid: number; uidValidity: string }
  | { mailbox?: 'LOCAL'; uid?: number; uidValidity?: string }
);

export interface MailData {
  accounts: MailAccount[];
  messages: MailMessage[];
  automations: Array<{accountId?:string; enabled:boolean; lastStatus?:string}>;
}

export interface SingleMessage extends BodyStatus {
  uid: number;
  uidValidity: string;
  messageId?: string | null;
  body?: string;
  bodyFormat?: string;
  bodyTextVersion?: number;
  checkpoint?: false;
}

export interface ReaderOptions {
  signal: AbortSignal;
  timeouts: Timeouts;
  onStage(stage: string): void;
  message: { uid: number; uidValidity: string; messageId: string | null };
}

export type Deadline = ReturnType<typeof mailDeadline>;
export interface MessageContext {
  now(): number;
  stopped(): boolean;
  hash(value: string): string;
  store: { readAssistantData(key: string): Promise<MailData> };
  edit(key: string, mutate: (data: MailData) => void, guard?: () => void): Promise<unknown>;
  mailboxBusy(key: string, account: string, signal?: AbortSignal): boolean;
  mailFlights: Map<string, Flight>;
  mailTimeouts: Timeouts;
  stageOf(flight: Flight, deadline: Deadline, stage: string): void;
  resolveAccount(key: string, input: { id: string }): Promise<{ config: MailAccount; secret: string }>;
  readMailbox(account: MailAccount, secret: string, options: ReaderOptions,
    deadline: Deadline): AsyncIterable<SingleMessage | { checkpoint: true }>;
}

export interface PastedMail {
  confirmed?: boolean;
  subject: string;
  body: string;
  sender?: string;
  receivedAt?: string | null;
}

export interface MailCounts {
  added: number;
  duplicates: number;
  processed: number;
  recruitment: number;
  pending: number;
}

export type SyncItem = SingleMessage & {
  subject?: string;
  sender?: string;
  receivedAt?: string | null;
  historicalThrough?: number;
  serverReceivedAt?: number;
};
export type MailCheckpoint = { checkpoint:true; uidValidity:string; hasMore?:boolean };
export type SyncOptions = Omit<ReaderOptions,'message'> & {
  cursor: number;
  uidValidity?: string | null;
  limit: number;
  now: number;
  onProgress(progress: {total?:number; stage?:string}): void;
};

export interface SyncContext extends Omit<MessageContext,'readMailbox'> {
  closed(): boolean;
  readMailbox(account: MailAccount, secret: string, options: SyncOptions,
    deadline: Deadline): AsyncIterable<SyncItem | MailCheckpoint>;
}

export type ConnectionInput = Partial<import('./assistant-contract').AccountInput> & {
  authorizationCode?: string;
};
export type ConnectionSettings = Identity & {id:string};
export interface TestConnection {
  testOnly: true;
  now: number;
  signal: AbortSignal;
  timeouts: Timeouts;
  onStage(stage: string): void;
}

export type MailReaderOptions = TestConnection | ReaderOptions | SyncOptions;
export type Incoming<T extends MailReaderOptions> = T extends TestConnection
  ? {connected?:boolean} : T extends SyncOptions ? SyncItem | MailCheckpoint : SingleMessage | MailCheckpoint;

export interface MailHost extends Omit<MessageContext,'stageOf'|'resolveAccount'|'readMailbox'> {
  closed(): boolean;
  vault?: {
    available(): boolean;
    read(key: string, account: string): Promise<string | null>;
    save(key: string, account: string, value?: string): Promise<unknown>;
    remove(key: string, account: string): Promise<unknown>;
  };
  connections: Map<string, Flight>;
  imapReader<T extends MailReaderOptions>(config: ConnectionSettings, secret: string, options: T):
    AsyncIterable<Incoming<T>>;
}

type Imap = import('imapflow').ImapFlow;
type FlowOptions = NonNullable<ConstructorParameters<typeof import('imapflow').ImapFlow>[0]>;
type ImapOptions = FlowOptions & {tls:NonNullable<FlowOptions['tls']> & {
  autoSelectFamily:true; autoSelectFamilyAttemptTimeout:number;
}};
export interface ImapRead extends Partial<SyncOptions> {
  message?: ReaderOptions['message']|null;
  testOnly?: boolean;
  resolve?(host:string, options:{all:true; verbatim:true}):Promise<import('node:dns').LookupAddress[]>;
  clientFactory?(options:ImapOptions):Imap;
}
export type ReadEvent = SyncItem | MailCheckpoint | {connected:true};
