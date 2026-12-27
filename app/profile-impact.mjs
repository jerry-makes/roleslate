// @ts-check
/** @typedef {import('./resume-editor-contract').EditorProfile & {resumeText:string}} Profile */
/** @typedef {import('./analysis-contract').CandidateAssessment} Assessment */
/** @typedef {{stale?:boolean; evidenceSnapshotId?:string; candidateAnalysis?:{assessments?: Assessment[]}}} Analysis */
/** @typedef {{job?:{session:{committedAnalysis?: Analysis|null}}|null; variant?:import('./resume-editor-contract').EditableVariant|null}} Workspace */
/** @typedef {{profile:Profile; workspaces:Workspace[]; career?:{generalResume?:Workspace}}} WorkspaceFacts */
/** @typedef {{id:string; raw_text:string}} Fact */
import { activeEvidenceSources, evidenceSnapshotId } from "./profile.mjs";
import { resumeVariantSnapshotId } from "./resume-variant.mjs";

// Known references only; no semantic dependency inference.
/** @param {WorkspaceFacts} document @param {Profile} profile */
export function reconcileWorkspaceFacts(document, profile) {
  const previous = new Map(activeEvidenceSources(document.profile).map(/** @param {Fact} item */ (item) => [item.id, item.raw_text]));
  const next = new Map(activeEvidenceSources(profile).map(/** @param {Fact} item */ (item) => [item.id, item.raw_text]));
  const changed = new Set([...previous.keys(), ...next.keys()].filter((id) => previous.get(id) !== next.get(id)));
  const previousOwners = new Map(document.profile.evidence.map((item) => [item.id, item.experienceId]));
  for (const fact of profile.evidence) {
    if (previousOwners.has(fact.id) && previousOwners.get(fact.id) !== fact.experienceId) changed.add(fact.id);
  }
  const changedExperiences = new Set(document.profile.experiences.filter((old) => {
    const item = profile.experiences.find((item) => item.id === old.id);
    return !item || item.title !== old.title || item.kind !== old.kind || JSON.stringify(item.resumeDetails) !== JSON.stringify(old.resumeDetails);
  }).map((item) => item.id));
  for (const item of [...document.workspaces,...(document.career?.generalResume?.variant?[document.career.generalResume]:[])]) {
    const analysis = item.job?.session.committedAnalysis;
    if (analysis) {
      const used = (analysis.candidateAnalysis?.assessments ?? []).flatMap((item) => item.candidate_evidence);
      if (used.some((link) => changed.has(link.source_id))) analysis.stale = true;
      else analysis.evidenceSnapshotId = evidenceSnapshotId(profile);
    }
    const variant = item.variant;
    if (variant) {
      const affected = variant.experiences.some((item) => changedExperiences.has(item.experienceId) ||
        item.bullets.some((bullet) => bullet.evidenceIds.some((id) => changed.has(id)))) ||
        (variant.skills ?? []).some((skill) => !profile.skills.some((item) =>
          item.id === skill.id && item.name === skill.name && !item.supportLost)) ||
        (variant.certificates ?? []).some((certificate) => !profile.certificates?.some((item) => item.id === certificate.id && JSON.stringify(item) === JSON.stringify(certificate)));
      if (affected) variant.needsCheck = true;
      else if (!variant.needsCheck && variant.profileSnapshotId) variant.profileSnapshotId = resumeVariantSnapshotId(profile);
    }
  }
}
