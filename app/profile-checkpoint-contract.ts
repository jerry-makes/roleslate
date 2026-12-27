// Checkpoints are serialized between the desktop profile store and the organizer.
// Legacy import records need not have an explicit mode.
export type DraftMode = 'import' | 'description';

export interface Checkpoint {
  draftId: string;
  mode?: DraftMode;
  material: string;
  filename: string;
  updatedAt?: string;
  step: 'source' | 'questions' | 'review';
  proposalId?: string;
  edits: {adopt?: boolean; title?: string; text?: Record<string,string>}[];
  answers: unknown[];
  skipped: unknown[];
  questionInputs: unknown[];
  manual?: {title: string; content: string};
}

export type DraftPreview = Partial<Pick<Checkpoint, 'material' | 'filename' | 'updatedAt' | 'edits'>>;

export interface CheckpointRequest {
  action: 'saveDescriptionCheckpoint' | 'saveImportCheckpoint' | 'discardImportCheckpoint'
    | 'finishManualCheckpoint' | 'readImportCheckpoint';
  id: string;
  version?: string | null;
  generation?: number;
  confirmed?: boolean;
  saved?: Checkpoint;
  document?: {experienceId?: string; title: string; content: string; kind: string};
  expectedRevision?: number;
}

export interface CheckpointState {
  profile: import('./profile-contract').Profile;
  organization?: StoredProposal[];
  organizationGeneration?: number;
  importCheckpoints?: {version: string; saved: Checkpoint}[];
  retiredOrganizationDrafts?: string[];
}

export interface StoredProposal {
  id: string;
  status: string;
  draftId?: string;
  draftMode?: DraftMode;
  analysisOrigin?: {evidenceId?: string} | null;
  sourceText: string;
  createdAt?: string;
  importParent?: string;
  candidate: {
    experiences?: {id:string; title?:string}[];
    organizationAnswers?: {owner?:string}[];
  };
}

export type BrowserDraft = Partial<Checkpoint> & Pick<Checkpoint,'material'> & {
  payloadKey?: string;
  recoveredFrom?: string[];
};
export interface DraftGroup {
  id: string;
  closed: boolean;
  proposals: StoredProposal[];
  latest?: StoredProposal;
}
export interface DraftRow {
  id: string;
  keys: string[];
  label?: string;
  qualifiedLabel?: string;
  displayLabel?: string;
  saved?: BrowserDraft;
  proposal?: StoredProposal;
  remoteVersion?: string;
  recoveredFrom?: string[];
}
export type RemoteDraft = BrowserDraft & {id:string;version:string};
