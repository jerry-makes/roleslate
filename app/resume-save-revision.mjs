// @ts-check
/**
 * @typedef {Pick<import('../ui/src/SaveResume.ts').SaveRequest<unknown>, 'expectedRevision' | 'expectedDraftRevision'>} RevisionRequest
 * @typedef {{revision:number, draft?:{revision:number} | null, document:{revision:number}}} Stored
 */

/**
 * A repeated, confirmed save can be acknowledged after the previous response
 * was lost. A newer draft or a different document must still win the conflict.
 * @param {Stored} old
 * @param {Partial<RevisionRequest>} input
 * @param {boolean} unchanged
 * @returns {'current' | 'replay' | 'conflict'}
 */
export function saveRevision(old, input, unchanged) {
  if (input.expectedRevision === old.revision) return 'current';
  if (unchanged && !old.draft && Number.isSafeInteger(input.expectedDraftRevision) &&
      input.expectedDraftRevision !== undefined && input.expectedDraftRevision >= 0 &&
      input.expectedRevision === old.revision - 1 && old.document.revision === old.revision) return 'replay';
  return 'conflict';
}

/**
 * @param {Pick<Stored,'draft'>} old
 * @param {Partial<RevisionRequest>} input
 */
export function draftMatches(old, input) {
  return input.expectedDraftRevision === (old.draft?.revision ?? 0);
}
