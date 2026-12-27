import type {assistantDocumentFiles} from '../desktop/assistant-document-files.mjs';
import type {DirectoryAPI} from './src/settings-contract';
import type {SystemAPI, SystemPreferences} from './src/settings-contract';
import type {desktopBehavior} from '../desktop/system-behavior.mjs';

export type {SystemPreferences};
export interface TrayHandle {
  destroy(): void;
  isDestroyed(): boolean;
}

interface WindowHandle {
  isDestroyed(): boolean;
  isMinimized(): boolean;
  restore(): void;
  show(): void;
  hide(): void;
  focus(): void;
}

export interface BehaviorHost {
  directory: string;
  power: {
    start(mode: 'prevent-app-suspension'): number;
    stop(id: number): void;
  };
  window(): WindowHandle | undefined | null;
  quit(): void;
  ask(prompt: {
    message: string;
    detail?: string;
    buttons: string[];
    defaultId: number;
    cancelId: number;
  }): Promise<number>;
  makeTray(restore: () => void, exit: () => void): TrayHandle | null;
  otherWork?(): boolean;
  report?(code: 'tray_unavailable' | 'power_blocker_unavailable' | 'window_action_failed'): void;
}

// The preload wraps the synchronous preference snapshot in an IPC promise.
// The desktop writer must accept the same single-field edits as the UI.
type Desktop = Awaited<ReturnType<typeof desktopBehavior>>;
type Require<T extends true> = T;
export type CompatibleRead = Require<
  ReturnType<Desktop['preferences']> extends Awaited<ReturnType<SystemAPI['preferences']>> ? true : false
>;
export type CompatibleSave = Require<Desktop['save'] extends SystemAPI['save'] ? true : false>;

type FileService = ReturnType<typeof assistantDocumentFiles>;
export type CompatibleDirectory = Require<{
  directory: FileService['preference'];
  choose: FileService['choose'];
  revealDirectory: FileService['revealDirectory'];
} extends DirectoryAPI ? true : false>;

type NativeAppearance = ReturnType<typeof import('../desktop/window-appearance.mjs').createWindowAppearance>;
type RendererAppearance = import('./preload-contract').PreloadAPI['presentation'];
export type CompatibleAppearanceSave = Require<NativeAppearance['save'] extends RendererAppearance['save'] ? true : false>;
export type CompatibleAppearanceRead = Require<ReturnType<NativeAppearance['current']> extends RendererAppearance['initial'] ? true : false>;

// The preload always returns promises. The corresponding IPC method can
// return a snapshot immediately or delegate completion to the local service.
type Handler<F> = F extends (...args:infer A)=>Promise<infer R> ? (...args:A)=>R|Promise<R> : never;
type Bridge = import('./preload-contract').PreloadAPI;
type Updates = Bridge['updates'];

export interface RuntimeChannels {
  status: Handler<Bridge['status']>;
  save: Handler<Bridge['save']>;
  configure: Handler<Bridge['configure']>;
  delete: Handler<Bridge['delete']>;
  test: Handler<Bridge['test']>;
  'save-usage': Handler<Bridge['saveUsage']>;
  'consent-prepare': Handler<Bridge['consent']['prepare']>;
  'consent-confirm': Handler<Bridge['consent']['confirm']>;
  'consent-inspect': Handler<Bridge['consent']['inspect']>;
  'consent-revoke': Handler<Bridge['consent']['revoke']>;
}

export interface SettingsChannels {
  'update-status': Handler<Updates['status']>;
  'update-check': Handler<Updates['check']>;
  'update-auto-download': Handler<Updates['setAutoDownload']>;
  'update-apply': Handler<Updates['apply']>;
  'update-defer': Handler<Updates['defer']>;
  'update-install-ready': Handler<Updates['installReady']>;
  'system-preferences': Handler<Bridge['system']['preferences']>;
  'system-save': Handler<Bridge['system']['save']>;
  'system-info': Handler<Bridge['system']['about']>;
}

export interface SupportActions {
  diagnostics: Handler<Bridge['diagnostics']>;
  reports: {
    'support-copy': Handler<Bridge['support']['copy']>;
    'support-copy-note': Handler<Bridge['support']['copyNote']>;
    'support-export-bundle': Handler<Bridge['support']['exportBundle']>;
    'settings-log-save': Handler<Bridge['support']['saveLog']>;
    'settings-log-reveal': Handler<Bridge['support']['revealLog']>;
    'support-export': Handler<Bridge['support']['export']>;
    'copy-diagnostics': Handler<Bridge['copyDiagnostics']>;
    'export-diagnostics': Handler<Bridge['exportDiagnostics']>;
  };
}
