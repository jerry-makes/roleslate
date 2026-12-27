// @ts-check
/**
 * @typedef {import('./analysis-history-contract').Session} Session
 * @typedef {import('./analysis-history-contract').Reference} Reference
 * @typedef {import('./analysis-history-contract').Origin} Origin
 * @typedef {import('./analysis-history-contract').Continued} Continued
 * @typedef {import('./analysis-history-contract').Checkpoint} Checkpoint
 * @typedef {import('./analysis-history-contract').Sources} Sources
 * @typedef {import('./analysis-history-contract').Job} Job
 * @typedef {import('./analysis-history-contract').Pending} Pending
 * @typedef {import('./analysis-history-contract').HistoryContext} HistoryContext
 * @typedef {import('./analysis-history-contract').Model} Model
 * @typedef {import('./analysis-history-contract').Result} Result
 * @typedef {import('./analysis-history-contract').Kind} Kind
 * @typedef {import('./analysis-history-contract').Workspace} Workspace
 * @typedef {import('./analysis-history-contract').HistoryRow} HistoryRow
 * @typedef {import('./analysis-history-contract').Archive} Archive
 * @typedef {import('./analysis-history-contract').Round} Round
 * @typedef {import('./analysis-history-contract').Evidence} Evidence
 */
import {createHash} from 'node:crypto';
import {buildWorkspaceModel} from './workspace.mjs';
import {emptySession} from './session.mjs';

/** @param {unknown} value */
const text=value=>typeof value==='string';
/** @param {unknown} value */
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

// Keep resume material in its original store. Quotes in the analysis point into
// the exact original text and can only be expanded with a matching fingerprint.
/** @param {Session} session @param {Reference|null} [reference] @returns {Continued|undefined} */
export function continuationSnapshot(session, reference) {
  const a=session.committedAnalysis, resume=a.resumeText;
  if (a.stageBContractVersion!=='v1' || typeof resume!=='string' || (!resume.trim() && !a.archiveFacts?.length)) return undefined;
  /** @param {unknown} value */
  const pack=value=>{
    if (resume && typeof value==='string' && value) {
      const index=resume.indexOf(value);
      if(index>=0 && (value.length>=6 || value===resume)) return {$quote:[index,value.length]};
      if(value.includes(resume))return {$parts:value.split(resume)};
    }
    return value;
  };
  /** @type {Record<string,unknown>} */
  const analysis={};
  for (const k of ['requirements','candidateAnalysis','decision','durationChoices','systemFollowUps','answeredFollowUpIds','stageBContractVersion','archiveFacts','materialKind']) analysis[k]=a[/** @type {keyof typeof a} */(k)];
  const fields=['id','source','raw_text','evidence_purpose','related_requirement_ids','state','replaces_id','follow_up_id','duration_choice','answer_choice'];
  const userEvidence=(session.userEvidence??[]).filter(e=>e.source==='user_provided'&&e.state==='applied')
    .map(e=>Object.fromEntries(fields.filter(k=>k in e).map(k=>[k,e[/** @type {keyof Evidence} */(k)]])));
  const payload=JSON.parse(JSON.stringify({analysis,userEvidence},(_,v)=>pack(v)));
  const ref=reference&&typeof reference.id==='string'&&reference.id.length<=120&&Number.isSafeInteger(reference.revision)
    ?{id:reference.id,revision:reference.revision}:null;
  return {version:1,fingerprint:digest(resume),reference:ref,payload};
}
/** @param {HistoryRow} row @param {unknown} resume */
export function resumeHistory(row, resume) {
  const checkpoint=row.continuation;
  if(checkpoint?.version!==1 || typeof resume!=='string' || digest(resume)!==checkpoint.fingerprint)return null;
  const payload=JSON.parse(JSON.stringify(checkpoint.payload),(_,v)=>{
    if(v && Array.isArray(v.$quote))return resume.slice(v.$quote[0],v.$quote[0]+v.$quote[1]);
    if(v && Array.isArray(v.$parts))return v.$parts.join(resume);
    return v;
  });
  return {...emptySession(),historicalContinuation:true,phase:'analyzed',resumeText:resume,jdText:row.jdText,userEvidence:payload.userEvidence,
    committedAnalysis:{...payload.analysis,resumeText:resume,jdText:row.jdText}};
}

