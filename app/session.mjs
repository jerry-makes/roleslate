// @ts-check
/** @import {AnalysisSession, UserEvidence, EvidenceInput, FollowUpState, Requirement, CandidateAnalysis, Decision, DurationChoice} from './analysis-contract.ts' */
/** @returns {AnalysisSession} */
export function emptySession() {
  return {
    resumeText: "",
    pdfDraftText: "",
    pdfAwaitingConfirmation: false,
    jdText: "",
    userEvidence: [],
    pendingEvidence: [],
    committedAnalysis: null,
    error: null,
    phase: "input",
  };
}

/** @param {AnalysisSession} session @param {{allowArchive?:boolean}} [options] @returns {boolean} */
export function canAnalyze(session, { allowArchive = false } = {}) {
  return !session.pdfAwaitingConfirmation && (allowArchive || session.resumeText.trim().length > 0) && session.jdText.trim().length > 0;
}

/** @param {AnalysisSession} session @param {string} extractedText @returns {AnalysisSession} */
export function beginPdfReview(session, extractedText) {
  if (!extractedText.trim()) throw new Error("PDF 中没有可提取的文字，请改为粘贴简历文本。");
  return { ...invalidateStageBOnResumeEdit(session, ""), pdfDraftText: extractedText, pdfAwaitingConfirmation: true,
    phase: "input", error: null };
}

/** @param {AnalysisSession} session @param {string} editedText @returns {AnalysisSession} */
export function confirmPdfReview(session, editedText) {
  if (!session.pdfAwaitingConfirmation || !editedText.trim()) throw new Error("请检查并确认非空的简历文本。");
  return { ...invalidateStageBOnResumeEdit(session, editedText), pdfDraftText: "", pdfAwaitingConfirmation: false,
    phase: "input", error: null };
}

/** @param {AnalysisSession} session @param {string} nextResumeText @returns {AnalysisSession} */
export function invalidateStageBOnResumeEdit(session, nextResumeText) {
  const committedAnalysis = session.committedAnalysis;
  return { ...session, resumeText: nextResumeText,
    committedAnalysis: nextResumeText === session.resumeText || !committedAnalysis ? committedAnalysis :
      { jdText: committedAnalysis.jdText, requirements: committedAnalysis.requirements,
        durationChoices: committedAnalysis.durationChoices, systemFollowUps: committedAnalysis.systemFollowUps },
    phase: "input", error: null };
}

/** @param {AnalysisSession} session @param {string} nextJdText @returns {AnalysisSession} */
export function invalidateStageAOnJdEdit(session, nextJdText) {
  const changed = nextJdText !== session.jdText;
  return { ...session, jdText: nextJdText,
    committedAnalysis: changed ? null : session.committedAnalysis,
    userEvidence: changed ? [] : session.userEvidence,
    pendingEvidence: changed ? [] : session.pendingEvidence,
    phase: "input", error: null };
}

/**
 * @param {AnalysisSession} session
 * @param {string} analyzedJdText
 * @param {Requirement[]} requirements
 * @returns {AnalysisSession}
 */
export function commitStageA(session, analyzedJdText, requirements) {
  if (session.jdText !== analyzedJdText) return session;
  return { ...session, committedAnalysis: { jdText: analyzedJdText, requirements },
    phase: "requirements", error: null };
}

/**
 * @param {AnalysisSession} session
 * @param {string} analyzedJdText
 * @param {string} analyzedResumeText
 * @param {Requirement[]} requirements
 * @param {CandidateAnalysis} candidateAnalysis
 * @param {Decision} decision
 * @param {FollowUpState} [options]
 * @returns {AnalysisSession}
 */
export function commitStageB(session, analyzedJdText, analyzedResumeText, requirements, candidateAnalysis, decision,
  { durationChoices = {}, systemFollowUps = [], answeredFollowUpIds = [] } = {}) {
  if (session.jdText !== analyzedJdText || session.resumeText !== analyzedResumeText ||
      session.committedAnalysis?.requirements !== requirements) return session;
  return { ...session, committedAnalysis: { jdText: analyzedJdText, requirements,
    resumeText: analyzedResumeText, candidateAnalysis, decision, durationChoices, systemFollowUps,
    answeredFollowUpIds, stageBContractVersion: "v1" },
    phase: "analyzed", error: null };
}

