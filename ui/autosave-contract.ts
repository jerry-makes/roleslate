// The volatile edits and the in-flight write may be different snapshots.
export type SaveState = 'idle' | 'pending' | 'saving' | 'saved' | 'error' | 'invalid';

export interface Snapshot<T> {
  value: T;
  id: string;
}

export interface PausedSession<T, Extra> {
  baseline: string;
  value: T;
  pending: Snapshot<T> | null;
  extra: Extra | null;
  paused: boolean;
}

export interface FormWriter<T, Result, Extra> {
  host: HTMLElement;
  read(): T;
  write(value: T, id: string, signal: AbortSignal): Promise<Result>;
  accept?(result: Result, submitted: T): T | void | Promise<T | void>;
  valid?(): boolean;
  delay?: number;
  onState?(state: SaveState, message: string): void;
  profileKey?: string | null;
  storageKey?: string;
  capture?(): Extra | null;
  restore?(value: T, extra: Extra | null): void;
  forgetRequest?(id: string): void;
}

export interface Autosave {
  change(immediate?: boolean): void;
  flush(): Promise<boolean>;
  retrySave(): Promise<boolean>;
  dirty(): boolean;
  requestClose(): Promise<boolean>;
  discard(): void;
  dispose(): void;
  readonly area: HTMLDivElement;
  readonly disposed: boolean;
  readonly failed: boolean;
}
