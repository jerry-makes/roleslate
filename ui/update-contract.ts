/** Status from the existing desktop update bridge. No installer paths cross the bridge. */
export interface UpdateNote {
  version: string;
  notes?: string;
  publishedAt?: string;
}
export interface UpdateState extends Partial<UpdateNote> {
  phase: string;
  available: boolean;
  message?: string;
  releaseNote?: UpdateNote;
  size?: number;
  received?: number;
  autoDownload?: boolean;
  canAutoDownload?: boolean;
  promptDeferred?: boolean;
  simulated?: boolean;

}

export type UpdateReply = (UpdateState & {ok?: true}) | {ok: false; error?: string};

export interface UpdateBridge {
  status: () => Promise<UpdateReply>;
  check: () => Promise<UpdateReply>;
  apply: () => Promise<UpdateReply>;
  setAutoDownload: (enabled: boolean) => Promise<UpdateReply>;
  defer: (version: string) => Promise<UpdateReply>;
  installReady: (version: string) => Promise<UpdateReply>;
  onChange: (callback: () => void) => (() => void) | undefined;
}

export interface UpdateService {
  status(): UpdateState;
  download(): Promise<unknown>;
  check(): Promise<unknown>;
  apply(): Promise<unknown>;
  cancelDownload?(): unknown;
}

// Main-process only. Paths and staged files are never fields of UpdateReply.
export interface DesktopRelease extends UpdateNote {
  app: 'local.career.workbench';
  platform: 'win-x64';
  file: string;
  sha256: string;
  size: number;
  notes: string;
}
export interface SignedEnvelope {payload:string; signature:string}
export interface DesktopUpdateOptions {
  config: {feed:string; publicKey:string; cacheDirectory:string} | null;
  currentVersion:string;
  enabled:boolean;
  fetchImpl?:(url:URL, options:RequestInit)=>Promise<Response>;
}
export type DesktopUpdatePhase =
  | 'idle' | 'checking' | 'current' | 'available' | 'downloading' | 'ready'
  | 'installing' | 'offline' | 'untrusted' | 'download_failed';

export interface DesktopUpdates {
  snapshot(): UpdateState & {phase: DesktopUpdatePhase};
  check(): Promise<UpdateState>;
  download(): Promise<UpdateState>;
  installer(): Promise<string|undefined>;
  cancelInstall(): void;
  cancelDownload(): void;
}

export interface HandoffOptions {
  updates: DesktopUpdates;
  isBusy: ()=>boolean;
  requestQuit: ()=>void;
  onCancel?: ()=>void;
  schedule?: (finish: ()=>void)=>unknown;
}
