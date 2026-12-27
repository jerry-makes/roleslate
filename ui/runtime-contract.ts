import type {SafeStorage} from 'electron';
import type {BackupPreferences} from './backup-contract';
import type {Slot,State} from '../desktop/runtime-view.mjs';
import type {prepareDirectories} from '../desktop/settings.mjs';

type Strength = Slot['strength'];
export type Capability = 'supports_main_slot' | 'supports_lightweight_slot';
export type Provider = Record<Capability,boolean> & {
  id: string;
  display_name?: string;
  endpoint: string;
  presets: Partial<Record<Strength, Readonly<{model:string;reasoning:string;maxOutputTokens:number}> | null>>;
};

export interface RuntimeOptions {
  directories: Pick<Awaited<ReturnType<typeof prepareDirectories>>,'settings'|'data'|'credentials'>;
  safeStorage: Pick<SafeStorage,'encryptString'|'decryptString'|'isEncryptionAvailable'>
    & Partial<Pick<SafeStorage,'getSelectedStorageBackend'>>;
  registry?: readonly Provider[];
  fetchImpl?: typeof fetch;
}

interface CredentialRef {
  credential_ref: string;
  configured_at: string|null;
  updated_at: string|null;
}

interface LegacySettings extends Pick<Slot,'provider'|'strength'> {
  profileKey: string;
  version?: 1;
  connection: string;
  credential: string|null;
  aiUsage?: BackupPreferences['aiUsage'];
}

export interface LocalSettings extends State {
  profileKey: string;
  version: 2;
  credentials: Record<string,CredentialRef>;
  uiRestoreId?: string;
}

// Disk and IPC values are untrusted. These describe the two persisted layouts
// and the requests consumed by the existing main process validators.
export type DiskSettings = LocalSettings | LegacySettings;
export type SelectRequest =
  | (BackupPreferences['main'] & {slot:'MAIN'; strategy?:never})
  | (BackupPreferences['main'] & {slot:'LIGHTWEIGHT'; strategy:'independent'})
  | (Partial<BackupPreferences['main']> & {slot:'LIGHTWEIGHT'; strategy:'follow_main'|'disabled'});
export type SaveRequest = BackupPreferences['main'] & {key:string;slot?:SelectRequest['slot']};

export interface VaultOptions {
  directory: string;
  safeStorage: RuntimeOptions['safeStorage'];
}

export interface MessageVault {
  available(): boolean;
  has(profile: string, account: string): Promise<boolean>;
  read(profile: string, account: string): Promise<string>;
  save(profile: string, account: string, value: string): Promise<void>;
  remove(profile: string, account: string): Promise<void>;
}

export interface SessionVault {
  available(): boolean;
  read(profile: string): Promise<unknown>;
  save(profile: string, value: unknown): Promise<void>;
  remove(profile: string): Promise<void>;
}
