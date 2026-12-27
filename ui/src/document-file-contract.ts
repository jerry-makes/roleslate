import type {StoredDocument} from './agent-store-contract';
import type {LocationResult} from './settings-contract';

export interface DocumentReference {
  documentId: string;
  exportId: string;
}

export interface ExportRecord {
  id: string;
  name: string;
  path: string;
  at: string;
  format: 'docx' | 'html';
  revision: number;
}

// Older timeline entries may have no file id or no timestamp.
export type HistoricalFile = Partial<Pick<ExportRecord,'id'|'name'|'path'|'at'>>;
export type SaveDocument = Pick<ExportRecord,'id'|'revision'|'format'>;
export type ResolvedLocation = Required<Pick<LocationResult,'path'|'defaultPath'|'custom'|'sameAsDefault'>>;

interface AgentState {
  documentDirectory?: string;
  documents?: (Omit<StoredDocument,'exports'> & {exports:ExportRecord[]})[];
}

interface Selector {
  title: string;
  defaultPath: string;
}

export interface DocumentHost {
  documents: string;
  store: {
    readAgent(key: string): Promise<AgentState>;
    editAgent(key: string, edit: (state: AgentState) => AgentState): Promise<unknown>;
  };
  key: string;
  parent(): object | undefined;
  dialogs: {
    showOpenDialog(owner: object | undefined, options: Selector & {properties: ('openDirectory'|'createDirectory')[]}):
      Promise<{canceled?: boolean; filePaths?: string[]}>;
    showSaveDialog(owner: object | undefined, options: Selector & {filters: {name: string; extensions: string[]}[]}):
      Promise<{canceled?: boolean; filePath?: string}>;
  };
  showInFolder(path: string): void;
}
