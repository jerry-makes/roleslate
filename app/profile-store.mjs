import {discoverySourceFailed} from './pool-progress.mjs';
import {validSearchFilters} from './verified-search-filters.mjs';
import {notificationKinds,calendarNotifications,poolNotification,poolOutcome} from './notification-events.mjs';
import {poolSelection,poolMatchSettings,poolAssessment,scopeSummary} from './pool-match-results.mjs';
import {resolveJobFacts} from './profile-analysis.mjs';
import {currentAnalysisOrganizationOrigin,isReusableDirectAnswer,alreadyArchivedAnswer} from './public/analysis-organization-origin.mjs';
import {mutationReceipt,rememberMutation} from './client-mutation.mjs';
import {validateOrganization,organizationProposal,organizationView,applyOrganization,attachOrganizationDraft,importCheckpointAction} from './profile-organization.mjs';
import { createHash, randomUUID } from "node:crypto";
import {setTimeout as delay} from 'node:timers/promises';
import { mkdir, rename, rm, open, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { emptyProfile, validateProfile,applyProfileEdit,evidenceSnapshotId,activeEvidenceSources } from "./profile.mjs";
import {editorVariant,sharedResumeBasics,validateEditorDocument,copyHistoricalResume} from './resume-editor.mjs';
import { reconcileWorkspaceFacts } from "./profile-impact.mjs";
import { editRoleState, explorationSnapshot, reconcileRoleDirections, validateRoleState } from "./role-exploration.mjs";
import { emptyDiscovery, validateDiscovery } from "./job-discovery.mjs";
import { validateApplications, startApplication, editApplication, applicationURL, poolApplicationState, editPoolApplication } from './applications.mjs';
import { DATA_SCHEMA_VERSION, migrateData } from './data-migrations.mjs';
import { JOB_LOCATION_LIMIT,validateJobOpportunities, transitionJobOpportunity,opportunityView } from './job-opportunities.mjs';
import { jobUserState,validateJobContexts,compareJobOpportunities,editJobContext } from './job-context.mjs';
import { validateJobActionPlans } from './job-action-plan.mjs';
import { createHybridJobStorage } from './hybrid-job-storage.mjs';
import { validateDiscoverySources } from './discovery-source.mjs';
import { emptyDiscoveryPreferences, validateDiscoveryPreferences } from './discovery-preferences.mjs';
import {validatePoolUpdateHistory,appendPoolUpdateSnapshot,poolSnapshotObserved} from './pool-update-statistics.mjs';
import {officialArticleUrl} from './public-notice.mjs';
import {poolAnnouncements,preserveLegacyAnnouncementSources} from './pool-announcements.mjs';
import {JOB_RISK_VERSION} from './job-risk-policy.mjs';
import {queryCompanyPool,jobPoolSignals} from './job-pool.mjs';
import {companyApplyLinks,companyNotices} from './job-company-view.mjs';
import {validateCareer,emptyCareer,editCareerItem,careerJob,managedJobs,archiveResume,factualDraft,digest,calendarEntries,editCalendarEntry,careerResources} from './career-management.mjs';
import {emptyAgent,validateAgent} from './agent-state.mjs';
import {emptyAssistantData,validateAssistantData,applyWorkAction,prepareWorkAction} from './assistant-data.mjs';
import {saveStageTimes} from './stage-times.mjs';
import {availableResumeFacts} from './resume-variant.mjs';
import {sidebarSummary} from './sidebar-summary.mjs';
import {validateResumeLibrary,editIndependentResume,jobsWithResumeStatus,resumeJobOptions,readResumeJobEntry} from './independent-resumes.mjs';
import {optimizationContext,jobMaterialsContext} from './resume-optimization.mjs';
import {emptyAI,validateAI,validateLedger} from './ai-models.mjs';
import {catalogFingerprint,validateCatalogCache} from './ai-model-directory.mjs';
import {matchLimit} from './bounded-matching.mjs';
import {validateGlobalMatches} from './global-matching.mjs';
import {workspaceHistory,workspaceResultId,appendHistory,historyRows,validHistory,resumeHistory,historicalProfileSession} from './analysis-history.mjs';
import {validateStoredAIRisk,jdHash} from './job-ai-risk.mjs';
import {currentMailText} from './mail-events.mjs';
import {mailJobEvidence} from './mail-job-matching.mjs';
import {isRecruitmentMail} from './mail-relevance.mjs';

import {validateOtherTasks,selectTask,replaceTask} from './profile-task-scope.mjs';

const defaultDir = fileURLToPath(new URL("../.local/phase-2a/", import.meta.url));
const keyPattern = /^[A-Za-z0-9_-]{43}$/;
function workspaceRecord({ jdText, title = "", company = "", location = "", source_url = null, roleDirectionContext = null, origin = {} }) {
  if (typeof jdText !== "string" || !jdText.trim() || jdText.length > 100000 || typeof title !== "string" ||
      typeof company !== "string" || title.length > 200 || company.length > 200 || typeof location !== "string" || location.length > JOB_LOCATION_LIMIT) throw new Error("invalid_job_workspace");
  const stamp = new Date().toISOString();
  return { id: randomUUID(), jdText, confirmed_job_text: jdText, title: title.trim() || "未命名岗位", company: company.trim(), location, source_url,
    job: null, variant: null, task: null, ...(roleDirectionContext ? { roleDirectionContext } : {}),
    ...origin, created_at: stamp, updated_at: stamp };
}

export function validateStoredData(input) {
      const stored = structuredClone(input);
      if (stored.data_schema_version != null && stored.data_schema_version !== DATA_SCHEMA_VERSION) throw new Error('upgrade_required');
      const profile = validateProfile(stored.profile ?? stored);
      const variant = stored.profile ? stored.variant ?? null : null;
      const job = stored.profile ? stored.job ?? null : null;
      if (variant && (variant.schemaVersion !== 1 || !Number.isSafeInteger(variant.revision) || variant.revision < 1 || !Array.isArray(variant.experiences))) throw new Error('invalid_variant');
      const checkJob = value => { if (value && (value.session?.committedAnalysis?.stageBContractVersion !== 'v2' || typeof value.session.committedAnalysis.jdText !== 'string' || !Array.isArray(value.sources))) throw new Error('invalid_job'); };
      checkJob(job);
      const checkTask = value => { if (value && (typeof value.task_id !== 'string' || typeof value.task_type !== 'string' || !['pending','running','completed','failed','interrupted'].includes(value.status) || !value.input || typeof value.input !== 'object' || Array.isArray(value.input))) throw new Error('invalid_task'); };
      const task = stored.profile ? stored.task ?? null : null; checkTask(task);
      validateOtherTasks(stored,checkTask);
      const workspaces = stored.workspaces ?? [];
      if (!Array.isArray(workspaces) || new Set(workspaces.map(item => item.id)).size !== workspaces.length) throw new Error('invalid_workspaces');
      for (const item of workspaces) {
        if (typeof item.id !== 'string' || !/^[A-Za-z0-9_-]+$/.test(item.id) || typeof item.jdText !== 'string') throw new Error('invalid_workspace');
        item.confirmed_job_text ??= item.jdText;
        if (typeof item.confirmed_job_text !== 'string' || item.confirmed_job_text.length > 100000) throw new Error('invalid_workspace');
        item.jdText = item.confirmed_job_text;
        checkJob(item.job); checkTask(item.task);
        validateStoredAIRisk(item.aiRiskReview);
        if (item.variant && (item.variant.schemaVersion !== 1 || !Array.isArray(item.variant.experiences))) throw new Error('invalid_variant');
        if (item.job?.session?.committedAnalysis?.jdText !== undefined && item.job.session.committedAnalysis.jdText !== item.jdText) item.job.session.committedAnalysis.stale = true;
      }
      const roles = validateRoleState(stored.roles ?? { latest: null, saved: [] });
      const discovery = validateDiscovery(stored.discovery ?? emptyDiscovery());
      const applications = validateApplications(stored.applications ?? [], workspaces);
      const jobOpportunities = validateJobOpportunities(stored.jobOpportunities ?? []);
      const jobOpportunityContexts = validateJobContexts(stored.jobOpportunityContexts ?? [], jobOpportunities);
      const jobActionPlans = validateJobActionPlans(stored.jobActionPlans ?? [], jobOpportunities);
      if (jobOpportunities.some(item => item.metadata.workspaceId && !workspaces.some(row => row.id === item.metadata.workspaceId))) throw new Error('invalid_job_opportunity');
      const discoverySources = validateDiscoverySources(stored.discoverySources ?? []);
      if(stored.opportunityDiscovery){
        const state=stored.opportunityDiscovery;
        validateDiscoveryPreferences(state.preferences);
        if(state.failureRuns!==undefined&&(!Array.isArray(state.failureRuns)||state.failureRuns.length>12||
          state.failureRuns.some(run=>!run?.runId||!Array.isArray(run.failures)||run.failures.length>2000||run.failures.some(x=>typeof x?.id!=='string'))))throw Error('invalid_discovery_preferences');
        if(state.poolUpdateHistory!==undefined)validatePoolUpdateHistory(state.poolUpdateHistory);
        // Built-in entries and the separate user-registered directory can both have saved checkpoints.
        for(const field of ['sourceEnabled','sourceStates','sourceRemoved'])if(state[field]!==undefined&&(!state[field]||typeof state[field]!=='object'||Array.isArray(state[field])||Object.keys(state[field]).length>2000))throw Error('invalid_discovery_preferences');
        if(Object.entries(state.sourceRemoved??{}).some(([id,removed])=>!/^[-_a-z0-9:]{1,100}$/.test(id)||typeof removed!=='boolean'))throw Error('invalid_discovery_preferences');
        if(Object.entries(state.sourceEnabled??{}).some(([id,enabled])=>!/^[-_a-z0-9:]{1,100}$/.test(id)||typeof enabled!=='boolean'))throw Error('invalid_discovery_preferences');
        if(!Number.isSafeInteger(state.revision)||state.revision<1||
          state.lastRefresh!==null&&!Number.isFinite(Date.parse(state.lastRefresh)))throw Error('invalid_discovery_preferences');
      }
      if(stored.career!==undefined)validateCareer(stored.career);
      if(stored.agent!==undefined)validateAgent(stored.agent);
      if(stored.assistantData!==undefined)validateAssistantData(stored.assistantData);
      if(stored.resumeLibrary!==undefined)validateResumeLibrary(stored.resumeLibrary);
      if(stored.organization!==undefined)validateOrganization(stored.organization);
      if(stored.aiSettings!==undefined)validateAI(stored.aiSettings);
      if(stored.aiLedger!==undefined)validateLedger(stored.aiLedger);
      if(stored.analysisHistory!==undefined)validHistory(stored.analysisHistory);
      if(stored.globalMatches!==undefined)validateGlobalMatches(stored.globalMatches);
      return { profile, variant, job, task, ...(stored.otherTasks?{otherTasks:stored.otherTasks}:{}), workspaces, roles, discovery, discoverySources, applications, jobOpportunities, jobOpportunityContexts, jobActionPlans, workspaceMigration: stored.workspaceMigration === true,
        ...(stored.career?{career:stored.career}:{}),
        ...(stored.agent?{agent:stored.agent}:{}),
        ...(stored.assistantData?{assistantData:stored.assistantData}:{}),
        ...(stored.resumeLibrary?{resumeLibrary:stored.resumeLibrary}:{}),
        ...(stored.organization?{organization:stored.organization}:{}),
        ...(Array.isArray(stored.importCheckpoints)?{importCheckpoints:stored.importCheckpoints}:{}),
        ...(stored.organizationGeneration?{organizationGeneration:stored.organizationGeneration}:{}),
        ...(Array.isArray(stored.retiredOrganizationDrafts)?{retiredOrganizationDrafts:stored.retiredOrganizationDrafts}:{}),
        ...(stored.aiSettings?{aiSettings:stored.aiSettings}:{}),
        ...(stored.aiLedger?{aiLedger:stored.aiLedger}:{}),
        ...(stored.analysisHistory?{analysisHistory:stored.analysisHistory}:{}),
        ...(stored.globalMatches?{globalMatches:stored.globalMatches}:{}),
        ...(stored.opportunityDiscovery?{opportunityDiscovery:stored.opportunityDiscovery}:{}),
        ...(stored.data_schema_version != null ? { data_schema_version: stored.data_schema_version } : {}) };
}

// Windows may briefly hold the destination open during a concurrent profile read.
export async function publishProfileFile(temp,path,{move=rename,windows=process.platform==='win32'}={}){
  const waits=[15,35,70,120];
  for(let attempt=0;;attempt++){
    try{return await move(temp,path);}
    catch(error){
      if(!windows||!['EPERM','EBUSY'].includes(error.code)||attempt>=waits.length)throw error;
      await delay(waits[attempt]);
    }
  }
}
export function createProfileStore(directory = process.env.PROFILE_STORE_DIR || defaultDir,{onIntegrityCheck,storageFactory=createHybridJobStorage}={}) {
  let writes = Promise.resolve();
  const pathFor = (key) => {
    if (typeof key !== "string" || !keyPattern.test(key)) throw new Error("profile_key_required");
    return join(directory, `${createHash("sha256").update(key).digest("hex")}.json`);
  };
  const read = key => hybrid.readBase(key,[],state=>state.profile);
  const migrateEnvelope = (current) => {
    if (current.workspaceMigration) return current;
    const workspaces = [...current.workspaces];
    if (!workspaces.some((item) => item.id === "legacy") && (current.job || current.variant)) workspaces.unshift({ id: "legacy",
      title: "迁移的岗位", company: "", jdText: current.job?.session.committedAnalysis.jdText ?? current.variant?.jobJdText ?? "",
      confirmed_job_text: current.job?.session.committedAnalysis.jdText ?? current.variant?.jobJdText ?? "",
      job: current.job, variant: current.variant, task: null, migrated: true,
      created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
    return { ...current, workspaces, workspaceMigration: true };
  };
  const writeJsonFile = async (path, value) => {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const temp = `${path}.${randomUUID()}.tmp`;
    try {
      const file = await open(temp, 'wx', 0o600);
      try { await file.writeFile(JSON.stringify(value)); await file.sync(); }
      finally { await file.close(); }
      await publishProfileFile(temp,path);
    } finally { await rm(temp, { force: true }); }
  };
  const writeJson=(key,value)=>writeJsonFile(pathFor(key),{...value,data_schema_version:DATA_SCHEMA_VERSION});
  // Local preferences are deliberately outside the transferable profile envelope.
  const mailOnOpenPath=key=>pathFor(key)+'.mail-on-open';
  // Keep opt-ins local. A profile-wide v1 flag never authorizes any individual inbox.
  const mailBinding=a=>createHash('sha256').update(JSON.stringify([
    a.id,a.createdAt,a.provider,a.email.toLowerCase(),a.host,a.port
  ])).digest('hex');
  async function readMailBindings(key){
    try{
      const value=JSON.parse(await readFile(mailOnOpenPath(key),'utf8'));
      return new Set(value?.version===2&&Array.isArray(value.bindings)?value.bindings:[]);
    }catch(error){if(error.code==='ENOENT'||error instanceof SyntaxError)return new Set();throw error;}
  }
  const writeMailBindings=(key,bindings)=>writeJsonFile(mailOnOpenPath(key),{version:2,bindings:[...bindings]});
  async function readMailOnOpen(key,accounts){
    const bindings=await readMailBindings(key);
    return accounts.filter(a=>bindings.has(mailBinding(a))).map(a=>a.id);
  }
  const gearPath=key=>pathFor(key)+'.gear-preferences';
  async function readGearPreferences(key){
    try{return JSON.parse(await readFile(gearPath(key),'utf8'))??{};}
    catch(error){if(error.code==='ENOENT'||error instanceof SyntaxError)return {};throw error;}
  }

  const notificationPath=key=>pathFor(key)+'.notifications';
  async function readNotificationSettings(key){
    try{
      const saved=JSON.parse(await readFile(notificationPath(key),'utf8'));
      return Object.fromEntries(notificationKinds.filter(k=>saved?.[k]===false).map(k=>[k,false]));
    }catch(error){if(error.code==='ENOENT'||error instanceof SyntaxError)return {};throw error;}
  }
  const notificationInViewPath=key=>pathFor(key)+'.notifications-in-view';
  const validNotificationId=id=>typeof id==='string'&&id.length<=240&&/^(?:reply|pool|calendar|run|mail|search|local-sync):[^\u0000-\u001f]+$/.test(id);
  async function readNotificationInView(key){
    try{
      const ids=JSON.parse(await readFile(notificationInViewPath(key),'utf8'));
      return Array.isArray(ids)?ids.filter(validNotificationId):[];
    }catch(error){if(error.code==='ENOENT'||error instanceof SyntaxError)return [];throw error;}
  }
  // Notice receipts belong to the local profile, independently of the renderer origin.
  const notificationDispositionPath=key=>pathFor(key)+'.notification-disposition';
  const pendingNotificationWrites=new Set();
  async function readNotificationDisposition(key){
    let state;
    try{state=JSON.parse(await readFile(notificationDispositionPath(key),'utf8'));}
    catch(error){if(error.code==='ENOENT')return {readIds:[],clearedIds:[]};throw error;}
    if(!state||![state.readIds,state.clearedIds].every(ids=>Array.isArray(ids)&&ids.every(validNotificationId)))throw Error('invalid_notification_disposition');
    return {readIds:state.readIds,clearedIds:state.clearedIds};
  }
  const catalogPath=key=>pathFor(key)+'.model-catalog';
  async function readAIModelCatalog(key){
    let raw;
    try{
      const file=await open(catalogPath(key),'r');
      try{if((await file.stat()).size>12*1024*1024)return [];raw=JSON.parse(await file.readFile('utf8'));}
      finally{await file.close();}
    }catch(error){if(error.code==='ENOENT'||error instanceof SyntaxError)return [];throw error;}
    if(raw?.version!==1||!Array.isArray(raw.entries))return [];
    return raw.entries.slice(0,16).flatMap(row=>{
      const value=validateCatalogCache(row);
      return value&&typeof row.id==='string'&&row.id.length<=200?[{id:row.id,...value}]:[];
    });
  }
  const currentCatalogRows=(rows,connections)=>rows.filter(row=>connections.some(c=>c.id===row.id&&catalogFingerprint(c)===row.fingerprint));
  const empty=()=>({profile:emptyProfile(),variant:null,job:null,task:null,workspaces:[],roles:{latest:null,saved:[]},discovery:emptyDiscovery(),applications:[],jobOpportunities:[],jobOpportunityContexts:[],jobActionPlans:[],workspaceMigration:false});
 const hybrid=storageFactory(directory,{pathFor,writeJson,empty,validate:validateStoredData,onIntegrityCheck});
  // Keep receipts out of the profile. A restart or another write must fail closed.
  const poolJoins=new Map();
  const joinStamp=(job,context,plan)=>createHash('sha256').update(JSON.stringify([job,context,plan])).digest('hex');
  const workflowToken=Symbol('workflow-baseline');
  const referencedIds=(value,strict=false)=>{const ids=new Set(),skip=new Set(['opportunityDiscovery','discovery','aiLedger','agent','globalMatches']);const visit=(value,key='')=>{if(typeof value==='string'){const scoped=value.startsWith('o:'),id=scoped?value.slice(2):value;if((!strict||scoped||/(?:opportunity|job).*_?ids?$/i.test(key))&&/^[a-f0-9-]{36}$/i.test(id))ids.add(id);}else if(Array.isArray(value))value.forEach(row=>visit(row,key));else if(value&&typeof value==='object')for(const [name,row]of Object.entries(value))if(!strict||!skip.has(name))visit(row,name);};visit(value);return [...ids];};
  // These domains are excluded from referencedIds and are not used by
  // compact notes, resume options, or calendar notifications. Never apply
  // a projection to write baselines or complete snapshots.
  const withoutHistory=({globalMatches,opportunityDiscovery,...rest})=>rest;
  const readJobEnvelope=async(key,input,withBaseline,compact=false)=>{
    const core=await hybrid.readBase(key,['assistantData',...(withBaseline?['agent']:[])],compact&&!withBaseline?withoutHistory:undefined);
    const ids=[...new Set([...referencedIds(core,true),...referencedIds(input)])];
    const snapshot=await hybrid.use(key,db=>db.workflowSnapshot(ids,{withBaseline}));
    const envelope={...core,...snapshot.value};
    if(withBaseline)envelope[workflowToken]=snapshot.baseline;
    return envelope;
  };
  const readEnvelope=(key,input)=>readJobEnvelope(key,input,true);
  const readJobView=(key,input)=>readJobEnvelope(key,input,false);
  const readCompactView=(key,input)=>readJobEnvelope(key,input,false,true);
  const readCoreEnvelope=(key,include)=>hybrid.readBase(key,include);
  function careerNoteJobOptions({jobOpportunities,workspaces}){
    const linkedWorkspaces=new Set(jobOpportunities.map(job=>job.metadata.workspaceId));
    return [...jobOpportunities.map(job=>({key:'o:'+job.id,title:job.title,company:job.company})),
      ...workspaces.filter(row=>!linkedWorkspaces.has(row.id)).map(row=>({key:'w:'+row.id,title:row.title,company:row.company}))];
  }
  const readPool=(key,params,options,signal,run)=>serializeWrite(async()=>{
    signal?.throwIfAborted();
    const selection=poolSelection(params);
    const {poolMatch,preferences,profile,summary}=await hybrid.readBase(key,[],state=>({
      poolMatch:poolMatchSettings(state,selection),preferences:state.opportunityDiscovery?.preferences??emptyDiscoveryPreferences(),
      profile:state.profile,
      summary:options.companySummary||options.companyJobs
        ?{companyNotices:companyNotices(state.opportunityDiscovery),companyApplyLinks:companyApplyLinks(state.applications)}
        :options.includeAnnouncements?{announcementCount:poolAnnouncements(state.opportunityDiscovery).size}:{}
    }));
    return run(selection.query,{...options,poolMatch,preferences,profile},summary);
  });
  async function visibleAnalysisHistory(key,scope,state){
    const hasWorkspace=state.workspaces.length || scope?.startsWith('w:') || state.analysisHistory?.some(row=>row.scope.startsWith('w:'));
    const links=scope!=='standalone'&&hasWorkspace?await hybrid.use(key,db=>db.convertedWorkspaceLinks()):[];
    return {links,visible:historyRows(state,scope,links)};
  }
  // Use the same membership, source and visible-round checks during organization writes.
  async function selectAnalysisHistory(key,state,scope,id,continuing){
    const {links,visible}=await visibleAnalysisHistory(key,scope,state);
    if(!id)return visible;
    const row=visible.find(r=>r.id===id);
    if(!row)return null;
    const {continuation,alternateWorkspaceReportId,...item}=row;
    if(!continuing)return item;
    const restored=resumeHistory(row,continuing.resumeText);
    if(restored){
      try {if(restored.committedAnalysis.archiveFacts?.length)resolveJobFacts(state.profile,restored.committedAnalysis.archiveFacts);}
      catch(error){if(error.message!=='historical_source_unavailable')throw error;return {item,missingProfileSources:true};}
      return {item,session:restored};
    }
    // Only reopen a managed workspace when its saved inputs and result still identify this exact round.
    const workspaces=[...state.workspaces];
    if(state.job&&!workspaces.some(w=>w.id==='legacy'))workspaces.push({id:'legacy',job:state.job,confirmed_job_text:state.job.session?.jdText});
    for(const w of workspaces){
      const session=w.job?.session,a=session?.committedAnalysis;
      const checkpoint=continuation?.version===2?continuation:null;
      const anchorId=checkpoint?.anchorId??row.id;
      if(a?.stageBContractVersion!=='v2'||!a.decision||workspaceResultId(row.scope,session)!==anchorId||
          (checkpoint&&checkpoint.workspaceId!==w.id))continue;
      const owners=['w:'+w.id,w.origin_opportunity_id&&'o:'+w.origin_opportunity_id,...links.filter(l=>l.workspaceId===w.id).map(l=>'o:'+l.id)];
      if(!owners.includes(row.scope)||a.jdText!==item.jdText)continue;
      if(['pending','running'].includes(w.task?.status)||session.pendingEvidence?.length)
        return {item,pendingWorkspace:w.id};
      const owner=owners.find(o=>typeof o==='string'&&o.startsWith('o:'));
      const removed=state.career?.hiddenWorkspaceIds?.includes(w.id)||owner&&
        (await hybrid.use(key,db=>db.context(owner.slice(2))))?.inMyJobs===false;
      if(checkpoint||removed||w.confirmed_job_text!==item.jdText||a.stale||a.evidenceSnapshotId!==evidenceSnapshotId(state.profile)){
        // Keep the historical JD, while respecting sources the user removed or superseded.
        const ownAnswers=new Set(session.userEvidence.map(e=>e.id));
        const sources=w.job.sources?.filter(s=>!ownAnswers.has(s.id)),active=new Map(activeEvidenceSources(state.profile).map(s=>[s.id,s]));
        if(sources?.length&&sources.every(s=>active.get(s.id)?.raw_text===s.raw_text&&active.get(s.id).source===s.source)){
          const frozen=historicalProfileSession(w.job,checkpoint,sources);
          if(frozen)return {item,session:frozen,...(!removed?{managedWorkspace:w.id}:{}),originalSources:{workspaceId:w.id,anchorId,sources}};
        }
        const answers=session.userEvidence.filter(e=>e.source==='user_provided'&&e.state==='applied').map(e=>{
          const question=a.systemFollowUps?.find(q=>q.id===e.follow_up_id)?.question;
          const value=e.raw_text||({yes:'是',no:'否',unknown:'不确定'})[e.duration_choice];
          return value?[question,value].filter(Boolean).join('：'):'';
        }).filter(Boolean);
        return {item,answers,missingProfileSources:true};
      }
      return {item,managedWorkspace:w.id};
    }
    return {item,needsOriginal:continuation?.version===1,missingProfileSources:continuation?.version===2,reference:continuation?.reference??null};
  }
  async function directOrganizationReport(key,state,scope,id){
    if(typeof scope!=='string'||!(/^[so]:[\w-]{1,120}$/.test(scope)))return null;
    const {visible}=await visibleAnalysisHistory(key,scope.startsWith('s:')?'standalone':scope,state);
    const row=visible.find(r=>r.id===id&&r.scope===scope&&r.continuation?.version===1);
    return row?{row,fingerprint:createHash('sha256').update(JSON.stringify(row.continuation)).digest('hex')}:null;
  }

  async function organizationHistoryJob(key,state,origin){
    if(origin?.historyId===undefined)return;
    if(origin.historyScope){
      const found=await directOrganizationReport(key,state,origin.historyScope,origin.historyId);
      if(!found||found.fingerprint!==origin.historyFingerprint)throw Error('organization_origin_changed');
      const snapshot=found.row.continuation.payload;
      const answer=snapshot.userEvidence?.find(a=>a.id===origin.evidenceId);
      const question=snapshot.analysis?.systemFollowUps?.find(q=>q.id&&q.id===answer?.follow_up_id)?.question;
      return {fingerprint:found.fingerprint,question:typeof question==='string'?question:''};
    }
    if(!origin.workspaceId||typeof origin.historyId!=='string'||!origin.historyId||origin.historyId.length>100)throw Error('organization_origin_invalid');
    const result=await selectAnalysisHistory(key,state,'w:'+origin.workspaceId,origin.historyId,{});
    if(result?.managedWorkspace!==origin.workspaceId||!result.session)throw Error('organization_origin_changed');
    return {session:result.session};
  }
  const readStateEnvelope=key=>hybrid.readBase(key,['assistantData','agent']);
  const atomicStateWrite=(key,value)=>hybrid.commitBase(key,value);
  const atomicWrite=(key,value,before)=>{const baseline=value[workflowToken]??before;if(baseline){const {[workflowToken]:_token,...plain}=value;return hybrid.commitWorkflow(key,plain,baseline);}throw Error('workflow_baseline_required');};
  const serializeWrite = (action) => {
    const next = writes.then(action);
    writes = next.catch(() => {});
    return next;
  };
  return {
    sourceCacheDirectory: join(directory, 'source-cache'),
    readGearPreferences,
    saveGearPreferences(key,input){return serializeWrite(async()=>{
      // Merge a single choice inside the existing serialized settings write.
      // Explicit false overrides a catalog default across subsequent launches.
      if(input&&Object.keys(input).length===1&&Object.hasOwn(input,'sourcePin')){
        const pin=input.sourcePin;
        if(!pin||Object.keys(pin).sort().join()!=='id,pinned'||typeof pin.pinned!=='boolean'||
          typeof pin.id!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9_:.-]{0,199}$/.test(pin.id))throw Error('invalid_gear_preferences');
        const current=await readGearPreferences(key);
        const sourcePins={...current.sourcePins,[pin.id]:pin.pinned};
        const next={...current,sourcePins};
        await writeJsonFile(gearPath(key),next);
        return next;
      }
      const positive=value=>typeof value==='string'&&/^0*[1-9][0-9]*$/.test(value);
      const rules={searchFilters:validSearchFilters,searchFiltersEnabled:value=>typeof value==='boolean',
        searchDeadlineEnabled:value=>typeof value==='boolean',searchRegionEnabled:value=>typeof value==='boolean',sourceSearchTokenBudget:value=>value===''||positive(value)&&Number.isSafeInteger(Number(value)),searchLimit:value=>value===''||positive(value),searchDays:value=>value===''||positive(value)&&Number.isSafeInteger(Number(value)),searchDaysEnabled:value=>typeof value==='boolean',resumeMatchLimit:positive,reassess:value=>typeof value==='boolean'};
      if(!input||Array.isArray(input)||typeof input!=='object'||!Object.keys(input).length||Object.entries(input).some(([name,value])=>!Object.hasOwn(rules,name)||!rules[name](value)))throw Error('invalid_gear_preferences');
      const next={...await readGearPreferences(key),...input};
      await writeJsonFile(gearPath(key),next);return next;
    });},
    // The list decorates only the current jobs. It never needs the full
    // collection history or diagnostics from unrelated sources.
    readListingPreferences(key,sourceIds){
      return hybrid.readBase(key,[],({opportunityDiscovery:s})=>({
        preferences:s?.preferences??emptyDiscoveryPreferences(),
        sourceEnabled:s?.sourceEnabled,sourceRemoved:s?.sourceRemoved,
        sourceStates:Object.fromEntries(sourceIds.filter(id=>Object.hasOwn(s?.sourceStates??{},id)).map(id=>[id,s.sourceStates[id]]))
      }));
    },
    async readDiscoveryPreferences(key){return (await hybrid.readBase(key,[],state=>state.opportunityDiscovery))??{preferences:emptyDiscoveryPreferences(),revision:0,lastRefresh:null,lastResult:null};},
    saveSharedArticle(key,input){return serializeWrite(async()=>{
      const url=typeof input?.url==='string'&&input.url.length<=2000&&officialArticleUrl(input.url);
      const title=typeof input?.title==='string'?input.title.trim():'';
      if(!url||!title||title.length>200||Object.keys(input).some(k=>!['url','title'].includes(k)))throw Error('invalid_job_source');
      const current=await readStateEnvelope(key);
      const state=current.opportunityDiscovery??{preferences:emptyDiscoveryPreferences(),revision:1,lastRefresh:null,lastResult:null};
      const shared=state.sharedArticles??[];
      const previous=shared.find(n=>n.sourceUrl===url);
      let next=state;
      if(!previous||previous.title==='公众号招聘原文'&&title!==previous.title){
        const notice={title,sourceUrl:url,articles:[url]};
        next={...state,sharedArticles:previous?shared.map(n=>n===previous?notice:n):[...shared,notice]};
        await atomicStateWrite(key,{...current,opportunityDiscovery:next});
      }
      return {saved:true,announcementCount:poolAnnouncements(next).size};
    });},
    saveVerifiedAINotice(key,notice){return serializeWrite(async()=>{
      const current=await readStateEnvelope(key);
      const state=current.opportunityDiscovery??{preferences:emptyDiscoveryPreferences(),revision:1,lastRefresh:null,lastResult:null};
      const url=new URL(notice.sourceUrl).href,rows=state.aiRecruitmentNotices??[];
      if(rows.some(row=>row.sourceUrl===url&&row.title===notice.title&&row.publishedAt===notice.publishedAt))return;
      const entry={title:notice.title,sourceUrl:url,publishedAt:notice.publishedAt};
      await atomicStateWrite(key,{...current,opportunityDiscovery:{...state,aiRecruitmentNotices:[...rows.filter(row=>row.sourceUrl!==url),entry]}});
    });},
    saveRecruitmentDirectory(key,directory,revision){return serializeWrite(async()=>{
      const current=await readStateEnvelope(key),state=current.opportunityDiscovery;
      if(!state?.preferences.enabled||state.revision!==revision)throw Error('discovery_preferences_changed');
      await atomicStateWrite(key,{...current,opportunityDiscovery:{...state,directory}});
    });},
    saveDiscoveryPreferences(key,input,{limitOnly=false}={}){return serializeWrite(async()=>{
      const current=await readStateEnvelope(key),old=current.opportunityDiscovery;
      if(limitOnly){
        if(!input||Object.keys(input).join()!=='maxNewJobs')throw Error('invalid_discovery_preferences');
        input={...(old?.preferences??emptyDiscoveryPreferences()),maxNewJobs:input.maxNewJobs};
      }
      const preferences=validateDiscoveryPreferences(input);
      const includesCap=Object.hasOwn(input,'maxNewJobs');
      if(!includesCap&&old?.preferences.maxNewJobs!==undefined)preferences.maxNewJobs=old.preferences.maxNewJobs;
      const capOnly=old&&includesCap&&
        ['directions','cities','recruitmentType','enabled'].every(key=>JSON.stringify(old.preferences[key])===JSON.stringify(preferences[key]));
      const state=capOnly?{...old,preferences}:{...old,preferences,revision:(old?.revision??0)+1,lastRefresh:null,lastResult:null};
      if(!capOnly&&old?.lastResult){
        state.sourceStates=preserveLegacyAnnouncementSources(old);
        const notice=poolNotification(old.lastResult);
        if(notice)state.previousPoolNotification=notice;
      }
      await atomicStateWrite(key,{...current,opportunityDiscovery:state});return state;
    });},
    setDiscoverySourceEnabled(key,id,enabled){return serializeWrite(async()=>{
      const current=await readStateEnvelope(key),old=current.opportunityDiscovery??{preferences:emptyDiscoveryPreferences(),revision:0,lastRefresh:null,lastResult:null};
      const state={...old,sourceEnabled:{...old.sourceEnabled,[id]:enabled},revision:old.revision+1,lastRefresh:null};
      await atomicStateWrite(key,{...current,opportunityDiscovery:state});return state;
    });},
    setDiscoverySourceRemoved(key,id,removed){return serializeWrite(async()=>{
      if(!/^[-_a-z0-9:]{1,100}$/.test(id)||typeof removed!=='boolean')throw Error('invalid_discovery_source');
      const current=await readStateEnvelope(key),old=current.opportunityDiscovery??{preferences:emptyDiscoveryPreferences(),revision:0,lastRefresh:null,lastResult:null};
      const state={...old,sourceRemoved:{...old.sourceRemoved,[id]:removed},sourceEnabled:{...old.sourceEnabled,[id]:false},revision:old.revision+1,lastRefresh:null};
      await atomicStateWrite(key,{...current,opportunityDiscovery:state});return state;
    });},
    beginDiscoveryCatalog(key,catalogId,revision,firstSourceId,{restart=false}={}){return serializeWrite(async()=>{
      const current=await readStateEnvelope(key),state=current.opportunityDiscovery;
      if(!state?.preferences.enabled||state.revision!==revision)throw Error('discovery_preferences_changed');
      if(!restart&&state.catalogResume?.revision===revision)return state.catalogResume;
      const catalogResume={id:catalogId,revision,firstSourceId,completed:{},...(restart?{restart:true}:{})};
      await atomicStateWrite(key,{...current,opportunityDiscovery:{...state,catalogResume}});
      return catalogResume;
    });},
    saveDiscoverySourceResult(key,result,revision,{catalogId,completedIdentity}={}){return serializeWrite(async()=>{
      const current=await readStateEnvelope(key),state=current.opportunityDiscovery;
      if(!state?.preferences.enabled||state.revision!==revision)throw Error('discovery_preferences_changed');
      const catalogResume=state.catalogResume;
      const completed=catalogId&&completedIdentity&&catalogResume?.id===catalogId&&catalogResume.revision===revision&&result.status==='completed'&&!result.error;
      const next={...state,sourceStates:{...state.sourceStates,[result.source.id]:result}};
      // Commit source status and its completed marker together; a crash between them must not skip work.
      if(completed)next.catalogResume={...catalogResume,completed:{...catalogResume.completed,[result.source.id]:completedIdentity}};
      await atomicStateWrite(key,{...current,opportunityDiscovery:next});
    });},
    syncDiscoveredJobs(key,items,revision,signal,publisherStatuses,maxImported,migration){return serializeWrite(async()=>{
      const envelope=await readCoreEnvelope(key),state=envelope.opportunityDiscovery;
      if(!state?.preferences.enabled||state.revision!==revision)throw Error('discovery_preferences_changed');
      const migrated=envelope.discoverySources.find(row=>row.migration?.originalId===items[0]?.source&&row.migration);
      if(migrated&&(!migration||migration.at!==migrated.migration.at||items.some(item=>new URL(item.sourceUrl).origin!==new URL(migrated.sourceUrl).origin)))throw Error('discovery_source_identity_mismatch');
      return hybrid.use(key,db=>{signal?.throwIfAborted();return db.syncDiscovery(items,publisherStatuses,maxImported,migration);});
    });},
    saveDiscoveryResult(key,result,revision,{sourceId,preserveFullRun=false,finishedCatalogId}={}){return serializeWrite(async()=>{
      const current=await readStateEnvelope(key),state=current.opportunityDiscovery;
      if(!state?.preferences.enabled||state.revision!==revision)throw Error('discovery_preferences_changed');
      // Per-source and background checkpoints must preserve a manual pool run that still needs attention.
      const last=state.lastResult;
      if(sourceId)return;
      const preserve=preserveFullRun||result.trigger!=='manual'&&last?.trigger==='manual'&&['partial','failed','stopped'].includes(last.status);
      const next=preserve?state:{...state,sourceStates:preserveLegacyAnnouncementSources(state),lastRefresh:result.finishedAt,lastResult:result};
      if(!preserve){
        // Preserve only the last meaningful event, without its source data or
        // earlier runs. Its existing ID keeps read and cleared receipts valid.
        if(poolOutcome(result)==='idle')next.previousPoolNotification=poolNotification(last)??state.previousPoolNotification;
        else delete next.previousPoolNotification;
      }
      // Retain only compact failure receipts, never announcements, job bodies or request payloads.
      // Include an existing lastResult on the first write after an upgrade.
      const previousRuns=state.failureRuns??[];
      let failureRuns=previousRuns;
      for(const run of [last,result]){
        if(!run?.runId||run.cached||run.requestedSourceId||failureRuns.some(x=>x.runId===run.runId))continue;
        const failures=(run.sources??[]).filter(x=>!x.cached&&x.source?.id&&discoverySourceFailed(x))
          .map(x=>({id:x.source.id,name:x.source.name,code:x.error??x.diagnostics?.failureReason??x.diagnostics?.limitReason??null,at:x.finishedAt}));
        if(failures.length)failureRuns=[{runId:run.runId,finishedAt:run.finishedAt,failures},...failureRuns].slice(0,12);
      }
      if(failureRuns.length)next.failureRuns=failureRuns;
      const observed=poolSnapshotObserved(result);
      let poolUpdateHistory=state.poolUpdateHistory;
      if(!result.cached&&(observed||!preserve&&!poolUpdateHistory?.snapshots.some(row=>row.observed??row.status==='completed'))&&['completed','partial','stopped','failed'].includes(result.status)&&/^[a-f0-9-]{36}$/i.test(result.runId??'')&&Number.isFinite(Date.parse(result.finishedAt))){
        const {riskCounts,companyTotal,poolMetrics}=await hybrid.use(key,db=>db.query(new URLSearchParams({sort:'publishedDesc',status:'active',riskGroup:'all'}),{now:new Date(result.finishedAt),preferences:state.preferences,profile:current.profile}));
        const announcementCount=poolAnnouncements(next).size;
        poolUpdateHistory=appendPoolUpdateSnapshot(poolUpdateHistory,{runId:result.runId,finishedAt:result.finishedAt,status:result.status,observed,metrics:poolMetrics,announcementCount,riskRulesVersion:JOB_RISK_VERSION,counts:Object.fromEntries(['all','non_high','high'].map(k=>[k,riskCounts[k]])),...(Number.isSafeInteger(companyTotal)&&companyTotal>=0?{companyCount:companyTotal}:{})});
      }
      if(finishedCatalogId&&next.catalogResume?.id===finishedCatalogId&&next.catalogResume.revision===revision)delete next.catalogResume;
      if(preserve&&poolUpdateHistory===state.poolUpdateHistory&&failureRuns===previousRuns)return;
      await atomicStateWrite(key,{...current,opportunityDiscovery:{...next,...(poolUpdateHistory?{poolUpdateHistory}:{})}});
    });},
    async readDiscoverySources(key,{includeRemoved=false}={}) { const rows=await hybrid.readBase(key,[],state=>state.discoverySources);return includeRemoved?rows:rows.filter(row=>!row.removedAt); },
    editDiscoverySources(key, edit) { return serializeWrite(async () => {
      const current = await readStateEnvelope(key), rows = validateDiscoverySources(edit(structuredClone(current.discoverySources)));
      await atomicStateWrite(key, { ...current, discoverySources: rows }); return rows;
    }); },
    discoveryDuplicates(key, items) { return serializeWrite(() => hybrid.use(key, db => items.map(item => db.duplicate(item)?.id ?? null))); },
    importDiscoveryJobs(key, items) { return serializeWrite(() => hybrid.use(key, db => db.importNew(items))); },
    read,

    readAISettings(key){return hybrid.readBase(key,[],state=>state.aiSettings??emptyAI());},
    readAIModelCatalog,
    writeAIModelCatalog(key,id,value){return serializeWrite(async()=>{
      const connections=(await readCoreEnvelope(key)).aiSettings?.connections??[];
      const connection=connections.find(c=>c.id===id),entry=validateCatalogCache(value);
      if(!connection||!entry||catalogFingerprint(connection)!==entry.fingerprint)return false;
      const kept=currentCatalogRows(await readAIModelCatalog(key),connections).filter(row=>row.id!==id).slice(0,15);
      const updated={version:1,entries:[{id,...entry},...kept]};
      if(Buffer.byteLength(JSON.stringify(updated),'utf8')>12*1024*1024)throw Error('ai_catalog_storage_capacity');
      await writeJsonFile(catalogPath(key),updated);return true;
    });},
    pruneAIModelCatalog(key){return serializeWrite(async()=>{
      const connections=(await readCoreEnvelope(key)).aiSettings?.connections??[];
      const rows=await readAIModelCatalog(key),entries=currentCatalogRows(rows,connections);
      if(entries.length===rows.length)return;
      if(!entries.length)await rm(catalogPath(key),{force:true});
      else await writeJsonFile(catalogPath(key),{version:1,entries});
    });},
    async readAIJobSources(key){
      try{return JSON.parse(await readFile(pathFor(key)+'.ai-job-sources','utf8'));}
      catch(error){if(error.code==='ENOENT')return {sources:[],summary:null};throw error;}
    },
    editAIJobSources(key,edit){return serializeWrite(async()=>{
      const path=pathFor(key)+'.ai-job-sources';let state={sources:[],summary:null};
      try{state=JSON.parse(await readFile(path,'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
      const next=edit(state);await writeJsonFile(path,next);return next;
    });},
    saveAIJobSourceItems(key,items,signal,writeBudget=Infinity){return serializeWrite(async()=>{
      validateJobOpportunities(items);signal.throwIfAborted();
      return hybrid.use(key,db=>items.map(item=>{
        signal.throwIfAborted();const old=db.duplicate(item),result={title:item.title,url:item.sourceUrl};
        if(old&&old.source!==item.source)return {...result,kind:'duplicate',opportunityId:old.id};
        if(old&&(old.company!==item.company||old.canonicalUrl===item.canonicalUrl&&old.externalId&&item.externalId&&old.externalId!==item.externalId))return {...result,kind:'pending'};
        if(old&&item.recruitmentStatus==='unknown')item.recruitmentStatus=old.recruitmentStatus;
        if(old&&old.contentHash===item.contentHash&&old.recruitmentStatus===item.recruitmentStatus)return {...result,kind:'unchanged',opportunityId:old.id};
        if(writeBudget<=0)return {...result,kind:'limited'};
        try{db.insertMany([item],{affectedOnly:true});}catch(error){if(error.message==='job_capacity_limit')return {...result,kind:'failed'};throw error;}
        writeBudget--;
        const explicit=item.recruitmentStatus,was=old?.recruitmentStatus;
        const kind=!old?'added':explicit!==was&&explicit==='expired'?'expired':explicit!==was&&explicit==='closed'?'closed':explicit==='active'&&['expired','closed','paused'].includes(was)?'reopened':'updated';
        return {...result,kind,availability:explicit,opportunityId:old?.id??item.id};
      }));
    });},
    async readMatchingLimit(key){
      try{return matchLimit(JSON.parse(await readFile(pathFor(key)+'.matching-limit','utf8')));}
      catch(error){if(error.code==='ENOENT')return matchLimit();throw error;}
    },
    saveMatchingLimit(key,value){
      const limit=matchLimit(value);return serializeWrite(async()=>{await writeJsonFile(pathFor(key)+'.matching-limit',limit);return limit;});
    },
    readGlobalMatches(key,{runningOnly=false}={}){
      return hybrid.readBase(key,[],({globalMatches=[]})=>runningOnly?globalMatches.filter(row=>row.status==='running'):globalMatches);
    },
    editGlobalMatches(key,edit){return serializeWrite(async()=>{let result;await hybrid.updateBaseField(key,'globalMatches',rows=>result=validateGlobalMatches(edit(rows)));return result;});},
    editAISettings(key,edit){return serializeWrite(async()=>{const state=await readEnvelope(key),value=validateAI(edit(structuredClone(state.aiSettings??emptyAI())));await atomicWrite(key,{...state,aiSettings:value});return value;});},
    async readAILedger(key){return structuredClone((await readCoreEnvelope(key)).aiLedger??[]);},
    appendAILedger(key,row){return serializeWrite(async()=>{
      await hybrid.updateBaseField(key,'aiLedger',rows=>[...rows,row]);return row;
    });},
    async readAnalysisHistory(key,scope,id,continuing=null){
      const rows=await serializeWrite(async()=>selectAnalysisHistory(key,await readCoreEnvelope(key),scope,id,continuing));
      if(id)return rows;
      return rows.map(({id,scope,title,company,team,at,kind})=>({
        id,scope,title,company,at,kind,...(typeof team==='string'&&team.trim()?{team}:{}),
      }));
    },
    removeAnalysisHistory(key,scope,id){
      return serializeWrite(async()=>{
        const state=await readCoreEnvelope(key);
        const {visible}=await visibleAnalysisHistory(key,scope,state);
        const report=visible.find(item=>item.id===id);
        if(!report)return false;
        await hybrid.updateBaseField(key,'analysisHistory',rows=>{
          const position=rows.findIndex(item=>item.id===id);
          if(position<0)return [...rows,{...report,removedFromHistory:true}];
          const next=rows.slice();
          next[position]={...report,removedFromHistory:true};
          return next;
        });
        return [id,report.alternateWorkspaceReportId].filter(Boolean);
      });
    },
    saveDirectAnalysisHistory(key,row,current){
      return serializeWrite(()=>hybrid.updateBaseField(key,'analysisHistory',rows=>{
        if(!current())throw Error('analysis_cancelled');
        const previous=rows.find(item=>item.id===row.id);
        if(previous&&previous.scope!==row.scope)throw Error('analysis_history_scope_conflict');
        return previous?rows:[...rows,row];
      }));
    },
    async readMatchHistory(key){return structuredClone((await readCoreEnvelope(key)).career?.matchHistory??[]);},
    async matchHistoryPage(key, offset=0, until) {
      const rows=(await readCoreEnvelope(key)).career?.matchHistory??[];
      if (!Number.isSafeInteger(offset)||offset<0||until!==undefined&&(!Number.isSafeInteger(until)||until<0)) throw Error('invalid_search_criteria');
      const total=Math.min(until??rows.length,rows.length);
      const history=rows.slice(offset,Math.min(offset+100,total)).map(({id,name,createdAt})=>({id,name,createdAt}));
      const end=offset+history.length;
      return {history,total,nextOffset:end<total?end:null};
    },
    async matchHistoryRecord(key,id) {
      const rows=(await readCoreEnvelope(key)).career?.matchHistory??[];
      return structuredClone(rows.find(row=>row.id===id)??null);
    },
    saveMatchHistory(key,row){return serializeWrite(async()=>{const current=await readEnvelope(key),career=structuredClone(current.career??emptyCareer());career.matchHistory??=[];const old=career.matchHistory.find(r=>r.id===row.id);if(old)return old;career.matchHistory.push(structuredClone(row));validateCareer(career);await atomicWrite(key,{...current,career});return row;});},
    async readSidebar(key,page,zone){const full=['/','/organizer','/assistant'].includes(page);return sidebarSummary(await (full?readEnvelope(key):readCoreEnvelope(key,['/mailbox','/automations'].includes(page)?['assistantData']:[])),page,zone);},
    readAssistantData(key){return hybrid.readBase(key,['assistantData'],state=>state.assistantData??emptyAssistantData());},
    editAssistantData(key,edit,guard=()=>{}){return serializeWrite(async()=>{
      const state=await readEnvelope(key,guard.jobReferences);guard(state);
      const previous=state.assistantData??emptyAssistantData();
      const value=edit(structuredClone(previous),state);validateAssistantData(value);
      // Revoke the old binding before a disconnect or identity change can reuse its ID.
      const current=new Set(value.accounts.map(mailBinding));
      const retired=previous.accounts.map(mailBinding).filter(token=>!current.has(token));
      if(retired.length){
        const bindings=await readMailBindings(key),size=bindings.size;
        for(const token of retired)bindings.delete(token);
        if(bindings.size!==size)await writeMailBindings(key,bindings);
      }
      await atomicWrite(key,{...state,assistantData:value});return value;
    });},
    // One locked transaction for a fresh chat card. No client-defined action,
    // operation, ids for existing calendar entries, stage changes or mail handling.
    addChatSchedule(key,args,verify){return serializeWrite(async()=>{
      const state=await readEnvelope(key,args);
      const finish=verify(state);
      const {title,type,dueAt,mailId,jobKey,timePurpose}=args;
      let id;
      if(mailId){
        const row=state.assistantData.messages.find(m=>m.id===mailId);
        const {input}=prepareWorkAction(state,'mail_todo',{mailId,title,type,dueAt,...(timePurpose==='deadline'?{timePurpose}:{})});
        const {result}=applyWorkAction(state,input);
        state.assistantData.messages.find(m=>m.id===mailId).status=row.status;
        validateAssistantData(state.assistantData);
        id=result.todoId;
      }else{
        state.career=editCareerItem(state,'todos',{operation:'save',title,type,dueAt,jobKey});
        id=state.career.todos.at(-1).id;
      }
      finish('todo:'+id);
      validateAgent(state.agent);validateCareer(state.career);
      await atomicWrite(key,state,state[workflowToken]);
      return {saved:true,calendarId:'todo:'+id};
    });},
    applyAssistantAction(key,input,guard=()=>{},runtimeModelSettings,clock=Date.now){return serializeWrite(async()=>{
      const state=await readEnvelope(key,[input,guard.jobReferences]);guard(state);
      const result=applyWorkAction(runtimeModelSettings===undefined?state:{...state,aiSettings:runtimeModelSettings},input,clock());
      if(runtimeModelSettings!==undefined){
        if(Object.hasOwn(state,'aiSettings'))result.state.aiSettings=state.aiSettings;
        else delete result.state.aiSettings;
      }
      validateAssistantData(result.state.assistantData);if(result.state.career)validateCareer(result.state.career);
      await atomicWrite(key,result.state,state[workflowToken]);return result.result;
    });},
    readOrganization(key){return serializeWrite(async()=>organizationView(await readCoreEnvelope(key)));},
    async reportAnswerOrigins(key,scope,id,resumeText){
      const state=await readCoreEnvelope(key);
      const found=await directOrganizationReport(key,state,scope,id);
      if(!found)return null;
      const session=resumeHistory(found.row,resumeText),snapshot=found.row.continuation.payload;
      if(resumeText&&!session)return null;
      // When the original resume is unavailable, only use literal saved fields.
      // Packed quote offsets require the matching resume and must never become text.
      const evidence=session?.userEvidence??snapshot.userEvidence??[];
      const questions=(session?.committedAnalysis??snapshot.analysis)?.systemFollowUps??[];
      return evidence.filter(answer=>typeof answer.id==='string'&&Array.isArray(answer.related_requirement_ids)&&
        answer.related_requirement_ids.every(id=>typeof id==='string')&&isReusableDirectAnswer(answer)).map(answer=>{
        const question=questions.find(q=>typeof q.id==='string'&&q.id===answer.follow_up_id)?.question;
        return {question:typeof question==='string'?question:'',origin:{
        kind:'job-analysis',workspaceId:null,historyScope:scope,historyId:id,historyFingerprint:found.fingerprint,
        analysisId:id,evidenceId:answer.id,requirementIds:[...answer.related_requirement_ids],originalAnswer:answer.raw_text
        }};
      }).filter(({origin})=>!alreadyArchivedAnswer(state.organization,origin));
    },
    async readOrganizationHistoryJob(key,origin){return organizationHistoryJob(key,await readCoreEnvelope(key),origin);},
    saveOrganization(key,sourceText,candidate,expectedRevision,analysisOrigin,draft){return serializeWrite(async()=>{const state=await readEnvelope(key);if(state.profile.revision!==expectedRevision)throw Error('profile_revision_conflict');if(analysisOrigin){currentAnalysisOrganizationOrigin(state,analysisOrigin,sourceText,await organizationHistoryJob(key,state,analysisOrigin));if(alreadyArchivedAnswer(state.organization,analysisOrigin))throw Error('organization_origin_changed');}if(draft&&Object.hasOwn(draft,'generation')&&draft.generation!==(state.organizationGeneration??0))throw Error('profile_revision_conflict');const proposal=organizationProposal(state.profile,sourceText,candidate,undefined,analysisOrigin,analysisOrigin?undefined:draft?.mode);state.organization??=[];attachOrganizationDraft(proposal,state.organization,draft,state.retiredOrganizationDrafts);state.organization.push(proposal);await atomicWrite(key,state);return proposal;});},
    editOrganization(key,input){return serializeWrite(async()=>{const before=await readEnvelope(key);
      if(['readImportCheckpoint','saveImportCheckpoint','saveDescriptionCheckpoint','discardImportCheckpoint','finishManualCheckpoint'].includes(input.action)){
        const previous=before.profile;
        const change=importCheckpointAction(before,input);
        if(input.action==='finishManualCheckpoint'){
          const profile=change.state.profile;change.state.profile=previous;
          reconcileRoleDirections(change.state.roles,profile);reconcileWorkspaceFacts(change.state,profile);change.state.profile=profile;
        }
        if(change.state)await atomicWrite(key,change.state,before[workflowToken]);return change.result;
      }
      const origin=input.action==='confirm'?before.organization?.find(row=>row.id===input.id)?.analysisOrigin:null;
      const edited=applyOrganization(before,input,undefined,await organizationHistoryJob(key,before,origin));const profile=edited.state.profile;if(input.action!=='discardDraft'){edited.state.profile=before.profile;reconcileWorkspaceFacts(edited.state,profile);edited.state.profile=profile;}await atomicWrite(key,edited.state,before[workflowToken]);return edited.result;});},
    snapshot(key) { return serializeWrite(() => hybrid.read(key)); },
    snapshotWorkflow(key,input){return serializeWrite(async()=>{const value=await readEnvelope(key,input),{[workflowToken]:_token,...plain}=value;return plain;});},
    readMatchingJobs(key,ids,scope){
      return serializeWrite(()=>hybrid.use(key,db=>ids.map(id=>{
        const job=db.get(id);if(!job||!scope)return job;
        if(job.status==='ignored')return null;
        if(scope==='all')return job;
        const state=jobUserState(job,db.context(id));return (scope==='saved'?state.favorite:state.inMyJobs)?job:null;
      })));
    },
    async readMatchingScope(key,criteria,window,signal){await serializeWrite(()=>hybrid.use(key,()=>true));return hybrid.readMatchingScope(key,criteria,window,signal);},
    visitJobOpportunities(key,visitor,options){return serializeWrite(()=>hybrid.use(key,db=>db.visitJobs(visitor,options)));},
    automationJobSummary(key,type,args,now,timeZone){return serializeWrite(()=>hybrid.use(key,db=>db.automationJobSummary(type,args,now,timeZone)));},
    readMailJobRows(key,mail,workspaces=[],excludedOpportunityIds=new Set()){return serializeWrite(()=>{if(!isRecruitmentMail(mail))return [];const content=currentMailText(mail.body).normalize('NFKC').toLowerCase().replace(/\s+/g,'');return hybrid.use(key,db=>db.findMailJobs(content,row=>!excludedOpportunityIds.has(row.id)&&!!mailJobEvidence(mail,row),workspaces.filter(row=>mailJobEvidence(mail,row))));});},
    async readIndependentResumes(key){const state=await readCompactView(key);return {library:state.resumeLibrary??null,legacyAvailable:!!(state.career?.generalResume?.variant||state.career?.generalResume?.resumeEditorDraft||state.workspaces.some(w=>w.variant||w.resumeEditorDraft)),profile:state.profile,availableExperiences:availableResumeFacts(state.profile),jobs:resumeJobOptions(state),history:state.career?.resumes??[]};},
    async readResumeJobEntry(key,jobKey,options){return readResumeJobEntry(await readJobView(key,jobKey),jobKey,options);},
    editIndependentResume(key,input){return serializeWrite(async()=>{const state=await readEnvelope(key,input),result=editIndependentResume(state,input);if(!result.linkedJobKey)await atomicWrite(key,{...state,resumeLibrary:result.library});return result;});},
    saveResumeOptimization(key,proposal){return serializeWrite(async()=>{const state=await readEnvelope(key,proposal);if((proposal.mode==='job_materials'?jobMaterialsContext:optimizationContext)(state,proposal.sourceId,proposal.jobKey).fingerprint!==proposal.fingerprint)throw Error('resume_optimization_stale');state.resumeLibrary.optimizations??=[];const index=state.resumeLibrary.optimizations.findIndex(p=>p.id===proposal.id);
      if(index<0)state.resumeLibrary.optimizations.push(proposal);
      else{
        const old=state.resumeLibrary.optimizations[index];
        const byId=new Map(proposal.suggestions.map(b=>[b.bulletId,b.after]));
        if(!old.pending||old.fingerprint!==proposal.fingerprint||old.suggestions.some(b=>byId.get(b.bulletId)!==b.after))throw Error('resume_optimization_stale');
        state.resumeLibrary.optimizations[index]=proposal;
      }validateResumeLibrary(state.resumeLibrary);await atomicWrite(key,state);return proposal;});},
    recordResumeSubmission(key,input){return serializeWrite(async()=>{
      const state=await readEnvelope(key,input),item=state.resumeLibrary?.items.find(r=>r.id===input.id),job=managedJobs(state).find(j=>j.key===input.jobKey),w=job?.workspace;
      if(!item||item.revision!==input.expectedRevision)throw Error('resume_revision_conflict');
      if(!w||!item.jobKeys.includes(input.jobKey))throw Error('resume_job_selection_required');
      const old=state.applications.find(a=>a.job_workspace_id===w.id);
      if((old?.revision??0)!==input.applicationRevision||w.updated_at!==input.workspaceUpdatedAt)throw Error('resume_submission_conflict');
      if(old?.submitted_resume_snapshot||old?.applied_at||old&&!['following','preparing'].includes(old.status))throw Error('resume_submission_already_recorded');
      const selected=item.versions?.find(v=>v.id===input.versionId);if(!selected)throw Error('resume_version_not_found');
      const saved={id:selected.id,sourceVariantId:item.id,sourceVariantRevision:selected.revision,content:selected.document,contentHash:digest(JSON.stringify(selected.document))};
      const app=old??startApplication(w),next=editApplication(app,w,state.profile,{application_id:app.id,job_workspace_id:w.id,expected_revision:app.revision,expected_workspace_updated_at:w.updated_at,operation:'status',data:{status:'applied',resume_choice:'saved',saved_resume_id:saved.id,applied_at:input.appliedAt,channel:input.channel}},undefined,saved);
      state.applications=old?state.applications.map(a=>a.id===old.id?next:a):[...state.applications,next];await atomicWrite(key,state);return next;
    });},
    async readResumeEditor(key,id){
      const state=await readCoreEnvelope(key),general=id===null,w=general?{scope:'general',id:null,...state.career?.generalResume}:state.workspaces.find(w=>w.id===id);if(!w)throw Error('job_workspace_not_found');
      const variant=editorVariant(state.profile,w);if(general)variant.scope='general';
      return {scope:general?'general':'job',workspace:general?null:{id:w.id,title:w.title,company:w.company,jdText:w.confirmed_job_text,opportunityVersion:w.origin_opportunity_version??null},profile:state.profile,
        variant,draft:w.resumeEditorDraft??null,sharedBasics:sharedResumeBasics(state.profile),
        availableExperiences:availableResumeFacts(state.profile),history:(state.career?.resumes??[]).filter(r=>r.workspaceId===id),
        otherResumes:(state.career?.resumes??[]).filter(r=>r.workspaceId!==id).map(r=>({id:r.id,name:r.name})),
        expectedRevision:w.variant?.revision??0,analysisReady:!!w.job&&!w.job.session.committedAnalysis.stale};
    },
    editResumeEditor(key,id,input){return serializeWrite(async()=>{
      const state=await readEnvelope(key),general=id===null,w=general?{scope:'general',id:null,...state.career?.generalResume}:state.workspaces.find(w=>w.id===id);if(!w)throw Error('job_workspace_not_found');
      if(input.expectedRevision!==(w.variant?.revision??0)||input.profileRevision!==state.profile.revision)throw Error('variant_revision_conflict');
      if(input.operation==='shared'){
        let profile=applyProfileEdit(state.profile,'set_personal_information',input.personal);
        if(!Array.isArray(input.education)||input.education.length>30)throw Error('invalid_resume_editor');
        for(const e of input.education){if(e.id&&!profile.experiences.some(x=>x.id===e.id&&x.kind==='education'))throw Error('resume_sources_changed');profile=applyProfileEdit(profile,e.id?'edit_experience':'add_experience',{...(e.id?{experienceId:e.id}:{}),title:e.title,kind:'education',details:e.details});}
        // Existing shared data path: no archive or submitted snapshot is rewritten.
        reconcileWorkspaceFacts(state,profile);state.profile=profile;await atomicWrite(key,state);return {profile,sharedBasics:sharedResumeBasics(profile)};
      }
      if(!['draft','save','copy'].includes(input.operation))throw Error('invalid_resume_editor');
      if(input.expectedDraftRevision!==(w.resumeEditorDraft?.revision??0))throw Error('resume_draft_conflict');
      let value=input.document;
      if(input.operation==='copy'){const saved=state.career?.resumes.find(r=>r.id===input.resumeId);if(!saved)throw Error('career_item_not_found');value=copyHistoricalResume(saved,state.profile,w);}
      const variant=validateEditorDocument(value,state.profile,w,{formal:input.operation==='save'});
      const draft={revision:(w.resumeEditorDraft?.revision??0)+1,baseVariantRevision:w.variant?.revision??0,document:variant,updatedAt:new Date().toISOString()};
      let resume=null;
      if(input.operation==='save'){
        const career=structuredClone(state.career??emptyCareer());state.career=career;
        const remember=workspace=>{const r=archiveResume(state,workspace,input.name);if(!career.resumes.some(x=>x.id===r.id))career.resumes.push(r);return r;};
        if(['reviewed','saved'].includes(w.variant?.status))remember(w);
        variant.id=w.variant?.id??variant.id;variant.revision=(w.variant?.revision??0)+1;variant.status=input.reviewed===true?'reviewed':'saved';
        w.variant=variant;resume=remember(w);
        if(!general)career.resumeLinks=[...career.resumeLinks.filter(r=>r.workspaceId!==id),{workspaceId:id,resumeId:resume.id,jdHash:digest(w.confirmed_job_text)}];
        delete w.resumeEditorDraft;validateCareer(career);
      }else w.resumeEditorDraft=draft;
      w.updated_at=new Date().toISOString();if(general){state.career??=emptyCareer();state.career.generalResume={variant:w.variant??null,...(w.resumeEditorDraft?{resumeEditorDraft:w.resumeEditorDraft}:{}),updatedAt:w.updated_at};}await atomicWrite(key,state);
      return {variant,expectedRevision:w.variant?.revision??0,draft:input.operation==='save'?null:draft,resume};
    });},
    readMailOnOpen,
    setMailOnOpen(key,input){return serializeWrite(async()=>{
      if(input?.confirmed!==true||typeof input.enabled!=='boolean'||typeof input.accountId!=='string'||!input.accountId)throw Error('assistant_invalid_input');
      const accounts=(await readCoreEnvelope(key,['assistantData'])).assistantData?.accounts??[];
      const account=accounts.find(a=>a.id===input.accountId&&a.active);
      if(!account)throw Error('mail_account_required');
      const bindings=await readMailBindings(key),binding=mailBinding(account);
      if(input.enabled)bindings.add(binding);else bindings.delete(binding);
      await writeMailBindings(key,bindings);
      return {accountId:account.id,enabled:input.enabled};
    });},
    readPoolNotification(key){
      return hybrid.readBase(key,[],({opportunityDiscovery:s})=>poolNotification(s?.lastResult)??poolNotification(s?.previousPoolNotification));
    },
    readNotificationSettings,
    readNotificationInView,
    readNotificationDisposition,
    editNotificationDisposition(key,input){
      const {action,ids}=input??{};
      if(!input||Object.keys(input).some(name=>!['action','ids'].includes(name))||!['read','clear'].includes(action)
        ||!Array.isArray(ids)||!ids.length||ids.length>256||!ids.every(validNotificationId))throw Error('assistant_invalid_input');
      const write=serializeWrite(async()=>{
        const before=await readNotificationDisposition(key);
        const read=new Set(before.readIds),cleared=new Set(before.clearedIds);
        for(const id of ids){
          if(action==='clear'){cleared.add(id);read.delete(id);}
          else if(!cleared.has(id))read.add(id);
        }
        const disposition={readIds:[...read],clearedIds:[...cleared]};
        if(read.size!==before.readIds.length||cleared.size!==before.clearedIds.length){
          await writeJsonFile(notificationDispositionPath(key),disposition);
        }
        return {ok:true,disposition};
      });
      pendingNotificationWrites.add(write);
      const release=()=>pendingNotificationWrites.delete(write);
      void write.then(release,release);
      return write;
    },
    waitForNotificationWrites:()=>Promise.allSettled([...pendingNotificationWrites]),
    rememberNotificationInView(key,input){
      const {ids}=input??{};
      if(!Array.isArray(ids)||ids.length>128||!ids.every(validNotificationId))throw Error('assistant_invalid_input');
      return serializeWrite(async()=>{
        const before=await readNotificationInView(key),merged=new Set([...before,...ids]);
        if(merged.size!==before.length)await writeJsonFile(notificationInViewPath(key),[...merged]);
        return {ok:true};
      });
    },
    setNotificationSetting(key,input){return serializeWrite(async()=>{
      const {kind,enabled}=input??{};
      if(!notificationKinds.includes(kind)||typeof enabled!=='boolean')throw Error('assistant_invalid_input');
      const settings=await readNotificationSettings(key);
      if(enabled)delete settings[kind];else settings[kind]=false;
      await writeJsonFile(notificationPath(key),settings);
      return {settings};
    });},
    async readCalendarNotifications(key,now){return calendarNotifications(calendarEntries(migrateEnvelope(await readCompactView(key))),now);},
    readAgent(key){return hybrid.readBase(key,['agent'],state=>state.agent??emptyAgent());},
    editAgent(key,edit,{allowUnchanged=false}={}){
      return serializeWrite(async()=>{
        const state=await readEnvelope(key),current=state.agent??emptyAgent(),updated=edit(structuredClone(current));
        if(allowUnchanged&&updated===undefined)return current;
        const agent=validateAgent(updated);await atomicWrite(key,{...state,agent});return agent;
      });
    },
    async readCareerNotes(key,{compact=false,jobKey}={}){const state=compact?await readCompactView(key,jobKey):await hybrid.read(key);return {jobs:state.workspaces.map(w=>({opportunity:{id:w.origin_opportunity_id},workspace:{id:w.id}})),career:{notes:state.career?.notes??[],todos:(state.career?.todos??[]).map(t=>({id:t.id,sourceNoteId:t.sourceNoteId}))},...(compact?{noteJobsScoped:true}:{}),noteJobs:careerNoteJobOptions(state)};},
    async readCareer(key){const state=migrateEnvelope(await readJobView(key));return {jobs:jobsWithResumeStatus(state),career:state.career??emptyCareer(),calendar:calendarEntries(state),noteJobsScoped:true,noteJobs:careerNoteJobOptions(state),workspaces:state.workspaces};},
    async readCareerResources(key,jobKey,stageId,mailId){return careerResources(migrateEnvelope(await readJobView(key,jobKey)),jobKey,stageId,mailId);},
    readPoolApplication(key,id){return serializeWrite(async()=>{
      const state=await readJobView(key,id),job=state.jobOpportunities.find(row=>row.id===id);
      if(!job)throw Error('career_job_not_found');
      return poolApplicationState(state.applications.find(app=>app.job_workspace_id===job.metadata.workspaceId));
    });},
    editCareer(key,input,guard=()=>{}){return serializeWrite(async()=>{
      let state=migrateEnvelope(await readEnvelope(key,[input,guard.jobReferences]));
      guard(state);
      const receipt=mutationReceipt(state,input);if(receipt)return receipt.result;
      const commit=async(updated,result=null)=>{rememberMutation(updated,input,result);await atomicWrite(key,updated);return result;};
      if(input?.operation==='stage_times'){state.career=saveStageTimes(state,input.jobKey,input.changes);return commit(state,{saved:true});}
      if(input?.kind==='calendar'){const career=editCalendarEntry(state,input);return commit({...state,career},{calendarId:input.id});}
      if(['notes','todos'].includes(input?.kind)){
        const career=editCareerItem(state,input.kind,input),item=input.id?career[input.kind].find(row=>row.id===input.id):career[input.kind].at(-1);
        return commit({...state,career},input.kind==='notes'&&['save','appearance'].includes(input.operation)?{note:item}:input.kind==='todos'&&input.operation==='save'?{calendarId:'todo:'+item.id}:null);
      }
      if(['record_pool_application','undo_pool_application'].includes(input?.operation)){
        if(typeof input.jobKey!=='string'||!/^o:[a-f0-9-]{36}$/i.test(input.jobKey))throw Error('invalid_career_input');
        const job=state.jobOpportunities.find(item=>item.id===input.jobKey.slice(2));
        if(!job)throw Error('career_job_not_found');
        let workspace=state.workspaces.find(w=>w.id===job.metadata.workspaceId);
        const existing=workspace?state.applications.find(app=>app.job_workspace_id===workspace.id):null;
        const mark=input.operation==='record_pool_application', facts=opportunityView(job);
        const previous=state.jobOpportunityContexts.find(c=>c.jobOpportunityId===job.id);
        if(mark&&!workspace){
          // This is a tracking-only workspace; use the factual title when the source has no JD text.
          workspace=workspaceRecord({jdText:facts.normalizedContent||facts.title,title:facts.title,company:facts.company,location:facts.location,
            source_url:facts.sourceUrl,origin:{origin_opportunity_id:job.id,origin_opportunity_version:facts.contentVersion,origin_opportunity_hash:facts.contentHash}});
          state={...state,workspaces:[...state.workspaces,workspace],jobOpportunities:state.jobOpportunities.map(item=>item.id===job.id?transitionJobOpportunity(item,'converted',workspace.id):item)};
        }
        if(!workspace)throw Error('application_revision_conflict');
        const url=mark?applicationURL(facts.sourceUrl):null;
        if(mark&&!url)throw Error('invalid_application_input');
        const next=editPoolApplication(existing,workspace,state.profile,{operation:input.operation,expectedRevision:input.expectedRevision,
          channel:facts.sourceType==='manual'?'其他':/boss|liepin|zhaopin|51job|lagou|猎聘|智联|前程无忧|拉勾/i.test([facts.source,facts.sourceName].join(' '))?'招聘平台':'官网',url});
        if(next===existing)return {application:poolApplicationState(next),inMyJobs:jobUserState(job,previous).inMyJobs};
        state.applications=[...state.applications.filter(app=>app.job_workspace_id!==workspace.id),next];
        if(mark)state.jobOpportunityContexts=[...state.jobOpportunityContexts.filter(c=>c.jobOpportunityId!==job.id),editJobContext(previous,job.id,{inMyJobs:true})];
        return commit(state,{application:poolApplicationState(next),inMyJobs:mark||jobUserState(job,previous).inMyJobs});
      }
      if(input?.operation==='set_managed'){
        if(typeof input.inMyJobs!=='boolean')throw Error('invalid_career_input');
        const row=managedJobs(state,{includeRemoved:true}).find(j=>j.key===input.jobKey);
        if(!input.inMyJobs&&input.confirmed!==true){
          if(input.reversibleOnly!==true)throw Error('invalid_career_input');
          if(!row?.canRemoveFromPool)return {requiresConfirmation:true};
        }
        if(!row)throw Error('career_job_not_found');
        if(row.opportunity){await hybrid.use(key,db=>db.editContext(row.opportunity.id,{inMyJobs:input.inMyJobs}));return{managed:input.inMyJobs};}
        const hidden=new Set(state.career?.hiddenWorkspaceIds??[]);if(input.inMyJobs)hidden.delete(row.workspace.id);else hidden.add(row.workspace.id);state={...state,career:{...(state.career??emptyCareer()),hiddenWorkspaceIds:[...hidden]}};validateCareer(state.career);await atomicWrite(key,state);return{managed:input.inMyJobs};
      }
      if(!['prepare','draft','archive','link_resume','open_editor'].includes(input?.operation))throw Error('invalid_career_input');
      let row=careerJob(state,input.jobKey),workspace=row.workspace;
      if(!workspace){
        if(input.confirmed!==true)throw Error('jd_confirmation_required');
        const job=opportunityView(row.opportunity);
        workspace=workspaceRecord({jdText:job.normalizedContent,title:job.title,company:job.company,location:job.location,source_url:job.sourceUrl,
          origin:{origin_opportunity_id:job.id,origin_opportunity_version:job.contentVersion,origin_opportunity_hash:job.contentHash}});
        state={...state,workspaces:[...state.workspaces,workspace],jobOpportunities:state.jobOpportunities.map(item=>item.id===job.id?transitionJobOpportunity(item,'converted',workspace.id):item)};
      }
      const career=structuredClone(state.career??emptyCareer());state={...state,career};
      const remember=variantWorkspace=>{const saved=archiveResume(state,variantWorkspace,input.name);if(!career.resumes.some(r=>r.id===saved.id))career.resumes.push(saved);return saved;};
      if(input.operation==='prepare'){
        const existing=state.applications.find(app=>app.job_workspace_id===workspace.id);
        if((input.initialPlan||input.initialJourney)&&existing)throw Error('application_revision_conflict');
        if(!existing){let app=startApplication(workspace,undefined,input.initialPlan||input.initialJourney?'following':'preparing');
          if(input.initialPlan||input.initialJourney){const link=career.resumeLinks.find(row=>row.workspaceId===workspace.id),resume=link?.jdHash===digest(workspace.confirmed_job_text)?career.resumes.find(row=>row.id===link.resumeId):null;
            const {stage_times,...journey}=input.initialJourney??{};
            app=editApplication(app,workspace,state.profile,{application_id:app.id,job_workspace_id:workspace.id,expected_revision:app.revision,expected_workspace_updated_at:workspace.updated_at,operation:input.initialJourney?'journey':'progress_plan',data:input.initialJourney?journey:input.initialPlan},undefined,resume);
          }
          state.applications=[...state.applications,app];if(input.initialJourney?.stage_times)state.career=saveStageTimes(state,input.jobKey,input.initialJourney.stage_times);
        }
      }
      let saved;
      if(input.operation==='draft'){
        if(workspace.variant)remember(workspace);
        workspace={...workspace,variant:factualDraft(state.profile,workspace,input.selection),updated_at:new Date().toISOString()};
        state.workspaces=state.workspaces.map(w=>w.id===workspace.id?workspace:w);saved=remember(workspace);
      }
      if(input.operation==='archive')saved=remember(workspace);
      if(input.operation==='link_resume'){
        if(Object.hasOwn(input,'expectedResumeId')&&(input.expectedResumeId!==(career.resumeLinks.find(l=>l.workspaceId===workspace.id)?.resumeId??null)||input.expectedWorkspaceUpdatedAt!==(row.workspace?.updated_at??null)))throw Error('career_revision_conflict');
        if(input.sourceWorkspaceId){const source=state.workspaces.find(w=>w.id===input.sourceWorkspaceId);if(!source?.variant)throw Error('variant_required');saved=remember(source);}
        else saved=career.resumes.find(r=>r.id===input.resumeId);
        if(!saved)throw Error('career_item_not_found');
      }
      if(saved)career.resumeLinks=[...career.resumeLinks.filter(r=>r.workspaceId!==workspace.id),{workspaceId:workspace.id,resumeId:saved.id,jdHash:digest(workspace.confirmed_job_text)}];
      validateCareer(career);return commit(state,{workspaceId:workspace.id,resumeId:saved?.id??null});
    });},
    replaceSnapshot(key, value) { return serializeWrite(() => hybrid.replace(key,value)); },
    rawSnapshot(key) { return serializeWrite(()=>hybrid.raw(key)); },
    rawBaseSnapshot(key){return serializeWrite(()=>hybrid.rawBase(key));},
    snapshotBase(key){return serializeWrite(()=>readStateEnvelope(key));},
    exportJobDatabaseSnapshot(key,path){return serializeWrite(async()=>{const state=await readStateEnvelope(key),counts=await hybrid.use(key,async db=>{const counts=db.archiveCounts([...(state.discovery.saved??[]),...(state.discovery.latest?.results??[])].map(r=>r.id));await db.backupTo(path);return counts;});return {state,counts};});},
    replaceDatabaseSnapshot(key,path,state){return serializeWrite(()=>hybrid.replaceDatabase(key,path,state));},
    async queryCompanyOpportunities(key,params,{signal,...options}={}){
      const view=options.companySummary||options.companyJobs||options.companyDirectory;
      const result=await readPool(key,params,options,signal,(query,settings,summary)=>view?
        [query,options.companyDirectory?options:{...settings,...summary}]:
        hybrid.use(key,db=>db.queryCompanies(query,settings)));
      return view?hybrid.readCompanyView(key,...result,signal):result;
    },
    waitForCompanyReads:hybrid.waitForCompanyReads,
    async queryRecentOpportunities(key,params,{signal,now,compactFacets}={}){
      const [query,settings]=await readPool(key,params,{now,compactFacets},signal,(...pair)=>pair.slice(0,2));
      return hybrid.readRecentView(key,query,settings,signal);
    },
    queryJobOpportunities(key,params,{signal,...options}={}){
    if(signal&&!signal.aborted&&options.compactFacets)hybrid.warmCompanyReads();
    return readPool(key,params,options,signal,async(query,settings,summary)=>{
      // Keep write ordering, but let the desktop main loop serve other UI work during large interactive reads.
      const interactive=signal&&!['saved','my_jobs'].includes(query?.get('userState'));
      const view=await hybrid.use(key,db=>interactive&&db.largePool()?null:db.query(query,settings));
      const result=view??await hybrid.readRecentView(key,query,settings,signal);
      if(settings.includeAnnouncements)result.announcementCount=summary.announcementCount;
      return settings.metricsOnly||result.riskHints?result:{...result,...jobPoolSignals(result.items,settings)};
    });},
    async readPoolMatchProgress(key,id){
      const state=await readCoreEnvelope(key),record=state.globalMatches?.find(r=>r.id===id);
      return record?scopeSummary(record,'match:'+id):null;
    },
    async readPoolMatchAssessment(key,params,id){return poolAssessment(await readCoreEnvelope(key),poolSelection(params).scope,id);},
    countDiscoverySourceJobs(key,sourceId){return serializeWrite(()=>hybrid.use(key,db=>db.countSourceJobs(sourceId)));},
    readJobOpportunity(key,id) { return serializeWrite(()=>hybrid.use(key,db=>db.get(id))); },
    updateRecruitmentVerification(key,id,observation,identity,signal) {
      return serializeWrite(()=>hybrid.use(key,db=>{signal?.throwIfAborted();return db.updateRecruitmentVerification(id,observation,identity);}));
    },
    readJobOpportunityContext(key,id) { return serializeWrite(()=>hybrid.use(key,db=>db.context(id))); },
    readJobActionPlan(key,id) { return serializeWrite(()=>hybrid.use(key,db=>db.plan(id))); },
    readJobComparison(key,ids) { return serializeWrite(()=>hybrid.use(key,db=>{
      if(!Array.isArray(ids)||ids.length<2||ids.length>4||new Set(ids).size!==ids.length)throw new Error('invalid_job_compare');
      return compareJobOpportunities(ids.map(id=>db.get(id)).filter(Boolean),ids.map(id=>db.context(id)).filter(Boolean),ids);
    })); },
    storageDiagnostics(key,options) { return serializeWrite(()=>hybrid.use(key,db=>db.diagnostics(),options)); },
    async readJobOpportunities(key) { return (await hybrid.read(key)).jobOpportunities; },
    editJobActionPlan(key,id,input) { return serializeWrite(()=>hybrid.use(key,db=>db.editPlan(id,input))); },
    editJobOpportunityContext(key, id, input) { return serializeWrite(async () => {
      const slot=JSON.stringify([key,id]);
      const join=input?.inMyJobs===true&&input.allowUndo===true&&Object.keys(input).length===2;
      const undo=typeof input?.undoJoin==='string'&&Object.keys(input).length===1;
      if(!join&&!undo){
        const changed=await hybrid.use(key,db=>db.editContext(id,input));
        poolJoins.delete(slot);
        return changed;
      }
      const receipt=poolJoins.get(slot);
      if(undo&&(!receipt||receipt.token!==input.undoJoin))throw Error('opportunity_version_conflict');
      // Career data is outside the pool DB. Check inside the same serialized write as membership.
      const base=await hybrid.readBase(key,['assistantData','agent'],withoutHistory);
      const linked=referencedIds(base,true).includes(id);
      return hybrid.use(key,db=>{
        const job=db.get(id),before=db.context(id);
        if(!job)throw Error('job_opportunity_not_found');
        const occupied=linked||job.metadata?.workspaceId||db.plan(id);
        if(undo){
          if(occupied||!before?.inMyJobs||receipt.stamp!==joinStamp(job,before,null))
            throw Error('opportunity_version_conflict');
          const changed=db.editContext(id,{inMyJobs:false});
          poolJoins.delete(slot);
          return changed;
        }
        const wasJoined=jobUserState(job,before).inMyJobs;
        if(wasJoined)return {...before,inMyJobs:true};
        const changed=db.editContext(id,{inMyJobs:true});
        poolJoins.delete(slot);
        if(occupied||!['api','jsonld','html'].includes(job.sourceType)||!job.source||job.source==='manual')return changed;
        if(poolJoins.size>=128)poolJoins.delete(poolJoins.keys().next().value);
        const token=randomUUID();
        poolJoins.set(slot,{token,stamp:joinStamp(job,changed,null)});
        return {...changed,joinReceipt:token};
      });
    }); },
    saveJobOpportunities(key, items, options) { return serializeWrite(async () => {
      validateJobOpportunities(items);
      if (items.some(item => item.status !== 'discovered')) throw new Error('invalid_job_opportunity');
      return hybrid.use(key,db=>db.insertMany(items,options));
    }); },
    editJobOpportunity(key, id, status) { return serializeWrite(async () => {
      return hybrid.use(key,db=>db.editStatus(id,status));
    }); },
    updateJobOpportunity(key,id,input){return serializeWrite(()=>hybrid.use(key,db=>db.updateFacts(id,input)));},
    deleteJobOpportunity(key, id) { return serializeWrite(async () => {
      return hybrid.use(key,db=>db.delete(id));
    }); },
    convertJobOpportunity(key, id, { confirmed, jdText, useStoredContent = false } = {}) { return serializeWrite(async () => {
      if (confirmed !== true || (useStoredContent!==true&&(typeof jdText!=='string'||!jdText.trim()))) throw new Error('jd_confirmation_required');
      const current = migrateEnvelope(await readEnvelope(key,id)), item = current.jobOpportunities.find(row => row.id === id);
      if (!item) throw new Error('job_opportunity_not_found');
      const analysisContent=useStoredContent===true?item.normalizedContent:jdText;
      if(typeof analysisContent!=='string'||!analysisContent.trim())throw new Error('jd_confirmation_required');
      const existing = current.workspaces.find(row => row.id === item.metadata.workspaceId);
      if (existing) return existing;
      const workspace = workspaceRecord({ jdText:analysisContent, title: item.title, company: item.company, location: item.location, source_url: item.sourceUrl,
        origin: { origin_opportunity_id: item.id,origin_opportunity_version:opportunityView(item).contentVersion,
          origin_opportunity_hash:opportunityView(item).contentHash } });
      const next = transitionJobOpportunity(item, 'converted', workspace.id);
      await atomicWrite(key, { ...current, workspaces: [...current.workspaces, workspace],
        jobOpportunities: current.jobOpportunities.map(row => row.id === id ? next : row) }); return workspace;
    }); },
    async readApplications(key) { return (await readCoreEnvelope(key)).applications; },
    startApplication(key,workspaceId) { return serializeWrite(async()=>{
      const current=await readEnvelope(key), workspace=current.workspaces.find(w=>w.id===workspaceId);
      if(!workspace) throw new Error('job_workspace_not_found');
      const existing=current.applications.find(a=>a.job_workspace_id===workspaceId); if(existing) return existing;
      const app=startApplication(workspace); await atomicWrite(key,{...current,applications:[...current.applications,app]}); return app;
    }); },
    editApplication(key,input,guard=()=>{}) { return serializeWrite(async()=>{
      const current=await readEnvelope(key,[input,guard.jobReferences]), app=current.applications.find(a=>a.id===input.application_id);
      guard(current);
      const receipt=mutationReceipt(current,input);if(receipt){if(!app)throw Error('application_workspace_conflict');return {...app,...(receipt.result?.eventId?{saved_event_id:receipt.result.eventId}:{})};}
      const workspace=current.workspaces.find(w=>w.id===input.job_workspace_id);
      if(!app||!workspace||app.job_workspace_id!==workspace.id) throw new Error('application_workspace_conflict');
      if(input.expected_revision!==app.revision||input.expected_workspace_updated_at!==workspace.updated_at) throw new Error('application_revision_conflict');
      const link=current.career?.resumeLinks.find(row=>row.workspaceId===workspace.id);
      const saved=link?.jdHash===digest(workspace.confirmed_job_text)?current.career?.resumes.find(row=>row.id===link.resumeId):null;
      const {stage_times,...journey}=input.operation==='journey'?input.data??{}:{};
      const next=input.operation==='delete'?null:editApplication(app,workspace,current.profile,input.operation==='journey'?{...input,data:journey}:input,undefined,saved);
      const updated={...current,applications:current.applications.flatMap(a=>a.id!==app.id?[a]:next?[next]:[])};
      if(stage_times){const row=managedJobs(updated,{includeRemoved:true}).find(j=>j.workspace?.id===workspace.id);if(!row)throw Error('career_job_not_found');updated.career=saveStageTimes(updated,row.key,stage_times);}
      const eventId=input.operation==='add_event'?next.events.at(-1).id:input.operation==='edit_event'?input.data.event_id:null;
      rememberMutation(updated,input,eventId?{eventId}:null);await atomicWrite(key,updated); return input.mutationId&&eventId?{...next,saved_event_id:eventId}:next;
    }); },
    async readDiscovery(key) { return (await readCoreEnvelope(key)).discovery; },
    commitSearch(key, latest) { return serializeWrite(async () => {
      const current = await readEnvelope(key);
      const previous = [...current.discovery.saved, ...(current.discovery.latest?.results ?? [])];
      const results = latest.results.map((item) => {
        const old = previous.find((row) => row.id === item.id || row.canonical_url === item.canonical_url);
        const converted = current.workspaces.find((row) => row.origin_opportunity_id === (old?.id ?? item.id));
        return { ...item, ...(old ? { id: old.id, saved: old.saved, created_at: old.created_at } : {}),
          converted_workspace_id: converted?.id ?? null };
      });
      const discovery = validateDiscovery({ ...current.discovery, latest: { ...latest, results } });
      await atomicWrite(key, { ...current, discovery }); return discovery;
    }); },
    editOpportunity(key, id, operation, value) { return serializeWrite(async () => {
      const current = await readEnvelope(key), discovery = current.discovery;
      const existing = [...discovery.saved, ...(discovery.latest?.results ?? [])].find((row) => row.id === id);
      if (!existing) throw new Error("opportunity_not_found");
      let item;
      if (operation === "save") item = { ...existing, saved: true };
      else if (operation === "delete") item = { ...existing, saved: false };
      else if (operation === "preview") {
        const known = Object.fromEntries(Object.entries(value).filter(([field, data]) =>
          data != null || !["title", "company", "location", "employment_type", "published_at", "published_at_source"].includes(field)));
        item = { ...existing, ...known, fetched_url: value.source_url, source_url: existing.source_url,
          canonical_url: existing.canonical_url, saved: existing.saved };
      }
      else if (operation === "unavailable") item = { ...existing, job_text_status: "unavailable" };
      else throw new Error("invalid_opportunity_operation");
      item.updated_at = new Date().toISOString();
      const next = validateDiscovery({ ...discovery,
        saved: discovery.saved.filter((row) => row.id !== id).concat(item.saved ? [item] : []),
        latest: discovery.latest ? { ...discovery.latest, results: discovery.latest.results.map((row) => row.id === id ? item : row) } : null });
      await atomicWrite(key, { ...current, discovery: next }); return { discovery: next, opportunity: item };
    }); },
    convertOpportunity(key, id, confirmedText, metadata = {}) { return serializeWrite(async () => {
      const current = migrateEnvelope(await readEnvelope(key));
      const opportunity = [...current.discovery.saved, ...(current.discovery.latest?.results ?? [])].find((row) => row.id === id);
      if (!opportunity) throw new Error("opportunity_not_found");
      const existing = current.workspaces.find((row) => row.id === opportunity.converted_workspace_id || row.origin_opportunity_id === id);
      if (existing) return existing;
      const workspace = workspaceRecord({ jdText: confirmedText, title: metadata.title ?? opportunity.title ?? "", company: metadata.company ?? opportunity.company ?? "",
        location: opportunity.location || "",
        roleDirectionContext: opportunity.role_direction_id ? { id: opportunity.role_direction_id, name: opportunity.role_direction_name } : null,
        origin: { origin_opportunity_id: id, source_url: opportunity.source_url, confirmed_job_text: confirmedText,
          ...(metadata.title !== undefined || metadata.company !== undefined ? { metadata_source: "user_edit" } : {}) } });
      const nextOpportunity = { ...opportunity, converted_workspace_id: workspace.id, job_text_status: "confirmed", updated_at: new Date().toISOString() };
      const discovery = { ...current.discovery, saved: current.discovery.saved.map((row) => row.id === id ? nextOpportunity : row),
        latest: current.discovery.latest ? { ...current.discovery.latest, results: current.discovery.latest.results.map((row) => row.id === id ? nextOpportunity : row) } : null };
      // Both sides of conversion are committed in the existing one-file atomic transaction.
      await atomicWrite(key, { ...current, discovery, workspaces: [...current.workspaces, workspace] }); return workspace;
    }); },
    async readRoles(key) { return (await readCoreEnvelope(key)).roles; },
    commitExploration(key, latest, expectedSnapshot) { return serializeWrite(async () => {
      const current = await readEnvelope(key);
      if (explorationSnapshot(current.profile) !== expectedSnapshot) throw new Error("profile_revision_conflict");
      const roles = validateRoleState({ ...current.roles, latest });
      await atomicWrite(key, { ...current, roles }); return roles;
    }); },
    editRoles(key, operation, data) { return serializeWrite(async () => {
      const current = await readEnvelope(key);
      const roles = editRoleState(current.roles, operation, data);
      await atomicWrite(key, { ...current, roles }); return roles;
    }); },
    // Persist migration under the same atomic write lock before exposing multi-job operations.
    migrate(key) { return serializeWrite(async () => {
      const ready=await readCoreEnvelope(key);if(ready.workspaceMigration)return ready.workspaces;
      const current = migrateEnvelope(await readEnvelope(key)); await atomicWrite(key, current); return current.workspaces;
    }); },
    async readWorkspaces(key) { return (await readCoreEnvelope(key)).workspaces; },
    async readWorkspace(key, id) {
      const item = (await readCoreEnvelope(key)).workspaces.find((item) => item.id === id);
      if (!item) throw new Error("job_workspace_not_found"); return item;
    },
    createWorkspace(key, input) { return serializeWrite(async () => {
      const current = migrateEnvelope(await readEnvelope(key));
      const item = workspaceRecord(input);
      await atomicWrite(key, { ...current, workspaces: [...current.workspaces, item] }); return item;
    }); },
    editWorkspace(key, id, input) { return serializeWrite(async () => {
      const current = await readEnvelope(key), existing = current.workspaces.find((item) => item.id === id);
      if (!existing) throw new Error("job_workspace_not_found");
      const fields = ["title", "company", "location"];
      for (const field of fields) if (input[field] !== undefined && (typeof input[field] !== "string" || input[field].length > 200)) throw new Error("invalid_job_workspace");
      if (input.jdText !== undefined && (input.confirmed !== true || typeof input.jdText !== "string" || !input.jdText.trim() || input.jdText.length > 100000)) throw new Error("jd_confirmation_required");
      const next = { ...existing, updated_at: new Date().toISOString(), metadata_source: "user_edit" };
      for (const field of fields) if (input[field] !== undefined) next[field] = input[field].trim();
      if (input.jdText !== undefined && input.jdText !== existing.confirmed_job_text) {
        next.jdText = input.jdText; next.confirmed_job_text = input.jdText;
        if (next.job) next.job.session.committedAnalysis.stale = true;
        if (next.variant) next.variant.needsCheck = true;
      }
      await atomicWrite(key, { ...current, workspaces: current.workspaces.map((row) => row.id === id ? next : row) }); return next;
    }); },
    deleteWorkspace(key, id) { return serializeWrite(async () => {
      const current = await readEnvelope(key);
      if (!current.workspaces.some((item) => item.id === id)) throw new Error("job_workspace_not_found");
      if(current.applications.some(a=>a.job_workspace_id===id)) throw new Error('workspace_has_application');
      const unlink = (item) => item.converted_workspace_id === id ? { ...item, converted_workspace_id: null } : item;
      await atomicWrite(key, { ...current, workspaces: current.workspaces.filter((item) => item.id !== id),
        jobOpportunities: current.jobOpportunities.map(item => item.metadata.workspaceId === id ? { ...item, status: 'saved', metadata: {}, updatedAt: new Date().toISOString() } : item),
        discovery: { saved: current.discovery.saved.map(unlink), latest: current.discovery.latest ?
          { ...current.discovery.latest, results: current.discovery.latest.results.map(unlink) } : null },
        ...(id === "legacy" ? { job: null, variant: null } : {}) });
    }); },
    saveWorkspaceRiskReview(key,id,value,{expectedJdHash,expectedOperationId,isCurrent=()=>true}={}){
      return serializeWrite(async()=>{validateStoredAIRisk(value);const current=await readEnvelope(key),item=current.workspaces.find(w=>w.id===id);if(!item)throw Error('job_workspace_not_found');
        if(jdHash(item.confirmed_job_text)!==expectedJdHash)throw Error('workspace_jd_conflict');
        if(!isCurrent()||expectedOperationId!==undefined&&item.aiRiskReview?.operationId!==expectedOperationId)throw Error('superseded_request');
        const next={...item,aiRiskReview:structuredClone(value)};await atomicWrite(key,{...current,workspaces:current.workspaces.map(w=>w.id===id?next:w)});return value;
      });
    },
    saveWorkspaceResource(key, id, field, value, expectedProfileRevision, expectedRevision) {
      return serializeWrite(async () => {
        if (!["job", "variant", "task"].includes(field)) throw new Error("invalid_workspace_resource");
        const current = await readEnvelope(key), item = current.workspaces.find((item) => item.id === id);
        if (!item) throw new Error("job_workspace_not_found");
        if (expectedProfileRevision !== undefined && current.profile.revision !== expectedProfileRevision)
          throw new Error("profile_revision_conflict");
        if (field === "job" && (value?.session?.committedAnalysis?.stageBContractVersion !== "v2" ||
            !Array.isArray(value.sources))) throw new Error("invalid_job");
        if (field === "job" && value.session.committedAnalysis.jdText !== item.confirmed_job_text) throw new Error("workspace_jd_conflict");
        if (field === "variant" && (value?.schemaVersion !== 1 || !Array.isArray(value.experiences))) throw new Error("invalid_variant");
        if (field === "variant" && ((item.variant?.revision ?? 0) !== expectedRevision ||
            value.revision !== expectedRevision + 1)) throw new Error("variant_revision_conflict");
        if(field==='variant'&&item.variant?.status==='reviewed'){
          current.career??=emptyCareer();const saved=archiveResume(current,item);
          if(!current.career.resumes.some(r=>r.id===saved.id))current.career.resumes.push(saved);
        }
        if (field === "task" && (item.task?.task_id ?? null) !== expectedRevision) throw new Error("superseded_task");
        if (field === "task" && (value.job_workspace_id !== id || typeof value.task_id !== "string" ||
            !["pending", "running", "completed", "failed", "interrupted"].includes(value.status))) throw new Error("invalid_task");
        if(field==='job'&&value.session.committedAnalysis.decision&&!value.session.pendingEvidence?.length&&!value.session.error){
          appendHistory(current,workspaceHistory(item,item.job));
          const kind=item.job?.session?.committedAnalysis?.analysisId===value.session.committedAnalysis.analysisId?'update':'analysis';
          appendHistory(current,workspaceHistory(item,value,kind));
        }
        const next = { ...item, [field]: value, updated_at: new Date().toISOString(),
          ...(field==='job'&&item.origin_opportunity_id?{analysisOpportunityBinding:{id:item.origin_opportunity_id,
            version:item.origin_opportunity_version??null,contentHash:item.origin_opportunity_hash??null,
            confirmedJdHash:createHash('sha256').update(item.confirmed_job_text).digest('hex')}}:{}) };
        await atomicWrite(key, { ...current, workspaces: current.workspaces.map((old) => old.id === id ? next : old) });
        return value;
      });
    },
    async readVariant(key) { return (await readCoreEnvelope(key)).variant; },
    readJob(key) { return hybrid.readBase(key,[],state=>state.job); },
    readTask(key,scope,id) { return hybrid.readBase(key,[],state=>selectTask(state,scope,id)); },
    saveTask(key, task, expectedId) {
      return serializeWrite(async () => {
        const current = await readStateEnvelope(key);
        await atomicStateWrite(key, replaceTask(current,task,expectedId));
      });
    },
    save(key, profile, expectedRevision, nextJob, workspaceId,{clearDrafts=false,guard,verify}={}) {
      return serializeWrite(async () => {
        const current = await readEnvelope(key,guard?.jobReferences);
        if (current.profile.revision !== expectedRevision || profile.revision !== expectedRevision + 1) {
          throw new Error("profile_revision_conflict");
        }
        guard?.(current);
        verify?.(current);
        validateProfile(profile);
        reconcileRoleDirections(current.roles, profile);
        reconcileWorkspaceFacts(current, profile);
        const job = workspaceId || nextJob === undefined ? current.job : nextJob;
        let workspaces = current.workspaces;
        if (workspaceId && nextJob !== undefined) {
          if (!workspaces.some((item) => item.id === workspaceId)) throw new Error("job_workspace_not_found");
          if (nextJob?.session?.committedAnalysis?.jdText !== workspaces.find((item) => item.id === workspaceId).confirmed_job_text)
            throw new Error("workspace_jd_conflict");
          workspaces = workspaces.map((item) => item.id === workspaceId ? { ...item, job: nextJob } : item);
        }
        if(clearDrafts){
          delete current.importCheckpoints;
          current.organizationGeneration=profile.revision;
          const pending=(current.organization??[]).filter(p=>p.status==='pending'&&!p.analysisOrigin);
          const removed=new Set(pending.map(p=>p.id));current.organization=(current.organization??[]).filter(p=>!removed.has(p.id));
          current.retiredOrganizationDrafts=[...new Set([...(current.retiredOrganizationDrafts??[]),...pending.flatMap(p=>[p.id,p.draftId].filter(Boolean))])];
        }
        await atomicWrite(key, { ...current, profile, job, workspaces });
        return profile;
      });
    },
    saveVariant(key, variant, expectedRevision, expectedProfileRevision) {
      return serializeWrite(async () => {
        const current = await readEnvelope(key);
        if (current.profile.revision === 0 || (current.variant?.revision ?? 0) !== expectedRevision ||
            current.profile.revision !== expectedProfileRevision ||
            variant?.schemaVersion !== 1 || variant.revision !== expectedRevision + 1) {
          throw new Error("variant_revision_conflict");
        }
        await atomicWrite(key, { ...current, variant });
        return variant;
      });
    },
    saveJob(key, job, expectedProfileRevision) {
      return serializeWrite(async () => {
        const current = await readEnvelope(key);
        if (current.profile.revision !== expectedProfileRevision ||
            job?.session?.committedAnalysis?.stageBContractVersion !== "v2" ||
            !Array.isArray(job.sources)) throw new Error("job_revision_conflict");
        await atomicWrite(key, { ...current, job });
        return job;
      });
    },
    delete(key) {
      return serializeWrite(async () => {
        const current = await readEnvelope(key);
        // Tracking is historical: deleting Candidate data must not silently delete applications or their parent identity.
        if(current.applications.length || current.career&&[current.career.notes,current.career.todos,current.career.resumes].some(rows=>rows.length)) {
          const workspaces=current.workspaces.map(item=>{ const next=structuredClone(item); if(next.job) next.job.session.committedAnalysis.stale=true; next.variant=null; next.task=null; return next; });
          if(current.career?.generalResume)current.career.generalResume={variant:null};
          delete current.otherTasks;
          await atomicWrite(key,{...current,profile:emptyProfile(),job:null,variant:null,task:null,roles:{latest:null,saved:[]},workspaces}); return emptyProfile();
        }
        if (current.discovery.saved.length || current.discovery.latest || await hybrid.use(key,db=>db.diagnostics().jobCount)>0) {
          const reset = (item) => ({ ...item, converted_workspace_id: null });
          await atomicWrite(key, { [workflowToken]:current[workflowToken],profile: emptyProfile(), roles: { latest: null, saved: [] }, workspaces: [],
            jobOpportunityContexts: current.jobOpportunityContexts,
            jobActionPlans: current.jobActionPlans,
            jobOpportunities: current.jobOpportunities.map(item => item.status === 'converted' ? { ...item, status: 'saved', metadata: {}, updatedAt: new Date().toISOString() } : item),
            discovery: { saved: current.discovery.saved.map(reset), latest: current.discovery.latest ?
              { ...current.discovery.latest, results: current.discovery.latest.results.map(reset) } : null } });
          return emptyProfile();
        }
        await rm(pathFor(key), { force: true });
        return emptyProfile();
      });
    },
  };
}
