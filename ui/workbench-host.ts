import type { MailData, MailHost } from './mail-contract';
import type { Host as Executor, Snapshot, Task } from '../app/automation-execution.mjs';
import type { createApprovalCheck } from '../app/automation-runner.mjs';
import type { Queries, WorkSnapshot, WorkData } from '../app/workbench-queries.mjs';
import type { Store as History, Page } from '../app/automation-summary.mjs';
import type { Records } from '../app/automation-scheduler.mjs';
import type { Startup } from '../app/mail-startup.mjs';
import type { Data } from '../app/automation-outcomes.mjs';

export type Stored = Records & WorkData & Data & MailData
  & Awaited<ReturnType<History['readAssistantData']>>
  & Awaited<ReturnType<Startup['store']['readAssistantData']>>
  & NonNullable<Snapshot['assistantData']>;
export type Workflow = Page | Task;
export type FullSnapshot = WorkSnapshot & Snapshot;
type Store = Omit<Queries['store'] & Executor['store'] & History & Startup['store'], 'readAssistantData'> & {
  readAssistantData(key:string):Promise<Stored>;
  snapshot(key:string):Promise<FullSnapshot>;
  snapshotWorkflow?(key:string, request?:Workflow):Promise<FullSnapshot>;
  editAssistantData(key:string, mutate:(d:Stored, state:unknown)=>Stored, guard?:()=>void):Promise<unknown>;
  applyAssistantAction(key:string, input:unknown, guard:(()=>void)|undefined, unused:undefined, now:()=>number):Promise<unknown>;
};
export interface Options {
  store: Store;
  manualCollectionBusy?(key:string):boolean;
  now?():number;
  discovery: Executor['discovery'];
  publicJobSearch?: Executor['publicJobSearch'];
  aiModels: Executor['aiModels'] & Queries['aiModels'] & Parameters<typeof createApprovalCheck>[0];
  vault?: MailHost['vault'] & Queries['vault'];
  imapReader?: MailHost['imapReader'];
  mailTimeouts?: MailHost['mailTimeouts'];
}