// A continued profile round refers back to the original workspace's sources.
// Store quote offsets for those sources, never another copy of the source documents.
/** @param {Session} session @param {Origin} origin @returns {Checkpoint} */
export function profileRoundCheckpoint(session,origin){
  const a=session.committedAnalysis;
  const state={userEvidence:session.userEvidence,candidateAnalysis:a.candidateAnalysis,decision:a.decision,
    durationChoices:a.durationChoices,answeredFollowUpIds:a.answeredFollowUpIds};
  const payload=JSON.parse(JSON.stringify(state,(_key,v)=>{
    if(typeof v!=='string'||v.length<4)return v;
    for(const [index,s] of origin.sources.entries()){
      const offset=s.raw_text.indexOf(v);
      if(offset>=0)return {$source:[index,offset,v.length]};
      if(s.raw_text.length>=6&&v.includes(s.raw_text))return {$parts:v.split(s.raw_text),sourceIndex:index};
    }
    return v;
  }));
  return {version:2,anchorId:origin.anchorId,workspaceId:origin.workspaceId,sourceFingerprint:digest(origin.sources),payload};
}
/** @param {Job} job @param {Checkpoint|null} checkpoint @param {Sources} sources */
export function historicalProfileSession(job,checkpoint,sources){
  const session=structuredClone(job.session),a=session.committedAnalysis;
  if(checkpoint){
    if(checkpoint.sourceFingerprint!==digest(sources))return null;
    /** @type {Round} */
    const state=JSON.parse(JSON.stringify(checkpoint.payload),(_key,v)=>{
      if(Array.isArray(v?.$parts))return v.$parts.join(sources[v.sourceIndex].raw_text);
      if(!Array.isArray(v?.$source))return v;
      const [index,start,length]=v.$source,source=sources[index];
      if(!source||start<0||start+length>source.raw_text.length)throw Error('historical_source_unavailable');
      return source.raw_text.slice(start,start+length);
    });
    const {userEvidence,...fields}=state;
    // Older continued rounds did not store the factual subtype. Recover only a new
    // user answer that this saved assessment actually cites as supporting evidence.
    const anchored=new Set(session.userEvidence.map(e=>e.id));
    for(const e of userEvidence){
      if(e.evidence_purpose!=='legacy'||anchored.has(e.id)||e.source!=='user_provided'||e.state!=='applied'||
        !e.raw_text?.trim()||e.duration_choice||e.answer_choice||!e.related_requirement_ids?.length)continue;
      const supported=fields.candidateAnalysis?.assessments?.some(r=>e.related_requirement_ids.includes(r.requirement_id)&&
        r.candidate_evidence?.some(c=>c.source==='user_provided'&&c.source_id===e.id&&c.relation_to_requirement==='supports'&&
          c.source_quote?.trim()&&e.raw_text.includes(c.source_quote)));
      if(supported)e.evidence_purpose='factual';
    }
    session.userEvidence=userEvidence;Object.assign(a,fields);
  }
  a.stale=false;session.historicalContinuation=true;session.pendingEvidence=[];session.error=null;
  return session;
}

// Reconstruct just the prior decision and its evidence for a user-submitted update.
/**
 * @template {object} O @template T
 * @param {(input:O & {historyContext:HistoryContext})=>T} analyze
 * @param {Session} session
 * @param {Pending|null} [pending]
 * @returns {(options:O)=>T}
 */
