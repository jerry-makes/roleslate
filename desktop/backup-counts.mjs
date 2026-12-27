// @ts-check

/** @typedef {import('../ui/backup-contract').CountSource} CountSource */
/** @typedef {import('../ui/src/backup-contract').BackupCounts} BackupCounts */

/**
 * A linked legacy workspace already represents the single-job fields.
 * Saved versions from before the library had a revision list still count once.
 * @param {CountSource} state
 * @returns {BackupCounts}
 */
export const backupCounts = state => ({
  experiences: state.profile.experiences.length,
  evidence: state.profile.evidence.length,
  skills: state.profile.skills.length,
  directions: state.roles.saved.length,
  opportunities: new Set([
    ...state.discovery.saved,
    ...(state.discovery.latest?.results ?? []),
    ...(state.jobOpportunities ?? []),
  ].map(row => row.id)).size,
  jobs: state.workspaces.length + (state.job && !state.workspaces.some(row => row.id === 'legacy') ? 1 : 0),
  variants: state.workspaces.filter(row => row.variant).length +
    (state.variant && !state.workspaces.some(row => row.id === 'legacy') ? 1 : 0),
  applications: state.applications.length,
  libraryItems: state.resumeLibrary?.items.length ?? 0,
  libraryVersions: (state.resumeLibrary?.items ?? []).reduce((total, item) =>
    total + (item.versions?.length ?? (item.savedAt ? 1 : 0)), 0),
  savedResumes: state.career?.resumes.length ?? 0,
  todos: state.career?.todos.length ?? 0,
  notes: state.career?.notes.length ?? 0,
});

/**
 * The streamed archive stores the complete opportunity count separately.
 * @param {import('../ui/backup-contract').ReviewedArchive} archive
 * @returns {BackupCounts}
 */
export const archiveCounts = archive => ({
  ...backupCounts(archive.state),
  ...(archive.large ? {
    opportunities: archive.counts.jobOpportunities + archive.counts.additionalLegacyOpportunities,
  } : {}),
});
