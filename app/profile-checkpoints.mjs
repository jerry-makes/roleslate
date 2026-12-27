// @ts-check
import {randomUUID} from 'node:crypto';
import {applyProfileEdit} from './profile.mjs';
import {organizationDraftGroups} from './public/organization-drafts.mjs';

/** @typedef {import('./profile-checkpoint-contract').CheckpointState} State */
/** @typedef {import('./profile-checkpoint-contract').CheckpointRequest} Request */
/** @typedef {import('./profile-checkpoint-contract').Checkpoint} Checkpoint */
/** @type {ReadonlyArray<keyof Checkpoint>} */
const collections = ['answers','skipped','edits','questionInputs'];

/** @param {State} state */
function checkpointIndex(state) {
  return (state.importCheckpoints ?? []).map(({version, saved}) => ({
    id:saved.draftId, version, proposalId:saved.proposalId, filename:saved.filename,
    material:saved.material.slice(0,300), updatedAt:saved.updatedAt, mode:saved.mode ?? 'import',
    ...(saved.manual ? {manual:{title:saved.manual.title}} : {})
  }));
}

/** @param {State} state */
export function organizationView(state) {
  return {
    importDrafts:checkpointIndex(state),
    generation:state.organizationGeneration ?? 0,
    proposals:structuredClone(state.organization ?? []),
    retiredDraftIds:state.retiredOrganizationDrafts ?? [],
    profile:state.profile
  };
}

/**
 * Keep the mutable envelope owned by the profile store. Only the store may
 * reconcile role/workspace links and atomically write the returned state.
 * @param {State} state
 * @param {Request} input
 */
export function importCheckpointAction(state, input, now = new Date().toISOString()) {
  const rows = state.importCheckpoints ?? [];
  const row = rows.find(r => r.saved.draftId === input.id);
  if (input.action === 'readImportCheckpoint') {
    if (!row || row.version !== input.version) throw Error('profile_revision_conflict');
    return {result:structuredClone(row.saved)};
  }
  const saving = input.action === 'saveDescriptionCheckpoint' || input.action === 'saveImportCheckpoint';
  const mode = saving ? (input.action === 'saveDescriptionCheckpoint' ? 'description' : 'import')
    : row?.saved.mode ?? 'import';
  /** @type {{closed:boolean; proposals:NonNullable<State['organization']>} | undefined} */
  const group = organizationDraftGroups(state.organization ?? []).groups.get(input.id);
  if (input.confirmed !== true || input.generation !== (state.organizationGeneration ?? 0) ||
      (row?.version ?? null) !== (input.version ?? null) ||
      !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(input.id) ||
      state.retiredOrganizationDrafts?.includes(input.id) || (row && (row.saved.mode ?? 'import') !== mode) ||
      group?.closed || group?.proposals.some(p => p.analysisOrigin || p.draftMode !== mode)) {
    throw Error('profile_revision_conflict');
  }
  if (saving) {
    const s = input.saved;
    if (!s || s.mode !== mode || s.draftId !== input.id ||
        typeof s.material !== 'string' || typeof s.filename !== 'string' ||
        !['source','questions','review'].includes(s.step) || !collections.every(k => Array.isArray(s[k])) ||
        (s.proposalId && !group?.proposals.some(p => p.id === s.proposalId && p.draftMode === mode && !p.analysisOrigin))) {
      throw Error('organization_invalid');
    }
    if (s.manual && (mode !== 'description' || s.proposalId || s.step !== 'source' ||
        typeof s.manual.title !== 'string' || typeof s.manual.content !== 'string')) {
      throw Error('organization_invalid');
    }
    const saved = {...s, updatedAt:now};
    const version = randomUUID();
    state.importCheckpoints = [...rows.filter(r => r !== row), {version,saved}];
    return {state,result:{version,updatedAt:now}};
  }
  if (!row || group) throw Error('profile_revision_conflict');
  if (input.action === 'finishManualCheckpoint') {
    if (!row.saved.manual || mode !== 'description' || input.expectedRevision !== state.profile.revision ||
        !input.document || input.document.experienceId) throw Error('profile_revision_conflict');
    state.profile = applyProfileEdit(state.profile, 'save_experience_document', input.document);
  } else if (input.action !== 'discardImportCheckpoint') {
    throw Error('organization_invalid');
  }
  state.importCheckpoints = rows.filter(r => r !== row);
  state.retiredOrganizationDrafts = [...(state.retiredOrganizationDrafts ?? []), input.id];
  return {state,result:{}};
}
