import type {UpdateBridge} from './update-contract';
import type {Presentation} from './src/presentation';
import type {SystemAPI,DirectoryAPI,LocationResult} from './src/settings-contract';
import type {LogBridge} from './src/LogExport';
import type {BackupPreferences} from './backup-contract';

type Read = () => Promise<unknown>;
type Send<T = unknown> = (input:T) => Promise<unknown>;
type Snapshot = Readonly<Partial<Presentation>>;
type ArchiveUI = BackupPreferences['ui'];

interface SystemBridge extends SystemAPI {about:Read}

interface FileBridge extends DirectoryAPI {
  prepareDownload:Send<{kind:'profile'|'resume';url:string}>;
  reset():Promise<LocationResult>;
  reveal:Send<{documentId:string;exportId:string}>;
}

interface SupportBridge extends LogBridge {
  reportVersion:2;
  troubleshootingVersion:1;
  bundleVersion:1;
  exportBundle:Send;
  copyNote:Send;
  copy:Send;
  export:Send;
}

// Deliberately opaque payloads cross the sandbox only to the corresponding
// main-process validator. This contract does not grant any channel by name.
export interface PreloadAPI {
  notificationDisposition:Send<{action:'read'|'clear';ids:string[]}>;
  system:SystemBridge;
  updates:UpdateBridge;
  generatedFiles:FileBridge;
  roadmap?:{
    seen:boolean;
    markSeen:Read;
    practice?:{enter:Read;leave:Read};
  };
  tours:{initial:readonly string[];mark:Send<string>};
  presentation:{initial:Snapshot;save:Send<Partial<Presentation>>};
  status:Read;
  save:Send;
  delete:Send;
  configure:Send;
  saveUsage:Send<NonNullable<BackupPreferences['aiUsage']>>;
  test:Send;
  consent:{prepare:Send;confirm:Send;inspect:Send;revoke:Send};
  diagnostics:Read;
  copyDiagnostics:Read;
  exportDiagnostics:Read;
  support:SupportBridge;
  backup:{
    status:Read;
    export:Send<{ui?:ArchiveUI}|undefined>;
    inspect:Read;
    restore:Send<{token:string;confirmed:true;ui?:ArchiveUI}>;
    cancel:Send<string>;
  };
}

export type RailTheme = {theme:Record<string,string|null>;accent:string};
export type RailState = RailTheme & {
  holding:boolean;
  started?:number;
  width:number;
  modeWidth:number;
  tree:boolean;
  fold:boolean;
  area:number;
  leaf:number;
};

/** Incoming events owned by the persistent child and its workspace. */
export interface SidebarEvents {
  'did-start-navigation':[Electron.WebContentsDidStartNavigationEventParams];
  'did-navigate':[Electron.Event,string];
  'did-stop-loading':[];
  'dom-ready':[];
  'render-process-gone':[];
  'rail:restore':[Electron.IpcMainEvent];
  'rail:state':[Electron.IpcMainEvent,RailState|null];
  'rail:activate':[Electron.IpcMainEvent,number];
  'rail:scroll':[Electron.IpcMainEvent,number];
  'rail:hint':[Electron.IpcMainEvent,number,number?];
  'rail:enter':[Electron.IpcMainEvent,boolean];
  'rail:leave':[Electron.IpcMainEvent,boolean];
}
