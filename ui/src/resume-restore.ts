export interface HistoryRow {
  id: string;
  name: string;
  date?: string;
  version: boolean;
}
export interface ResumeSource {
  id: string;
  name: string;
  revision: number;
  versions?: readonly {id: string}[];
  archiveSourceId?: string;
}
export type RestoreRequest =
  | {operation: 'from_version'; id: string; expectedRevision: number; versionId: string; name: string}
  | {operation: 'from_archive'; archiveId: string};

// Only the fresh library read may supply the revision used by a restore.
export function restoreRequest(row: HistoryRow, source: ResumeSource | undefined, name: string): RestoreRequest {
  if (!row.version) return {operation:'from_archive', archiveId:row.id};
  if (!source?.versions?.some(v => v.id === row.id)) throw Error('原简历版本已不可用');
  return {operation:'from_version', id:source.id, expectedRevision:source.revision, versionId:row.id, name};
}
