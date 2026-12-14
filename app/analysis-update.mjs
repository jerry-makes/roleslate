// Callers validate each localized output before merging. Unrelated assessments
// and candidates retain their original ordering and object identity.
export function mergeLocalizedAnalysis(previous, outputs, targetIds) {
  const replacements = new Map(outputs.flatMap((output) => output.assessments)
    .map((item) => [item.requirement_id, item]));
  const affected = new Set(targetIds);
  const keep = (items, ids) => items.filter((item) => !ids(item).some((id) => affected.has(id)));
  return { ...previous,
    assessments: previous.assessments.map((item) => replacements.get(item.requirement_id) ?? item),
    follow_up_candidates: keep(previous.follow_up_candidates, (item) => item.requirement_ids)
      .concat(outputs.flatMap((item) => item.follow_up_candidates)),
    explanation_candidates: keep(previous.explanation_candidates, (item) => [item.requirement_id])
      .concat(outputs.flatMap((item) => item.explanation_candidates)),
    resume_presentation_suggestion_candidates: keep(previous.resume_presentation_suggestion_candidates,
      (item) => [item.requirement_id]).concat(outputs.flatMap((item) => item.resume_presentation_suggestion_candidates)),
  };
}
