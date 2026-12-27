import type {PaperDocument, PaperBasics, PaperEntry, PaperOptions} from './resume-paper-contract';

export interface FieldOrigin {
  path:string[];
  educationId?:string;
  entryId?:string;
}
// Older drafts identified a whole authored entry. Current drafts identify a leaf.
export type Guidance = {section:string; referenceValue?:unknown} &
  (FieldOrigin | {entryId:string; educationId?:undefined; path?:undefined});
export type Pending = {section:string; entryId:string; path?:never} |
  {section:string; path:string[]; entryId?:never};
export type DocumentDraft = Omit<PaperDocument,'experiences'> & {
  id?:string;
  workspaceId?:string|null;
  revision?:number;
  status?:string;
  schemaVersion?:number;
  language?:string;
  experiences?:(PaperEntry & {kind:string})[];
};
export interface Startup {
  variant: DocumentDraft;
  draft?:unknown;
  expectedRevision?:number;
  history?:unknown[];
}
export type References = Partial<Record<'experiences'|'skills'|'certificates'|'sources'|'evidence',unknown[]>> &
  {resumeText?:string;personalInformation?:Partial<PaperBasics>};
export type Layout = PaperOptions;
export type Personal = PaperBasics;
export type FieldMap = Record<string,unknown>;
