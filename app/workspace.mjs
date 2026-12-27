// @ts-check
/**
 * @import {AnalysisSession,Decision,Requirement,UserEvidence} from './analysis-contract.ts'
 * @typedef {readonly (string | null | undefined)[]} StatusList
 * @typedef {Pick<Requirement,'classification' | 'importance'> & {status?:string | null}} SummaryItem
 */
/** @type {Readonly<Record<string,string>>} */
const statusText = {
  met: "已有事实满足要求", not_met: "已确认不满足要求", uncertain: "目前还无法确认",
  strong_support: "直接证据较充分", partial_support: "已有部分相关经历",
  confirmed_gap: "已确认存在差距",
};

/** @type {Readonly<Record<string,string>>} */
const presentationExplanation = {
  met: "你提供的事实已满足这项明确申请门槛。",
  not_met: "你提供的事实明确表明目前不满足这项申请门槛。",
  uncertain: "当前简历和补充信息还无法确认这项要求。",
  strong_support: "你提供的经历直接支持这项岗位要求。",
  partial_support: "你的经历覆盖了这项要求的一部分，但暂未覆盖全部工作内容。",
  confirmed_gap: "你提供的事实明确表明目前未满足这项要求，因此当前确认存在差距。",
};

/** @param {string} value */
const presentGeneratedText = (value) => statusText[value] ?? value.replace(
  /\b(?:strong_support|partial_support|confirmed_gap|not_met)\b/g,
  (token) => statusText[token]);

/** @param {Decision} decision @param {SummaryItem[]} details */
function coreEvidenceSummary(decision,details) {
  // Older snapshots may retain the tier and individual assessments without the aggregate counts.
  const selected=details.filter(item=>item.classification==='core'&&item.importance===decision.decisionCoreTier);
  const counts=decision.selectedTierCounts??{n:selected.length,
    g:selected.filter(item=>item.status==='confirmed_gap').length,
    u:selected.filter(item=>item.status==='uncertain').length,
    p:selected.filter(item=>item.status==='partial_support').length};
  const {n,g,u,p}=counts;
  if (!n) return '暂无高或中重要性的核心要求需要核对';
  if (decision.weakCoreFit) return '明确差距超过当前决策层要求的一半';
  if (u) return u === n ? '主要要求的匹配情况还不能确定' : '部分核心要求仍无法确认';
  if (g) return '部分主要要求已确认有差距';
  if (p) return p === n ? '现有经历部分支持主要要求' : '部分主要要求有直接经历支持，其余有部分支持';
  return '主要要求均有直接经历支持';
}

