import type {createWorkbenchService} from '../app/workbench-service.mjs';
import type {prepareWorkAction} from '../app/assistant-data.mjs';
import type {MailWindow} from '../app/agent-read-filters.mjs';
import type {FullSnapshot, Stored} from './workbench-host';
import type {Arguments} from './work-action-contract';

type Service = ReturnType<typeof createWorkbenchService>;
export type ParametersSchema = {type:string; properties:Record<string,unknown>; required:string[]; additionalProperties:boolean};
type State = Parameters<typeof prepareWorkAction>[0];
type Session = {mailLimit?:MailWindow; timeZone:string};
type MailQuery = {
  id?:string; page?:number; afterId?:string; from?:string; to?:string;
  type?:string; query?:string; unhandled?:boolean;
};
type ValidatedArgs = Arguments & {id:string; accountId:string};
type Job = {
  type:string; args:ValidatedArgs; localOnly?:boolean;
  confirmedRevision?:number; confirmedDestination?:unknown;
};
type Check = ((snapshot?:FullSnapshot)=>void) & {jobReferences?:unknown};
type Plan = ReturnType<typeof prepareWorkAction>;
export type MailRecord = Stored['messages'][number] & {
  sender:string; relevant?:boolean; todoId?:string; evidence?:unknown;
  applicationId?:string|null;
};
type TaskView = Awaited<ReturnType<Service['taskViews']>>[number] & {runDestination?:unknown};
type Account = Stored['accounts'][number] & {lastSyncedAt?:string};
export interface Host {
  store:{
    readAssistantData(key:string):Promise<Omit<Stored,'messages'|'accounts'> & {messages:MailRecord[]; accounts:Account[]}>;
    snapshot(key:string):Promise<FullSnapshot>;
    snapshotWorkflow?(key:string, references?:unknown[]):Promise<FullSnapshot>;
  };
  service:Pick<Service,'mail'|'pending'|'action'|'startCollection'|'startSync'|'startTask'> & {
    taskViews(...args:Parameters<Service['taskViews']>):Promise<TaskView[]>;
  };
  now?:()=>number;
}
export interface Read {
  (key:string, args:MailQuery, context:Session):Promise<unknown>;
}
export interface Descriptor {
  name:string;
  description:string;
  parameters:ParametersSchema;
}
export interface ReadTool extends Descriptor {
  read:Read;
}
export interface WorkTool extends Descriptor {
  prepare(state:State,args:Arguments,context?:Session,text?:string,sessionId?:string,resolved?:{onceAt?:string}):Plan;
  execute(key:string,plan:Plan,guard:Check):Promise<unknown>;
}
export interface LaunchTool extends Descriptor {
  prepare(state:State,args:ValidatedArgs):{input:Job;preview:Record<string,unknown>};
  execute(key:string,plan:{input:Job},guard:Check):Promise<unknown>;
}
