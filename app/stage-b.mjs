// @ts-check
/**
 * @import {Requirement,CandidateAnalysis,CandidateOutput,CandidateRequest,CandidateAssessment,UserEvidence,StageResult} from './analysis-contract.ts'
 * @typedef {{requirement_ids?:string[],requirement_id:string}} References
 * @typedef {{
 *   requirements:Requirement[],resume_text:string,user_evidence:Pick<UserEvidence,'id'|'source'|'raw_text'>[],
 *   previous_analysis?:CandidateRequest['historyContext'],mode?:'localized_update',target_requirement_id?:string
 * }} AnalysisInput
 */
import { readFileSync } from "node:fs";
import { createSemanticExecutor } from "./semantic.mjs";

export const stageBPrompt = readFileSync(new URL("./contracts/stage-b-v1.md", import.meta.url), "utf8");
export const stageBSchema = JSON.parse(readFileSync(new URL("./contracts/stage-b.schema.json", import.meta.url), "utf8"));

/** @param {CandidateOutput} value @param {Requirement[]} requirements */
export function validateStageBFields(value, requirements) {
  const assessable = new Map(requirements.filter((item) => item.classification === "core" ||
    item.classification === "gate" && item.gate_type !== "minimum_duration")
    .map((item) => [item.requirement_id, item]));
  const seen = new Set();
  const errors = [];
  for (const item of value.assessments) {
    const requirement = assessable.get(item.requirement_id);
    if (!requirement || seen.has(item.requirement_id)) {
      errors.push("Assessment has unknown or duplicate requirement ID");
      continue;
    }
    seen.add(item.requirement_id);
    const allowed = requirement.classification === "gate" ? ["met", "not_met", "uncertain"] :
      ["strong_support", "partial_support", "confirmed_gap", "uncertain"];
    if (!allowed.includes(item.status)) errors.push("Assessment type does not match Requirement type");
  }
  if (seen.size !== assessable.size) errors.push("Assessment set is incomplete");
  for (const item of [...value.follow_up_candidates, ...value.explanation_candidates,
    ...value.resume_presentation_suggestion_candidates]) {
    const ids = /** @type {References} */ (item).requirement_ids ?? [/** @type {References} */ (item).requirement_id];
    if (ids.some((id) => !assessable.has(id))) errors.push("Candidate references unassessable Requirement");
  }
  for (const item of value.resume_presentation_suggestion_candidates) {
    const assessment = value.assessments.find((candidate) => candidate.requirement_id === item.requirement_id);
    if (assessable.get(item.requirement_id)?.classification !== "core" ||
        !assessment?.candidate_evidence.some((link) => link.source_quote === item.candidate_source_quote &&
          link.relation_to_requirement === "supports")) errors.push("Suggestion lacks linked Core Evidence");
  }
  return errors;
}

/** @returns {(request: CandidateRequest) => StageResult<CandidateAnalysis>} */
export function createStageBAnalyzer(execute = createSemanticExecutor()) {
  return async ({ requirements, resumeText, userEvidence = [], targetRequirementId = null,
    priorAssessment = null, newEvidence = null, historyContext = null }) => {
    const semanticEvidence = Array.isArray(userEvidence) ? userEvidence.filter((item) => !item?.duration_choice) : [];
    if (!Array.isArray(requirements) || typeof resumeText !== "string" || !resumeText.trim() ||
        !Array.isArray(userEvidence) || semanticEvidence.some((item) => item?.source !== "user_provided" ||
          typeof item.id !== "string" || !item.id || typeof item.raw_text !== "string" || !item.raw_text.trim()) ||
        new Set(userEvidence.map((item) => item.id)).size !== userEvidence.length) {
      throw new Error("Stage B requires a fixed Requirement Set and confirmed Candidate sources");
    }
    const assessable = requirements.filter((item) => item.classification === "core" ||
      item.classification === "gate" && item.gate_type !== "minimum_duration");
    if (targetRequirementId && (!assessable.some((item) => item.requirement_id === targetRequirementId) ||
        priorAssessment?.requirement_id !== targetRequirementId || !newEvidence ||
        !semanticEvidence.some((item) => item.id === /** @type {UserEvidence} */ (newEvidence).id))) {
      throw new Error("Localized Stage B requires an existing assessable target and new Evidence");
    }
    const scoped = targetRequirementId ? assessable.filter((item) => item.requirement_id === targetRequirementId) : assessable;
    const applicable = targetRequirementId ? semanticEvidence.filter((item) => item.id === /** @type {UserEvidence} */ (newEvidence).id ||
      item.related_requirement_ids?.includes(targetRequirementId)) : semanticEvidence;
    /** @type {AnalysisInput} */
    const input = { requirements: structuredClone(scoped), resume_text: resumeText,
      user_evidence: applicable.map(({ id, source, raw_text }) => ({ id, source, raw_text })) };
    if (targetRequirementId) Object.assign(input, { mode: "localized_update", target_requirement_id: targetRequirementId,
      prior_assessments: [{ ...priorAssessment,
        candidate_evidence: /** @type {CandidateAssessment} */ (priorAssessment).candidate_evidence.map(({ source_id, ...link }) => link) }],
      new_user_evidence: { id: /** @type {UserEvidence} */ (newEvidence).id, source: /** @type {UserEvidence} */ (newEvidence).source, raw_text: /** @type {UserEvidence} */ (newEvidence).raw_text,
        replaces_id: /** @type {UserEvidence} */ (newEvidence).replaces_id ?? null } });
    if(historyContext){
      input.previous_analysis=historyContext;
      // Withdrawal reevaluates one fixed requirement against the remaining evidence.
      if(!targetRequirementId && historyContext.withdrawn_answer_id && scoped.length===1){
        input.mode='localized_update';input.target_requirement_id=scoped[0].requirement_id;
      }
    }
    const result = await execute({ stage: "B", input, prompt: historyContext?stageBPrompt+'\nPrevious analysis is historical context only. Use the current candidate sources for evidence. A withdrawn answer is no longer evidence.':stageBPrompt, schema: stageBSchema,
      validateResult: (value) => validateStageBFields(/** @type {CandidateOutput} */ (value), scoped) });
    if (!result.ok) return result;
    const assessments = /** @type {CandidateOutput} */ (result.value).assessments.map((item) => ({ ...item,
      candidate_evidence: item.candidate_evidence.map((link) => ({ ...link,
        source_id: link.source === "resume" ? "confirmed-resume" :
          /** @type {string} */ (applicable.find((source) => source.raw_text.includes(link.source_quote))?.id),
      })) }));
    return { ...result, value: { .../** @type {CandidateOutput} */ (result.value), assessments } };
  };
}
