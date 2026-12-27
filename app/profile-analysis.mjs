// @ts-check
/**
 * @import {ActiveSource, AnalysisPass, AnalysisSession, ArchiveAnalyzer, ArchiveFact,
 *   CandidateAnalysis, CandidateRequest, JobProfile, ManagedSession, UserEvidence} from './analysis-contract.ts'
 * @typedef {{classification:string,requirement:string,jd_source_quote?:string}} SearchTerm
 */
import { splitJobContent } from './public/job-presentation.mjs';
import { mergeLocalizedAnalysis } from "./analysis-update.mjs";
import { randomUUID, createHash } from "node:crypto";
import { createStageAAnalyzer, distinctJobRequirements } from "./stage-a.mjs";
import { createStageBV2Analyzer } from "./stage-b-v2.mjs";
import { aggregateDecision } from "./decision.mjs";
import { selectSystemFollowUps } from "./follow-up.mjs";
import { emptySession, commitEvidenceUpdate, failEvidenceUpdate } from "./session.mjs";
import { activeEvidenceSources, currentEvidenceForRefs, evidenceSnapshotId, inspectFactCorrections } from "./profile.mjs";
import {factChangesFor,retiredFactReferences} from "./profile-fact-corrections.mjs";

/** @param {ActiveSource[]} sources @param {UserEvidence[]} userEvidence */
const sourcesWithAnswers = (sources,userEvidence) => sources
  .filter((source) => !userEvidence.some((item) => item.source === "user_provided" &&
    item.id === source.id)).concat(userEvidence
  .filter((item) => item.source === "user_provided" && !item.duration_choice &&
    item.answer_choice !== "unknown")
  .map((item) => ({ id: item.id, source: "user_provided", raw_text: item.raw_text })));

/** @param {JobProfile} profile @param {UserEvidence[]} [userEvidence] @param {readonly SearchTerm[]} [requirements] */
export const jobSources=(profile,userEvidence=[],requirements)=>sourcesWithAnswers(requirements?relevantJobFacts(profile,requirements):activeEvidenceSources(profile),userEvidence);

const segmenter = new Intl.Segmenter('zh', { granularity: 'word' });
const generalWords = new Set('负责 参与 协助 完成 进行 使用 通过 具备 要求 相关 经验 能力 工作 项目 熟悉 熟练 优先 处理 良好 其他 公司 岗位 团队 实习 可以 需要 支持 包括 具有 以上 工作室 以及 了解 发现 根据 活动 业务 ability experience with and the for years work using knowledge required related skills strong team responsible'.split(' '));
/** @param {string} value */
export function evidenceTerms(value) {
  return new Set(Array.from(segmenter.segment(value.normalize('NFKC').toLowerCase()), part => part.segment)
    .filter(word => word.length >= 2 && /[\p{L}]/u.test(word) && !generalWords.has(word)));
}

// Rank the fact text per requirement. A matching experience title alone is insufficient.
/** @param {JobProfile} profile @param {readonly SearchTerm[]} requirements  */
export function relevantJobFacts(profile, requirements) {
  return selectFacts(activeEvidenceSources(profile),requirements);
}

// Before Stage A, the JD can indicate a possible match. Once its actual requirements
// are available, use only those classifications, just as the analysis itself does.
/** @param {JobProfile} profile @param {string} description @param {readonly SearchTerm[]} [requirements] */
export function hasAnalysisArchiveMaterial(profile, description, requirements) {
  if (!description.trim()) return false;
  if (requirements) return relevantJobFacts(profile, requirements).length > 0;
  const sections = splitJobContent({description});
  const scoped = sections.some(section => ['岗位职责','任职要求'].includes(section.title));
  const body = sections
    .filter(section => scoped ? ['岗位职责','任职要求'].includes(section.title) : section.title === '岗位描述')
    .map(section => section.text).join('\n');
  const pertinent = body.split(/[，,。\n；;！？!?]+/u).filter(line =>
    !/优先|加分|非必需|不(?:要求|限)|无需|(?:nice to have|preferred|optional)\b/iu.test(line) &&
    !/^\s*(?:岗位名称|职位名称|公司(?:名称|简介)?|工作地点|薪资待遇|公司福利|招聘人数)\s*[:：]/u.test(line));
  const requirement = pertinent.join(' ').trim();
  return !!requirement && relevantJobFacts(profile, [{classification:'core',requirement}]).length > 0;
}

