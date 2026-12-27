// @ts-check
/** @typedef {import('../ui/src/resume-restore').RestoreRequest} Request */
/** @typedef {Extract<Request, {operation:'from_archive'}>} ArchiveRequest */
/** @typedef {Extract<Request, {operation:'from_version'}>} VersionRequest */

/**
 * Legacy clients can omit the new name. Keep the fallback tied to the saved
 * revision, while validation of the final title stays with the library.
 * @template Doc
 * @param {{name:string, versions?:readonly {id:string, revision:number, document:Doc}[]}} source
 * @param {Omit<VersionRequest,'name'> & {name?:string | null}} request
 */
export function savedVersionSource(source, request) {
  const version = source.versions?.find(row => row.id === request.versionId);
  if (!version) throw Error('resume_version_not_found');
  return {
    name: request.name ?? source.name.slice(0,170) + ' · v' + version.revision + ' 副本',
    document: version.document,
  };
}

/**
 * Reopening an immutable archive reuses its existing copy. Resolve the
 * workspace only when building a new copy, never on that reuse path.
 * @template {{id:string, name:string, workspaceId?:string | null}} Archive
 * @template {{id:string | null}} Workspace
 * @template {{archiveSourceId?:string}} Item
 * @param {{career?:{resumes:readonly Archive[]}, workspaces:readonly Workspace[]}} state
 * @param {readonly Item[]} items
 * @param {ArchiveRequest} request
 */
export function archiveSource(state, items, request) {
  const saved = state.career?.resumes.find(row => row.id === request.archiveId);
  if (!saved) throw Error('resume_not_found');
  const existing = items.find(row => row.archiveSourceId === saved.id);
  if (existing) return {existing};
  const workspace = state.workspaces.find(row => row.id === saved.workspaceId)
    ?? {id:null, scope:'general', confirmed_job_text:''};
  return {saved, workspace, name:saved.name.slice(0,180) + ' · 编辑副本'};
}
