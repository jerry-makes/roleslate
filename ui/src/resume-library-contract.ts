// Existing persisted records. Reading them must not manufacture missing optional sections.
export interface StoredOptimization {
  selection?: string;
  id: string;
  sourceId: string;
  sourceRevision: number;
  profileRevision: number;
  jobKey: string;
  fingerprint: string;
  createdAt: string;
  mode?: string;
  pending?: boolean;
  appliedTo?: string;
  declinedAt?: string;
  savedAt?: string;
  acceptedIds?: string[];
  acceptedReplacementIds?: string[];
  sourceVersionId?: string;
  savedVersionId?: string;
  suggestions: {entryType?: string; experienceId: string; bulletId: string; title: string; text: string; after: string;
    correctedText?: string; currentEvidenceIds?: string[]}[];
  corrections?: {experienceId:string; bulletId:string; text:string; correctedText:string; currentEvidenceIds?:string[]}[];
  replacements?: {
    id:string;
    requirement:string;
    before:{experienceId:string; bulletId:string; title:string; text:string; correctedText?:string};
    addition:{id:string; experienceId:string; title:string; text:string; kind:string; details?:Record<string,string>};
  }[];
  analysisReused?:boolean;
  edits?: {bulletId: string; text: string}[];
  appliedChanges?: {
    id: string;
    kind: 'replacement' | 'correction' | 'rewrite' | 'manual';
    title: string;
    before: string;
    after: string;
    sourceTitle?: string;
    includesCorrection?: true;
  }[];
  sourceVersionRevision?: number;
  savedVersionRevision?: number;
  assessment?: {strengths: AssessmentLine[]; gaps: AssessmentLine[]};
}

interface AssessmentLine {
  text:string;
  requirement_quote?:string;
}

export interface StoredResume<Document> {
  id: string;
  name: string;
  revision: number;
  updatedAt: string;
  jobKeys: string[];
  createdAt?: string;
  legacySource?: string;
  savedAt?: string | null;
  document: Document;
  starterMode?: 'blank' | 'reference';
  starterDigest?: string;
  starterEdited?: true;
  kind?: 'base' | 'custom';
  targetDirection?: string;
  optimization?: StoredOptimization & {acceptedIds: string[]};
  archiveSourceId?: string;
  sourceResumeId?: string;
  sourceResumeName?: string;
  versions?: {id: string; revision: number; savedAt: string; document: Document}[];
  pendingJobKey?: string;
  draft?: {revision: number; baseRevision: number; document: Document; updatedAt?: string} | null;
}

export interface StoredResumeLibrary<Document> {
  schemaVersion: 1;
  items: StoredResume<Document>[];
  optimizations?: StoredOptimization[];
}