/** @template T @param {(T & {raw_text:string})[]} sources @param {readonly SearchTerm[]} requirements  */
function selectFacts(sources,requirements) {
  if (!sources.length) return [];
  const terms = sources.map(item => evidenceTerms(item.raw_text));
  const relevant = new Set();
  for (const r of requirements) {
    if (!['gate','core'].includes(r.classification)) continue;
    const query = evidenceTerms([r.requirement, r.jd_source_quote].filter(Boolean).join(' '));
    const wordsToMatch=[...query];
    terms.forEach((words,index)=>{if(wordsToMatch.some(w=>words.has(w)))relevant.add(index);});
  }
  return sources.filter((_,index)=>relevant.has(index));
}

/** @param {JobProfile} profile @param {AnalysisPass|null} committed @param {string} [jdText] */
export function jobFactChanges(profile,committed,jdText){
  const view=inspectFactCorrections(profile);
  if(!view.updates.size&&!view.issues.size&&!view.derived.size)return null;
  /** @type {Map<string,Pick<ArchiveFact,"id"|"hash"|"quote">>} */
  const refs=new Map((committed?.archiveFacts??[]).map(row=>[row.id,row]));
  for(const row of committed?.candidateAnalysis?.assessments??[])for(const item of row.candidate_evidence??[])
    if(!refs.has(item.source_id))refs.set(item.source_id,{id:item.source_id,quote:item.source_quote});
  const past=factChangesFor(view,[...refs.values()].map(row=>{
    const derived=view.derived.get(row.id);
    if(!derived)return row.id;
    const mismatch=row.hash?row.hash!==factHash({source:'user_provided',raw_text:derived.current.text}):
      row.quote&&!derived.current.text.includes(row.quote);
    return mismatch?{id:row.id,archivedText:derived.original.text}:row.id;
  }));
  const uncertain=[...new Map([...view.issues.values()].flat().map(row=>[row.id,row])).values()];
  const selected=selectFacts(uncertain.map(row=>({id:row.id,raw_text:row.text})),committed?.requirements??
    (jdText?[{classification:'core',requirement:jdText}]:[]));
  const needsReview=new Map((past?.needsReview??[]).map(row=>[row.id,row]));
  for(const s of selected)for(const row of view.issues.get(s.id)??[])needsReview.set(row.id,row);
  if(!past&&!needsReview.size)return null;
  const changed=new Set((past?.corrected??[]).map(change=>change.current.id));
  const retained=past?currentEvidenceForRefs(profile,refs.keys()).filter(f=>!changed.has(f.id)):[];
  return {corrected:past?.corrected??[],needsReview:[...needsReview.values()],retained,outdated:!!past};
}

/** @param {JobProfile} profile @param {ActiveSource[]} sources */
export function factReferences(profile, sources, {managed=false}={}) {
  const owners = new Map(profile.evidence.map(item => [item.id,item.experienceId]));
  const names = new Map(profile.experiences.map(item => [item.id,item.title]));
  return sources.map(s => ({id:s.id, hash:factHash(s), title:names.get(/** @type {string} */(owners.get(s.id))) ?? '', ...(managed && s.source==='resume'?{fromProfileResume:true}:{})}));
}
/** @param {Pick<ActiveSource,"source"|"raw_text">} s */
const factHash = s => createHash('sha256').update(JSON.stringify([s.source,s.raw_text])).digest('hex');
/** @param {JobProfile} profile @param {readonly ArchiveFact[]} refs */
export function resolveJobFacts(profile, refs) {
  const active = new Map(activeEvidenceSources(profile).map(s => [s.id,s]));
  return refs.map(ref => {
    const source = active.get(ref.id);
    if (!source || factHash(source) !== ref.hash) throw Error('historical_source_unavailable');
    return source;
  });
}

