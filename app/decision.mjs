// @ts-check
/** @typedef {import('./analysis-contract').Requirement} Requirement */
/** @typedef {import('./analysis-contract').Assessment} Assessment */
/** @typedef {import('./analysis-contract').DurationChoice} Choice */
/** @typedef {import('./analysis-contract').GateStatus} GateStatus */

/** @param {Choice} choice @returns {GateStatus} */
export function durationStatus(choice = "unknown") {
  if (choice === "yes") return "met";
  if (choice === "no") return "not_met";
  if (choice === "unknown") return "uncertain";
  throw new Error("Invalid minimum-duration choice");
}

/** @param {Requirement} requirement */
export function renderDurationQuestion(requirement) {
  if (requirement.classification !== "gate" || requirement.gate_type !== "minimum_duration" ||
      !requirement.metric?.trim() || !Number.isInteger(requirement.threshold_months) ||
      /** @type {number} */ (requirement.threshold_months) <= 0) throw new Error("Invalid minimum-duration Gate");
  return `你累计是否有至少 ${requirement.threshold_months} 个月的${requirement.metric}？`;
}

/**
 * Validate the complete Stage B set before selecting a decision tier.
 * Duration gates are owned by the person's answer, never by Stage B.
 * @param {Requirement[]} requirements
 * @param {Assessment[]} assessments
 */
function indexAssessments(requirements, assessments) {
  const assessable = requirements.filter((item) => item.classification === "core" ||
    item.classification === "gate" && item.gate_type !== "minimum_duration");
  const byId = new Map(assessments.map((item) => [item.requirement_id, item]));
  if (byId.size !== assessments.length || byId.size !== assessable.length ||
      assessable.some((item) => !byId.has(item.requirement_id)) ||
      assessments.some((item) => !assessable.some((r) => r.requirement_id === item.requirement_id))) {
    throw new Error("A complete valid Stage B Assessment Set is required");
  }
  for (const item of assessable) {
    const allowed = item.classification === "gate" ? ["met", "not_met", "uncertain"] :
      ["strong_support", "partial_support", "confirmed_gap", "uncertain"];
    const rating = byId.get(item.requirement_id);
    if (!rating || !allowed.includes(rating.status)) throw new Error("Invalid Assessment type");
  }
  return byId;
}

/**
 * @param {Requirement[]} requirements
 * @param {Assessment[]} assessments
 * @param {Record<string,Choice>} durationChoices
 * @returns {import('./analysis-contract').Decision}
 */
export function aggregateDecision(requirements, assessments, durationChoices = {}) {
  const byId = indexAssessments(requirements, assessments);
  /** @param {string} id */
  function statusOf(id) {
    const item = byId.get(id);
    if (!item) throw new Error("A complete valid Stage B Assessment Set is required");
    return item.status;
  }
  const gates = requirements.filter((item) => item.classification === "gate");
  const durationIds = new Set(gates.filter((item) => item.gate_type === "minimum_duration")
    .map((item) => item.requirement_id));
  if (Object.keys(durationChoices).some((id) => !durationIds.has(id))) throw new Error("Unknown duration Gate choice");
  const gateStatuses = gates.map((item) => ({ requirement_id: item.requirement_id,
    status: item.gate_type === "minimum_duration" ? durationStatus(durationChoices[item.requirement_id]) :
      /** @type {GateStatus} */ (statusOf(item.requirement_id)) }));
  const eligibility = gateStatuses.some((item) => item.status === "not_met") ? "failed" :
    gateStatuses.some((item) => item.status === "uncertain") ? "uncertain" : "passed";

  const core = requirements.filter((item) => item.classification === "core");
  const decisionCoreTier = core.some((item) => item.importance === "high") ? "high" :
    core.some((item) => item.importance === "medium") ? "medium" : "none";
  const selected = core.filter((item) => item.importance === decisionCoreTier);
  /** @param {string} status */
  const count = (status) => selected.filter((item) => statusOf(item.requirement_id) === status).length;
  const n = selected.length, g = count("confirmed_gap"), u = count("uncertain"), p = count("partial_support");
  const weakCoreFit = n > 0 && g > n / 2;
  const decisionChangingUnresolved = n > 0 && g <= n / 2 && g + u + p > n / 2;
  const decisionSufficiency = eligibility === "uncertain" || decisionChangingUnresolved ?
    "insufficient" : "sufficient";
  const applicationAdvice = eligibility === "failed" ? "存在明确申请资格阻断" :
    eligibility === "uncertain" || decisionChangingUnresolved ? "先补关键信息" :
    weakCoreFit ? "当前核心匹配偏弱，可降低投递优先级" : "建议继续投入";
  const coreFitProfile = Object.fromEntries(["strong_support", "partial_support", "confirmed_gap", "uncertain"]
    .map((status) => [status, core.filter((item) => statusOf(item.requirement_id) === status).length]));
  return { eligibility, gateStatuses, decisionCoreTier, selectedTierCounts: { n, g, u, p },
    coreFitProfile, weakCoreFit, decisionChangingUnresolved, decisionSufficiency, applicationAdvice };
}
