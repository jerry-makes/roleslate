// @ts-check
/** @typedef {import('./analysis-contract').CandidateAnalysis} CandidateAnalysis */

/**
 * @template T
 * @param {T[]} rows
 * @param {(item:T)=>string[]} references
 * @param {Set<string>} affected
 */
function unaffected(rows, references, affected) {
  return rows.filter(row => !references(row).some(id => affected.has(id)));
}

// Callers validate each localized output before merging. Unrelated assessments
// and candidates retain their original ordering and object identity.
/**
 * @param {CandidateAnalysis} previous
 * @param {CandidateAnalysis[]} outputs
 * @param {string[]} targetIds
 * @returns {CandidateAnalysis}
 */
export function mergeLocalizedAnalysis(previous, outputs, targetIds) {
  const replacements = new Map(outputs.flatMap((output) => output.assessments)
    .map((item) => [item.requirement_id, item]));
  const affected = new Set(targetIds);
  return { ...previous,
    assessments: previous.assessments.map((item) => replacements.get(item.requirement_id) ?? item),
    follow_up_candidates: unaffected(previous.follow_up_candidates, (item) => item.requirement_ids, affected)
      .concat(outputs.flatMap((item) => item.follow_up_candidates)),
    explanation_candidates: unaffected(previous.explanation_candidates, (item) => [item.requirement_id], affected)
      .concat(outputs.flatMap((item) => item.explanation_candidates)),
    resume_presentation_suggestion_candidates: unaffected(previous.resume_presentation_suggestion_candidates,
      (item) => [item.requirement_id], affected).concat(outputs.flatMap((item) => item.resume_presentation_suggestion_candidates)),
  };
}
