// @ts-check
import { renderDurationQuestion } from "./decision.mjs";

/**
 * @param {import('./analysis-contract').Requirement[]} requirements
 * @param {import('./analysis-contract').Assessment[]} assessments
 * @param {import('./analysis-contract').Decision} decision
 * @param {import('./analysis-contract').Question[]} candidates
 */
export function selectSystemFollowUps(requirements, assessments, decision, candidates = []) {
  if (decision.eligibility === "failed") return [];
  const byId = new Map(requirements.map((item) => [item.requirement_id, item]));
  const status = new Map(assessments.map((item) => [item.requirement_id, item.status]));
  const gateStatus = new Map(decision.gateStatuses.map((item) => [item.requirement_id, item.status]));
  /** @param {string} id */
  const priority = (id) => {
    const requirement = byId.get(id);
    if (requirement?.classification === "gate" && decision.eligibility === "uncertain" &&
        gateStatus.get(id) === "uncertain") return 0;
    if (requirement?.classification !== "core" || requirement.importance !== decision.decisionCoreTier ||
        !decision.decisionChangingUnresolved) return null;
    if (status.get(id) === "uncertain") return 1;
    if (status.get(id) === "partial_support") return 2;
    return null;
  };
  /** @type {import('./analysis-contract').Prioritized[]} */
  const eligible = requirements.filter((item) => item.gate_type === "minimum_duration" && priority(item.requirement_id) === 0)
    .map((item) => ({ requirement_ids: [item.requirement_id], question: renderDurationQuestion(item),
      kind: "minimum_duration", choices: ["yes", "no", "unknown"], rank: 0, priority: 0 }));
  for (const candidate of candidates) {
    const ids = candidate.requirement_ids;
    if (!Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length) continue;
    const priorities = ids.map(priority);
    if (priorities.some((item) => item === null) ||
        ids.some((id) => byId.get(id)?.gate_type === "minimum_duration")) continue;
    eligible.push({ requirement_ids: ids, question: candidate.question, kind: "ordinary",
      rank: candidate.rank, priority: Math.min(.../** @type {number[]} */ (priorities)) });
  }
  eligible.sort((a, b) => a.priority - b.priority || a.rank - b.rank);
  const selected = [], used = new Set();
  for (const item of eligible) {
    if (item.requirement_ids.some((id) => used.has(id))) continue;
    selected.push({ ...item, id: `follow-up:${item.requirement_ids.join("|")}` });
    item.requirement_ids.forEach((id) => used.add(id));
  }
  return selected;
}