/** @param {JobProfile} profile @param {readonly SearchTerm[]} requirements @param {string} resumeText */
export function directJobFacts(profile, requirements, resumeText) {
  // The selected resume already supplies this exact passage, with its original locator.
  return relevantJobFacts(profile,requirements).filter(s=>s.source!=='resume'||!resumeText.includes(s.raw_text));
}

/** @param {ArchiveAnalyzer} analyze @param {ActiveSource[]} sources @returns {(request:CandidateRequest)=>ReturnType<ArchiveAnalyzer>} */
export function directCandidate(analyze, sources, materialKind = 'resume') {
  return ({requirements,resumeText,userEvidence=[],targetRequirementId,historyContext}) => {
    const material = !resumeText.trim() ? [] : [materialKind === 'material'
      ? {id:'input-material',source:'user_provided',raw_text:resumeText}
      : {id:'confirmed-resume',source:'resume',raw_text:resumeText}];
    return analyze({requirements, targetRequirementId, historyContext,
      evidenceSources:sourcesWithAnswers([...material,
        ...sources.map(s=>({...s,source:'user_provided'}))],userEvidence)
    });
  };
}

/** @param {JobProfile} profile @param {string} jdText @param {{analyzeJD?:ReturnType<typeof createStageAAnalyzer>,analyzeCandidate?:ArchiveAnalyzer,previous?:AnalysisSession|null,jobTitle?:string}} [options] */
export async function analyzeProfileJob(profile, jdText, {
  analyzeJD = createStageAAnalyzer(), analyzeCandidate = createStageBV2Analyzer(),
  previous = null, jobTitle,
} = {}) {
  if (typeof jdText !== "string" || !jdText.trim()) throw new Error("jd_required");
  if (!activeEvidenceSources(profile).length) throw new Error("profile_has_no_active_evidence");
  const context={jobTitle};
  const cached=previous?.committedAnalysis?.jdText===jdText
    ?distinctJobRequirements(previous.committedAnalysis.requirements,jdText,context):[];
  const stageA=cached.length?{ok:/** @type {const} */(true),value:{requirements:cached}}:await analyzeJD(jdText,context);
  if(!stageA.ok)return {ok:false,failedStage:"A",error:stageA.error};
  const requirements=distinctJobRequirements(stageA.value.requirements,jdText,context);
  if(!requirements.length)return {ok:false,failedStage:"A",error:"invalid_structure"};
  const sources = relevantJobFacts(profile, requirements);
  const stageB = await analyzeCandidate({ requirements, evidenceSources: sources, allowNoMatches: !sources.length });
  if (!stageB.ok) return { ok: false, failedStage: "B", error: stageB.error };
  const corrections=inspectFactCorrections(profile);
  const retired=(stageB.value.assessments??[]).some(row=>{
    const refs=new Set(row.candidate_evidence.map(e=>e.source_id));
    const trusted=sources.filter(f=>refs.has(f.id));
    const explanations=(stageB.value.explanation_candidates??[]).filter(e=>e.requirement_id===row.requirement_id).map(e=>e.text);
    return [row.reason,...explanations].some(text=>retiredFactReferences(corrections,trusted,text).length);
  });
  if(retired)return {ok:false,failedStage:"B",error:"invalid_structure"};
  const decision = aggregateDecision(requirements, stageB.value.assessments, {});
  const systemFollowUps = selectSystemFollowUps(requirements, stageB.value.assessments, decision,
    stageB.value.follow_up_candidates);
  /** @type {ManagedSession} */
  const session = { ...emptySession(), jdText, phase: "analyzed", committedAnalysis: {
    analysisId: randomUUID(), archiveFacts: factReferences(profile,sources,{managed:true}), jdText, requirements, candidateAnalysis: stageB.value, decision,
    durationChoices: {}, systemFollowUps, answeredFollowUpIds: [],
    stageBContractVersion: "v2", evidenceSnapshotId: evidenceSnapshotId(profile), stale: false,
  } };
  return { ok: true, session, sources };
}