/** @param {AnalysisSession} session @param {EvidenceInput} input @returns {AnalysisSession} */
export function queueUserEvidence(session, { targetRequirementIds, rawText = "", choice = null, replacesId = null, evidencePurpose = "legacy",
  followUpId = null }) {
  const analysis = session.committedAnalysis;
  if (!analysis?.candidateAnalysis || !analysis.decision || session.pendingEvidence.length ||
      !Array.isArray(targetRequirementIds) || !targetRequirementIds.length ||
      new Set(targetRequirementIds).size !== targetRequirementIds.length) throw new Error("Invalid Evidence update state");
  const targets = targetRequirementIds.map((id) => analysis.requirements.find((item) => item.requirement_id === id));
  if (targets.some((item) => !item || item.classification === "bonus")) throw new Error("Unknown or unassessable target");
  const followUp = followUpId && analysis.systemFollowUps?.find((item) => item.id === followUpId);
  const priorFollowUpAnswer = followUpId && session.userEvidence.find((item) => item.follow_up_id === followUpId);
  if (followUpId && (!followUp ||
      followUp.requirement_ids.length !== targetRequirementIds.length ||
      followUp.requirement_ids.some((id) => !targetRequirementIds.includes(id)) ||
      (analysis.answeredFollowUpIds?.includes(followUpId) &&
        (replacesId ?? null) !== (/** @type {UserEvidence | undefined} */ (priorFollowUpAnswer)?.id ?? null)))) {
    throw new Error("Answer must target the original selected Follow-up and replace its previous answer");
  }
  const duration = targets.some((item) => /** @type {Requirement} */ (item).gate_type === "minimum_duration");
  const withdrawingAnswer = !duration && choice === "unknown" && !rawText.trim() &&
    (replacesId || followUpId && analysis.answeredFollowUpIds?.includes(followUpId));
  if (duration ? targets.length !== 1 || !["yes", "no", "unknown"].includes(/** @type {string} */ (choice)) :
    !withdrawingAnswer && (choice !== null || !rawText.trim())) throw new Error("Invalid Evidence answer");
  const previous = replacesId && session.userEvidence.find((item) => item.id === replacesId);
  if (replacesId && (!previous ||
      previous.related_requirement_ids.length !== targetRequirementIds.length ||
      previous.related_requirement_ids.some((id) => !targetRequirementIds.includes(id)))) {
    throw new Error("Correction must replace Evidence for the same targets");
  }
  if (!["factual", "negative", "unknown", "duration", "legacy"].includes(evidencePurpose)) {
    throw new Error("Invalid Evidence purpose");
  }
  const pending = { id: globalThis.crypto.randomUUID(), source: "user_provided", raw_text: rawText,
    evidence_purpose: duration ? "duration" : withdrawingAnswer ? "unknown" : evidencePurpose,
    related_requirement_ids: [...targetRequirementIds], state: "pending", replaces_id: replacesId,
    follow_up_id: followUpId,
    ...(duration ? { duration_choice: /** @type {DurationChoice} */ (choice) } : withdrawingAnswer ? { answer_choice: "unknown" } : {}) };
  return { ...session, pendingEvidence: [pending], error: null };
}

/**
 * @param {AnalysisSession} session
 * @param {string} pendingId
 * @param {CandidateAnalysis} candidateAnalysis
 * @param {Decision} decision
 * @param {Record<string,DurationChoice>} durationChoices
 * @returns {AnalysisSession}
 */
export function commitEvidenceUpdate(session, pendingId, candidateAnalysis, decision, durationChoices) {
  const pending = session.pendingEvidence[0];
  if (!pending || pending.id !== pendingId || !session.committedAnalysis?.decision) return session;
  const userEvidence = session.userEvidence.filter((item) => item.id !== pending.replaces_id)
    .concat(pending.answer_choice === "unknown" ? [] : [{ ...pending, state: "applied" }]);
  return { ...session, userEvidence, pendingEvidence: [],
    committedAnalysis: { ...session.committedAnalysis, candidateAnalysis, decision, durationChoices,
      answeredFollowUpIds: pending.follow_up_id ?
        [...new Set([...(session.committedAnalysis.answeredFollowUpIds ?? []), pending.follow_up_id])] :
        session.committedAnalysis.answeredFollowUpIds ?? [] },
    phase: "analyzed", error: null };
}

/** @param {AnalysisSession} session @param {string} followUpId @returns {AnalysisSession} */
export function skipFollowUp(session, followUpId) {
  const analysis = session.committedAnalysis;
  if (!analysis?.decision || session.pendingEvidence.length ||
      !analysis.systemFollowUps?.some((item) => item.id === followUpId) ||
      analysis.answeredFollowUpIds?.includes(followUpId)) throw new Error("Unknown or already handled Follow-up");
  return { ...session, committedAnalysis: { ...analysis,
    answeredFollowUpIds: [...(analysis.answeredFollowUpIds ?? []), followUpId] } };
}

/** @param {AnalysisSession} session @param {string} pendingId @returns {AnalysisSession} */
export function failEvidenceUpdate(session, pendingId) {
  if (session.pendingEvidence[0]?.id !== pendingId) return session;
  return { ...session, error: "新补充的信息尚未应用；当前判断仍基于上一次完整有效结果。" };
}

/** @param {AnalysisSession} session @param {{allowArchive?:boolean}} [options] @returns {AnalysisSession} */
export function prepareAnalysis(session, options) {
  if (!canAnalyze(session, options)) throw new Error("请先核对分析材料和职位描述。");
  return { ...session, phase: "submitting", error: null };
}

/** @param {AnalysisSession} session @returns {AnalysisSession} */
export function markPrepared(session) {
  return { ...session, phase: "prepared" };
}

/** @returns {AnalysisSession} */
export function clearSession() {
  return emptySession();
}
