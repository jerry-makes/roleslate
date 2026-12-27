import type {HistoryItem} from './src/RunMetrics';
import type {Task, Table} from './src/TaskRows';
import type {emptyState} from '../app/public/ui-surfaces.mjs';

export interface HistoryPage {
  rows: HistoryItem[];
  total: number;
  size: number;
}

export interface Workspace {
  automations: Task[];
  runs: HistoryItem[];
  running?: string;
  runningIds?: string[];
  historyTasks: Pick<Task,'id'|'title'>[];
  accounts: {id:string;email:string}[];
  runCount:number;
  missedCount:number;
  revision:number;
}

export interface Session {
  view?:'tasks'|'history';
  filter?:string;
  query?:string;
  historyTask?:string;
  historyStatus?:string;
  historyDate?:string;
  historyPage?:number;
  expanded?:string[];
}

export interface AutomationHost {
  root: HTMLElement;
  controls: {
    el<K extends keyof HTMLElementTagNameMap>(tag:K, text?:string, parent?:HTMLElement):HTMLElementTagNameMap[K];
    localButton(parent:HTMLElement,title:string,run:()=>unknown):HTMLButtonElement;
    btn(parent:HTMLElement,title:string,run:()=>Promise<unknown>):HTMLButtonElement;
    options(node:HTMLSelectElement,items:string[][],value:string):HTMLSelectElement;
    field(parent:HTMLElement,label:string,type:'select'):HTMLSelectElement;
    field(parent:HTMLElement,label:string,type:'date',value:string):HTMLInputElement;
    mutate:Table['mutate'];
    emptyState:typeof emptyState;
  };
  actions: Table['actions'] & {
    stop(id:string):Promise<unknown>;
    create():void;
    clean(count:number,revision:number):Promise<unknown>;
    error(message:string):void;
    history(params:URLSearchParams):Promise<HistoryPage>;
  };
  automationLogs: {
    header:HTMLElement;
    footer:HTMLElement;
    dialog:HTMLDialogElement;
    body:HTMLElement;
    open(panel:HTMLElement,title:string):void;
  };
}