/** @param {ManagedSession} session @param {JobProfile} profile @param {{analyzeCandidate?:ArchiveAnalyzer,originalSources?:ActiveSource[]}} [options] */
export async function applyProfilePendingEvidence(session, profile, {
  analyzeCandidate = createStageBV2Analyzer(), originalSources,
} = {}) {
  const pending = session.pendingEvidence[0], committed = session.committedAnalysis;
  if (!pending || committed?.stageBContractVersion !== "v2" || committed.stale ||
      (!originalSources && committed.evidenceSnapshotId !== evidenceSnapshotId(profile))) throw new Error("stale_profile_analysis");
  /** @param {string} error */
  const failed = (error) => ({ ok: false, error, session: failEvidenceUpdate(session, pending.id) });
  const durationChoices = { ...committed.durationChoices };
  let candidateAnalysis = committed.candidateAnalysis;
  if (pending.duration_choice) {
    durationChoices[pending.related_requirement_ids[0]] = pending.duration_choice;
  } else {
    const userEvidence = session.userEvidence.filter((item) => item.id !== pending.replaces_id)
      .concat(pending.answer_choice === "unknown" ? [] : [pending]);
    // Older managed reports may have stored every active fact. Keep their actual citations,
    // plus original facts applicable to these requirements, when continuing the saved report.
    const cited = new Set(committed.candidateAnalysis.assessments.flatMap(r=>r.candidate_evidence.map(e=>e.source_id)));
    const relevant = originalSources ? new Set(selectFacts(originalSources,committed.requirements).map(s=>s.id)) : null;
    const facts = originalSources ? originalSources.filter(s=>cited.has(s.id)||/** @type {Set<string>} */(relevant).has(s.id)) : relevantJobFacts(profile,committed.requirements);
    const sources = sourcesWithAnswers(facts,userEvidence);
    if (!sources.length) return failed("no_active_evidence");
    const outputs = [];
    for (const targetRequirementId of pending.related_requirement_ids) {
      const result = await analyzeCandidate({ requirements: committed.requirements,
        evidenceSources: sources, targetRequirementId });
      if (!result.ok) return failed(result.error);
      if (result.value.assessments.length !== 1 ||
          result.value.assessments[0].requirement_id !== targetRequirementId) return failed("invalid_structure");
      outputs.push(result.value);
    }
    candidateAnalysis = mergeLocalizedAnalysis(committed.candidateAnalysis, outputs, pending.related_requirement_ids);
  }
  const decision = aggregateDecision(committed.requirements, candidateAnalysis.assessments, durationChoices);
  return { ok: true, session: commitEvidenceUpdate(session, pending.id, candidateAnalysis, decision, durationChoices) };
}

/** @param {ManagedSession} session @param {JobProfile} profile @param {{analyzeCandidate?:ArchiveAnalyzer}} [options] */
export async function applyProfileProactiveEvidence(session, profile, {
  analyzeCandidate = createStageBV2Analyzer(),
} = {}) {
  const pending = session.pendingEvidence[0], committed = session.committedAnalysis;
  if (!pending || pending.follow_up_id || pending.duration_choice ||
      committed?.stageBContractVersion !== "v2" || committed.stale ||
      committed.evidenceSnapshotId !== evidenceSnapshotId(profile)) throw new Error("stale_profile_analysis");
  const sources = sourcesWithAnswers(relevantJobFacts(profile,committed.requirements), session.userEvidence.filter((item) => item.id !== pending.replaces_id)
    .concat(pending));
  const result = await analyzeCandidate({ requirements: committed.requirements, evidenceSources: sources });
  if (!result.ok) return { ok: false, error: result.error,
    session: failEvidenceUpdate(session, pending.id) };
  const decision = aggregateDecision(committed.requirements, result.value.assessments,
    committed.durationChoices);
  return { ok: true, session: commitEvidenceUpdate(session, pending.id, result.value, decision,
    committed.durationChoices) };
}

