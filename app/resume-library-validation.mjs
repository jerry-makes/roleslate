// @ts-check
import {TARGET_ROLE_LIMIT} from './public/profile-fields.mjs';

/** @typedef {import('../ui/src/resume-library-contract.ts').StoredOptimization} Optimization */
/** @typedef {import('../ui/src/resume-library-contract.ts').StoredResume<unknown>} Entry */
/** @typedef {import('../ui/src/resume-library-contract.ts').StoredResumeLibrary<unknown>} Library */

/** @returns {never} */
function invalid() {
  throw Error('invalid_resume_library');
}

/** @param {unknown} mode */
export function isStarterMode(mode) {
  return mode === 'blank' || mode === 'reference';
}

/** @param {unknown} id */
function validId(id) {
  return typeof id === 'string' && /^[-_a-zA-Z0-9]{1,100}$/.test(id);
}

/** @param {number} revision */
function validRevision(revision) {
  return Number.isSafeInteger(revision) && revision >= 1;
}

/** @param {string} date */
function validTime(date) {
  return Number.isFinite(Date.parse(date));
}

/** @template T
 * @param {T[]} rows
 * @param {(row: T) => string} key
 */
function distinct(rows, key) {
  return Array.isArray(rows) && new Set(rows.map(key)).size === rows.length;
}

/** @param {Optimization} proposal */
function checkOptimization(proposal) {
  if (!proposal || typeof proposal.id !== 'string' || typeof proposal.sourceId !== 'string' ||
      !Number.isSafeInteger(proposal.sourceRevision) || !Number.isSafeInteger(proposal.profileRevision) ||
      typeof proposal.jobKey !== 'string' || typeof proposal.fingerprint !== 'string' ||
      !Array.isArray(proposal.suggestions) || !validTime(proposal.createdAt)) invalid();
  for (const row of proposal.suggestions) {
    if (typeof row.experienceId !== 'string' || typeof row.bulletId !== 'string' ||
        typeof row.title !== 'string' || typeof row.text !== 'string' || typeof row.after !== 'string') invalid();
  }
  if (proposal.edits !== undefined) {
    if (!distinct(proposal.edits, edit => edit.bulletId) ||
        proposal.edits.some(edit => typeof edit.text !== 'string' ||
          !proposal.suggestions.some(row => row.bulletId === edit.bulletId))) invalid();
  }
  if (proposal.appliedChanges !== undefined) {
    if (!distinct(proposal.appliedChanges, change => change.id) ||
        proposal.appliedChanges.some(change =>
          !['replacement', 'correction', 'rewrite', 'manual'].includes(change.kind) ||
          typeof change.id !== 'string' || typeof change.title !== 'string' ||
          typeof change.before !== 'string' || typeof change.after !== 'string' ||
          change.before === change.after ||
          (change.sourceTitle !== undefined && typeof change.sourceTitle !== 'string') ||
          (change.includesCorrection !== undefined && change.includesCorrection !== true))) invalid();
  }
  for (const revision of [proposal.sourceVersionRevision, proposal.savedVersionRevision]) {
    if (revision !== undefined && !validRevision(revision)) invalid();
  }
  if (proposal.assessment !== undefined) {
    for (const key of /** @type {const} */ (['strengths', 'gaps'])) {
      const rows = proposal.assessment[key];
      if (!Array.isArray(rows) || rows.some(row => typeof row.text !== 'string')) invalid();
    }
  }
}

/** @param {Entry} item
 * @param {(document: unknown) => void} checkDocument
 */
function checkEntry(item, checkDocument) {
  if (item.starterMode !== undefined || item.starterDigest !== undefined) {
    if (!isStarterMode(item.starterMode) || item.starterDigest === undefined ||
        !/^[0-9a-f]{64}$/.test(item.starterDigest)) invalid();
  }
  if (item.starterEdited !== undefined && (!item.starterMode || item.starterEdited !== true)) invalid();
  if (item.kind !== undefined && !['base', 'custom'].includes(item.kind)) invalid();
  if (item.targetDirection !== undefined &&
      (typeof item.targetDirection !== 'string' || item.targetDirection.length > TARGET_ROLE_LIMIT)) invalid();
  const proposal = item.optimization;
  if (proposal) {
    checkOptimization(proposal);
    if (!Array.isArray(proposal.acceptedIds) ||
        proposal.acceptedIds.some(id => !proposal.suggestions.some(row => row.bulletId === id))) invalid();
  }
  if (item.archiveSourceId !== undefined && !validId(item.archiveSourceId)) invalid();
  if (!validId(item.id) || typeof item.name !== 'string' || !item.name.trim() || item.name.length > 200 ||
      !validRevision(item.revision) || !validTime(item.updatedAt) || !Array.isArray(item.jobKeys) ||
      item.jobKeys.some(key => typeof key !== 'string' || key.length > 110)) invalid();
  checkDocument(item.document);
  if (item.versions !== undefined) {
    if (!distinct(item.versions, snapshot => snapshot.id)) invalid();
    for (const snapshot of item.versions) {
      if (!validId(snapshot.id) || !validRevision(snapshot.revision) || !validTime(snapshot.savedAt)) invalid();
      checkDocument(snapshot.document);
    }
  }
  if (item.pendingJobKey !== undefined &&
      (item.savedAt || item.jobKeys.length || typeof item.pendingJobKey !== 'string' ||
       !/^[ow]:[-_a-zA-Z0-9]{1,108}$/.test(item.pendingJobKey))) invalid();
  if (item.draft) {
    if (!validRevision(item.draft.revision) || item.draft.baseRevision !== item.revision) invalid();
    checkDocument(item.draft.document);
  }
}

/** Validate in storage order. Check documents on detached copies in the caller's editor validator.
 * @template {Library} T
 * @param {T} library
 * @param {(document: unknown) => void} checkDocument
 * @returns {T}
 */
export function checkResumeLibrary(library, checkDocument) {
  if (!library || library.schemaVersion !== 1 || !distinct(library.items, item => item.id)) invalid();
  if (library.optimizations !== undefined) {
    if (!Array.isArray(library.optimizations)) invalid();
    library.optimizations.forEach(checkOptimization);
  }
  for (const item of library.items) checkEntry(item, checkDocument);
  return library;
}
