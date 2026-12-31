import {retiredPlatform} from './recruitment-search-policy.mjs';
import {workbenchUrl} from './public/workbench-paths.mjs';
import {handleWorkbenchRequest} from './workbench-routes.mjs';
import {scopeSummary} from './pool-match-results.mjs';
import appPackage from '../package.json' with {type:'json'};
import {createAIModelAgent} from './ai-agent-transport.mjs';
import {isReusableAnalysisAnswer,resolveAnalysisOrganizationOrigin} from './public/analysis-organization-origin.mjs';
import {continuationContext} from './organization-provenance.mjs';
import {createOrganizationExtractor} from './organization-extractor.mjs';
import { createServer } from "node:http";
import {checkRestore, commitRestore} from './profile-restore-http.mjs';
import {readJson, importPayload, progressReporter, reportingStage, sendJson} from './workbench-http.mjs';
import {PROFILE_URL_LIMIT,profileUrlFields,TARGET_ROLE_ERROR,EXPECTED_CITY_ERROR} from './public/profile-fields.mjs';
import { loadBrowserAssets } from './browser-assets.mjs';
import {createBrowserResponse} from './browser-response.mjs';
import {aiUsageSummary} from './ai-usage-summary.mjs';
import {createAIModels} from './ai-models.mjs';
import {handleAgentRequest} from './agent-http.mjs';
import {handleAIModels} from './ai-model-http.mjs';
import {createGlobalMatching} from './global-matching.mjs';
import {createJobAIRiskReview,riskState,visibleAIRisk,jdHash} from './job-ai-risk.mjs';
import {inspectJobRisk} from './job-risk.mjs';
import {independentDocument} from './independent-resumes.mjs';
import {proposeResumeOptimization} from './resume-optimization.mjs';
import {handleResumeContext, handleResumeLibrary, handleResumeSubmission, handleResumeEditor} from './resume-http.mjs';
import {expressResumeExperience} from './resume-expression.mjs';
import { configurationView } from './configuration-view.mjs';
import {handleCareerRequest, handleApplicationRequest} from './career-http.mjs';
import { createHmac,randomBytes,randomUUID } from 'node:crypto';
import { fileURLToPath } from "node:url";
import {join} from 'node:path';
import {createSignedSourceCatalog} from './signed-source-catalog.mjs';
import { Readable } from "node:stream";
import { AsyncLocalStorage } from "node:async_hooks";
import {taskScope,scopes as taskScopes} from './profile-task-scope.mjs';
import { createTaskRunner, TASK_ACTIONS } from "./tasks.mjs";
import { createSemanticExecutor } from "./semantic.mjs";
import { taskDeadline } from "./ai-timing.mjs";
import {historyResult,validHistoryScope,continuationSnapshot,workspaceResultId,continuedCandidate,profileRoundCheckpoint} from './analysis-history.mjs';
import { createStageAAnalyzer } from "./stage-a.mjs";
import { createStageBAnalyzer } from "./stage-b.mjs";
import { analyzeInitial, applyPendingEvidence } from "./analysis.mjs";
import { emptySession, invalidateStageAOnJdEdit, invalidateStageBOnResumeEdit,
  queueUserEvidence, skipFollowUp } from "./session.mjs";
import { buildWorkspaceModel } from "./workspace.mjs";
import { createBetaAccess, readBetaConfig } from "./beta-access.mjs";
import { createJobWorkspace } from "./job-workspace.mjs";
import { createProfileStore } from "./profile-store.mjs";
import {sharedResumeBasics} from './resume-editor.mjs';
import { createJobSourceFetcher,resolveSourceTarget } from "./job-source.mjs";
import { createJobBrowserReader } from "./job-browser-source.mjs";
import { createLocalDiscovery } from "./local-discovery.mjs";
import { discoveryRequest } from "./discovery-http.mjs";
import { opportunitiesRequest } from './opportunities-http.mjs';
import {poolAnnouncements} from './pool-announcements.mjs';
import { createSourceInspector } from './source-adapters.mjs';
import {createSourceReadGate} from './source-read-gate.mjs';
import { createSourceDiscovery, DISCOVERY_ACTION } from './source-discovery.mjs';
import { createRecruitmentSourceSearch } from './source-ai-search.mjs';
import {createSourceSearchJobs} from './source-search-jobs.mjs';
import {createPublicDirectorySearch} from './public-directory-search.mjs';
import {createAIJobSources} from './ai-job-sources.mjs';
import { CATALOG_COLLECTION_BUDGET, createOpportunityDiscovery, isManualCatalogRequest, sourceFailureLabel, OPPORTUNITY_DISCOVERY_ACTION } from './opportunity-discovery.mjs';
import {createBossSessionService} from './boss-session-service.mjs';
import {createBossNormalBrowserDriver} from './boss-normal-browser.mjs';
import {BOSS_MESSAGES} from './boss-source.mjs';
import {JOB_PLATFORMS} from './job-platforms.mjs';
import {createJobPlatformBrowser} from './job-platform-browser.mjs';
import { createJobScreening, SCREEN_ACTION } from './job-screening.mjs';
import { aiProviderConfig } from './app-settings.mjs';
import {assistantDocumentArchive,documentErrors} from './assistant-documents.mjs';
import {createJobAgent,AGENT_ERRORS} from './job-agent.mjs';
import {createWorkbenchService} from './workbench-service.mjs';
import {workbenchTools} from './workbench-tools.mjs';
import { createRoleExplorer } from "./role-exploration.mjs";
import { workspaceAction,serveWorkspace } from './workspace-http.mjs';
import { serveRoleRequest } from "./role-http.mjs";
import { addUserFact, addOwnedUserFact, applyProfileEdit, evidenceSnapshotId, activeEvidenceSources,
  removeResumeSource, replaceResumeSource, validateProfile } from "./profile.mjs";
import { createResumeExtractor } from "./resume-facts.mjs";
import { createStageBV2Analyzer } from "./stage-b-v2.mjs";
import { analyzeProfileJob, applyProfilePendingEvidence, applyProfileProactiveEvidence, jobSources, directJobFacts, hasAnalysisArchiveMaterial, factReferences, resolveJobFacts, directCandidate, jobFactChanges,
  markProfileJobStale, refreshProfileJob } from "./profile-analysis.mjs";
import { availableResumeFacts, createResumeVariantGenerator, editResumeVariant, printResumeHtml,
  reviewVariantEdits, rewriteResumeBullet, variantFromSelection, variantIsStale } from "./resume-variant.mjs";

// Keep the public routes explicit. Only paired components register both files.
const clientModule = name => [`/${name}.mjs`, [`public/${name}.mjs`, "text/javascript; charset=utf-8"]];
const clientStyle = name => [`/${name}.css`, [`public/${name}.css`, "text/css; charset=utf-8"]];
const clientComponent = name => [clientModule(name), clientStyle(name)];
const assets = new Map([
  clientModule("matching-record-name"),
  clientStyle("notification-center"),
  clientModule("notification-items"),
  clientModule("notification-center"),
  clientModule("notification-badge-state"),
  clientModule("notification-motion"),
  clientModule("notification-bell-art"),
  clientModule("assistant-document-edit"),
  clientModule("assistant-documents-ui"),
  clientModule("assistant-request-intent"),
  clientModule("fact-correction-view"),
  clientModule("search-highlight"),
  clientStyle("assistant-documents"),
  clientModule("notice-position"),
 ['/geography-catalog.mjs',['geography-catalog.mjs','text/javascript; charset=utf-8']],
 ['/geography-cities.json',['geography-cities.json','application/json; charset=utf-8']],
  clientModule("organization-run"),
  clientModule("analysis-run-progress"),
  clientModule("analysis-display-copy"),
  clientModule("analysis-risk-view"),
  clientModule("read-state"),
  clientModule("job-panel-read"),
  clientModule("navigation-indicator"),
  clientModule("pointer-palette"),
  clientModule("session-navigation"),
  clientModule("view-state"),
  clientModule("support-bundle"),
 ['/presentation-bootstrap.js',['public/presentation-bootstrap.js','text/javascript; charset=utf-8']],
  clientStyle("assistant-question-motion"),
  clientStyle("workbench-refinements"),
  clientStyle("accent-palette"),
  clientStyle("workbench-theme"),
 ['/read-watchdog.js',['public/read-watchdog.js','text/javascript; charset=utf-8']],
  clientModule("action-feedback"),
  ["/appearance-page.mjs", ["public/build/appearance-page.mjs", "text/javascript; charset=utf-8"]],
 ['/workbench-icon.png',['../desktop/assets/icon.png','image/png']],
  clientModule("settings-workspace"),
  clientModule("update-notice"),
  clientModule("software-updates"),
  clientModule("release-notes"),
  clientModule("troubleshooting-data"),
  clientModule("settings-layout"),
  clientModule("support-diagnostics"),
  clientStyle("settings-workspace"),
  clientModule("workspace-surfaces"),
  clientModule("agent-drafts"),
  clientModule("ai-settings-surface"),
  clientModule("profile-organization"),
  ...clientComponent("experience-book"),
  clientModule("analysis-organization-origin"),
  clientModule("organization-questions"),
  clientModule("organization-drafts"),
  clientModule("experience-organizer"),
  clientModule("resume-experience-picker"),
  clientModule("profile-a"),
  clientModule("profile-content"),
  clientModule("experience-structure"),
  clientModule("experience-fields"),
  clientStyle("profile-a"),
  clientModule("resume-live-workspace"),
  clientModule("resume-preview-scale"),
  clientModule("resume-reference-browser"),
  clientModule("job-resume-experience-picker"),
  clientModule("job-resume-experience-selection"),
  clientModule("resume-detail-controls"),
  clientModule("resume-module-controls"),
  clientModule("resume-module-reorder"),
  clientStyle("workbench-v3"),
  clientStyle("workbench-design"),
  clientStyle("workbench-components"),
  clientStyle("unified-surfaces"),
  ...clientComponent("sidebar-modes"),
  clientModule("workbench-layout"),
  clientModule("managed-analysis"),
  clientModule("managed-analysis-feedback"),
  clientModule("pool-summary"),
  clientModule("match-evidence-state"),
  clientModule("analysis-layout"),
  clientStyle("analysis-d"),
  clientModule("analysis-history-client"),
  clientModule("analysis-d-layout"),
  clientModule("dialog-copy"),
  clientModule("workbench-controls"),
  ['/assistant',['public/assistant.html','text/html; charset=utf-8']],
  ['/mailbox',['public/workbench.html','text/html; charset=utf-8']],
  ['/automations',['public/workbench.html','text/html; charset=utf-8']],
  clientModule("workbench-paths"),
  clientModule("workbench-client"),
  clientModule("operation-feedback"),
  ...clientComponent("automation-workspace"),
  clientModule("mail-workspace"),
  clientModule("mail-sync-panel"),
  clientStyle("mail-workspace"),
  clientModule("automation-schedule"),
  clientStyle("workbench"),
  ["/", ["public/home.html", "text/html; charset=utf-8"]],
  ["/analysis", ["public/index.html", "text/html; charset=utf-8"]],
  ["/settings", ["public/settings.html", "text/html; charset=utf-8"]],
  ["/api-config", ["public/settings.html", "text/html; charset=utf-8"]],
  ["/crawler", ["public/discovery-sources.html", "text/html; charset=utf-8"]],
  ["/job-search", ["public/job-search.html", "text/html; charset=utf-8"]],
  clientModule("job-search-client"),
  clientModule("source-evidence-filters"),
  clientModule("discovery-sources-client"),
  ["/my-jobs", ["public/profile.html", "text/html; charset=utf-8"]],
  ["/workspace", ["public/profile.html", "text/html; charset=utf-8"]],
  clientModule("shell-client"),
  clientModule("shell-navigation"),
  clientModule("assistant-turn-motion"),
  clientModule("agent-client"),
  clientStyle("assistant-a"),
  clientStyle("opportunity-design"),
  clientModule("pool-table"),
  clientStyle("pool-table-a"),
  ...clientComponent("pool-company-view"),
  clientStyle("pool-feedback"),
  clientModule("pool-update-card"),
  clientModule("pool-sync-panel"),
  ["/pool-update-statistics.mjs", ["pool-update-statistics.mjs", "text/javascript; charset=utf-8"]],
  ["/public/job-pool-capacity.mjs", ["public/job-pool-capacity.mjs", "text/javascript; charset=utf-8"]],
  ["/job-risk-policy.mjs", ["job-risk-policy.mjs", "text/javascript; charset=utf-8"]],
  clientModule("pool-waiting-notice"),
  clientModule("manual-job-editor"),
  clientStyle("workflow-a"),
  clientModule("poster-roles"),
  clientModule("notice-material-client"),
  clientModule("import-wizard"),
  clientModule("source-bulk"),
  clientModule("source-ledger"),
  clientStyle("source-management"),
  clientModule("source-priority"),
  clientModule("roles-notebook"),
  clientModule("opportunity-gallery"),
  clientModule("agent-workspace"),
  clientModule("agent-history-motion"),
  ...clientComponent("pool-agent-sidebar"),
  clientModule("surface-navigation"),
  ...clientComponent("ui-surfaces"),
  clientStyle("agent-workspace"),
  clientModule("agent-scenes"),
  clientModule("agent-markdown"),
  clientModule("agent-navigation"),
  clientStyle("agent"),
  clientModule("desktop-settings"),
  clientModule("desktop-backup"),
  clientModule("provider-guides"),
  clientModule("shell-view"),
  clientModule("text-overflow-title"),
  clientModule("workbench-drawer"),
  clientModule("panel-motion"),
  clientModule("evidence-source"),
  clientStyle("shell"),
  ...clientComponent("context-rail"),
  ["/profile", ["public/profile-a.html", "text/html; charset=utf-8"]],
  ["/personal-profile", ["public/preparation.html", "text/html; charset=utf-8"]],
  ["/roles", ["public/roles.html", "text/html; charset=utf-8"]],
  ["/jobs", ["public/jobs.html", "text/html; charset=utf-8"]],
  ['/opportunities', ['public/opportunities.html', 'text/html; charset=utf-8']],
  clientModule("job-index-links"),
  clientModule("job-index-client"),
  clientModule("opportunities-client"),
  clientModule("application-focus"),
  clientModule("career-client"),
  clientModule("linked-resume-preview"),
  clientModule("resume-screen-preview"),
  clientModule("resume-edit-transition"),
  clientModule("time-route-view"),
  clientModule("job-journey"),
  clientModule("application-record-actions"),
  clientModule("autosave"),
  clientModule("minute-picker"),
  ...clientComponent("date-calendar"),
  clientModule("stage-time"),
  clientStyle("minute-picker"),
  clientModule("journey-editor"),
  clientModule("job-stage-flow"),
  clientModule("job-presentation"),
  clientStyle("time-route"),
  clientStyle("my-jobs-workspace"),
  clientStyle("opportunities"),
  clientStyle("opportunities-refinement"),
  clientModule("task-dialog"),
  clientStyle("shell-navigation"),
  clientStyle("entry-polish"),
  clientStyle("time-route-numerals"),
  clientStyle("note-composer"),
  clientModule("calendar-client"),
  clientModule("floating-notes"),
  ["/organizer", ["public/organizer.html", "text/html; charset=utf-8"]],
  clientModule("home-view"),
  clientModule("home-data"),
  clientStyle("home-overview"),
  clientStyle("suite-workbench"),
  clientModule("jobs-client"),
  clientModule("roles-client"),
  ["/preparation", ["public/preparation.html", "text/html; charset=utf-8"]],
  ["/resume", ["public/preparation.html", "text/html; charset=utf-8"]],
  ['/resumes',['public/resume-manager.html','text/html; charset=utf-8']],
  clientModule("resume-manager"),
  clientModule("resume-optimization-choices"),
  clientModule("ai-status-chip"),
  clientModule("job-mail-panel"),
  clientModule("resume-optimization-page"),
  clientStyle("resume-manager"),
  ["/preparation/print", ["public/preparation-print.html", "text/html; charset=utf-8"]],
  clientModule("preparation-print"),
  clientModule("preparation-client"),
  clientModule("resume-layout"),
  clientModule("resume-example"),
  clientModule("resume-avatar"),
  clientModule("resume-document-state"),
  clientModule("resume-experience-source"),
  ...clientComponent("choice-menu"),
  clientModule("resume-output"),
  clientStyle("resume-editor"),
  clientStyle("refinement-round2"),
  clientModule("resume-module-editor"),
  clientModule("resume-library-client"),
  clientModule("ai-provider-guide"),
  clientModule("ai-model-pool"),
  clientModule("ai-models-client"),
  clientModule("ai-model-options"),
  clientModule("surface-motion"),
  clientModule("surface-size"),
  clientModule("radio-indicator"),
  clientStyle("ai-models"),
  clientStyle("automation-form"),
  clientModule("gear-preferences"),
  clientModule("global-matching-client"),
  clientModule("matching-progress"),
  clientModule("pool-matching"),
  clientModule("presentation-values"),
  clientModule("presentation-settings"),
  clientModule("tour-feature-region"),
  ...['tour','map','pointer','region','steps'].map(name=>['/roadmap-'+name+'.mjs',['public/roadmap-'+name+'.mjs','text/javascript; charset=utf-8']]),
  ['/roadmap-entry.js',['public/roadmap-entry.js','text/javascript; charset=utf-8']],
  clientStyle("roadmap-tour"),
  clientModule("product-tour-copy"),
  clientStyle("recruitment-link-forms"),
  clientModule("product-tour"),
  clientModule("product-tour-topics"),
  clientModule("product-tour-sections"),
  clientModule("product-tour-examples"),
  ['/vendor/driver.mjs',['../node_modules/driver.js/dist/driver.js.mjs','text/javascript; charset=utf-8']],
  ['/vendor/driver.css',['../node_modules/driver.js/dist/driver.css','text/css; charset=utf-8']],
  clientModule("profile-client"),
  clientModule("profile-suite"),
  clientStyle("suite-data"),
  clientStyle("suite-remaining"),
  clientModule("suite-remaining"),
  clientModule("profile-archive"),
  clientModule("profile-fields"),
  clientModule("task-client"),
  clientModule("processing-feedback"),
  ["/pool-progress.mjs", ["pool-progress.mjs", "text/javascript; charset=utf-8"]],
  clientModule("request-json"),
  ["/task-actions.mjs", ["task-actions.mjs", "text/javascript; charset=utf-8"]],
  clientModule("client"),
  ["/session.mjs", ["session.mjs", "text/javascript; charset=utf-8"]],
  ["/pdf.mjs", ["pdf.mjs", "text/javascript; charset=utf-8"]],
  clientModule("resume-pdf-reader"),
  clientModule("docx-text"),
  clientModule("resume-photo"),
  ["/pdfjs/pdf.mjs", ["../node_modules/pdfjs-dist/build/pdf.mjs", "text/javascript; charset=utf-8"]],
  ["/pdfjs/pdf.worker.mjs", ["../node_modules/pdfjs-dist/build/pdf.worker.mjs", "text/javascript; charset=utf-8"]],
  clientStyle("styles"),
]);
const browserPages = await loadBrowserAssets(assets);
function preparationTasks(job, workspace) {
  if (job.decision.applicationAdvice !== "先补关键信息") return [];
  const assessments = new Map(job.candidateAnalysis.assessments.map((item) =>
    [item.requirement_id, item.status]));
  const gateStatuses = new Map(job.decision.gateStatuses.map((item) =>
    [item.requirement_id, item.status]));
  const eligible = (item) => {
    if (item.classification === "gate") return gateStatuses.get(item.requirement_id) === "uncertain";
    return item.classification === "core" &&
      item.importance === job.decision.decisionCoreTier && job.decision.decisionChangingUnresolved &&
      ["uncertain", "partial_support"].includes(assessments.get(item.requirement_id));
  };
  const ordered = job.requirements.filter((item) => item.classification === "gate" && eligible(item))
    .concat(job.requirements.filter((item) => item.classification === "core" && eligible(item) &&
      assessments.get(item.requirement_id) === "uncertain"))
    .concat(job.requirements.filter((item) => item.classification === "core" && eligible(item) &&
      assessments.get(item.requirement_id) === "partial_support"))
    .slice(0, 3);
  return ordered.map((item) => ({ id: item.requirement_id, requirement: item.requirement,
    classification: item.classification, gateType: item.gate_type,
    status: item.classification === "gate" ? gateStatuses.get(item.requirement_id) :
      assessments.get(item.requirement_id),
    followUp: workspace.followUps.find((question) => question.requirement_ids.includes(item.requirement_id)) ?? null }));
}

