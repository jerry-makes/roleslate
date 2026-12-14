export function durationStatus(choice = "unknown") {
  if (choice === "yes") return "met";
  if (choice === "no") return "not_met";
  if (choice === "unknown") return "uncertain";
  throw new Error("Invalid minimum-duration choice");
}

export function renderDurationQuestion(requirement) {
  if (requirement.classification !== "gate" || requirement.gate_type !== "minimum_duration" ||
      !requirement.metric?.trim() || !Number.isInteger(requirement.threshold_months) ||
      requirement.threshold_months <= 0) throw new Error("Invalid minimum-duration Gate");
  return `你累计是否有至少 ${requirement.threshold_months} 个月的${requirement.metric}？`;
}

export function aggregateDecision(requirements, assessments, durationChoices = {}) {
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
    if (!allowed.includes(byId.get(item.requirement_id).status)) throw new Error("Invalid Assessment type");
  }
  const gates = requirements.filter((item) => item.classification === "gate");
  const durationIds = new Set(gates.filter((item) => item.gate_type === "minimum_duration")
    .map((item) => item.requirement_id));
  if (Object.keys(durationChoices).some((id) => !durationIds.has(id))) throw new Error("Unknown duration Gate choice");
  const gateStatuses = gates.map((item) => ({ requirement_id: item.requirement_id,
    status: item.gate_type === "minimum_duration" ? durationStatus(durationChoices[item.requirement_id]) :
      byId.get(item.requirement_id).status }));
  const eligibility = gateStatuses.some((item) => item.status === "not_met") ? "failed" :
    gateStatuses.some((item) => item.status === "uncertain") ? "uncertain" : "passed";

  const core = requirements.filter((item) => item.classification === "core");
  const decisionCoreTier = core.some((item) => item.importance === "high") ? "high" :
    core.some((item) => item.importance === "medium") ? "medium" : "none";
  const selected = core.filter((item) => item.importance === decisionCoreTier);
  const count = (status) => selected.filter((item) => byId.get(item.requirement_id).status === status).length;
  const n = selected.length, g = count("confirmed_gap"), u = count("uncertain"), p = count("partial_support");
  const weakCoreFit = n > 0 && g > n / 2;
  const decisionChangingUnresolved = n > 0 && g <= n / 2 && g + u + p > n / 2;
  const decisionSufficiency = eligibility === "uncertain" || decisionChangingUnresolved ?
    "insufficient" : "sufficient";
  const applicationAdvice = eligibility === "failed" ? "存在明确申请资格阻断" :
    eligibility === "uncertain" || decisionChangingUnresolved ? "先补关键信息" :
    weakCoreFit ? "当前核心匹配偏弱，可降低投递优先级" : "建议继续投入";
  const coreFitProfile = Object.fromEntries(["strong_support", "partial_support", "confirmed_gap", "uncertain"]
    .map((status) => [status, core.filter((item) => byId.get(item.requirement_id).status === status).length]));
  return { eligibility, gateStatuses, decisionCoreTier, selectedTierCounts: { n, g, u, p },
    coreFitProfile, weakCoreFit, decisionChangingUnresolved, decisionSufficiency, applicationAdvice };
}
