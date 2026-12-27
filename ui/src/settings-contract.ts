export const closeModes = [
  ['quit', '直接退出'], ['tray', '最小化到系统托盘'], ['ask', '每次询问'],
] as const;

export type CloseMode = typeof closeModes[number][0];
export type SystemPreferences = {wakeDuringCollection: boolean; closeMode: CloseMode};
export type PreferenceChange = Pick<SystemPreferences,'wakeDuringCollection'> | Pick<SystemPreferences,'closeMode'>;

export interface SystemAPI {
  preferences(): Promise<SystemPreferences>;
  save(patch: PreferenceChange): Promise<SystemPreferences>;
}

export interface LocationResult {
  path?: string;
  defaultPath?: string;
  sameAsDefault?: boolean;
  custom?: boolean;
  canceled?: boolean;
  error?: string;
}

export interface DirectoryAPI {
  directory(): Promise<LocationResult>;
  choose(): Promise<LocationResult>;
  revealDirectory?(): Promise<{ok?: boolean; error?: string}>;
}

export type SettingsSection = 'appearance' | 'about' | 'update-log' | 'backup';
export type OpenSection = (id: SettingsSection, trigger: HTMLButtonElement) => void;

export interface OverviewHost {
  system?: SystemAPI;
  files?: DirectoryAPI;
  iconPath(key: 'accent' | 'power' | 'window' | 'folder' | 'backup' | 'support' | 'help' | 'next'): string;
  open: OpenSection;
  bindSwitch(target: HTMLButtonElement): void;
  notify(message: string, error?: boolean): {dismiss(): void} | undefined;
  exportLogs(button: HTMLButtonElement): void;
  choose(options: {
    title: string;
    name: 'closeMode';
    options: typeof closeModes;
    value: CloseMode;
    apply(next: CloseMode): void;
  }): void;
}

export interface VersionDetails { version?:string }
export type ReadDetails = (path:'/api/profile/troubleshooting/context') => Promise<VersionDetails>;
export type HistoryView = Parameters<Parameters<typeof import('./UpdateController').mountUpdates>[2]['openLog']>[0];
export type SettingsWindow = Window & {
  desktopAPI?: {
    system?: SystemAPI & {about?():Promise<VersionDetails>};
    generatedFiles?: DirectoryAPI;
    backup?: import('../preload-contract').PreloadAPI['backup'];
    support?: import('./LogExport').LogBridge;
    updates?: import('../update-contract').UpdateBridge;
  };
};