export function createAppServer({ analyzeJD, analyzeCandidate, analyzeProfileCandidate,
  fetchJobSource = createJobSourceFetcher({ render: createJobBrowserReader() }),
  jobSearchSource = createLocalDiscovery(),
  generateResumeVariant, extractResumeFacts, extractOrganizationFacts, exploreRoles, profileStore = createProfileStore(),
  betaConfig = readBetaConfig(), now = Date.now, logEvent = () => {}, taskTimeoutMs = taskDeadline(), configurationEnv = process.env,
  semanticOptions = {}, aiModelOptions = {}, riskReviewOptions = {}, desktopResumeImport, configurationStatus, requestGuard, customDesktopPage, acceptanceEdition = false, roadmapTutorial = false, roadmapPractice = /** @type {false|{single:object,sidebarMode?:string,pointerMode?:string}} */(false), pointerAccent, pointerMode, checkRecruitment, desktopProfileKey, cacheSessionAssets = false, publicSourceOptions = {}, discoverySourceOptions = {}, sourceSearchOptions = {}, opportunityDiscoveryOptions = {}, bossSourceOptions = {}, jobPlatformOptions = {}, screeningOptions = {}, agentOptions = {}, workbenchOptions = {}, governanceFactory, registerConsentPreview, registerPilotPreview,registerWorkbenchRuntime } = {}) {
  const taskContext = new AsyncLocalStorage();
  const riskModelContext = new AsyncLocalStorage();
  const workspaceContext = new AsyncLocalStorage();
  const profileContext = new AsyncLocalStorage();
  const analysisMaterials = new AsyncLocalStorage();
  const transferDestination = new AsyncLocalStorage();
  const baseStore = profileStore;
  const workflowSnapshot=(key,input)=>baseStore.snapshotWorkflow?baseStore.snapshotWorkflow(key,input):baseStore.snapshot(key);
  const poolRuntimeId=randomUUID();
  const historyRetryKey=randomBytes(32);
  const signHistory=(key,row)=>createHmac('sha256',historyRetryKey).update(JSON.stringify([key,row])).digest('base64url');
  const aiModels=createAIModels({store:baseStore,...aiModelOptions});
  const globalMatching=createGlobalMatching({store:baseStore,models:aiModels,now});
  const modelExecution=aiModelOptions.enabled===true;
  const modelFeature=stage=>stage==='E'?'exploration':['R','F','X'].includes(stage)?'resume':stage==='JOB_SIMPLE_CLASSIFICATION'?'matching':'analysis';
  const modelRequest=async options=>{const snapshot=options.stage==='JOB_RISK_REVIEW'?riskModelContext.getStore():null,key=profileContext.getStore();
    if(snapshot&&(await aiModels.describe(key,'analysis',snapshot.id)).configurationSignature!==snapshot.signature)throw Error('ai_configuration_changed');
    const task=taskContext.getStore();
    const choice=task?.task_type==='/api/profile/organization/extract'&&options.stage==='X'&&task.input?.organizationModel;
    let reportModel;
    if(!choice&&task?.task_type==='/api/profile/organization/extract'&&options.stage==='X'){
      const selected=await aiModels.describe(key,'resume');
      if(task.reportModelSignature&&task.reportModelSignature!==selected.configurationSignature)throw Error('ai_configuration_changed');
      task.reportModelSignature=selected.configurationSignature;
      reportModel={id:selected.model.id,configurationSignature:selected.configurationSignature};
    }
    const onActivity=()=>{options.onActivity?.();task?.progress?.();};
    const result=await aiModels.request(key,{...options,onActivity,organizationImport:task?.task_type==='/api/profile/organization/extract'&&importPayload(task.task_type,task.input),...(choice?{id:choice.id,configurationSignature:choice.signature}:snapshot?{id:snapshot.id}:reportModel??{}),signal:taskContext.getStore()?.signal?AbortSignal.any([options.signal,taskContext.getStore().signal].filter(Boolean)):options.signal,feature:choice?'organization':modelFeature(options.stage),...(analysisMaterials.getStore()?.model??{}),...(transferDestination.getStore()?{configurationSignature:transferDestination.getStore()}:{}),materialsScope:analysisMaterials.getStore()?.scope,taskId:task?.task_id??null,requireCapability:'structured'});
    task?.progress?.();
    if(snapshot&&(await aiModels.describe(key,'analysis',snapshot.id)).configurationSignature!==snapshot.signature)throw Error('ai_configuration_changed');return result;
  };
  const agentModel=createAIModelAgent(aiModels);
  const assistantDocs=assistantDocumentArchive(baseStore);
  // Main-process-only connection for user-reviewed resume organization. Pilot
  // screening keeps its own authority, catalog, transport and default-deny rules.
  if (desktopResumeImport && (!desktopProfileKey || !requestGuard || !configurationStatus || typeof desktopResumeImport.getProvider !== 'function')) throw Error('desktop_resume_import_invalid');
  const desktopResumeAction = path => !!desktopResumeImport && ['/api/profile/import','/api/profile/replace-resume','/api/profile/organization/extract'].includes(path);
  const beta = createBetaAccess(betaConfig, now);
  const governance = governanceFactory?.({authenticateLocal:request=>beta.authenticate(request.headers.cookie),store:baseStore,
    planScreening:(key,input,metadata)=>jobScreening.plan(key,input,metadata)});
  if(governance && screeningOptions.execute)throw Error('governance_execute_override_denied');
  const sourceInspector = createSourceInspector({ store: baseStore, ...publicSourceOptions });
  const sourceReads=createSourceReadGate();
  const sourceDiscovery = createSourceDiscovery({ sourceReads,store: baseStore, now, log: logEvent, ...discoverySourceOptions });
  const bossSessions=opportunityDiscoveryOptions.bossService??bossSourceOptions.service;
  const platformSessions=opportunityDiscoveryOptions.platformServices??Object.fromEntries(Object.entries(jobPlatformOptions).filter(([,v])=>v.service).map(([id,v])=>[id,v.service]));
  const allPlatformSessions={...(bossSessions?{boss:bossSessions}:{}),...platformSessions};
  const sourceCatalog=createSignedSourceCatalog({updateFile:configurationEnv.JOB_SOURCE_CATALOG_FILE,
    publicKeyFile:configurationEnv.JOB_SOURCE_CATALOG_PUBLIC_KEY_FILE,
    stateFile:baseStore.sourceCacheDirectory?join(baseStore.sourceCacheDirectory,'signed-catalog.json'):null});
  const opportunityDiscovery = createOpportunityDiscovery({sourceReads,getProbeCooldown:value=>sourceDiscovery.probeCooldown(value),store:baseStore,now,logEvent,bossService:bossSessions,platformServices:platformSessions,sourceCatalog,...opportunityDiscoveryOptions});
  const aiJobSources=createAIJobSources({store:baseStore,inspector:sourceInspector,now});
  const sourceSearch=createRecruitmentSourceSearch({aiJobSources,models:modelExecution?aiModels:null,store:baseStore,sourceDiscovery,opportunityDiscovery,directorySearch:desktopProfileKey?createPublicDirectorySearch({licensedPublicBoards:opportunityDiscoveryOptions.licensedPublicBoards}):undefined,
    probeSample:(key,url,signal)=>sourceSerial(key,async()=>{
      signal.throwIfAborted();
      return sourceDiscovery.probeCandidate(key,url,{signal});
    }),...(typeof sourceSearchOptions==='function'?sourceSearchOptions(modelExecution?aiModels:null):sourceSearchOptions)});
  const sourceJobs=createSourceSearchJobs({search:sourceSearch.search.bind(sourceSearch),now});
  // Scheduled search uses public directory endpoints only; manual licences and model consent are not reused.
  const publicAutomationDirectory=workbenchOptions.automationDirectory??createPublicDirectorySearch({now});
  const publicJobSearch=async(key,{query,recentDays,searchLimit,cities},signal)=>{
    const scope=cities?.length?{city:cities[0],role:query,omitNotices:true}:undefined;
    const result=await publicAutomationDirectory({query,scope,days:recentDays,limit:searchLimit,signal});
    if(!result)throw Error('automation_public_query_unsupported');
    if(!result.sources.length&&result.directoryResponses===0)throw Error('automation_public_directory_unavailable');
    const scan=await aiJobSources.search(key,{result,ordinary:[],days:recentDays,scope,limit:searchLimit,
      verifiedJobsOnly:!!scope,signal,recordSummary:false,resolveTarget:workbenchOptions.resolveAutomationTarget??resolveSourceTarget});
    const jobs=scan.verifiedJobs;
    const interrupted=!!result.rateLimitedBoard||!!result.directoryFailures||!!scan.counts.failed||scan.failures.some(f=>['timeout','rateLimited','unreadable','accessLimited','needsRendering','jobNotSaved'].includes(f.reason));
    if(jobs&&!jobs.length&&interrupted)throw Error('automation_public_directory_unavailable');
    return {counts:{newJobs:scan.counts.new},added:scan.counts.new,updated:scan.counts.updated,duplicates:scan.counts.duplicate,
      checked:scan.verification.checked,active:scan.verification.jobWrites.active,searchLimit,recentDays,
      ...(jobs?{jobs,query,city:scope.city,matched:jobs.length,incomplete:interrupted}:{}),
      ...(result.rateLimitedBoard?{status:'partial',rateLimitedBoard:result.rateLimitedBoard}:{}),
      ...(jobs&&(interrupted||jobs.length>0&&jobs.length<searchLimit)?{status:'partial'}:{})};
  };
  const startingCollection=new Set();
  const workbench=createWorkbenchService({store:baseStore,discovery:opportunityDiscovery,publicJobSearch,
    manualCollectionBusy:key=>startingCollection.has(key)||!!runners.get('collection')?.hasActiveWork(key),
    aiModels:modelExecution?aiModels:undefined,now,...workbenchOptions});
  const suspendRuntime=()=>Promise.all([sourceJobs.suspend(),workbench.suspend(),aiModels.suspend(),globalMatching.suspend(),...Object.values(allPlatformSessions).map(service=>service.suspend())]);
  const resumeRuntime=async()=>{for(const service of Object.values(allPlatformSessions))service.resume();aiModels.resume();sourceJobs.resume();await workbench.resume();};

  const jobAgent=createJobAgent({store:baseStore,confirmTransfers:!!modelExecution,providerOptions:{getProvider:semanticOptions.getProvider??(async()=>semanticOptions.provider??aiProviderConfig(configurationEnv)),fetchImpl:semanticOptions.fetchImpl},...agentOptions,...(modelExecution?{model:agentModel}:{}),additionalTools:[...workbenchTools({store:baseStore,service:workbench,now}),...(agentOptions.additionalTools??[])]});
  const jobWorkspace = createJobWorkspace(baseStore, () => workspaceContext.getStore());
  profileStore = jobWorkspace.store;
  const execute = createSemanticExecutor({ ...semanticOptions,getSignal:()=>taskContext.getStore()?.signal??analysisMaterials.getStore()?.signal,
    ...(modelExecution?{requestModel:modelRequest}:{}),
    ...(governance?{governanceHooks:governance.semanticHooks(()=>taskContext.getStore())}:{}), log: (event) =>
    logEvent({ ...event, taskId: taskContext.getStore()?.task_id ?? null }) });
  const resolveScreeningProvider=screeningOptions.resolveProvider??(()=>semanticOptions.getProvider ? semanticOptions.getProvider('JOB_SIMPLE_CLASSIFICATION') : Promise.resolve(semanticOptions.provider??aiProviderConfig(configurationEnv)));
  const jobScreening = createJobScreening({store:baseStore,execute,maxRunMs:taskTimeoutMs,
    historyContext:()=>({taskId:taskContext.getStore()?.task_id??null,grantId:taskContext.getStore()?.governance?.authorizationId??null}),
    resolveProvider:resolveScreeningProvider,
    ...screeningOptions,...(governance?{canApplyResult:()=>governance.canApplyResult(taskContext.getStore())}:{})});
  // In-process capability, scoped to this Desktop instance. Never exposed as an HTTP endpoint.
  if(registerConsentPreview){
    if(typeof registerConsentPreview!=='function'||!desktopProfileKey)throw Error('consent_preview_registration_denied');
    registerConsentPreview(Object.freeze({plan:(input,metadata)=>jobScreening.plan(desktopProfileKey,input,metadata)}));
  }
  // Preparation-only, in-process capability. No new HTTP/task/Provider path.
  if(registerPilotPreview){
    if(typeof registerPilotPreview!=='function'||!desktopProfileKey)throw Error('pilot_preview_registration_denied');
    registerPilotPreview(Object.freeze({preview:()=>jobScreening.search(desktopProfileKey,{}),
      plan:(input,metadata)=>jobScreening.plan(desktopProfileKey,input,metadata)}));
  }
  analyzeJD ??= createStageAAnalyzer(execute);
  analyzeCandidate ??= createStageBAnalyzer(execute);
  analyzeProfileCandidate ??= createStageBV2Analyzer(execute);
  const reviewJobRisk=createJobAIRiskReview({execute:(options,model)=>riskModelContext.run(model,()=>{taskContext.getStore()?.reportStage?.('risk');return execute(options);}),now,resolveModel:async key=>{
    if(modelExecution){const info=await aiModels.describe(key,'analysis');return{configured:true,signature:info.configurationSignature,...info.model};}
    const provider=semanticOptions.getProvider?await semanticOptions.getProvider('JOB_RISK_REVIEW'):semanticOptions.provider??aiProviderConfig(configurationEnv);
    return{configured:!!provider?.model,id:'legacy',name:provider?.model??'',version:1,signature:jdHash(JSON.stringify([provider?.endpoint,provider?.model,provider?.protocol]))};
  },...riskReviewOptions});
  generateResumeVariant ??= createResumeVariantGenerator(execute);
  const resumeExecute = desktopResumeImport && createSemanticExecutor({...desktopResumeImport,getSignal:()=>taskContext.getStore()?.signal,...(modelExecution?{requestModel:modelRequest}:{}),log:logEvent});
  extractOrganizationFacts??=extractResumeFacts??createOrganizationExtractor(resumeExecute??execute,{allowRecovery:modelExecution});
  extractResumeFacts ??= resumeExecute ? createResumeExtractor(options => resumeExecute({...options,primaryExtraction:true})) : createResumeExtractor(execute);
  // Preserve only safe failure categories; never send provider response bodies or credentials.
  const extractResumeSafely = async text => {
    try { const result = await extractResumeFacts(text);
      if (result.ok) { try { validateProfile(result.value); if(result.value.resumeText!==text)throw Error('invalid_extraction'); } catch { return {ok:false,error:'invalid_structure'}; } }
      return result;
    } catch { return {ok:false,error:'extraction_failed'}; }
  };
  const extractionFailure = result => {
    const code = result.error, status = result.failure?.httpStatus;
    const error = ['provider_not_configured','credential_unavailable'].includes(code) ? 'resume_ai_configuration_required' :
      code === 'provider_auth' || code === 'ai_auth_failed' || [401,403].includes(status) ? 'resume_ai_auth_failed' :
      ['ai_rate_limited','ai_balance_insufficient','ai_capability_required','ai_configuration_changed','ai_cancelled'].includes(code) ? code :
      code === 'ai_key_required' ? 'resume_ai_configuration_required' :
      code === 'ai_network_failed' ? 'resume_ai_network_failed' :
      code === 'ai_timeout' ? 'resume_ai_timeout' :
      code === 'ai_extraction_limit' ? 'resume_output_limit' :
      code === 'ai_extraction_empty' ? 'resume_output_empty' :
      code === 'ai_extraction_incomplete' ? 'resume_output_incomplete' :
      code === 'ai_provider_failed' ? 'resume_ai_service_failed' :
      code === 'invalid_structure' || code === 'ai_invalid_response' || result.failure?.stage === 'structure' ? 'resume_structure_invalid' :
      code === 'provider_transport' ? (result.failure?.timeout ? 'resume_ai_timeout' : 'resume_ai_network_failed') :
      code === 'provider_http' ? 'resume_ai_service_failed' : 'extraction_unavailable';
    return {error, attempts: result.attempts ?? 0};
  };
  exploreRoles ??= createRoleExplorer(execute);
  const getProfileJob = jobWorkspace.getJob;
  const saveProfileJob = jobWorkspace.saveJob;
  const claimProfileOperation = jobWorkspace.claimOperation;
  const acceptedTask = Symbol("accepted_server_task");
  const runners = new Map();
  registerWorkbenchRuntime?.(Object.freeze({suspend:suspendRuntime,resume:resumeRuntime,
    hasActiveWork:()=>sourceJobs.hasActiveWork()||workbench.hasActiveWork()||globalMatching.hasActiveWork()||aiModels.hasActiveWork()||jobAgent.hasActiveWork()||[...runners.values()].some(r=>r.hasActiveWork())}));
  const freeDiscoveryTasks=new Map();
  const sourceChanges=new Map();
  const validateSourceChange=input=>{if(!input||!['enabled','removed'].includes(Object.keys(input).join())||typeof Object.values(input)[0]!=='boolean')throw Error('invalid_discovery_source');return input;};
  const sourceSerial=(key,work)=>{const next=(sourceChanges.get(key)??Promise.resolve()).then(work);sourceChanges.set(key,next.catch(()=>{}));return next;};
  const changeSource=(key,id,work)=>sourceSerial(key,async()=>{
    const related=(await opportunityDiscovery.listSources(key)).find(s=>s.id===id||s.registrationId===id),ids=new Set([id,related?.id,related?.registrationId].filter(Boolean));
    let task=await tasksFor('collection').read(key);
    if(task&&['pending','running'].includes(task.status)){
      if(![OPPORTUNITY_DISCOVERY_ACTION,DISCOVERY_ACTION].includes(task.task_type)||!ids.has(task.input?.sourceId))throw Error('discovery_source_busy');
      (task.task_type===OPPORTUNITY_DISCOVERY_ACTION?opportunityDiscovery:sourceDiscovery).requestStop(key,task.task_id,task.input.sourceId);
      const taskId=task.task_id,deadline=Date.now()+10000;
      do{await new Promise(resolve=>setTimeout(resolve,25));task=await tasksFor('collection').read(key);if(task?.task_id!==taskId)throw Error('discovery_task_changed');if(Date.now()>=deadline&&['pending','running'].includes(task.status))throw Error('discovery_stop_pending');}while(['pending','running'].includes(task.status));
    }
    const latest=await tasksFor('collection').read(key);if(latest&&['pending','running'].includes(latest.status))throw Error('discovery_source_busy');
    return work();
  });
  // Public discovery and user-reviewed Desktop imports are separate from Pilot screening.
  const taskGovernance={
    bindTask(admission,task){if(desktopResumeAction(task.task_type))return undefined;if([OPPORTUNITY_DISCOVERY_ACTION,DISCOVERY_ACTION].includes(task.task_type)){freeDiscoveryTasks.set(task.task_id,new AbortController());return undefined;}return governance?.bindTask(admission,task);},
    assertRunnable(task){if(![OPPORTUNITY_DISCOVERY_ACTION,DISCOVERY_ACTION].includes(task.task_type)&&!desktopResumeAction(task.task_type))return governance?.assertRunnable(task);},
    interruptTask(id){const source=freeDiscoveryTasks.get(id);if(source)source.abort();else return governance?.interruptTask(id);},
    observeInterruptedTask(task){if(![OPPORTUNITY_DISCOVERY_ACTION,DISCOVERY_ACTION].includes(task.task_type)&&!desktopResumeAction(task.task_type))return governance?.observeInterruptedTask(task);},
    taskFailed(task){if(desktopResumeAction(task.task_type))return;if(![OPPORTUNITY_DISCOVERY_ACTION,DISCOVERY_ACTION].includes(task.task_type))return governance?.taskFailed(task);freeDiscoveryTasks.get(task.task_id)?.abort();}
  };
  const tasksFor = (scope='profile') => {
    const id = workspaceContext.getStore() ?? "";
    const runnerKey=id?'job:'+id:scope;
    if (runners.has(runnerKey)) return runners.get(runnerKey);
    const store=id?profileStore:{
      readTask:key=>baseStore.readTask(key,scope),
      saveTask:(...args)=>baseStore.saveTask(...args),
    };
    const runner = createTaskRunner({ store, log: logEvent, timeoutMs: taskTimeoutMs,
    timeoutForTask:task=>task.task_type===OPPORTUNITY_DISCOVERY_ACTION&&isManualCatalogRequest(task.input)?
      Math.max(taskTimeoutMs,(opportunityDiscoveryOptions.catalogBudget??CATALOG_COLLECTION_BUDGET).runMs+15000):taskTimeoutMs,
    allowedActions: new Set([...TASK_ACTIONS, ...(id ? [] : [DISCOVERY_ACTION,SCREEN_ACTION,OPPORTUNITY_DISCOVERY_ACTION])]),
    jobWorkspaceId: id || null,
    governanceLifecycle:taskGovernance,
    invalidate:key=>claimProfileOperation(key,id?'profile':scope),
    execute: (key, task,{signal,reportStage,progress}) => taskContext.run({...task,signal,reportStage,progress}, async () => {
      const request = Readable.from([JSON.stringify(task.input)]);
      request.method = "POST"; request.url = task.task_type;
      request.headers = { "x-profile-key": key, "content-type": "application/json" };
      if (task.job_workspace_id) request.headers["x-job-workspace-id"] = task.job_workspace_id;
      if(importPayload(task.task_type,task.input))request.headers['x-workbench-import']='1';
      request[acceptedTask] = true;
      let status = 500, body;
      const response = { setHeader() {}, writeHead(code) { status = code; },
        end(text) { body = JSON.parse(text); } };
      await profileContext.run(key,()=>handleRequest(request, response));
      if (!body) throw new Error("task_response_missing");
      return { status, body };
    }) });
    runners.set(runnerKey, runner); return runner;
  };
  // Both callers use sourceSerial. Reserve the gap between admission and
  // persistence so that scheduled runs cannot take a manual request's slot.
  async function startCollectionTask(key,action,input){
    if(workbench.isUpdatingPool(key))throw Error('task_in_progress');
    startingCollection.add(key);
    try{return await tasksFor('collection').start(key,action,input);}
    finally{startingCollection.delete(key);}
  }

  // Reconcile all profile lanes, even if the user never visits the old page.
  // Store only the most recent profile here; each runner serializes its reads.
  let recovery;
  function recoverProfileTasks(key){
    if(recovery?.key===key)return recovery.ready;
    const ready=workspaceContext.run(null,async()=>{
      const last=await baseStore.readTask(key);
      if(['pending','running'].includes(last?.status))
        await Promise.all(taskScopes.map(scope=>tasksFor(scope).read(key)));
    });
    recovery={key,ready};
    ready.catch(()=>{if(recovery?.ready===ready)recovery=undefined;});
    return ready;
  }
  async function readScopedTask(key,id,scope){
    if(!workspaceContext.getStore())await recoverProfileTasks(key);
    if(scope!==undefined&&!taskScopes.includes(scope))throw Error('invalid_task_action');
    if(!workspaceContext.getStore()&&!scope){
      const record=await baseStore.readTask(key,undefined,id);
      if(!record)return null;
      scope=taskScope(record.task_type);
    }
    const task=await tasksFor(scope).read(key);
    return id===undefined||task?.task_id===id?task:null;
  }
  const serveResource = createBrowserResponse(assets,browserPages,{
    desktopProfileKey,acceptanceEdition,roadmapTutorial,roadmapPractice,pointerAccent,pointerMode,cacheSessionAssets
  });
  const handleRequest = async (request, response) => {
    if (configurationStatus && !request[acceptedTask] && request.method === 'POST' &&
        (TASK_ACTIONS.has(request.url) ||
          ['/api/stage-a', '/api/analyze', '/api/update'].includes(request.url) ||
          request.url === '/api/profile/tasks' ||
          ['/api/profile/resumes/optimize', '/api/profile/import', '/api/profile/analyze', '/api/profile/answer', '/api/profile/refresh',
            '/api/profile/proactive', '/api/profile/replace-resume', '/api/profile/preparation/generate',
            '/api/profile/preparation/rewrite', '/api/profile/roles/explore'].includes(request.url)) &&
        !(modelExecution?(await aiModels.view(request.headers['x-profile-key'])).models.length:(await configurationStatus()).configured)) {
      sendJson(response, 409, { error: '请先在 API 配置中保存密钥，再执行 AI 操作。', configurationRequired: true }); return;
    }
    if (request.method === "POST" && request.url === "/api/beta-access") {
      let input;
      try { input = await readJson(request); }
      catch { sendJson(response, 400, { error: "invalid_request" }); return; }
      if (!input || Object.keys(input).join() !== "access_code") {
        sendJson(response, 400, { error: "invalid_request" }); return;
      }
      const issued = beta.issue(input.access_code, request);
      if (!issued) { sendJson(response, 401, { error: "invalid_access_code" }); return; }
      response.setHeader("set-cookie", issued.cookie);
      sendJson(response, 200, { authenticated: true, expires_in_seconds: issued.expiresInSeconds });
      return;
    }
    if (request.method === "GET" && request.url === "/api/beta-status") {
      const authenticated = !!beta.authenticate(request.headers.cookie);
      sendJson(response, authenticated ? 200 : 401, { authenticated });
      return;
    }
    if (request.method === 'GET' && request.url === '/api/app-configuration') {
      if(modelExecution){const key=desktopProfileKey??request.headers['x-profile-key'];let current=null;try{current=await aiModels.selected(key,'analysis');}catch{}sendJson(response,200,{...configurationView({}),configured:!!current,modelExecution:true,provider:current?.provider??null,model:current?.modelId??null});return;}
      if (!beta.authenticate(request.headers.cookie)) { sendJson(response, 401, { error: 'beta_access_required' }); return; }
      sendJson(response, 200, configurationStatus ? { ...configurationView({}), ...(await configurationStatus()) } : configurationView(configurationEnv)); return;
    }
    const profileRoute = request.url?.startsWith("/api/profile");
    if (profileRoute) {
      if (!request[acceptedTask] && !beta.authenticate(request.headers.cookie)) {
        sendJson(response, 401, { error: "beta_access_required" }); return;
      }
      const key = request.headers["x-profile-key"];
      if (typeof key !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(key)) {
        sendJson(response, 400, { error: "profile_key_required" }); return;
      }
      if(request.method==='GET'&&request.url==='/api/profile/roadmap-example'&&roadmapPractice?.single&&requestGuard&&desktopProfileKey===key){
        sendJson(response,200,roadmapPractice.single);return;
      }
      // Older clients can still submit the retired picker action. Exit before claiming a profile operation.
      if (request.url === "/api/profile/resume-selection" || request.url === "/api/profile/resume-selection/cancel") {
        sendJson(response, 404, { error: "not_found" }); return;
      }
      const paid = request.method === "POST" && ["/api/profile/resumes/optimize","/api/profile/import", "/api/profile/organization/extract", "/api/profile/analyze",
        "/api/profile/answer", "/api/profile/refresh", "/api/profile/proactive",
        "/api/profile/replace-resume", "/api/profile/preparation/generate",
        "/api/profile/preparation/rewrite", "/api/profile/roles/explore", SCREEN_ACTION].includes(request.url);
      if (paid && !request[acceptedTask] && !beta.allowPaid(request.headers.cookie)) {
        sendJson(response, 429, { error: "beta_rate_limit" }); return;
      }
      try {
        if(request.url==='/api/profile/organization'){
          try{if(request.method==='GET')sendJson(response,200,await baseStore.readOrganization(key));else if(request.method==='POST')sendJson(response,200,await baseStore.editOrganization(key,await readJson(request)));else sendJson(response,405,{error:'method_not_allowed'});}catch(e){sendJson(response,409,{error:/^organization_|^profile_revision/.test(e.message)?e.message:'organization_unavailable'});}return;
        }
        if(request.method==='GET'&&request.url?.startsWith('/api/profile/sidebar?')){
          try{const url=new URL(request.url,'http://localhost'),zone=url.searchParams.get('timeZone')??'Asia/Shanghai';new Intl.DateTimeFormat('zh-CN',{timeZone:zone});
            sendJson(response,200,await baseStore.readSidebar(key,url.searchParams.get('page')??'/',zone));
          }catch{sendJson(response,400,{error:'sidebar_unavailable'});}return;
        }
        if(request.url?.startsWith(workbenchUrl.view)){
          await handleWorkbenchRequest(request, response, key, {
            baseStore, workbench, opportunityDiscovery, sourceJobs, workflowSnapshot, now,
          });
          return;
        }
        if(request.url?.startsWith('/api/profile/agent')){
          await handleAgentRequest(request,response,key,{
            jobAgent,assistantDocs,workspaceContext,roadmapPractice,requestGuard,desktopProfileKey,
            configurationStatus,modelExecution,agentOptions,beta,documentErrors,AGENT_ERRORS
          });
          return;
        }
        if(request.url?.startsWith('/api/profile/opportunity-discovery')) {
          try {
            if(workspaceContext.getStore())throw Error('invalid_discovery_preferences');
            const path=new URL(request.url,'http://localhost').pathname;
            if(path.startsWith('/api/profile/opportunity-discovery/platforms/')){
              const match=/^\/api\/profile\/opportunity-discovery\/platforms\/(boss|zhilian|51job|liepin)(\/login|\/finish|\/cancel)?$/.exec(path);if(!match)throw Error('invalid_discovery_source');
              const platform=match[1],action=match[2]??'',platformSession=allPlatformSessions[platform];if(!platformSession||!opportunityDiscoveryOptions.sources?.some(s=>s.platform===platform||s.id===platform))throw Error('invalid_discovery_source');
              if(action===''&&request.method==='GET')sendJson(response,200,{connection:await platformSession.status(key)});
              else if(action==='/login'&&request.method==='POST'){
                const input=await readJson(request);if(!input||Object.keys(input).length)throw Error('invalid_discovery_preferences');
                sendJson(response,200,{connection:await changeSource(key,platform,()=>platformSession.beginLogin(key))});
              }else if(action==='/finish'&&request.method==='POST'){
                const input=await readJson(request);if(!input||Object.keys(input).length)throw Error('invalid_discovery_preferences');
                const connection=await changeSource(key,platform,async()=>{const result=await platformSession.finishLogin(key);const row=(await opportunityDiscovery.listSources(key)).find(row=>row.id===platform);if(row&&!row.removed&&(!row.enabled||result.transport!=='normal-edge-bridge'))await opportunityDiscovery.setSource(key,platform,{enabled:true});return result;});sendJson(response,200,{connection});
              }else if(action==='/cancel'&&request.method==='POST'){
                const input=await readJson(request);if(!input||Object.keys(input).length)throw Error('invalid_discovery_preferences');sendJson(response,200,{connection:await platformSession.cancelLogin(key)});
              }else if(action===''&&request.method==='DELETE'){
                const input=await readJson(request);if(!input||Object.keys(input).join()!=='confirmed'||input.confirmed!==true)throw Error('invalid_discovery_preferences');
                sendJson(response,200,{connection:await changeSource(key,platform,async()=>{const result=await platformSession.disconnect(key);const row=(await opportunityDiscovery.listSources(key)).find(row=>row.id===platform);if(row&&!row.removed&&row.enabled)await opportunityDiscovery.setSource(key,platform,{enabled:false});return result;})});
              }else sendJson(response,404,{error:'not_found'});
            }
            else if(path==='/api/profile/opportunity-discovery/preferences'&&request.method==='GET'){
              const state=await baseStore.readDiscoveryPreferences(key);
              sendJson(response,200,{...state,source:opportunityDiscovery.source,announcementCount:poolAnnouncements(state).size,
                poolRuntimeId,poolProgress:opportunityDiscovery.progress(key)});
            }
            else if(path==='/api/profile/opportunity-discovery/preferences'&&['POST','PATCH'].includes(request.method))sendJson(response,200,{state:await baseStore.saveDiscoveryPreferences(key,await readJson(request),{limitOnly:request.method==='PATCH'})});
            else if(path==='/api/profile/opportunity-discovery/sources'&&request.method==='GET'){
              const state=await baseStore.readDiscoveryPreferences(key),sources=await opportunityDiscovery.listSources(key,state),failureRuns=state.failureRuns??[];
              sendJson(response,200,{sources,...(failureRuns.length?{failureRuns:failureRuns.map(run=>({...run,failures:run.failures.map(row=>({...row,reason:sourceFailureLabel(row.code,row.id)}))}))}:{})});
            }
            else if(path==='/api/profile/opportunity-discovery/progress'&&request.method==='GET')sendJson(response,200,{progress:opportunityDiscovery.progress(key)});
            else if(path==='/api/profile/opportunity-discovery/stop'&&request.method==='POST'){
              const input=await readJson(request);if(!input||!['runId','control,runId'].includes(Object.keys(input).sort().join())||typeof input.runId!=='string'||input.control!==undefined&&!['pointer','keyboard'].includes(input.control))throw Error('invalid_discovery_preferences');
              sendJson(response,200,{progress:opportunityDiscovery.stop(key,input.runId,{control:input.control??'api'})});
            }
            else if(path.startsWith('/api/profile/opportunity-discovery/sources/')&&['PATCH','DELETE'].includes(request.method)){
              const id=path.slice('/api/profile/opportunity-discovery/sources/'.length),input=validateSourceChange(request.method==='DELETE'?{removed:true}:await readJson(request));
              sendJson(response,200,await changeSource(key,id,()=>opportunityDiscovery.setSource(key,id,input)));
            }
            else if(path===OPPORTUNITY_DISCOVERY_ACTION&&request.method==='POST') {
              const input=await readJson(request);
              if(!input||Object.keys(input).some(field=>!['force','sourceId','trigger','scope','restart','failureRunId'].includes(field))||input.force!==undefined&&typeof input.force!=='boolean'||input.sourceId!==undefined&&typeof input.sourceId!=='string'||input.trigger!==undefined&&!['manual','automatic'].includes(input.trigger)||
                 input.scope!==undefined&&(input.scope!=='failed'||input.sourceId!==undefined||(input.trigger??'manual')!=='manual')||
                 input.failureRunId!==undefined&&(input.scope!=='failed'||typeof input.failureRunId!=='string'||!/^[a-f0-9-]{36}$/i.test(input.failureRunId))||
                 input.restart!==undefined&&(input.restart!==true||!isManualCatalogRequest(input)))throw Error('invalid_discovery_preferences');
              if(request[acceptedTask]){
                const task=taskContext.getStore();
                try{sendJson(response,200,{discovery:await opportunityDiscovery.refresh(key,{...input,catalogSession:isManualCatalogRequest(input),taskId:task.task_id,signal:freeDiscoveryTasks.get(task.task_id)?.signal})});}
                finally{freeDiscoveryTasks.delete(task.task_id);}
              }
              else {
                if(!(await baseStore.readDiscoveryPreferences(key)).preferences.enabled)throw Error('discovery_subscription_disabled');
                sendJson(response,202,{task:await sourceSerial(key,async()=>{if(input.sourceId)await opportunityDiscovery.requireSource(key,input.sourceId);return startCollectionTask(key,OPPORTUNITY_DISCOVERY_ACTION,input);})});
              }
            } else sendJson(response,404,{error:'not_found'});
          } catch(error){sendJson(response,['task_in_progress','source_session_busy'].includes(error.message)?409:400,{error:BOSS_MESSAGES[error.message]?error.message:/^(invalid_discovery_|discovery_|source_policy_restricted$|task_in_progress$)/.test(error.message)?error.message:'discovery_unavailable'});}
          return;
        }
        if(request.url?.startsWith('/api/profile/job-search')) {
          try {
            if(workspaceContext.getStore())throw new Error('invalid_search_criteria');
            const path=new URL(request.url,'http://localhost').pathname,parts=path.slice('/api/profile/job-search'.length).split('/').filter(Boolean);let body;
            if(request.method==='GET'&&parts.join('/')==='config'){
              try{const provider=await resolveScreeningProvider();body={available:!!provider.getApiKey(),model:provider.model,provider:provider.provider??provider.id??'当前 LIGHTWEIGHT 配置'};}
              catch{body={available:false,model:null,provider:null};}
            }
            else if(request.method==='GET'&&parts.join('/')==='usage')body=aiUsageSummary(await baseStore.readAgent(key),await baseStore.readMatchHistory(key),{now:now(),timeZone:new URL(request.url,'http://localhost').searchParams.get('timeZone')??'Asia/Shanghai'});
            else if(request.method==='GET'&&parts.join('/')==='history'){
              const query=new URL(request.url,'http://localhost').searchParams;
              body=query.has('offset')?await baseStore.matchHistoryPage(key,Number(query.get('offset')),query.has('until')?Number(query.get('until')):undefined):{history:await baseStore.readMatchHistory(key)};
            }
            else if(request.method==='GET'&&parts.length===2&&parts[0]==='history'){
              body=await baseStore.matchHistoryRecord(key,parts[1]);
              if(!body){sendJson(response,404,{error:'not_found'});return;}
            }
            else if(request.method==='POST'&&parts.join('/')==='search')body=await jobScreening.search(key,await readJson(request));
            else if(request.method==='POST'&&request.url===SCREEN_ACTION){const input=await readJson(request);
              if(request[acceptedTask])body=await jobScreening.screen(key,input);
              else {const run=jobScreening.result(key,input.runId);
                const admission=governance?await governance.admit(request,{key,input,run}):undefined;
                body={task:await tasksFor().start(key,SCREEN_ACTION,input,()=>true,admission)};sendJson(response,202,body);return;}}
            else if(request.method==='GET'&&parts.length===2&&parts[0]==='runs')body=jobScreening.result(key,parts[1]);
            else if(request.method==='POST'&&parts.length===3&&parts[0]==='runs'&&parts[2]==='import')body=await jobScreening.import(key,parts[1],await readJson(request));
            else {sendJson(response,404,{error:'not_found'});return;}
            sendJson(response,200,body);
          }catch(error){sendJson(response,400,{error:['invalid_search_criteria','invalid_screening_request','search_preview_expired','invalid_search_import','task_in_progress'].includes(error.message)?error.message:'job_search_unavailable'});}return;
        }
        if (request.url?.startsWith('/api/profile/job-discovery')) {
          try {
            if (workspaceContext.getStore()) throw new Error('invalid_discovery_source');
            const parts = new URL(request.url, 'http://localhost').pathname.slice('/api/profile/job-discovery'.length).split('/').filter(Boolean);
            let body;
            if (request.method === 'GET' && parts.join('/') === 'sources') body = { sources: (await baseStore.readDiscoverySources(key,{includeRemoved:true})).filter(row=>!retiredPlatform(row.sourceUrl)), adapters: sourceDiscovery.registry.discoveryList(), pendingAdapters: sourceDiscovery.pendingAdapters };
            else if(request.method==='POST'&&parts.join('/')==='stop'){
              const input=await readJson(request);if(!input||Object.keys(input).sort().join()!=='sourceId,taskId'||typeof input.sourceId!=='string'||typeof input.taskId!=='string')throw Error('invalid_discovery_source');
              const task=await tasksFor('collection').read(key);
              if(!task||task.task_id!==input.taskId||task.input?.sourceId!==input.sourceId||![OPPORTUNITY_DISCOVERY_ACTION,DISCOVERY_ACTION].includes(task.task_type))throw Error('discovery_task_changed');
              body=['pending','running'].includes(task.status)?(task.task_type===OPPORTUNITY_DISCOVERY_ACTION?opportunityDiscovery:sourceDiscovery).requestStop(key,input.taskId,input.sourceId):{status:'settled',taskId:task.task_id};
            }
            else if(parts.join('/')==='source-seen'&&request.method==='POST'){
              const {id}=await readJson(request);
              if(typeof id!=='string'||! /^(?:[a-f0-9-]{36}|ai-source-[a-f0-9]{32})$/.test(id))throw Error('invalid_discovery_source');
              const seen=rows=>rows.map(r=>r.id===id&&r.isNew?{...r,isNew:false}:r);
              if(id.startsWith('ai-'))await baseStore.editAIJobSources(key,state=>({...state,sources:seen(state.sources)}));
              else await baseStore.editDiscoverySources(key,seen);
              body={ok:true};
            }
            else if(parts.join('/')==='ai-sources'&&request.method==='GET')body=await aiJobSources.read(key);
            else if(parts.join('/')==='ai-sources/latest-update'&&request.method==='GET')body=await aiJobSources.latestUpdate(key);
            else if(parts.join('/')==='ai-sources'&&request.method==='POST')body=await aiJobSources.register(key,await readJson(request));
            else if(parts.join('/')==='ai-sources/refresh'&&request.method==='POST'){
              const input=await readJson(request),control=new AbortController(),cancel=()=>control.abort();response.once('close',cancel);
              try{body=await aiJobSources.refresh(key,input,control.signal);}finally{response.off('close',cancel);}
            }
            else if(parts[0]==='ai-sources'&&/^ai-source-[a-f0-9]{32}$/.test(parts[1]??'')){
              if(parts.length===3&&parts[2]==='changes'&&request.method==='GET')body=await aiJobSources.changes(key,parts[1]);
              else if(parts.length===2&&request.method==='PATCH')body=await aiJobSources.change(key,parts[1],await readJson(request));
              else if(parts.length===2&&request.method==='DELETE')body=await aiJobSources.change(key,parts[1],{removed:true});
              else {sendJson(response,404,{error:'not_found'});return;}
            }
            else if(parts.join('/')==='sources/search/background'){
              const id=new URL(request.url,'http://localhost').searchParams.get('id');
              if(request.method==='GET')body={run:sourceJobs.read(key,id)};
              else if(request.method==='POST'){const run=sourceJobs.start(key,await readJson(request));sendJson(response,202,{run});return;}
              else {sendJson(response,405,{error:'method_not_allowed'});return;}
            }
            else if(parts.join('/')==='sources/search/background/stop'&&request.method==='POST'){
              const input=await readJson(request);body={run:sourceJobs.stop(key,input?.id)};
            }
            else if(parts.join('/')==='sources/search'&&request.method==='GET')body=await sourceSearch.describe(key);
            else if(parts.join('/')==='sources/search'&&request.method==='POST'){
              const control=new AbortController(),cancel=()=>control.abort();response.once('close',cancel);
              try{body=await sourceSearch.search(key,await readJson(request),control.signal,progressReporter(request,response,'source'));}finally{response.off('close',cancel);}
            }
            else if(request.method==='POST'&&parts.join('/')==='sources/probe'){
              const input=await readJson(request),control=new AbortController(),cancel=()=>control.abort();
              response.once('close',cancel);
              try{body=await sourceSerial(key,async()=>{
                control.signal.throwIfAborted();
                return sourceDiscovery.probe(key,input,{signal:control.signal,target:(...args)=>opportunityDiscovery.probeTarget(...args)});
              });}finally{response.off('close',cancel);}
            }
            else if (request.method === 'POST' && parts.join('/') === 'sources/inspect') body = await sourceDiscovery.inspect(key, await readJson(request));
            else if (request.method === 'POST' && parts.join('/') === 'sources'){
              const input=await readJson(request);
              body=await sourceSerial(key,async()=>sourceDiscovery.add(key,input,{knownSources:await opportunityDiscovery.sourceUrls(key),getOld:id=>opportunityDiscovery.sourceForMigration(key,id)}));
            }
            else if (parts.length === 2 && parts[0] === 'sources' && request.method === 'PATCH') {const input=validateSourceChange(await readJson(request));body=await changeSource(key,parts[1],()=>sourceDiscovery.edit(key,parts[1],input));}
            else if (parts.length === 2 && parts[0] === 'sources' && request.method === 'DELETE') body = await changeSource(key,parts[1],()=>sourceDiscovery.remove(key,parts[1]));
            else if (parts.length === 3 && parts[0] === 'sources' && parts[2] === 'run' && request.method === 'POST') {
              const input = await readJson(request);
              if (!input || Object.keys(input).length) throw new Error('invalid_discovery_source');
              body = { task: await sourceSerial(key,async()=>{await sourceDiscovery.requireRunnable(key,{sourceId:parts[1]});return startCollectionTask(key,DISCOVERY_ACTION,{sourceId:parts[1]});}) };
              sendJson(response, 202, body); return;
            } else if (request.method === 'POST' && request.url === DISCOVERY_ACTION && request[acceptedTask]) {
              const task=taskContext.getStore();
              try{const result=await sourceDiscovery.run(key,await readJson(request),{taskId:task.task_id,signal:freeDiscoveryTasks.get(task.task_id)?.signal});body={runId:result.runId};}
              finally{freeDiscoveryTasks.delete(task.task_id);}
            }
            else if (parts.length === 2 && parts[0] === 'runs' && request.method === 'GET') body = await sourceDiscovery.result(key, parts[1]);
            else if (parts.length === 3 && parts[0] === 'runs' && parts[2] === 'import' && request.method === 'POST') body = await sourceDiscovery.import(key, parts[1], await readJson(request));
            else { sendJson(response, 404, { error: 'not_found' }); return; }
            sendJson(response, 200, body);
          } catch (error) {
            if(response.destroyed)return;
            const code = /^(invalid_discovery_|discovery_|source_|invalid_source_url$|job_capacity_limit$|task_in_progress$)/.test(error.message) ? error.message : 'discovery_unavailable';
            sendJson(response, ['discovery_preview_expired','task_in_progress'].includes(code) ? 409 : code === 'discovery_rate_limited' ? 429 : 400, { error: code });
          } return;
        }
        const opportunityPath = new URL(request.url, 'http://localhost').pathname;
        if (opportunityPath === '/api/profile/opportunities' || opportunityPath.startsWith('/api/profile/opportunities/')) {
          try {
            const result = await opportunitiesRequest({ request,response, key, store: baseStore, readJson, sourceInspector, opportunityDiscovery, checkRecruitment });
            sendJson(response, result.status, result.body);
          } catch (error) {
            const safe = ['invalid_job_action_plan','invalid_job_context','invalid_job_compare','invalid_job_opportunity','invalid_opportunity_query','invalid_job_source','invalid_source_url','invalid_opportunity_transition',
             'job_capacity_limit','legacy_job_capacity_invalid','sqlite_missing','sqlite_invalid','sqlite_integrity_failed','sqlite_upgrade_required','migration_data_conflict','storage_recovery_required',
              'jd_confirmation_required','invalid_job_workspace','job_opportunity_not_found','opportunity_version_conflict','json_required','input_too_large','source_preview_expired','source_cancelled'];
            const code = safe.includes(error.message) ? error.message : 'opportunity_unavailable';
            if(!response.destroyed)sendJson(response, code === 'opportunity_version_conflict'?409:code === 'job_opportunity_not_found' ? 404 : code === 'opportunity_unavailable' ? 502 : 400, { error: code });
          }
          return;
        }
        if(request.url?.startsWith('/api/profile/career')) {
          await handleCareerRequest(request, response, baseStore, key);
          return;
        }
        if(request.url?.startsWith('/api/profile/applications')) {
          await handleApplicationRequest(request, response, baseStore, key);
          return;
        }
        if (request.url?.startsWith("/api/profile/discovery")) {
          try {
            const result = await discoveryRequest({ request, key, store: baseStore, source: jobSearchSource,
              fetchSource: fetchJobSource, readJson, rateAllowed: () => !!beta.allowPaid(request.headers.cookie) });
            sendJson(response, 200, result);
          } catch (error) {
            const allowed = ["search_source_not_configured", "search_source_failed", "search_source_timeout", "invalid_search", "opportunity_not_found", "invalid_source_url",
              "jd_confirmation_required", "role_direction_unavailable", "invalid_discovery_operation", "beta_rate_limit"];
            const code = allowed.includes(error.message) ? error.message : "discovery_unavailable";
            sendJson(response, code === "beta_rate_limit" ? 429 : 400, { error: code });
          }
          return;
        }
        if (request.url?.startsWith("/api/profile/roles")) {
          if (workspaceContext.getStore()) { sendJson(response, 400, { error: "role_exploration_is_not_job" }); return; }
          await serveRoleRequest({request,key,store:baseStore,readJson,exploreRoles,claimProfileOperation,
            respond:(status,data)=>sendJson(response,status,data)});
          return;
        }
        const workspaceOperation=workspaceAction(request);
        if(workspaceOperation){
          await serveWorkspace(workspaceOperation,{
            key,store:baseStore,readJson:()=>readJson(request),
            inWorkspace:(id,work)=>workspaceContext.run(id,work),
            claimProfileOperation,forgetJob:key=>jobWorkspace.forgetJob(key),
            respond:(status,data)=>sendJson(response,status,data)
          });
          return;
        }
        if(request.url==='/api/profile/tasks/cancel'&&request.method==='POST'){
          try{const input=await readJson(request),task=await readScopedTask(key,input.taskId);
            if(!['/api/profile/organization/extract','/api/profile/analyze'].includes(task?.task_type))throw Error('task_cancel_not_available');
            sendJson(response,200,{task:await tasksFor(taskScope(task.task_type)).stop(key,input.taskId)});}catch(e){sendJson(response,409,{error:/^task_/.test(e.message)?e.message:'task_stop_failed'});}return;
        }
        if(request.method==='POST' && request.url==='/api/profile/analysis-material-availability'){
          if(!desktopProfileKey || !modelExecution){sendJson(response,200,{available:false});return;}
          const {description,requirements}=await readJson(request);
          if(typeof description!=='string' || (requirements!==undefined &&
            (!Array.isArray(requirements) || requirements.some(r=>!r || typeof r.requirement!=='string' ||
              typeof r.jd_source_quote!=='string' || typeof r.classification!=='string')))){
            sendJson(response,400,{error:'invalid_request'});return;
          }
          const available=hasAnalysisArchiveMaterial(await baseStore.read(key),description,requirements);
          sendJson(response,200,{available});return;
        }
        if(request.method==='POST'&&request.url==='/api/profile/analysis-history/retry'){
          const {row,receipt}=await readJson(request);
          if(!desktopProfileKey||typeof receipt!=='string'||!row||signHistory(key,row)!==receipt){sendJson(response,400,{error:'invalid_history_receipt'});return;}
          try{await baseStore.saveDirectAnalysisHistory(key,row,()=>!response.destroyed);sendJson(response,200,{saved:true});}
          catch{if(!response.destroyed)sendJson(response,503,{error:'analysis_history_save_failed'});}
          return;
        }
        if(request.method==='POST'&&request.url==='/api/profile/analysis-history/remove'){
          const {scope,id}=await readJson(request);
          if(!validHistoryScope(scope)||typeof id!=='string'||!id.trim()){
            sendJson(response,400,{error:'invalid_history_scope'});return;
          }
          const removed=await baseStore.removeAnalysisHistory(key,scope,id);
          sendJson(response,removed?200:404,removed?{removed:true,removedIds:removed}:{error:'analysis_history_not_found'});return;
        }
        if(request.method==='POST'&&request.url==='/api/profile/analysis-history/organization-answers'){
          const {scope,id,resumeText}=await readJson(request);
          if(!desktopProfileKey||typeof id!=='string'||typeof resumeText!=='string'){sendJson(response,400,{error:'invalid_history_scope'});return;}
          const origins=await baseStore.reportAnswerOrigins(key,scope,id,resumeText);
          if(!origins){sendJson(response,409,{error:'organization_origin_changed'});return;}
          // Sign the verified answer only. The organizer and its background task never need the resume.
          sendJson(response,200,{answers:origins.map(({origin,question})=>({origin,question,receipt:signHistory(key,['organize-answer',origin]),questionReceipt:signHistory(key,['organize-question',origin,question])}))});return;
        }
        if(request.method==='POST'&&request.url==='/api/profile/analysis-history/continue'){
          const {scope,id,resumeText=''}=await readJson(request);
          if(!validHistoryScope(scope)||typeof id!=='string'||!id||typeof resumeText!=='string'){
            sendJson(response,400,{error:'invalid_history_scope'});return;
          }
          const value=await baseStore.readAnalysisHistory(key,scope,id,{resumeText});
          if(value?.session)value.workspace=buildWorkspaceModel(value.session);
          if(value)delete value.originalSources;
          sendJson(response,value?200:404,value??{item:null});return;
        }
        if(request.method==='GET'&&request.url.split('?')[0]==='/api/profile/analysis-history'){
          const q=new URL(request.url,'http://localhost').searchParams,scope=q.get('scope')??'',id=q.get('id');
          if(!validHistoryScope(scope)||id===''){sendJson(response,400,{error:'invalid_history_scope'});return;}
          const value=await baseStore.readAnalysisHistory(key,scope,id);
          sendJson(response,id&&!value?404:200,id?{item:value}:{items:value});return;
        }
        if(request.method==='GET'&&request.url.startsWith('/api/profile/tasks?waitForAnalysis=')){
          const params=new URL(request.url,'http://localhost').searchParams,id=params.get('waitForAnalysis');
          const disconnect=new AbortController(),close=()=>disconnect.abort();
          response.once('close',close);
          try{const task=await tasksFor().waitForAnalysis(key,id,disconnect.signal,params.has('stage')?params.get('stage'):undefined);if(!response.destroyed)sendJson(response,200,{task});}
          finally{response.off('close',close);}
          return;
        }
        if(request.method==='GET'&&request.url.split('?')[0]==='/api/profile/tasks'){
          const params=new URL(request.url,'http://localhost').searchParams;
          const task=await readScopedTask(key,params.get('id')??undefined,params.get('scope')??undefined);
          sendJson(response,200,{task});return;
        }
        if (request.url === "/api/profile/tasks") {
          if (request.method !== "POST") { sendJson(response, 405, { error: "method_not_allowed" }); return; }
          const input = await readJson(request);
          if (governance && !desktopResumeAction(input?.action)) { sendJson(response,403,{error:'governance_capability_disabled'}); return; }
          if (!input || Object.keys(input).sort().join() !== "action,input" || !TASK_ACTIONS.has(input.action)) {
            sendJson(response, 400, { error: "invalid_task_action" }); return;
          }
          if(input.action==='/api/profile/organization/extract'){
            const choice=input.input?.organizationModel;
            if(choice!==undefined&&(!modelExecution||typeof choice?.id!=='string'||!choice.id||typeof choice.signature!=='string'||!choice.signature)){sendJson(response,409,{error:'ai_configuration_changed'});return;}
            if(modelExecution){
              try{
                const readiness=await aiModels.organizationReadiness(key,choice?.id);
                if(choice&&readiness.configurationSignature!==choice.signature)throw Error('ai_configuration_changed');
                if(!readiness.structuredVerified)throw Error('ai_capability_required');
              }catch(error){sendJson(response,409,{error:/^ai_/.test(error.message)?error.message:'resume_ai_configuration_required'});return;}
            }
          }
          if (desktopResumeAction(input.action) && (workspaceContext.getStore() || input.input?.source_reviewed !== true || typeof input.input?.resume_text !== 'string' || !input.input.resume_text.trim())) {
            sendJson(response,400,{error:'confirmed_resume_required'});return;
          }
          if(input.action==='/api/profile/analyze'&&workspaceContext.getStore()){
            const [profile,identity]=await Promise.all([profileStore.read(key),baseStore.readWorkspace(key,workspaceContext.getStore())]);
            if(!input.input?.jd_text?.trim()||input.input.jd_text!==identity.confirmed_job_text){sendJson(response,409,{error:'workspace_jd_conflict'});return;}
            if(!jobSources(profile).length){sendJson(response,400,{error:'profile_has_no_active_evidence'});return;}
          }
          const task = await tasksFor(taskScope(input.action)).start(key, input.action, input.input,
            () => !!beta.allowPaid(request.headers.cookie));
          sendJson(response, 202, { task }); return;
        }
        if (request.method === "GET" && request.url === "/api/profile") {
          const profile = await profileStore.read(key), job = await getProfileJob(key, profile);
          const committed = job?.session?.committedAnalysis;
          const identity=workspaceContext.getStore()?await baseStore.readWorkspace(key,workspaceContext.getStore()):null;
          let riskReview=visibleAIRisk(identity?.aiRiskReview??committed?.aiRiskReview,identity?.confirmed_job_text??committed?.jdText??'');
          if(riskReview.status==='running'){const task=await tasksFor().read(key);if(task?.task_id!==riskReview.operationId||!['pending','running'].includes(task.status))riskReview={status:'not_checked',summary:'上次排查已中断，当前没有完成结果。',findings:[],unknowns:[]};}
          sendJson(response, 200, { profile,
            activeWorkspace: identity,riskReview,
            factChanges:jobFactChanges(profile,committed,identity?.confirmed_job_text),
            job: job ? { workspace: buildWorkspaceModel(job.session),riskReview:visibleAIRisk(committed.aiRiskReview,committed.jdText),
            stale: committed.stale, contractVersion: "v2",
            context: { jdText: committed.jdText, analysisId: committed.analysisId,
              stageBContractVersion: committed.stageBContractVersion,
              evidenceSnapshotId: committed.evidenceSnapshotId } } : null }); return;
        }
        if (request.method === "GET" && request.url === "/api/profile/export") {
          const profile = await profileStore.read(key);
          response.setHeader("content-disposition", "attachment; filename=career-profile.json");
          sendJson(response, 200, profile); return;
        }
        if(request.url==='/api/profile/gear-preferences'){
          try{
            if(request.method==='GET')sendJson(response,200,await baseStore.readGearPreferences(key));
            else if(request.method==='PATCH')sendJson(response,200,await baseStore.saveGearPreferences(key,await readJson(request)));
            else sendJson(response,405,{error:'method_not_allowed'});
          }catch(error){sendJson(response,error.message==='invalid_gear_preferences'?400:500,{error:'gear_preferences_unavailable'});}return;
        }
        if(request.url?.split('?')[0]==='/api/profile/global-matching'){
          try{
            if(request.method==='GET'){const url=new URL(request.url,'http://localhost'),id=url.searchParams.get('view');url.searchParams.delete('view');if(url.searchParams.has('summaries')){const records=await globalMatching.history(key);sendJson(response,200,{history:records.map(r=>({...scopeSummary(r,'match:'+r.id),createdAt:r.createdAt,ruleVersion:r.ruleVersion,criteria:r.criteria,nameOrigin:r.nameOrigin}))});}else if(url.searchParams.has('roundStatus')){const id=url.searchParams.get('roundStatus');let record=await baseStore.readPoolMatchProgress(key,id);
              if(record?.status==='running'&&!globalMatching.hasActiveWork()){
                const recovered=(await globalMatching.history(key)).find(r=>r.id===id);
                record=recovered?scopeSummary(recovered,'match:'+id):null;
              }
              sendJson(response,200,{record});}else if(url.searchParams.has('settings')){
                const explicit=url.searchParams.get('settings')==='explicit';
                sendJson(response,200,{limit:await baseStore.readMatchingLimit(key,explicit)??null});
              }else if(url.searchParams.has('progress')){const r=(await globalMatching.history(key,{runningOnly:true})).find(r=>r.status==='running');sendJson(response,200,{running:r?{id:r.id,name:r.name,processed:r.roundReviewed??r.rows.length,total:r.roundSize??r.candidates.length,stage:r.stage,model:r.model.name}:null});}else sendJson(response,200,url.searchParams.has('candidates')?await globalMatching.candidatePage(key,url.searchParams.get('candidates'),Number(url.searchParams.get('page')??1)):id?await globalMatching.view(key,id,url.searchParams):{history:await globalMatching.publicHistory(key)});}
            else if(request.method==='POST'){
              const input=await readJson(request);let value;
              if(input.action==='preview'||input.action==='prepareRound'){
                const disconnect=new AbortController(),cancel=()=>disconnect.abort();
                response.once('close',cancel);
                try{value=input.action==='prepareRound'?await globalMatching.prepareRound(key,input,disconnect.signal):await globalMatching.preview(key,input.criteria,input.page,disconnect.signal);}
                finally{response.off('close',cancel);}
              }
              else if(input.action==='saveLimit')value={limit:await baseStore.saveMatchingLimit(key,input.limit)};
              else if(input.action==='startRound')value={record:await globalMatching.startRound(key,input)};
              else if(input.action==='start'||input.action==='resume')throw Error('match_preview_required');
              else if(input.action==='stop')value=globalMatching.stop(key,input.id);
              else if(input.action==='rename'){await globalMatching.rename(key,input.id,input.name);value={history:await globalMatching.publicHistory(key)};}
              else if(input.action==='delete'){await globalMatching.remove(key,input.id,input.confirmed);value=input.receiptOnly===true?{deleted:input.id}:{history:await globalMatching.publicHistory(key)};}
              else throw Error('match_invalid_action');sendJson(response,200,value);
            }else sendJson(response,405,{error:'method_not_allowed'});
          }catch(e){sendJson(response,409,{error:/^match_|^ai_/.test(e.message)?e.message:'match_unavailable'});}return;
        }
        if(request.method==='GET'&&request.url==='/api/profile/troubleshooting/context'){
          sendJson(response,200,{version:appPackage.version,platform:desktopProfileKey?process.platform:'web'});
          return;
        }
        if(request.method==='GET'&&request.url==='/api/profile/troubleshooting/ai'){
          try{
            if(workspaceContext.getStore())throw Error('invalid_troubleshooting_context');
            sendJson(response,200,{evidence:modelExecution?await aiModels.troubleshoot(key):{code:'ai_diagnosis_unavailable'}});
          }catch{sendJson(response,503,{error:'troubleshooting_unavailable'});}
          return;
        }
        if(request.url?.split('?')[0]==='/api/profile/ai-models'){
          await handleAIModels(request, response, aiModels, key, modelExecution);
          return;
        }
        if(request.url?.split('?')[0]==='/api/profile/resumes/context'){
          await handleResumeContext(request, response, workflowSnapshot, key);
          return;
        }
        if(request.method==='POST'&&request.url==='/api/profile/resumes/optimize'){
          const controller=new AbortController();response.once('close',()=>{if(!response.writableEnded)controller.abort();});
          try{const input=await readJson(request),snapshot=await workflowSnapshot(key,input),proposal=await taskContext.run({signal:controller.signal},()=>proposeResumeOptimization(snapshot,input,async options=>{controller.signal.throwIfAborted();return execute(options);},async partial=>{controller.signal.throwIfAborted();await baseStore.saveResumeOptimization(key,partial);}));controller.signal.throwIfAborted();await baseStore.saveResumeOptimization(key,proposal);sendJson(response,200,proposal);}catch(e){if(!response.destroyed)sendJson(response,409,{error:/^(resume_|ai_)/.test(e.message)?e.message:'ai_invalid_response'});}return;
        }
        if(request.method==='POST'&&request.url==='/api/profile/resumes/submission'){
          await handleResumeSubmission(request, response, baseStore, key);
          return;
        }
        if(request.method==='POST'&&request.url==='/api/profile/resumes/rewrite'){
          try{
            const input=await readJson(request),data=await baseStore.readIndependentResumes(key),item=data.library?.items.find(r=>r.id===input.id);
            if(!item||item.revision!==input.expectedRevision)throw Error('resume_revision_conflict');
            if(!['concise','relevance','restate'].includes(input.goal))throw Error('invalid_resume_editor');
            const doc=independentDocument(input.document),entry=doc.experiences.find(e=>e.experienceId===input.experienceId),bullet=entry?.bullets.find(b=>b.id===input.bulletId);
            if(!bullet)throw Error('invalid_resume_editor');
            const requirements=[];
            if(input.goal==='relevance'){
              const snapshot=await workflowSnapshot(key,item.jobKeys),workspaces=new Map();
              for(const binding of item.jobKeys){const w=binding.startsWith('w:')?snapshot.workspaces.find(w=>w.id===binding.slice(2)):snapshot.workspaces.find(w=>w.id===snapshot.jobOpportunities.find(j=>j.id===binding.slice(2))?.metadata.workspaceId);if(w)workspaces.set(w.id,w);}
              if(item.jobKeys.length!==1||workspaces.size!==1)throw Error('resume_job_selection_required');
              const analysis=[...workspaces.values()][0].job?.session?.committedAnalysis;
              if(!analysis||analysis.stale)throw Error('resume_job_analysis_required');requirements.push(...analysis.requirements.map(r=>r.requirement));
            }
            const result=await expressResumeExperience(execute,{id:entry.experienceId,title:entry.title,evidence:[{id:bullet.id,text:bullet.text}]},requirements,input.goal,'rewrite');
            if(!result.ok)throw Error(result.error??'ai_invalid_response');
            sendJson(response,200,{text:result.value.bullets[0].text});
          }catch(e){sendJson(response,409,{error:/^(resume_|invalid_resume_|ai_)/.test(e.message)?e.message:'ai_invalid_response'});}return;
        }
        if(request.url?.split('?')[0]==='/api/profile/resumes'){
          await handleResumeLibrary(request, response, baseStore, key);
          return;
        }
        if(request.url==='/api/profile/preparation/editor'){
          await handleResumeEditor(request, response, baseStore, key);
          return;
        }
        if (request.method === "GET" && request.url === "/api/profile/preparation") {
          const profile = await profileStore.read(key), variant = await profileStore.readVariant(key);
          const savedJob = await getProfileJob(key, profile);
          const job = savedJob?.session?.committedAnalysis;
          const identity = workspaceContext.getStore() ? await baseStore.readWorkspace(key, workspaceContext.getStore()) : null;
          const canonicalJD = identity?.confirmed_job_text ?? job?.jdText;
          const workspace = savedJob ? buildWorkspaceModel(savedJob.session) : null;
          const available = availableResumeFacts(profile);
          sendJson(response, 200, { variant, stale: variantIsStale(variant, profile,
            job ? { jdText: canonicalJD } : null), availableExperiences: available,
            unreadyExperiences: profile.experiences.filter((item) => !available.some((fact) => fact.id === item.id)),
            certificates: profile.certificates ?? [],
          currentJob: job ? { jdText: canonicalJD, advice: job.decision.applicationAdvice,
            analysisId: job.analysisId, needsUpdate: job.stale,
            tasks: preparationTasks(job, workspace),
            allRequirements: job.requirements.map((item) => item.requirement) } : null }); return;
        }
        if (request.method === "GET" && request.url === "/api/profile/preparation/print") {
          const profile = await profileStore.read(key), variant = await profileStore.readVariant(key);
          const currentJob = (await getProfileJob(key, profile))?.session?.committedAnalysis;
          if (!variant || variant.status !== "reviewed" ||
              variantIsStale(variant, profile, currentJob ? { jdText: currentJob.jdText } : null)) {
            sendJson(response, 409, { error: "reviewed_current_variant_required" }); return;
          }
          response.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store",
            "content-security-policy": "default-src 'none'; script-src 'self'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'",
            "x-content-type-options": "nosniff" });
          response.end(printResumeHtml(variant)); return;
        }
        if (request.method === "POST" && request.url === "/api/profile/delete") {
          claimProfileOperation(key);
          jobWorkspace.invalidateProfile(key);
          await profileStore.delete(key);
          jobWorkspace.forgetProfile(key);
          sendJson(response, 200, { deleted: true }); return;
        }
        if (request.method !== "POST") { sendJson(response, 404, { error: "not_found" }); return; }
        const restoring = request.url === '/api/profile/restore';
        const input = restoring
          ? await checkRestore(request, response, profileStore, key)
          : await readJson(request);
        if (restoring && !input) return;
        if (desktopResumeAction(request.url) && input.source_reviewed !== true) { sendJson(response,400,{error:'confirmed_resume_required'});return; }
        const isCurrentOperation = claimProfileOperation(key,taskScope(request.url));
        if(request.url==='/api/profile/organization/extract'){
          // An entry-specific choice is bound to the accepted task and its consent snapshot.
          if(input.organizationModel!==undefined&&(!request[acceptedTask]||!modelExecution)){sendJson(response,409,{error:'ai_configuration_changed'});return;}
          if(input.source_reviewed!==true||typeof input.resume_text!=='string'||!input.resume_text.trim()||input.resume_text.length>95000&&!importPayload(request.url,input)){sendJson(response,400,{error:'confirmed_resume_required'});return;}
          const current=await profileStore.read(key);let analysisOrigin,reportQuestion='';
          if(input.analysis_origin){try{const requested=input.analysis_origin;if(!requested||typeof requested!=='object'||Array.isArray(requested))throw Error('organization_origin_invalid');if(requested.report){
              const {origin,receipt}=requested.report;
              if(!origin?.historyScope||origin.workspaceId!==null||requested.evidenceId!==origin.evidenceId||requested.historyId!==origin.historyId||
                typeof receipt!=='string'||signHistory(key,['organize-answer',origin])!==receipt||!input.resume_text.includes(origin.originalAnswer))throw Error('organization_origin_invalid');
              const stored=await baseStore.readOrganizationHistoryJob(key,origin);
              const {question,questionReceipt}=requested.report;
              reportQuestion=typeof question==='string'&&typeof questionReceipt==='string'&&questionReceipt===signHistory(key,['organize-question',origin,question])?question:stored.question;
              analysisOrigin=origin;
            }else{const id=requested.workspaceId??null,sourceJob=requested.historyId!==undefined?await baseStore.readOrganizationHistoryJob(key,requested):id?(await baseStore.readWorkspace(key,id)).job:await baseStore.readJob(key);analysisOrigin=resolveAnalysisOrganizationOrigin(current,sourceJob,id,requested.evidenceId,input.resume_text,requested.historyId);
              const answer=sourceJob.session.userEvidence.find(a=>a.id===requested.evidenceId);
              reportQuestion=sourceJob.session.committedAnalysis.systemFollowUps?.find(q=>q.id&&q.id===answer.follow_up_id)?.question??'';}}catch(e){sendJson(response,409,{error:e.message==='organization_origin_invalid'?e.message:'organization_origin_changed'});return;}}
          let context;
          if(input.continuation){
            const {proposalId,answers}=input.continuation;
            try{const {proposals}=await baseStore.readOrganization(key);context=continuationContext(proposals.find(p=>p.id===proposalId),answers,input.resume_text,analysisOrigin);}
            catch{sendJson(response,409,{error:'resume_structure_invalid'});return;}
          }
          if(!analysisOrigin&&input.organizerDraft){
            const draft=input.organizerDraft;
            if(!context&&draft.previous){
              const {proposals}=await baseStore.readOrganization(key);
              const previous=proposals.find(p=>p.id===draft.previous&&p.draftId===draft.id&&p.draftMode===draft.mode&&
                p.status==='pending'&&!p.analysisOrigin&&!p.importParent&&p.sourceText===input.resume_text);
              if(previous)context={materialRerun:true,prior:previous.candidate,bindings:previous.candidate.organizationAnswers??[],
                baseEnd:previous.candidate.organizationBaseEnd??previous.sourceText.length};
            }
            context={...context,reviewMaterialFields:true,importCoverage:draft.mode==='import',isCurrent:()=>isCurrentOperation()&&!taskContext.getStore()?.signal?.aborted};
          }
          if(analysisOrigin)context={...context,reportAnswer:{evidenceId:analysisOrigin.evidenceId,originalAnswer:analysisOrigin.originalAnswer,question:reportQuestion},isCurrent:()=>isCurrentOperation()&&!taskContext.getStore()?.signal?.aborted};
          const extracted=await (async()=>{try{const r=await extractOrganizationFacts(input.resume_text,context);if(r.ok&&r.empty!==true){validateProfile(r.value);if(r.value.resumeText!==input.resume_text)throw Error('invalid_extraction');}return r;}catch{return {ok:false,error:'extraction_failed'};}})();
          if(!isCurrentOperation()){sendJson(response,409,{error:'superseded_request'});return;}
          if(!extracted.ok){
            const codes={ai_organization_context_exceeded:'ai_organization_context_exceeded',ai_provider_failed:'resume_ai_service_failed',ai_rate_limited:'ai_rate_limited',ai_balance_insufficient:'ai_balance_insufficient',ai_auth_failed:'resume_ai_auth_failed',ai_invalid_response:'resume_structure_invalid',ai_key_required:'resume_ai_configuration_required',ai_capability_required:'ai_capability_required',ai_network_failed:'resume_ai_network_failed',ai_timeout:'resume_ai_timeout'};
            const failure=extractionFailure(extracted);
            sendJson(response,502,{...failure,error:codes[extracted.error]??failure.error});return;
          }
          if(extracted.empty===true){sendJson(response,200,{empty:true});return;}
          try{const proposal=await baseStore.saveOrganization(key,input.resume_text,extracted.value,current.revision,analysisOrigin,input.organizerDraft);sendJson(response,200,{proposal});}catch(e){sendJson(response,409,{error:/^profile_revision_conflict$|^organization_origin_/.test(e.message)?e.message:'organization_save_failed'});}return;
        }
        const importing = request.url === "/api/profile/import";
        if (importing || request.url === "/api/profile/delete-resume" || request.url === "/api/profile/replace-resume") {
          const current = await profileStore.read(key);
          if (importing) {
            if (current.resumeText || current.experiences.length) {
              sendJson(response, 409, { error: "delete_or_export_existing_profile_first" }); return;
            }
          } else if (current.revision !== input.expected_revision) {
            sendJson(response, 409, { error: "profile_revision_conflict" }); return;
          }
          let updated;
          if (request.url === "/api/profile/delete-resume") updated = removeResumeSource(current);
          else {
            if (!importing && (typeof input.resume_text !== "string" || !input.resume_text.trim())) {
              sendJson(response, 400, { error: "confirmed_resume_required" }); return;
            }
            const extracted = await extractResumeSafely(input.resume_text);
            if (!isCurrentOperation()) { sendJson(response, 409, { error: "superseded_request" }); return; }
            if (!extracted.ok) {
              sendJson(response, 502, extractionFailure(extracted)); return;
            }
            updated = replaceResumeSource(current, input.resume_text, extracted.value);
          }
          try { await profileStore.save(key, updated, current.revision); }
          catch (error) { if(request.url === '/api/profile/delete-resume') throw error;
            sendJson(response, error.message === 'profile_revision_conflict' ? 409 : 503,
              { error: error.message === 'profile_revision_conflict' ? error.message : 'resume_save_failed',
                ...(error.message === 'profile_revision_conflict' ? {} : { pendingProfile: updated, expectedRevision: current.revision }) }); return; }
          if (importing) {
            sendJson(response, 200, { profile: updated }); return;
          }
          const job = await getProfileJob(key, updated);
          sendJson(response, 200, { profile: updated, jobNeedsUpdate: !!job }); return;
        }
        if (request.url === "/api/profile/edit") {
          const current = await profileStore.read(key);
          if (current.revision !== input.expected_revision) {
            sendJson(response, 409, { error: "profile_revision_conflict" }); return;
          }
          const updated = applyProfileEdit(current, input.operation, input.data ?? {});
          if(updated!==current)await profileStore.save(key, updated, current.revision,undefined,undefined,{clearDrafts:input.operation==='clear_experience_archive'});
          const job = await getProfileJob(key, updated);
          sendJson(response, 200, { profile: updated, jobNeedsUpdate: !!job?.session.committedAnalysis.stale }); return;
        }
        if (restoring) {
          await commitRestore(response, profileStore, key, input, getProfileJob);
          return;
        }
        if (request.url === "/api/profile/preparation/generate") {
          const profile = await profileStore.read(key), job = await getProfileJob(key, profile);
          if (!job?.session?.committedAnalysis || job.session.committedAnalysis.stale ||
              job.session.committedAnalysis.evidenceSnapshotId !== evidenceSnapshotId(profile)) {
            sendJson(response, 409, { error: "current_job_required" }); return;
          }
          const previous = await profileStore.readVariant(key);
          if (previous && input.confirm_replace !== true) {
            sendJson(response, 409, { error: "confirm_regeneration_required" }); return;
          }
          const result = await generateResumeVariant(profile, job.session.committedAnalysis.requirements,
            previous && input.preserve_selection === true ?
              { requiredExperienceIds: previous.experiences.map((item) => item.experienceId) } : {});
          const latest = await profileStore.read(key);
          if (!isCurrentOperation() || !jobWorkspace.isCurrentJob(key, job) ||
              latest.revision !== profile.revision) {
            sendJson(response, 409, { error: "superseded_request" }); return;
          }
          if (!result.ok) { sendJson(response, 502, { error: "resume_generation_unavailable",
            attempts: result.attempts }); return; }
          const variant = variantFromSelection(profile, job.session, result.value, result.input, result.expressions);
          variant.basics=sharedResumeBasics(profile);
          if(previous?.presentation){variant.presentation=structuredClone(previous.presentation);variant.presentation.hiddenExperienceIds=(variant.presentation.hiddenExperienceIds??[]).filter(id=>variant.experiences.some(e=>e.experienceId===id));variant.presentation.hiddenSkillIds=(variant.presentation.hiddenSkillIds??[]).filter(id=>variant.skills.some(s=>s.id===id));}
          if(previous?.targetRole)variant.targetRole=previous.targetRole;
          if(previous?.summary)variant.summary=previous.summary;
          variant.revision = (previous?.revision ?? 0) + 1;
          await profileStore.saveVariant(key, variant, previous?.revision ?? 0, profile.revision);
          sendJson(response, 200, { variant, stale: false }); return;
        }
        if (["/api/profile/preparation/edit", "/api/profile/preparation/save",
          "/api/profile/preparation/rewrite"].includes(request.url)) {
          const profile = await profileStore.read(key), previous = await profileStore.readVariant(key);
          if (!previous || previous.revision !== input.expected_revision) {
            sendJson(response, 409, { error: "variant_revision_conflict" }); return;
          }
          const currentJob = (await getProfileJob(key, profile))?.session?.committedAnalysis;
          if (variantIsStale(previous, profile, currentJob ? { jdText: currentJob.jdText } : null)) {
            sendJson(response, 409, { error: "variant_uses_old_profile" }); return;
          }
          let variant;
          if (request.url === "/api/profile/preparation/edit") {
            variant = editResumeVariant(previous, profile, input.operation, input.data);
          } else if (request.url === "/api/profile/preparation/save") {
            const edits = input.edits ?? [];
            if (!Array.isArray(edits) || edits.length > 100 || edits.some((item) =>
              typeof item?.experienceId !== "string" || typeof item.bulletId !== "string" ||
              typeof item.text !== "string")) {
              sendJson(response, 400, { error: "invalid_variant_edit" }); return;
            }
            const ids = new Set();
            let reviewed = previous;
            for (const item of edits) {
              const id = `${item.experienceId}:${item.bulletId}`;
              if (ids.has(id)) { sendJson(response, 400, { error: "invalid_variant_edit" }); return; }
              ids.add(id);
              reviewed = editResumeVariant(reviewed, profile, "edit_bullet", item);
            }
            const errors = reviewVariantEdits(reviewed, profile);
            if (errors.length) { sendJson(response, 409, { error: errors[0], invalidEdits: reviewed.experiences.flatMap((experience) =>
              experience.bullets.filter((bullet) => reviewVariantEdits({ ...reviewed, experiences: [{ ...experience, bullets: [bullet] }] }, profile).length)
                .map((bullet) => ({ experienceId: experience.experienceId, bulletId: bullet.id }))) }); return; }
            if (reviewed.experiences.some((item) => item.bullets.some((bullet) => bullet.edited)) &&
                input.reviewed_edits !== true) {
              sendJson(response, 409, { error: "edited_text_review_required" }); return;
            }
            variant = { ...reviewed, status: "reviewed", revision: previous.revision + 1 };
          } else {
            const entry = previous.experiences.find((item) => item.experienceId === input.experience_id);
            const bullet = entry?.bullets.find((item) => item.id === input.bullet_id);
            if (!bullet || !["concise", "relevance", "restate"].includes(input.goal)) {
              sendJson(response, 400, { error: "invalid_variant_edit" }); return;
            }
            const job = (await getProfileJob(key, profile))?.session?.committedAnalysis;
            if (!job || job.jdText !== previous.jobJdText) {
              sendJson(response, 409, { error: "current_job_required" }); return;
            }
            const result = await generateResumeVariant(profile, job.requirements,
              { mode: "rewrite", allowedEvidenceIds: bullet.evidenceIds, goal: input.goal });
            if (!isCurrentOperation() || (await profileStore.read(key)).revision !== profile.revision) {
              sendJson(response, 409, { error: "superseded_request" }); return;
            }
            if (!result.ok) { sendJson(response, 502, { error: "resume_generation_unavailable",
              attempts: result.attempts }); return; }
            variant = rewriteResumeBullet(previous, profile, input.experience_id, input.bullet_id,
              result.value, result.input, result.expressions);
          }
          await profileStore.saveVariant(key, variant, previous.revision, profile.revision);
          sendJson(response, 200, { variant, stale: false }); return;
        }
        if (request.url === "/api/profile/analyze") {
          const scope = workspaceContext.getStore();
          const identity = scope ? await baseStore.readWorkspace(key, scope) : null;
          if (identity && input.jd_text !== identity.confirmed_job_text) {
            sendJson(response, 409, { error: "workspace_jd_conflict" }); return;
          }
          const profile = await profileStore.read(key);
          const before = await getProfileJob(key, profile);
          if(!jobSources(profile).length)throw Error('profile_has_no_active_evidence');
          const jdText=identity?.confirmed_job_text??input.jd_text;
          if(typeof jdText!=='string'||!jdText.trim())throw Error('jd_required');
          const sourceJob=identity?.origin_opportunity_id?await baseStore.readJobOpportunity(key,identity.origin_opportunity_id):null;
          const localRisk=inspectJobRisk(sourceJob??{title:identity?.title??'',company:identity?.company??'',description:jdText});
          const operationId=taskContext.getStore()?.task_id??randomUUID(),signal=taskContext.getStore()?.signal;
          const riskContext={jdText,operationId,jobId:sourceJob?.id??identity?.id??null,now};
          if(scope)await baseStore.saveWorkspaceRiskReview(key,scope,riskState('running',riskContext),{expectedJdHash:jdHash(jdText),isCurrent:isCurrentOperation});
          const reviewed=await reviewJobRisk({key,workspaceId:scope??'legacy',jobId:riskContext.jobId,jdText,title:identity?.title??sourceJob?.title??'',company:identity?.company??sourceJob?.company??'',localRisk,previous:identity?.aiRiskReview??before?.session?.committedAnalysis?.aiRiskReview,signal});
          const riskReview=riskState(reviewed.status,{...reviewed,...riskContext});
          if(scope){try{await baseStore.saveWorkspaceRiskReview(key,scope,riskReview,{expectedJdHash:jdHash(jdText),expectedOperationId:operationId,isCurrent:()=>riskReview.status==='cancelled'||isCurrentOperation()});}catch(e){if(riskReview.status!=='cancelled')throw e;}}
          if(signal?.aborted||riskReview.status==='cancelled')throw Error('task_cancelled');
          if(!isCurrentOperation())throw Error('superseded_request');
          const reportStage=taskContext.getStore()?.reportStage;
          const result = await analyzeProfileJob(profile, identity?.confirmed_job_text ?? input.jd_text, {
            analyzeJD:reportingStage(reportStage,'requirements',analyzeJD),
            analyzeCandidate:reportingStage(reportStage,'experience',analyzeProfileCandidate), previous: before?.session, jobTitle:identity?.title });
          const latestProfile = await profileStore.read(key);
          if (!isCurrentOperation() || latestProfile.revision !== profile.revision ||
              evidenceSnapshotId(latestProfile) !== evidenceSnapshotId(profile)) {
            sendJson(response, 409, { error: "superseded_request" }); return;
          }
          if (!result.ok) {
            sendJson(response, 502, { error: "analysis_unavailable", failedStage: result.failedStage,riskReview }); return;
          }
          reportStage?.('saving');
          result.session.committedAnalysis.aiRiskReview=riskReview;
          await saveProfileJob(key, { session: result.session, sources: result.sources }, profile.revision);
          sendJson(response, 200, { workspace: buildWorkspaceModel(result.session),riskReview,
            contractVersion: "v2", analysisId: result.session.committedAnalysis.analysisId,
            context: { jdText: result.session.committedAnalysis.jdText,
              analysisId: result.session.committedAnalysis.analysisId,
              stageBContractVersion: "v2",
              evidenceSnapshotId: result.session.committedAnalysis.evidenceSnapshotId } }); return;
        }
        const job = await getProfileJob(key, await profileStore.read(key));
        if (!job || job.session.committedAnalysis?.stageBContractVersion !== "v2") {
          sendJson(response, 409, { error: "v2_analysis_required" }); return;
        }
        if (request.url === "/api/profile/refresh") {
          const profile = await profileStore.read(key);
          const identity = workspaceContext.getStore() ? await baseStore.readWorkspace(key, workspaceContext.getStore()) : null;
          if (identity && identity.confirmed_job_text !== job.session.committedAnalysis.jdText) {
            sendJson(response, 409, { error: "workspace_jd_conflict" }); return;
          }
          const result = await refreshProfileJob(job.session, job.sources, profile,
            { analyzeCandidate: analyzeProfileCandidate });
          const latestProfile = await profileStore.read(key);
          if (!isCurrentOperation() || latestProfile.revision !== profile.revision ||
              !jobWorkspace.isCurrentJob(key, job)) {
            sendJson(response, 409, { error: "superseded_request" }); return;
          }
          if (!result.ok) {
            sendJson(response, 502, { error: result.error, workspace: buildWorkspaceModel(job.session),
              stale: true }); return;
          }
          const updatedJob = { session: result.session, sources: result.sources };
          await saveProfileJob(key, updatedJob, profile.revision);
          sendJson(response, 200, { workspace: buildWorkspaceModel(updatedJob.session), stale: false }); return;
        }
        if (request.url === "/api/profile/skip") {
          if (job.session.committedAnalysis.stale) {
            sendJson(response, 409, { error: "analysis_uses_old_profile" }); return;
          }
          const updatedJob = { ...job, session: skipFollowUp(job.session, input.follow_up_id) };
          await saveProfileJob(key, updatedJob, (await profileStore.read(key)).revision);
          sendJson(response, 200, { workspace: buildWorkspaceModel(updatedJob.session) }); return;
        }
        const prior=input.continuedRecord;
        const updating=['/api/profile/answer','/api/profile/proactive'].includes(request.url);
        if(updating&&prior&&(!/^[ow]:[\w-]{1,120}$/.test(prior.scope)||workspaceResultId(prior.scope,job.session)!==prior.id||
            !await baseStore.readAnalysisHistory(key,prior.scope,prior.id))){
          sendJson(response,409,{error:'analysis_history_scope_conflict'});return;
        }
        const supplementCandidate=queued=>reportingStage(taskContext.getStore()?.reportStage,'supplement',updating&&prior?continuedCandidate(analyzeProfileCandidate,job.session,queued.pendingEvidence[0]):analyzeProfileCandidate);
        if (updating) {
          const profile = await profileStore.read(key);
          const committed = job.session.committedAnalysis;
          if (committed.stale || committed.evidenceSnapshotId !== evidenceSnapshotId(profile)) {
            sendJson(response, 409, { error: "analysis_uses_old_profile" }); return;
          }
          let queued;
          const answering = request.url === "/api/profile/answer";
          if (answering) {
            if (input.retry_pending && !job.session.pendingEvidence.length) {
              sendJson(response, 400, { error: "no_pending_update" }); return;
            }
            const question = committed.systemFollowUps.find((item) =>
              item.id === input.follow_up_id);
            if (!input.retry_pending && !question) {
              sendJson(response, 400, { error: "unknown_follow_up" }); return;
            }
            const previousAnswer = question && job.session.userEvidence.find((item) => item.follow_up_id === question.id);
            if (!input.retry_pending && input.choice === "unknown" && question.kind !== "minimum_duration" && !previousAnswer) {
              if (committed.answeredFollowUpIds.includes(question.id)) {
                sendJson(response, 200, { workspace: buildWorkspaceModel(job.session) }); return;
              }
              const updatedJob = { ...job, session: skipFollowUp(job.session, question.id) };
              await saveProfileJob(key, updatedJob, profile.revision);
              sendJson(response, 200, { workspace: buildWorkspaceModel(updatedJob.session) }); return;
            }
            const rawText = input.retry_pending ? "" : question.kind === "minimum_duration" ? "" :
              input.choice === "none" ? "我明确完全没有相关经历" : input.raw_text ?? "";
            queued = input.retry_pending ? job.session : queueUserEvidence(job.session,
              { targetRequirementIds: question.requirement_ids, rawText,
                evidencePurpose: input.choice === "none" ? "negative" : input.choice === "unknown" ? "unknown" :
                  input.evidence_purpose === "negative" ? "negative" : "factual",
                choice: question.kind === "minimum_duration" || input.choice === "unknown" ? input.choice : null,
                followUpId: question.id, replacesId: previousAnswer?.id ?? null });
          } else {
            const target = committed.requirements.find((item) => item.requirement_id === input.requirement_id);
            const existing = job.session.userEvidence.findLast((item) => !item.duration_choice &&
              !item.follow_up_id && item.related_requirement_ids.includes(input.requirement_id));
            if (input.choice === "unknown" && !input.retry_pending && !existing) {
              if (!target || target.classification === "bonus" || target.gate_type === "minimum_duration") {
                sendJson(response, 400, { error: "invalid_proactive_evidence" }); return;
              }
              sendJson(response, 200, { workspace: buildWorkspaceModel(job.session), unresolved: true }); return;
            }
            const rawText = input.choice === "none" ? "我明确完全没有相关经历" :
              input.choice === "unknown" ? "" : input.raw_text;
            if (!target || target.classification === "bonus" || target.gate_type === "minimum_duration" ||
                typeof rawText !== "string" || !rawText.trim() && !(input.choice === "unknown" && existing)) {
              sendJson(response, 400, { error: "invalid_proactive_evidence" }); return;
            }
            if (input.retry_pending && (job.session.pendingEvidence[0]?.follow_up_id ||
                job.session.pendingEvidence[0]?.related_requirement_ids[0] !== target.requirement_id ||
                !job.session.pendingEvidence.length)) {
              sendJson(response, 400, { error: "no_pending_update" }); return;
            }
            queued = input.retry_pending ? job.session : queueUserEvidence(job.session,
              { targetRequirementIds: [target.requirement_id], rawText, replacesId: existing?.id ?? null,
                evidencePurpose: input.choice === "none" || input.evidence_purpose === "negative" ? "negative" :
                  input.choice === "unknown" ? "unknown" : "factual",
                choice: input.choice === "unknown" ? "unknown" : null });
          }
          const apply = answering || prior ? applyProfilePendingEvidence : applyProfileProactiveEvidence;
          const result = await apply(queued, profile, { analyzeCandidate: supplementCandidate(queued) });
          const latestProfile = await profileStore.read(key);
          if (!isCurrentOperation() || latestProfile.revision !== profile.revision ||
              !jobWorkspace.isCurrentJob(key, job)) {
            sendJson(response, 409, { error: "superseded_request" }); return;
          }
          const updatedJob = { session: result.session,
            sources: result.ok ? jobSources(profile, result.session.userEvidence,result.session.committedAnalysis.requirements) : job.sources };
          await saveProfileJob(key, updatedJob, profile.revision);
          sendJson(response, result.ok ? 200 : 502, { workspace: buildWorkspaceModel(updatedJob.session),
            ...(result.ok && prior ? {continuedRecord:{scope:prior.scope,id:workspaceResultId(prior.scope,result.session)}} : {}),
            ...(result.ok ? {} : { error: "update_unavailable" }) }); return;
        }
        if (request.url === "/api/profile/save-followup") {
          const current=await profileStore.read(key),answer=job.session.userEvidence.find(item=>item.id===input.evidence_id);
          if(!isReusableAnalysisAnswer(answer,current)||input.reviewed!==true||typeof input.text!=='string'||!input.text.trim()){
            sendJson(response,400,{error:'reviewed_reusable_fact_required'});return;
          }
          if(current.revision!==input.expected_revision){sendJson(response,409,{error:'profile_revision_conflict'});return;}
          // Legacy callers get an explicit upgrade path, never a fictitious save
          // or an unexpected paid request. The original Job answer is untouched.
          sendJson(response,409,{error:'organization_required',organizationRequired:true,nextAction:'organize_experience',message:'请先完成 AI 整理并确认，再加入我的经历。'});return;
        }
        sendJson(response, 404, { error: "not_found" }); return;
      } catch (error) {
        if (["jd_confirmation_required", "invalid_exploration_input", "invalid_role_edit", "invalid_profile_operation", TARGET_ROLE_ERROR, EXPECTED_CITY_ERROR, ...Object.values(profileUrlFields).flatMap(label=>[`${label}不能超过 ${PROFILE_URL_LIMIT} 个字符`,`${label}请填写完整的 http 或 https 地址`]), ...['身高','体重'].flatMap(label=>[`${label}最多保留两位小数`,`${label}请填写大于零的数值`]), "请输入有效的邮箱地址", "请输入有效的手机或联系电话"].includes(error.message)) {
          sendJson(response, 400, { error: error.message }); return;
        }
        if (["invalid_task_action", "task_in_progress", "beta_rate_limit"].includes(error.message)) {
          sendJson(response, error.message === "beta_rate_limit" ? 429 :
            error.message === "task_in_progress" ? 409 : 400, { error: error.message }); return;
        }
        const known = ["workspace_has_application", "workspace_jd_conflict", "job_workspace_not_found", "invalid_job_workspace", "profile_revision_conflict", "profile_unavailable", "profile_has_no_active_evidence",
          "invalid_profile", "invalid_profile_id", "invalid_profile_evidence", "invalid_experience", "invalid_experience_dates",
          "invalid_resume_source", "invalid_user_source", "source_archive_full", "invalid_profile_source",
          "resume_source_missing", "confirmed_resume_required", "invalid_extraction",
          "invalid_user_fact", "invalid_skill", "invalid_pending_disposition",
          "unknown_fact", "unknown_pending_fact", "unknown_experience", "variant_revision_conflict",
          "variant_required", "variant_uses_old_profile", "invalid_variant_edit",
          "invalid_resume_selection", "no_active_evidence", "profile_evidence_needs_review",
          "role_direction_unavailable", "stale_profile_analysis", "Invalid Evidence update state", "Invalid Evidence answer"];
        sendJson(response, known.includes(error.message) ? 409 : 502,
          { error: known.includes(error.message) ? error.message : "profile_workflow_unavailable" }); return;
      }
    }
    const paidRoute = request.method === "POST" &&
      ["/api/analyze", "/api/stage-a", "/api/update"].includes(request.url);
    const protectedRoute = paidRoute || request.method === "POST" && request.url === "/api/skip-follow-up";
    if (protectedRoute && !beta.authenticate(request.headers.cookie)) {
      sendJson(response, 401, { error: "beta_access_required" }); return;
    }
    if (paidRoute && !beta.allowPaid(request.headers.cookie)) {
      sendJson(response, 429, { error: "beta_rate_limit" }); return;
    }
    if (request.method === "POST" && ["/api/analyze", "/api/update", "/api/skip-follow-up"].includes(request.url)) {
      let input;
      try { input = await readJson(request); }
      catch { sendJson(response, 400, { error: "invalid_request" }); return; }
      try {
        if(input.history?.scope?.startsWith('w:')&&(!desktopProfileKey||typeof input.history.parentId!=='string'||!input.history.parentId||
           !await baseStore.readAnalysisHistory(desktopProfileKey,input.history.scope,input.history.parentId))){
          sendJson(response,409,{error:'analysis_history_scope_conflict'});return;
        }
        const sendStage=progressReporter(request,response,'stage');
        const access=analysisMaterials.getStore(),includeArchive=access?.scope==='analysisFacts';
        const reportStage=stage=>{access?.signal?.throwIfAborted();sendStage(stage);};
        if(includeArchive){
          const approved=await aiModels.describe(desktopProfileKey,'analysis',undefined,access.scope);

          if(input.analysisModel?.id!==approved.model.id || input.analysisModel.signature!==approved.configurationSignature){
            sendJson(response,409,{error:'ai_configuration_changed'});return;
          }
          access.model={id:approved.model.id,configurationSignature:approved.configurationSignature};
        }
        let historicalSource=null;
        const replyWithHistory=async(result,kind)=>{
          access?.signal?.throwIfAborted();
          const round=result.session.committedAnalysis, h=input.history;
          if(includeArchive && result.ok && round.archiveFacts?.length){
            try{resolveJobFacts(await baseStore.read(desktopProfileKey),round.archiveFacts);}
            catch(error){if(error.message!=='historical_source_unavailable')throw error;sendJson(response,409,{error:'analysis_uses_old_profile'});return;}
          }
          const workspace=buildWorkspaceModel(result.session);
          if(h&&desktopProfileKey&&result.ok){
            if(!/^[a-f0-9-]{36}$/.test(h.id)||!/^([ows]):[\w-]{1,120}$/.test(h.scope)||typeof h.title!=='string'||h.title.length>200||typeof h.company!=='string'||h.company.length>200)throw Error('invalid_analysis_history');
            const original=historicalSource?.originalSources;
            const continuation=original?profileRoundCheckpoint(result.session,original):continuationSnapshot(result.session,h.reference);
            const row={...(continuation?{continuation}:{}),id:h.id,scope:h.scope,title:historicalSource?.item.title??(h.title||'单次分析'),company:historicalSource?.item.company??h.company,at:new Date().toISOString(),kind,jdText:result.session.committedAnalysis.jdText,result:historyResult(workspace)};
            try{await baseStore.saveDirectAnalysisHistory(desktopProfileKey,row,()=>!response.destroyed);}
            catch{if(!response.destroyed)sendJson(response,503,{error:'analysis_history_save_failed',session:result.session,workspace,retry:{row,receipt:signHistory(desktopProfileKey,row)}});return;}
          }
          sendJson(response,result.ok?200:502,{session:result.session,workspace,...(h&&desktopProfileKey&&result.ok?{historySaved:true,historyId:h.id}:{}),...(result.ok?{}:{error:'update_unavailable'})});
        };
        if (request.url === "/api/analyze") {
          if (typeof input.resume_text !== "string" || (!includeArchive && !input.resume_text.trim()) ||
              typeof input.jd_text !== "string" || !input.jd_text.trim()) {
            sendJson(response, 400, { error: "confirmed_resume_and_jd_required" }); return;
          }
          const archiveOnly = includeArchive && !input.resume_text.trim();
          const materialText = archiveOnly ? '' : input.resume_text;
          const materialKind = input.material_kind === 'material' ? 'material' : 'resume';
          if (archiveOnly && !activeEvidenceSources(await baseStore.read(desktopProfileKey)).length) {
            sendJson(response, 400, {error:'analysis_materials_required'}); return;
          }
          let session = input.session?.committedAnalysis ? input.session : emptySession();
          if (session.jdText !== input.jd_text) session = invalidateStageAOnJdEdit(session, input.jd_text);
          if (session.resumeText !== materialText) session = invalidateStageBOnResumeEdit(session, materialText);
          let references;
          const matchCandidate=includeArchive?async input=>{
            // Evidence may have been edited or withdrawn while the JD was being analyzed.
            const profile=await baseStore.read(desktopProfileKey);
            const facts=directJobFacts(profile,input.requirements,input.resumeText);
            if (archiveOnly && !facts.length) return {ok:false,error:'analysis_materials_required'};
            references=factReferences(profile,facts);
            return directCandidate(analyzeProfileCandidate,facts,materialKind)(input);
          }:analyzeCandidate;
          const result = await analyzeInitial(session, { allowArchive:archiveOnly, analyzeJD:reportingStage(reportStage,'requirements',analyzeJD), analyzeCandidate:reportingStage(reportStage,'resume',matchCandidate) });
          if(result.ok && references){
            result.session.committedAnalysis.archiveFacts=references;
            result.session.committedAnalysis.materialKind=archiveOnly?'archive':materialKind;
          }
          if (result.error==='analysis_materials_required'){sendJson(response,400,{error:result.error});return;}
          if (!result.ok) {
            sendJson(response, 502, { error: "analysis_unavailable", failedStage: result.failedStage,
              session: result.session }); return;
          }
          reportStage('saving');
          await replyWithHistory(result,'analysis');
          return;
        }
        let session = input.session, updateCandidate=analyzeCandidate;
        const h=input.history;
        if(request.url==='/api/update' && h?.parentId && desktopProfileKey){
          const scope=String(h.scope).startsWith('s:')?'standalone':h.scope;
          const source=await baseStore.readAnalysisHistory(desktopProfileKey,scope,h.parentId,{resumeText:session?.resumeText});
          if(!source?.session||source.item.scope!==h.scope||source.item.jdText!==session?.jdText){
            sendJson(response,409,{error:'analysis_history_scope_conflict'});return;
          }
          const pending=session.pendingEvidence?.[0];
          historicalSource=source;session=source.session;
          if(input.retry_pending&&pending){
            session=queueUserEvidence(session,{targetRequirementIds:pending.related_requirement_ids,rawText:pending.raw_text,
              choice:pending.duration_choice??pending.answer_choice??null,followUpId:pending.follow_up_id,
              replacesId:pending.replaces_id,evidencePurpose:pending.evidence_purpose});
            if(/^[0-9a-f-]{36}$/i.test(pending.id)&&!session.userEvidence.some(e=>e.id===pending.id))session.pendingEvidence[0].id=pending.id;
          }
        }
        if (!session?.committedAnalysis?.decision || !Array.isArray(session.pendingEvidence)) {
          sendJson(response, 400, { error: "complete_analysis_required" }); return;
        }
        if (request.url === "/api/skip-follow-up") {
          const next = skipFollowUp(session, input.follow_up_id);
          sendJson(response, 200, { session: next, workspace: buildWorkspaceModel(next) }); return;
        }
        const queued = input.retry_pending ? session : queueUserEvidence(session, {
          targetRequirementIds: input.target_requirement_ids, rawText: input.raw_text,
          choice: input.choice ?? null, replacesId: input.replaces_id ?? null,
          followUpId: input.follow_up_id ?? null,
          ...(historicalSource?.managedWorkspace && historicalSource.originalSources ?
            {evidencePurpose:input.evidence_purpose==='negative'?'negative':'factual'} : {}),
        });
        let references;
        if(includeArchive && !historicalSource?.originalSources){
          const profile=await baseStore.read(desktopProfileKey);
          const prior=historicalSource?.session.committedAnalysis.archiveFacts;
          const facts=prior ? resolveJobFacts(profile,prior) : directJobFacts(profile,session.committedAnalysis.requirements,session.resumeText);
          const match=directCandidate(analyzeProfileCandidate,facts,session.committedAnalysis.materialKind);
          updateCandidate=options=>{
            references=prior??factReferences(profile,facts);
            return match(options);
          };
        }
        if(historicalSource)updateCandidate=continuedCandidate(historicalSource.originalSources?analyzeProfileCandidate:updateCandidate,historicalSource.session,queued.pendingEvidence[0]);
        updateCandidate=reportingStage(reportStage,'supplement',updateCandidate);
        const result = historicalSource?.originalSources ?
          await applyProfilePendingEvidence(queued,null,{analyzeCandidate:updateCandidate,originalSources:historicalSource.originalSources.sources}) :
          await applyPendingEvidence(queued,{analyzeCandidate:updateCandidate});
        if(result.ok && references)result.session.committedAnalysis.archiveFacts=references;
        await replyWithHistory(result,'update');
      } catch {
        sendJson(response, 502, { error: "workflow_unavailable" });
      }
      return;
    }
    if (request.method === "POST" && request.url === "/api/stage-a") {
      response.setHeader("cache-control", "no-store");
      response.setHeader("content-type", "application/json; charset=utf-8");
      if (request.headers["content-type"]?.split(";")[0] !== "application/json") {
        response.writeHead(415); response.end(JSON.stringify({ error: "json_required" })); return;
      }
      let input;
      try {
        let body = "";
        for await (const chunk of request) {
          body += chunk;
          if (body.length > 1_000_000) { response.writeHead(413); response.end(JSON.stringify({ error: "input_too_large" })); return; }
        }
        input = JSON.parse(body);
        if (!input || typeof input !== "object" || Array.isArray(input) ||
            Object.keys(input).join() !== "jd_text" || typeof input.jd_text !== "string" || !input.jd_text.trim()) {
          response.writeHead(400); response.end(JSON.stringify({ error: "jd_text_required" })); return;
        }
      } catch {
        response.writeHead(400); response.end(JSON.stringify({ error: "invalid_request" })); return;
      }
      try {
        const result = await analyzeJD(input.jd_text);
        if (!result.ok) {
          response.writeHead(502); response.end(JSON.stringify({ error: result.error, attempts: result.attempts })); return;
        }
        response.writeHead(200); response.end(JSON.stringify({ requirements: result.value.requirements }));
      } catch {
        response.writeHead(502); response.end(JSON.stringify({ error: "stage_a_unavailable" }));
      }
      return;
    }
    return serveResource(request,response);
  };
  const server = createServer((request, response) => {
    if (requestGuard && !requestGuard(request, response)) { sendJson(response, 403, { error: 'local_access_denied' }); return; }
    if(customDesktopPage&&request.method==='GET'&&request.url.startsWith('/__acceptance/site?')){
      void customDesktopPage(new URL(request.url,'http://localhost').searchParams.get('url')).then(html=>{response.setHeader('Content-Type','text/html; charset=utf-8');response.end(html);},()=>sendJson(response,500,{error:'acceptance_page_unavailable'}));return;
    }
    if(governance) {
      try {if(!governance.allowRequest(request) && !(request.method === 'POST' && desktopResumeImport && (desktopResumeAction(request.url) || request.url === '/api/profile/tasks'))){sendJson(response,403,{error:'governance_capability_disabled'});return;}}
      catch {sendJson(response,403,{error:'governance_environment_denied'});return;}
    }
    if (desktopProfileKey) request.headers['x-profile-key'] = desktopProfileKey;
    let analysis=null;
    if(request.method==='POST'&&['/api/analyze','/api/update'].includes(request.url)){
      const disconnect=new AbortController();
      response.once('close',()=>{if(!response.writableFinished)disconnect.abort();});
      analysis={signal:disconnect.signal,scope:desktopProfileKey&&modelExecution?'analysisFacts':undefined};
    }
    profileContext.run(request.headers['x-profile-key'],()=>workspaceContext.run(request.headers['x-job-workspace-id'] || null, () => analysisMaterials.run(analysis,()=>transferDestination.run(request.headers['x-ai-transfer'],()=>handleRequest(request, response)))))
      .catch(() => { if (!response.headersSent) sendJson(response, 500, { error: 'request_unavailable' }); else response.end(); });
  });
  if(governance)server.once('close',()=>governance.close());
  server.once('close',()=>jobAgent.close());
  server.once('close',()=>sourceJobs.close());
  server.once('close',()=>workbench.close());
  server.once('close',()=>aiModels.close());
  server.once('close',()=>globalMatching.close());
  server.once('close',()=>{for(const service of Object.values(allPlatformSessions))void service.close();});
  if(desktopProfileKey)server.once('listening',()=>{
    void recoverProfileTasks(desktopProfileKey).catch(()=>{}); // retry on first read
    void workbench.start(desktopProfileKey).catch(()=>{});
  });
  return server;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(process.env.PORT ?? 3000);
  createAppServer({ logEvent: (event) => process.stdout.write(JSON.stringify(event) + "\n") }).listen(port, "127.0.0.1", () => {
    process.stdout.write(`Local input page: http://127.0.0.1:${port}\n`);
  });
}
