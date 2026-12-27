// @ts-check
/**
 * @import {ArchiveAnalyzer,ArchiveRequest,CandidateAnalysis} from './analysis-contract.ts'
 * @typedef {{requirements:ArchiveRequest['requirements'], evidence_sources:ArchiveRequest['evidenceSources'],
 *   previous_analysis?:ArchiveRequest['historyContext']}} ArchiveInput
 */
import { readFileSync } from "node:fs";
import { createSemanticExecutor } from "./semantic.mjs";
import { validateStageBFields } from "./stage-b.mjs";

export const stageBV2Prompt = readFileSync(new URL("./contracts/stage-b-v2.md", import.meta.url), "utf8");
export const stageBV2Schema = JSON.parse(readFileSync(new URL("./contracts/stage-b-v2.schema.json", import.meta.url), "utf8"));

/** @returns {ArchiveAnalyzer} */
export function createStageBV2Analyzer(execute = createSemanticExecutor()) {
  return async ({ requirements, evidenceSources, allowNoMatches = false, targetRequirementId = null, historyContext = null }) => {
    if (!Array.isArray(requirements) || !Array.isArray(evidenceSources) || (!evidenceSources.length && !allowNoMatches) ||
        evidenceSources.some((item) => !item || typeof item.id !== "string" || !item.id ||
          !["resume", "user_provided"].includes(item.source) ||
          typeof item.raw_text !== "string" || !item.raw_text.trim()) ||
        new Set(evidenceSources.map((item) => item.id)).size !== evidenceSources.length) {
      throw new Error("Stage B V2 requires active Candidate Evidence sources");
    }
    const assessable = requirements.filter((item) => item.classification === "core" ||
      item.classification === "gate" && item.gate_type !== "minimum_duration");
    if (targetRequirementId && !assessable.some((item) => item.requirement_id === targetRequirementId)) {
      throw new Error("Unknown localized Requirement ID");
    }
    const scoped = targetRequirementId ? assessable.filter((item) =>
      item.requirement_id === targetRequirementId) : assessable;
    /** @type {ArchiveInput} */
    const input = { requirements: structuredClone(scoped), evidence_sources: evidenceSources.map((item) => ({
      id: item.id, source: item.source, raw_text: item.raw_text,
    })) };
    if (targetRequirementId) Object.assign(input, { mode: "localized_update",
      target_requirement_id: targetRequirementId });
    if(historyContext)input.previous_analysis=historyContext;
    return /** @type {ReturnType<ArchiveAnalyzer>} */ (execute({ stage: "B2", allowNoMatches, input, prompt: historyContext?stageBV2Prompt+'\nPrevious analysis is historical context only. Use the current active sources for evidence. A withdrawn answer is no longer evidence.':stageBV2Prompt, schema: stageBV2Schema,
      /** @param {CandidateAnalysis} value */
      validateResult: (value) => {
        const errors = validateStageBFields(value, scoped);
        if (!evidenceSources.length && value.assessments.some(r=>r.status!=='uncertain')) errors.push('No candidate evidence to support this judgment');
        for (const item of value.resume_presentation_suggestion_candidates ?? []) {
          const link = value.assessments.find((assessment) =>
            assessment.requirement_id === item.requirement_id)?.candidate_evidence.find((evidence) =>
            evidence.source_id === item.candidate_source_id &&
            evidence.source_quote === item.candidate_source_quote &&
            evidence.relation_to_requirement === "supports");
          if (!link) errors.push("Suggestion lacks linked active source ID");
        }
        return errors;
      } }));
  };
}