export function continuedCandidate(analyze,session,pending){
  const a=session.committedAnalysis;
  /** @type {HistoryContext} */
  const historyContext={
    jd_text:a.jdText,previous_decision:a.decision,prior_assessments:a.candidateAnalysis.assessments,
    requirements:a.requirements.map(({requirement_id,requirement,jd_source_quote})=>({requirement_id,requirement,jd_source_quote})),
    follow_ups:(a.systemFollowUps??[]).map(q=>({id:q.id,question:q.question,requirement_ids:q.requirement_ids,
      answered:(a.answeredFollowUpIds??[]).includes(q.id)})),
    duration_choices:a.durationChoices??{},
    submitted_answers:(session.userEvidence??[]).map(e=>({id:e.id,follow_up_id:e.follow_up_id,
      requirement_ids:e.related_requirement_ids,raw_text:e.raw_text,choice:e.duration_choice??e.answer_choice}))
  };
  if(pending?.replaces_id){
    historyContext.replacing_answer_id=pending.replaces_id;
    if(pending.answer_choice==='unknown'){
      historyContext.withdrawn_answer_id=pending.replaces_id;
      historyContext.submitted_answers=historyContext.submitted_answers.filter(e=>e.id!==pending.replaces_id);
      historyContext.prior_assessments=historyContext.prior_assessments.map(a=>({...a,
        candidate_evidence:a.candidate_evidence.filter(link=>link.source_id!==pending.replaces_id)}));
    }
  }
  return options=>analyze({...options,historyContext});
}
/** @param {Model} model @returns {Result} */
export function historyResult(model) {
  return {
    heading:model.presentationHeader, eligibility:model.eligibilityText, fit:model.coreFitText,
    status:model.presentationStatus, next:model.actions.map(action=>action.text),
    details:model.details.map(item=>({title:item.title,status:item.statusText,reason:item.reason||item.presentationExplanation,...(item.explanation?{explanation:item.explanation}:{})})),
    questions:[...model.followUps,...model.handledFollowUps].map(item=>item.question),
    suggestions:model.suggestions.map(item=>item.suggestion)
  };
}
/** @param {unknown} rows */
export function validHistory(rows){
  const ids=new Set();
  if(!Array.isArray(rows)||!rows.every(row=>{
    if(!row||!text(row.id)||ids.has(row.id)||!text(row.scope)||!text(row.title)||!text(row.company)||!text(row.jdText)||
       !(row.at===null||Number.isFinite(Date.parse(row.at)))||!['existing','analysis','update'].includes(row.kind))return false;
    if (row.alternateWorkspaceReportId !== undefined &&
        (!/^[ow]:/.test(row.scope) || ![row.id,row.alternateWorkspaceReportId].every(id=>typeof id==='string' && /^[a-f0-9]{64}$/.test(id)))) return false;
    ids.add(row.id);
    const r=row.result;
    return r&&[r.heading,r.eligibility,r.fit,r.status].every(text)&&[r.next,r.questions,r.suggestions].every(a=>Array.isArray(a)&&a.every(text))&&Array.isArray(r.details)&&r.details.every(/** @param {{title?:unknown;status?:unknown;reason?:unknown}} i */ i=>i&&[i.title,i.status,i.reason].every(text));
  }))throw Error('invalid_analysis_history');
}
/** @param {string} scope @param {Session} session */
export function workspaceResultId(scope,session){
  const a=session.committedAnalysis;
  return digest([scope,a.analysisId,a.jdText,a.candidateAnalysis,a.durationChoices,session.userEvidence?.map(item=>item.id)]);
}
/** @param {Workspace} workspace @param {Job|null|undefined} job @param {Kind} [kind] @returns {HistoryRow|null} */
export function workspaceHistory(workspace,job,kind='existing'){
  const session=job?.session,analysis=session?.committedAnalysis;
  if(!analysis?.decision||!analysis.candidateAnalysis)return null;
  const scope=workspace.origin_opportunity_id?'o:'+workspace.origin_opportunity_id:'w:'+workspace.id;
  const result=historyResult(buildWorkspaceModel(/** @type {Job['session']} */ (session)));
  // Skipping a question changes navigation, not the analysis round.
  const id=workspaceResultId(scope,/** @type {Session} */(session));
  const risk=analysis.aiRiskReview;
  if(risk?.status==='suspected')result.risk={summary:risk.summary,findings:(risk.findings??[]).map(f=>f.reason)};
  const task=workspace.task;
  const finished=analysis.analysisId && task?.status==='completed' && task.result?.analysisId===analysis.analysisId ? task.finished_at : null;
  const alternateWorkspaceReportId = workspace.origin_opportunity_id && analysis.analysisId
    ? workspaceResultId('w:'+workspace.id,/** @type {Session} */(session)) : null;
  return {id,scope,...(alternateWorkspaceReportId ? {alternateWorkspaceReportId} : {}),title:workspace.title||'岗位分析',company:workspace.company||'',jdText:analysis.jdText,at:kind==='existing'?finished??null:new Date().toISOString(),kind,result};
}
/** @param {Pick<Archive,'analysisHistory'>} state @param {HistoryRow|null} row */
export function appendHistory(state,row){
  if(!row)return;
  state.analysisHistory??=[];
  const prior=state.analysisHistory.find(item=>item.id===row.id || item.id===row.alternateWorkspaceReportId || item.alternateWorkspaceReportId===row.id);
  if(!prior){state.analysisHistory.push(row);return;}
  // Remember the old export's second identity before the workspace moves on to another judgment.
  if(row.alternateWorkspaceReportId && !prior.alternateWorkspaceReportId){
    prior.alternateWorkspaceReportId=prior.id===row.id ? row.alternateWorkspaceReportId : row.id;
  }
}
/** @param {string} scope */
const standaloneScope = scope => /^s:[\w-]{1,120}$/.test(scope);
/** @param {string} scope */
const jobScope = scope => /^[ow]:[\w-]{1,120}$/.test(scope);
/** @param {string} scope */
export const validHistoryScope = scope => scope === 'tool' || scope === 'standalone' || jobScope(scope);