/** @param {AnalysisSession} session */
export function buildWorkspaceModel(session) {
  const analysis = session.committedAnalysis;
  if (!analysis?.decision || !analysis.candidateAnalysis) throw new Error("Complete committed analysis required");
  const { requirements, candidateAnalysis, decision } = analysis;
  const archiveLabels = new Map((analysis.archiveFacts ?? []).filter(f=>!f.fromProfileResume).map(f => [f.id, f.title]));
  const byId = new Map(candidateAnalysis.assessments.map((item) => [item.requirement_id, item]));
  const explanationById = new Map(candidateAnalysis.explanation_candidates.map((item) =>
    [item.requirement_id, item.text]));
  const gateStatus = new Map(decision.gateStatuses.map((item) => [item.requirement_id, item.status]));
  const details = requirements.map((requirement) => {
    const assessment = byId.get(requirement.requirement_id);
    const status = requirement.classification === "gate" ? gateStatus.get(requirement.requirement_id) :
      assessment?.status ?? null;
    return { id: requirement.requirement_id, title: presentGeneratedText(requirement.requirement),
      classification: requirement.classification, importance: requirement.importance,
      gateType: requirement.gate_type,
      decisionRelevant: decision.eligibility !== "failed" && (requirement.classification === "gate" ?
        status === "uncertain" : requirement.classification === "core" &&
        requirement.importance === decision.decisionCoreTier && decision.decisionChangingUnresolved &&
        /** @type {StatusList} */ (["uncertain", "partial_support"]).includes(status)),
      evidenceOptional: true,
      jdQuote: requirement.jd_source_quote, status,
      statusText: statusText[/** @type {string} */ (status)] ?? "加分项，不参与核心判断",
      presentationExplanation: presentationExplanation[/** @type {string} */ (status)] ?? "这项加分要求不参与核心判断。",
      evidence: (assessment?.candidate_evidence ?? []).map(link => archiveLabels.has(link.source_id)
        ? {...link,archiveTitle:archiveLabels.get(link.source_id)} : link),
      supplementQuestion: (() => {
        const candidates = candidateAnalysis.follow_up_candidates.filter((item) =>
          item.requirement_ids.includes(requirement.requirement_id));
        const question = candidates.find((item) => item.requirement_ids.length === 1) ?? candidates[0];
        if (question?.question) return presentGeneratedText(question.question);
        const support = assessment?.candidate_evidence.find((item) => item.relation_to_requirement === "supports");
        // No missing-aspect classifier: absent a model question, ask beyond the quoted known fact.
        return support ? "除上述经历外，你还做过这项要求中的哪些相关工作？" :
          `关于「${presentGeneratedText(requirement.requirement)}」，你有哪些可以补充的实际经历？`;
      })(),
      reason: assessment?.reason ?? (requirement.gate_type === "minimum_duration" ?
        "累计时长只根据你的固定选项回答判断，不从简历时间线推算。" : requirement.classification_reason),
      explanation: explanationById.get(requirement.requirement_id) ?? null,
    };
  });
  const ranked = details.filter((item) => item.classification !== "bonus").sort((a, b) => {
    /** @param {SummaryItem} item */
    const score = (item) => item.classification === "gate" && item.status === "not_met" ? 0 :
      item.classification === "gate" && item.status === "uncertain" ? 1 :
      item.importance === decision.decisionCoreTier && item.status === "confirmed_gap" ? 2 :
      item.importance === decision.decisionCoreTier && item.status === "uncertain" ? 3 :
      item.importance === decision.decisionCoreTier && item.status === "partial_support" ? 4 :
      item.importance === decision.decisionCoreTier && item.status === "strong_support" ? 5 : 6;
    return score(a) - score(b);
  });
  const priorityReasons = decision.eligibility === "failed" ?
    ranked.filter((item) => item.classification === "gate" && item.status === "not_met") : ranked;
  const reasons = priorityReasons.slice(0, 3).map((item) => {
    const decisionTier = item.importance === decision.decisionCoreTier;
    const contextLabel = item.classification === "gate" ? "申请资格门槛" :
      item.status === "confirmed_gap" && decisionTier ? "主要核心差距" :
      /** @type {StatusList} */ (["uncertain", "partial_support"]).includes(item.status) && decisionTier &&
        decision.decisionChangingUnresolved ? "待确认的核心要求" :
        /** @type {StatusList} */ (["strong_support", "partial_support"]).includes(item.status) ? "已有支持的核心要求" :
          item.status === "confirmed_gap" ? "其他核心差距" : "其他待确认的核心要求";
    return { ...item, contextLabel,
      briefReason: item.presentationExplanation, summary: `${item.title}：${item.statusText}` };
  });
  const suggestions = candidateAnalysis.resume_presentation_suggestion_candidates.flatMap((item) => {
    const detail = details.find((entry) => entry.id === item.requirement_id);
    const linked = detail?.evidence.find((link) => link.source_quote === item.candidate_source_quote &&
      (!item.candidate_source_id || link.source_id === item.candidate_source_id) &&
      link.relation_to_requirement === "supports");
    if (detail?.classification !== "core" || !/** @type {StatusList} */ (["strong_support", "partial_support"]).includes(detail.status) ||
        !linked) return [];
    return [{ requirementId: detail.id, requirement: detail.title, jdQuote: detail.jdQuote,
      candidateQuote: linked.source_quote, source: linked.source,
      ...(linked.source_id==='input-material'?{source_id:linked.source_id}:{}),
      ...(archiveLabels.has(linked.source_id)?{archiveTitle:archiveLabels.get(linked.source_id)}:{}),
      suggestion: presentGeneratedText(item.suggestion), reason: presentGeneratedText(item.reason) }];
  }).slice(0, 3);
  const answered = new Set(analysis.answeredFollowUpIds ?? []);
  const followUps = decision.applicationAdvice === "先补关键信息" ?
    (analysis.systemFollowUps ?? []).filter((item) => !answered.has(item.id)).slice(0,session.historicalContinuation?Math.max(0,5-answered.size):undefined)
      .map((item) => ({ ...item, question: presentGeneratedText(item.question), answerState: session.pendingEvidence.some((entry) =>
        entry.follow_up_id === item.id) ? "pending" : "unanswered" })) : [];
  const handledFollowUps = (analysis.systemFollowUps ?? []).filter((item) => answered.has(item.id))
    .map((item) => {
      const answer = session.userEvidence.find((entry) => entry.follow_up_id === item.id);
      const previousChoice = item.kind === "minimum_duration" ? answer?.duration_choice ?? "unknown" :
        !answer ? "unknown" : answer.raw_text === "我明确完全没有相关经历" ? "none" : "facts";
      const previousAnswer = previousChoice === "facts" ? "已补充相关事实" :
        previousChoice === "none" ? "我明确完全没有相关经历" :
          previousChoice === "yes" ? "是" : previousChoice === "no" ? "否" : "暂时没有更多信息";
      return { ...item, question: presentGeneratedText(item.question),
        answerState: answer ? "applied" : "skipped", previousChoice, previousAnswer,
        previousRawText: previousChoice === "facts" ? /** @type {UserEvidence} */ (answer).raw_text : "",
        previousEvidenceId: answer?.id ?? null };
    });
  const followUpLifecycle = followUps.length ? "FOLLOW_UP_PENDING" : "FOLLOW_UP_EXHAUSTED";
  const unresolvedFollowUps = handledFollowUps.filter((item) => {
    const answer = session.userEvidence.find((entry) => entry.follow_up_id === item.id);
    return !answer || answer.duration_choice === "unknown";
  });
  const noSelectedQuestionForNeedInfo = decision.applicationAdvice === "先补关键信息" &&
    !(analysis.systemFollowUps ?? []).length;
  const followUpResolution = followUpLifecycle === "FOLLOW_UP_EXHAUSTED" ?
    unresolvedFollowUps.length || noSelectedQuestionForNeedInfo ?
      "FOLLOW_UP_UNRESOLVED" : "FOLLOW_UP_RESOLVED" : null;
  const presentationState = decision.applicationAdvice === "先补关键信息" && !followUps.length ?
    "NEED_INFO_EXHAUSTED" : null;
  const unresolvedPresentation = presentationState === "NEED_INFO_EXHAUSTED" &&
    followUpResolution === "FOLLOW_UP_UNRESOLVED";
  const verifyLater = unresolvedPresentation ? unresolvedFollowUps.map((item) => ({
    id: item.id, question: item.question, previousAnswer: item.previousAnswer,
    requirement: item.requirement_ids.map((id) => details.find((entry) => entry.id === id)?.title)
      .filter(Boolean).join("；") })) : [];
  const navigation = {
    pendingFollowUpId: followUps.find((item) => item.requirement_ids.some((id) =>
      details.find((detail) => detail.id === id)?.decisionRelevant))?.id ?? null,
    supplementIds: ranked.filter((item) => item.decisionRelevant && item.gateType !== "minimum_duration")
      .map((item) => item.id),
    durationCorrectionId: handledFollowUps.find((item) => item.kind === "minimum_duration" &&
      item.requirement_ids.some((id) => details.find((detail) => detail.id === id)?.decisionRelevant))?.id ?? null,
    blockingGateIds: details.filter((item) => item.classification === "gate" && item.status === "not_met")
      .map((item) => item.id),
    weakCoreGapIds: details.filter((item) => item.classification === "core" &&
      item.importance === decision.decisionCoreTier && item.status === "confirmed_gap").map((item) => item.id),
    topReasonIds: reasons.map((item) => item.id),
  };
  const primary = navigation.pendingFollowUpId ? { text: "补充关键信息", cta: "回答关键问题", target: "follow-ups" } :
    decision.eligibility === "failed" ? { text: "先核实并处理当前资格阻断", cta: "查看阻断依据", target: "blocking-gates" } :
    decision.weakCoreFit ? { text: "降低这次申请的投入优先级，并核对主要差距", cta: "查看主要差距", target: "core-gaps" } :
    navigation.supplementIds.length ?
      { text: "如有相关的新事实，可以补充后更新判断", cta: "补充关键信息", target: "supplement" } :
    navigation.durationCorrectionId ?
      { text: "如已核实时长，可以更正之前的回答", cta: "确认累计时长", target: "duration-correction" } :
    presentationState === "NEED_INFO_EXHAUSTED" ?
      { text: "根据现有信息决定是否继续投入；如愿意，可查看判断依据", cta: "查看判断依据", target: "key-reasons" } :
      suggestions.length ? { text: "强化已有的相关项目证据", cta: "查看怎么强化", target: "suggestions" } :
        { text: "继续准备这次申请", cta: "查看下一步行动", target: "next-actions" };
  /** @type {{text:string; cta?:string; target:string; primary:boolean}[]} */
  const actions = [{ ...primary, primary: true }];
  if (suggestions.length && primary.target !== "suggestions") actions.push({
    text: "查看已有经历的简历呈现建议", target: "suggestions", primary: false });
  if (primary.target !== "evidence") actions.push({
    text: "核对这次申请的关键判断依据", target: "evidence", primary: false });
  return {
    advice: decision.applicationAdvice,
    eligibility: decision.eligibility,
    eligibilityText: decision.eligibility === "passed" ? "目前没有发现会直接影响你申请的硬性门槛" :
      decision.eligibility === "uncertain" ? "还有申请资格信息需要确认" : "存在明确不满足的申请门槛",
    decisionSufficiency: decision.decisionSufficiency,
    sufficiencyText: decision.decisionSufficiency === "sufficient" ? "足以判断" : "还缺关键信息",
    coreFitText: coreEvidenceSummary(decision,details),
    reasons, details, followUps, handledFollowUps, followUpLifecycle, followUpResolution,
    presentationState, verifyLater, navigation,
    presentationHeader: unresolvedPresentation ? "当前仍缺关键信息" :
      presentationState === "NEED_INFO_EXHAUSTED" ? "本轮判断已完成" : decision.applicationAdvice,
    presentationStatus: presentationState === "NEED_INFO_EXHAUSTED" ? "仍有部分信息无法确认" :
      decision.decisionSufficiency === "sufficient" ? "足以判断" : "还缺关键信息",
    lifecycleMessage: noSelectedQuestionForNeedInfo ?
      "现有事实仍不足以确认部分要求；本轮没有更多必须回答的问题。" : unresolvedPresentation ?
      "你暂时无法确认部分会影响判断的事实，因此目前还不能把这次申请判断得更确定。本轮没有更多必须回答的问题。" :
      presentationState === "NEED_INFO_EXHAUSTED" ?
      "你已经完成本轮所有关键补充。现有信息仍不足以确认部分核心要求，但目前没有更多必须回答的问题。你可以根据现有判断决定是否继续投入，也可以自愿补充或更正事实。" : null,
    actions: actions.slice(0, 3), suggestions,
    pendingEvidence: session.pendingEvidence.map((item) => ({ id: item.id, rawText: item.raw_text,
      relatedRequirementIds: item.related_requirement_ids, proactive: !item.follow_up_id })),
    appliedEvidence: session.userEvidence.map((item) => ({ id: item.id, rawText: item.raw_text,
      evidencePurpose: item.evidence_purpose ?? "legacy",
      relatedRequirementIds: item.related_requirement_ids })),
    updateError: session.error,
  };
}
