// @ts-check
/** @import {AnalysisSession, AnalysisPorts, EvidencePorts, CandidateAssessment, AnalysisPass} from './analysis-contract.ts' */
import { mergeLocalizedAnalysis } from "./analysis-update.mjs";
import { createStageAAnalyzer, distinctJobRequirements } from "./stage-a.mjs";
import { createStageBAnalyzer } from "./stage-b.mjs";
import { aggregateDecision } from "./decision.mjs";
import { selectSystemFollowUps } from "./follow-up.mjs";
import { canAnalyze, commitStageA, commitStageB, commitEvidenceUpdate, failEvidenceUpdate } from "./session.mjs";

/** @param {AnalysisSession} session @param {AnalysisPorts} [options] */
export async function analyzeInitial(session, {
  analyzeJD = createStageAAnalyzer(), analyzeCandidate = createStageBAnalyzer(),
  getCurrentSession = () => session, allowArchive = false,
} = {}) {
  if (!canAnalyze(session, { allowArchive })) throw new Error("Confirmed Resume Text and JD Text are required");
  const jdText = session.jdText, resumeText = session.resumeText;
  let current = session;
  const cached=current.committedAnalysis?.jdText===jdText?current.committedAnalysis.requirements:null;
  let requirements=distinctJobRequirements(cached,jdText);
  if(!requirements.length){
    const stageA=await analyzeJD(jdText);
    if(getCurrentSession()!==session)return {ok:false,stale:true,session:getCurrentSession()};
    if(!stageA.ok)return {ok:false,failedStage:"A",error:stageA.error,session:current};
    requirements=distinctJobRequirements(stageA.value.requirements,jdText);
    if(!requirements.length)return {ok:false,failedStage:"A",error:"invalid_structure",session:current};
  }
  if(requirements.length!==cached?.length)current=commitStageA(current,jdText,requirements);
  else requirements=cached;
  const stageB = await analyzeCandidate({ requirements, resumeText, userEvidence: current.userEvidence });
  if (getCurrentSession() !== session) return { ok: false, stale: true, session: getCurrentSession() };
  if (!stageB.ok) return { ok: false, failedStage: "B", error: stageB.error, session: current };
  const durationChoices = /** @type {AnalysisPass} */ (current.committedAnalysis).durationChoices ?? {};
  const decision = aggregateDecision(requirements, stageB.value.assessments, durationChoices);
  const systemFollowUps = /** @type {AnalysisPass} */ (current.committedAnalysis).systemFollowUps ??
    selectSystemFollowUps(requirements, stageB.value.assessments, decision,
      stageB.value.follow_up_candidates);
  return { ok: true, session: commitStageB(current, jdText, resumeText, requirements, stageB.value, decision,
    { durationChoices, systemFollowUps,
      answeredFollowUpIds: /** @type {AnalysisPass} */ (current.committedAnalysis).answeredFollowUpIds ?? [] }) };
}

/** @param {AnalysisSession} session @param {EvidencePorts} [options] */
export async function applyPendingEvidence(session, {
  analyzeCandidate = createStageBAnalyzer(), getCurrentSession = () => session,
} = {}) {
  const pending = session.pendingEvidence[0], committed = session.committedAnalysis;
  if (!pending || !committed?.candidateAnalysis || !committed.decision) throw new Error("No pending Evidence update");
  const isStale = () => getCurrentSession() !== session;
  /** @param {string} error */
  const failed = (error) => ({ ok: false, error,
    session: failEvidenceUpdate(session, pending.id) });
  const durationChoices = { ...committed.durationChoices };
  let candidateAnalysis = committed.candidateAnalysis;
  try {
    if (pending.duration_choice) {
      durationChoices[pending.related_requirement_ids[0]] = pending.duration_choice;
    } else {
      const userEvidence = session.userEvidence.filter((item) => item.id !== pending.replaces_id)
        .concat(pending.answer_choice === "unknown" ? [] : [pending]);
      const returned = [];
      for (const id of pending.related_requirement_ids) {
        const priorAssessment = committed.candidateAnalysis.assessments.find((item) => item.requirement_id === id);
        const removingFact = pending.answer_choice === "unknown";
        const result = removingFact && !pending.replaces_id ? { ok: /** @type {const} */ (true),
          value: { assessments: [/** @type {CandidateAssessment} */ (priorAssessment)], follow_up_candidates: [], explanation_candidates: [],
            resume_presentation_suggestion_candidates: [] } } :
          await analyzeCandidate({ requirements: removingFact ? committed.requirements.filter((item) =>
            item.requirement_id === id) : committed.requirements,
          resumeText: session.resumeText, userEvidence: removingFact ? userEvidence.filter((item) =>
            item.related_requirement_ids.includes(id)) : userEvidence,
          ...(removingFact ? {} : { targetRequirementId: id, priorAssessment, newEvidence: pending }) });
        if (isStale()) return { ok: false, stale: true, session: getCurrentSession() };
        if (!result.ok) return failed(result.error);
        if (result.value.assessments.length !== 1 || result.value.assessments[0].requirement_id !== id) {
          return failed("invalid_structure");
        }
        returned.push(result.value);
      }
      candidateAnalysis = mergeLocalizedAnalysis(committed.candidateAnalysis, returned, pending.related_requirement_ids);
    }
    if (isStale()) return { ok: false, stale: true, session: getCurrentSession() };
    const decision = aggregateDecision(committed.requirements, candidateAnalysis.assessments, durationChoices);
    return { ok: true, session: commitEvidenceUpdate(session, pending.id, candidateAnalysis, decision, durationChoices) };
  } catch {
    if (isStale()) return { ok: false, stale: true, session: getCurrentSession() };
    return failed("invalid_structure");
  }
}