/**
 * @param {Archive} state
 * @param {string} scope
 * @param {{workspaceId?:string|null;id:string}[]} [converted]
 * @returns {HistoryRow[]}
 */
export function historyRows(state, scope, converted = []) {
  if (!validHistoryScope(scope)) return [];
  const archive = state.analysisHistory ?? [];
  /** @type {Map<string,string|null>} */
  const owners = new Map();
  /** @param {string|null|undefined} workspace @param {string|null|undefined} opportunity */
  function link(workspace, opportunity) {
    if (!workspace || !opportunity) return;
    const key = 'w:' + workspace, owner = 'o:' + opportunity;
    if (!owners.has(key)) owners.set(key, owner);
    else if (owners.get(key) !== owner) owners.set(key, null);
  }
  for (const w of state.workspaces) link(w.id, w.origin_opportunity_id);
  for (const item of converted) link(item.workspaceId, item.id);
  for (const item of [...(state.discovery?.saved ?? []), ...(state.discovery?.latest?.results ?? [])]) {
    link(item.converted_workspace_id, item.id);
  }
  /** @param {string} key */
  const owner = key => owners.get(key) ?? key;
  const requested = owner(scope);
  /** @param {string} key */
  const includes = key => standaloneScope(key) ? scope === 'tool' || scope === 'standalone'
    : jobScope(key) && (scope === 'tool' || owner(key) === requested);
  const scoped = archive.filter(row => includes(row.scope));
  // Hidden rows still identify a workspace's current judgment, which otherwise reappears as a legacy report.
  const archived = new Map(scoped.map(row => [row.id,row]));
  /** @type {Map<string,string>} */
  const alternateIds = new Map();
  /** @param {string} left @param {string} right */
  function pair(left,right) {
    alternateIds.set(left,right); alternateIds.set(right,left);
  }
  for (const row of scoped) {
    const alternate = row.alternateWorkspaceReportId;
    if (alternate && jobScope(row.scope) && (!archived.has(alternate) || owner(/** @type {HistoryRow} */(archived.get(alternate)).scope)===owner(row.scope))) pair(row.id,alternate);
  }
  /** @type {HistoryRow[]} */
  const legacy = [];
  const workspaces = [...state.workspaces];
  if (state.job && !workspaces.some(w => w.id === 'legacy')) {
    workspaces.push({id:'legacy', title:'迁移的岗位', job:state.job});
  }
  for (const w of workspaces) {
    const key = 'w:' + w.id, group = owner(key), session = w.job?.session;
    if (!includes(key) || !session?.committedAnalysis?.decision || !session.committedAnalysis.candidateAnalysis) continue;
    const workspaceId = workspaceResultId(key,session);
    const poolId = key===group ? workspaceId : workspaceResultId(group,session);
    // An older archive can predate the pool link. Only the exact saved analysis and evidence establish identity.
    if (key!==group && session.committedAnalysis.analysisId) pair(workspaceId,poolId);
    if (archived.has(workspaceId) || archived.has(poolId)) continue;
    // Keep the legacy record ID when only the pool knows the conversion link.
    const identity = w.origin_opportunity_id && group !== 'o:' + w.origin_opportunity_id
      ? {...w, origin_opportunity_id:null} : w;
    const row = workspaceHistory(identity, w.job);
    if (row) legacy.push(row);
  }
  /** @type {Set<string>} */
  const hiddenIds = new Set();
  for (const row of scoped) {
    if (!row.removedFromHistory) continue;
    hiddenIds.add(row.id);
    if (alternateIds.has(row.id)) hiddenIds.add(/** @type {string} */(alternateIds.get(row.id)));
  }
  const rows = scoped.filter(row => !hiddenIds.has(row.id));
  // A legacy record without a completion date cannot displace a dated success.
  // Equal timestamps use archive insertion order, including a direct / tracked tie.
  const ordered = [...legacy,...rows].reverse().sort((a,b) => {
    const left = a.at ? Date.parse(a.at) : -Infinity, right = b.at ? Date.parse(b.at) : -Infinity;
    return left === right ? 0 : left > right ? -1 : 1;
  });
  const seen = new Set();
  return ordered.filter(row => {
    if (standaloneScope(row.scope)) return true;
    const key = owner(row.scope);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).map(row => alternateIds.has(row.id) && !row.alternateWorkspaceReportId
    ? {...row,alternateWorkspaceReportId:alternateIds.get(row.id)} : row);
}
