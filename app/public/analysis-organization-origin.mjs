// @ts-check
/** @import {Answer,Job,AnswerSource,ArchivedSource,StoredReports} from '../analysis-feedback-contract' */
/** @import {EducationProfile} from './profile-fields.mjs' */
// Shared eligibility, not a keyword classifier. The applied-answer state and
// explicit confirmation subtype define which records may enter organization.
// A choice repeated verbatim in the free-text box is not a standalone fact.
const choiceOnly=/^(?:我)?(?:是|否|有|无|没有|暂无|不清楚|不知道|[暂尚]?不确定|(?:有|没有|暂无|无)相关经历|(?:暂时)?没有更多信息|暂无补充)[。！？.!?\s]*$/u;
/** @param {Answer} answer @param {EducationProfile} [profile] */
export function isReusableAnalysisAnswer(answer,profile){
 const raw=answer?.raw_text??answer?.rawText,purpose=answer?.evidence_purpose??answer?.evidencePurpose,choice=answer?.answer_choice??answer?.answerChoice;
 return typeof raw==='string'&&!!raw.trim()&&!choiceOnly.test(raw.trim())&&purpose==='factual'&&
  (!answer.state||answer.state==='applied')&&!answer.duration_choice&&!answer.durationChoice&&!/** @type {(string|undefined)[]} */ (['none','unknown']).includes(choice)&&raw!=='我明确完全没有相关经历'&&!(raw.startsWith('对于补充问题「')&&raw.endsWith('」，我明确没有相关经历。'))&&
  !profile?.evidence?.some(f=>f.state==='active'&&f.educationStudyMode&&f.text===raw&&profile.experiences.some(e=>e.id===f.experienceId&&e.kind==='education'));
}

// A v1 report stored ordinary free-text answers as "legacy"; the other controls
// stored separate choices or an explicit negative sentence.
/** @param {Answer} answer */
export function isReusableDirectAnswer(answer){
 if(answer?.source!=='user_provided'||answer.state!=='applied'||!answer.related_requirement_ids?.length)return false;
 return isReusableAnalysisAnswer({...answer,evidence_purpose:!answer.evidence_purpose||answer.evidence_purpose==='legacy'?'factual':answer.evidence_purpose});
}

/** @param {{status:string,analysisOrigin?:AnswerSource}[]|undefined} proposals @param {AnswerSource} origin */
export function alreadyArchivedAnswer(proposals,origin){
 return proposals?.some(p=>p.status==='applied'&&p.analysisOrigin?.evidenceId===origin.evidenceId&&
   p.analysisOrigin.workspaceId===origin.workspaceId&&p.analysisOrigin.historyScope===origin.historyScope);
}

/** @param {EducationProfile} profile @param {Job|null|undefined} job @param {string|null} workspaceId @param {string} evidenceId @param {string} sourceText @param {string} [historyId] */
export function resolveAnalysisOrganizationOrigin(profile,job,workspaceId,evidenceId,sourceText,historyId){
 if(workspaceId!==null&&(typeof workspaceId!=='string'||!workspaceId||workspaceId.length>100)||typeof evidenceId!=='string'||!evidenceId||evidenceId.length>100)throw Error('organization_origin_invalid');
 const session=job?.session,answer=/** @type {import('../analysis-contract').UserEvidence} */ (session?.userEvidence?.find(a=>a.id===evidenceId));
 if(!session?.committedAnalysis?.analysisId||!isReusableAnalysisAnswer(answer,profile))throw Error('organization_origin_changed');
 if(typeof sourceText!=='string'||!sourceText.includes(answer.raw_text))throw Error('organization_origin_invalid');
 return {kind:'job-analysis',workspaceId,evidenceId,...(historyId?{historyId}:{}),analysisId:session.committedAnalysis.analysisId,requirementIds:[...answer.related_requirement_ids],originalAnswer:answer.raw_text};
}

/** @param {StoredReports} state @param {ArchivedSource} origin @param {string} sourceText @param {Job} [historicalJob] */
export function currentAnalysisOrganizationOrigin(state,origin,sourceText,historicalJob){
 if(origin.historyScope){
  if(!historicalJob?.fingerprint||historicalJob.fingerprint!==origin.historyFingerprint||!sourceText.includes(origin.originalAnswer))throw Error('organization_origin_changed');
  return origin;
 }
 const job=origin.historyId?historicalJob:origin.workspaceId?state.workspaces?.find(w=>w.id===origin.workspaceId)?.job:state.job;
 const current=resolveAnalysisOrganizationOrigin(state.profile,job,origin.workspaceId,origin.evidenceId,sourceText,origin.historyId);
 if(JSON.stringify(current)!==JSON.stringify(origin))throw Error('organization_origin_changed');
 return current;
}