/** @param {ManagedSession} session @param {ActiveSource[]} previousSources @param {JobProfile} profile @param {{analyzeCandidate?:ArchiveAnalyzer}} [options] */
export async function refreshProfileJob(session, previousSources, profile, {
  analyzeCandidate = createStageBV2Analyzer(),
} = {}) {
  const committed = session?.committedAnalysis;
  if (committed?.stageBContractVersion !== "v2") throw new Error("v2_analysis_required");
  const currentSources = sourcesWithAnswers(relevantJobFacts(profile,committed.requirements),session.userEvidence);
  const old = new Map(previousSources.map((item) => [item.id, item.raw_text]));
  const next = new Map(currentSources.map((item) => [item.id, item.raw_text]));
  const changed = new Set([...old.keys(), ...next.keys()].filter((id) => old.get(id) !== next.get(id)));
  const addedSource = [...next].some(([id, text]) => old.get(id) !== text);
  const targets = committed.candidateAnalysis.assessments.filter((item) =>
    item.candidate_evidence.some((link) => changed.has(link.source_id))).map((item) => item.requirement_id);
  if (!currentSources.length && !activeEvidenceSources(profile).length) return { ok: false, error: "no_active_evidence", session };
  if (!currentSources.length || addedSource || !targets.length && changed.size) {
    const result = await analyzeCandidate({ requirements: committed.requirements,
      evidenceSources: currentSources, allowNoMatches: !currentSources.length });
    if (!result.ok) return { ok: false, error: result.error, session };
    return commitRefreshedJob(session, profile, result.value, currentSources);
  }
  const outputs = [];
  for (const targetRequirementId of targets) {
    const result = await analyzeCandidate({ requirements: committed.requirements,
      evidenceSources: currentSources, targetRequirementId });
    if (!result.ok || result.value.assessments.length !== 1 ||
        result.value.assessments[0].requirement_id !== targetRequirementId) {
      return { ok: false, error: result.error ?? "invalid_structure", session };
    }
    outputs.push(result.value);
  }
  const candidateAnalysis = mergeLocalizedAnalysis(committed.candidateAnalysis, outputs, targets);
  return commitRefreshedJob(session, profile, candidateAnalysis, currentSources);
}

/** @param {ManagedSession} session @param {JobProfile} profile @param {CandidateAnalysis} candidateAnalysis @param {ActiveSource[]} currentSources */
function commitRefreshedJob(session, profile, candidateAnalysis, currentSources) {
  const committed = session.committedAnalysis;
  const decision = aggregateDecision(committed.requirements, candidateAnalysis.assessments,
    committed.durationChoices);
  const handled = committed.systemFollowUps.filter((item) =>
    committed.answeredFollowUpIds.includes(item.id));
  const handledTargets = new Set(handled.flatMap((item) => item.requirement_ids));
  const fresh = selectSystemFollowUps(committed.requirements, candidateAnalysis.assessments, decision,
    candidateAnalysis.follow_up_candidates).filter((item) =>
    !item.requirement_ids.some((id) => handledTargets.has(id)))
    .slice(0, session.historicalContinuation?Math.max(0,5-handled.length):undefined);
  return { ok: true, session: { ...session, committedAnalysis: { ...committed, candidateAnalysis, decision,
    systemFollowUps: [...handled, ...fresh], archiveFacts:factReferences(profile,currentSources.filter(s=>!session.userEvidence.some(e=>e.id===s.id)),{managed:true}), evidenceSnapshotId: evidenceSnapshotId(profile), stale: false },
  error: null }, sources: currentSources };
}

/** @template {{committedAnalysis:object|null}} S @param {S} session */
export function markProfileJobStale(session) {
  if (!session?.committedAnalysis) return session;
  return { ...session, committedAnalysis: { ...session.committedAnalysis, stale: true } };
}
