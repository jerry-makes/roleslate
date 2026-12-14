import {assistantNotifications} from './notification-events.mjs';
import {scopeSummary} from './pool-match-results.mjs';
import appPackage from '../package.json' with {type:'json'};
import {createAIModelAgent} from './ai-agent-transport.mjs';
import {isReusableAnalysisAnswer,resolveAnalysisOrganizationOrigin} from './public/analysis-organization-origin.mjs';
import {continuationContext} from './organization-provenance.mjs';
import {createOrganizationExtractor} from './organization-extractor.mjs';
import { createServer } from "node:http";
import {PROFILE_BUNDLE_TYPE,PROFILE_FILE_LIMIT,readProfileBundle} from './public/profile-archive.mjs';
import {PROFILE_ARCHIVE_BYTES,profileArchiveText,PROFILE_URL_LIMIT,profileUrlFields,TARGET_ROLE_ERROR,EXPECTED_CITY_ERROR} from './public/profile-fields.mjs';
import { shellDocument } from './shell-document.mjs';
import {aiUsageSummary} from './ai-usage-summary.mjs';
import {createAIModels} from './ai-models.mjs';
import {createGlobalMatching} from './global-matching.mjs';
import {createJobAIRiskReview,riskState,visibleAIRisk,jdHash} from './job-ai-risk.mjs';
import {inspectJobRisk} from './job-risk.mjs';
import {independentDocument} from './independent-resumes.mjs';
import {optimizationContext,jobMaterialsContext,proposeResumeOptimization} from './resume-optimization.mjs';
import {expressResumeExperience} from './resume-expression.mjs';
import { configurationView } from './configuration-view.mjs';
import { applicationOverview } from './applications.mjs';
import { createHash,createHmac,randomBytes,randomUUID } from 'node:crypto';
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {join} from 'node:path';
import {createSignedSourceCatalog} from './signed-source-catalog.mjs';
import { Readable } from "node:stream";
import { AsyncLocalStorage } from "node:async_hooks";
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
import { createSourceDiscovery, DISCOVERY_ACTION } from './source-discovery.mjs';
import { createRecruitmentSourceSearch } from './source-ai-search.mjs';
import {createSourceSearchJobs} from './source-search-jobs.mjs';
import {createPublicDirectorySearch} from './public-directory-search.mjs';
import {createAIJobSources} from './ai-job-sources.mjs';
import { CATALOG_COLLECTION_BUDGET, createOpportunityDiscovery, isManualCatalogRequest, OPPORTUNITY_DISCOVERY_ACTION } from './opportunity-discovery.mjs';
import {createBossSessionService} from './boss-session-service.mjs';
import {createBossNormalBrowserDriver} from './boss-normal-browser.mjs';
import {BOSS_MESSAGES} from './boss-source.mjs';
import {JOB_PLATFORMS} from './job-platforms.mjs';
import {createJobPlatformBrowser} from './job-platform-browser.mjs';
import { createJobScreening, SCREEN_ACTION } from './job-screening.mjs';
import { aiProviderConfig } from './app-settings.mjs';
import {createAssistantDocuments,documentErrors} from './assistant-documents.mjs';
import {createAgentProvider} from './agent-provider.mjs';
import {createJobAgent,AGENT_ERRORS} from './job-agent.mjs';
import {createWorkbenchService,workbenchError} from './workbench-service.mjs';
import {workbenchTools,WORK_SCHEMAS,workbenchFormSchema} from './workbench-tools.mjs';
import {validateToolArgs} from './agent-tools.mjs';
import { createRoleExplorer, explorationFromOutput, presentRoleState, explorationSnapshot } from "./role-exploration.mjs";
import { addUserFact, addOwnedUserFact, applyProfileEdit, evidenceSnapshotId, activeEvidenceSources,
  removeResumeSource, replaceResumeSource, validateProfile } from "./profile.mjs";
import { createResumeExtractor } from "./resume-facts.mjs";
import { createStageBV2Analyzer } from "./stage-b-v2.mjs";
import { analyzeProfileJob, applyProfilePendingEvidence, applyProfileProactiveEvidence, jobSources, directJobFacts, hasAnalysisArchiveMaterial, factReferences, resolveJobFacts, directCandidate, jobFactChanges,
  markProfileJobStale, refreshProfileJob } from "./profile-analysis.mjs";
import { availableResumeFacts, createResumeVariantGenerator, editResumeVariant, printResumeHtml,
  reviewVariantEdits, rewriteResumeBullet, variantFromSelection, variantIsStale } from "./resume-variant.mjs";

const assets = new Map([
  ['/matching-record-name.mjs',['public/matching-record-name.mjs','text/javascript; charset=utf-8']],
    ['/notification-center.css',['public/notification-center.css','text/css; charset=utf-8']],
  ['/notification-center.mjs',['public/notification-center.mjs','text/javascript; charset=utf-8']],
  ['/notification-badge-state.mjs',['public/notification-badge-state.mjs','text/javascript; charset=utf-8']],
  ['/notification-motion.mjs',['public/notification-motion.mjs','text/javascript; charset=utf-8']],
  ['/notification-bell-art.mjs',['public/notification-bell-art.mjs','text/javascript; charset=utf-8']],
 ['/assistant-document-edit.mjs',['public/assistant-document-edit.mjs','text/javascript; charset=utf-8']],
 ['/assistant-documents-ui.mjs',['public/assistant-documents-ui.mjs','text/javascript; charset=utf-8']],
 ['/assistant-request-intent.mjs',['public/assistant-request-intent.mjs','text/javascript; charset=utf-8']],
 ['/fact-correction-view.mjs',['public/fact-correction-view.mjs','text/javascript; charset=utf-8']],
 ['/search-highlight.mjs',['public/search-highlight.mjs','text/javascript; charset=utf-8']],
 ['/assistant-documents.css',['public/assistant-documents.css','text/css; charset=utf-8']],
 ['/notice-position.mjs',['public/notice-position.mjs','text/javascript; charset=utf-8']],
 ['/geography-catalog.mjs',['geography-catalog.mjs','text/javascript; charset=utf-8']],
 ['/geography-cities.json',['geography-cities.json','application/json; charset=utf-8']],
 ['/organization-run.mjs',['public/organization-run.mjs','text/javascript; charset=utf-8']],
 ['/analysis-run-progress.mjs',['public/analysis-run-progress.mjs','text/javascript; charset=utf-8']],
 ['/analysis-display-copy.mjs',['public/analysis-display-copy.mjs','text/javascript; charset=utf-8']],
 ['/analysis-risk-view.mjs',['public/analysis-risk-view.mjs','text/javascript; charset=utf-8']],
 ['/read-state.mjs',['public/read-state.mjs','text/javascript; charset=utf-8']],
 ['/job-panel-read.mjs',['public/job-panel-read.mjs','text/javascript; charset=utf-8']],
 ['/navigation-indicator.mjs',['public/navigation-indicator.mjs','text/javascript; charset=utf-8']],
 ['/session-navigation.mjs',['public/session-navigation.mjs','text/javascript; charset=utf-8']],
 ['/view-state.mjs',['public/view-state.mjs','text/javascript; charset=utf-8']],
 ['/support-bundle.mjs',['public/support-bundle.mjs','text/javascript; charset=utf-8']],
 ['/presentation-bootstrap.js',['public/presentation-bootstrap.js','text/javascript; charset=utf-8']],
 ['/assistant-question-motion.css',['public/assistant-question-motion.css','text/css; charset=utf-8']],
 ['/workbench-refinements.css',['public/workbench-refinements.css','text/css; charset=utf-8']],
 ['/accent-palette.css',['public/accent-palette.css','text/css; charset=utf-8']],
 ['/workbench-theme.css',['public/workbench-theme.css','text/css; charset=utf-8']],
 ['/read-watchdog.js',['public/read-watchdog.js','text/javascript; charset=utf-8']],
 ['/action-feedback.mjs',['public/action-feedback.mjs','text/javascript; charset=utf-8']],
 ['/appearance-page.mjs',['public/appearance-page.mjs','text/javascript; charset=utf-8']],
 ['/window-placement-settings.mjs',['public/window-placement-settings.mjs','text/javascript; charset=utf-8']],
 ['/workbench-icon.png',['../desktop/assets/icon.png','image/png']],
 ['/settings-workspace.mjs',['public/settings-workspace.mjs','text/javascript; charset=utf-8']],
 ['/update-notice.mjs',['public/update-notice.mjs','text/javascript; charset=utf-8']],
 ['/software-updates.mjs',['public/software-updates.mjs','text/javascript; charset=utf-8']],
 ['/release-notes.mjs',['public/release-notes.mjs','text/javascript; charset=utf-8']],
 ['/troubleshooting-data.mjs',['public/troubleshooting-data.mjs','text/javascript; charset=utf-8']],
 ['/settings-layout.mjs',['public/settings-layout.mjs','text/javascript; charset=utf-8']],
 ['/support-diagnostics.mjs',['public/support-diagnostics.mjs','text/javascript; charset=utf-8']],
 ['/settings-workspace.css',['public/settings-workspace.css','text/css; charset=utf-8']],
 ['/workspace-surfaces.mjs',['public/workspace-surfaces.mjs','text/javascript; charset=utf-8']],
 ['/agent-drafts.mjs',['public/agent-drafts.mjs','text/javascript; charset=utf-8']],
 ['/ai-settings-surface.mjs',['public/ai-settings-surface.mjs','text/javascript; charset=utf-8']],
 ['/profile-organization.mjs',['public/profile-organization.mjs','text/javascript; charset=utf-8']],
  ['/experience-book.mjs',['public/experience-book.mjs','text/javascript; charset=utf-8']],
  ['/experience-book.css',['public/experience-book.css','text/css; charset=utf-8']],
  ['/analysis-organization-origin.mjs',['public/analysis-organization-origin.mjs','text/javascript; charset=utf-8']],
  ['/organization-drafts.mjs',['public/organization-drafts.mjs','text/javascript; charset=utf-8']],
  ['/experience-organizer.mjs',['public/experience-organizer.mjs','text/javascript; charset=utf-8']],
  ['/resume-experience-picker.mjs',['public/resume-experience-picker.mjs','text/javascript; charset=utf-8']],
  ['/profile-a.mjs',['public/profile-a.mjs','text/javascript; charset=utf-8']],
  ['/profile-content.mjs',['public/profile-content.mjs','text/javascript; charset=utf-8']],
  ['/experience-structure.mjs',['public/experience-structure.mjs','text/javascript; charset=utf-8']],
  ['/experience-fields.mjs',['public/experience-fields.mjs','text/javascript; charset=utf-8']],
  ['/profile-a.css',['public/profile-a.css','text/css; charset=utf-8']],
 ['/resume-live-workspace.mjs',['public/resume-live-workspace.mjs','text/javascript; charset=utf-8']],
 ['/resume-preview-scale.mjs',['public/resume-preview-scale.mjs','text/javascript; charset=utf-8']],
 ['/resume-reference-browser.mjs',['public/resume-reference-browser.mjs','text/javascript; charset=utf-8']],
 ['/job-resume-experience-picker.mjs',['public/job-resume-experience-picker.mjs','text/javascript; charset=utf-8']],
 ['/job-resume-experience-selection.mjs',['public/job-resume-experience-selection.mjs','text/javascript; charset=utf-8']],
 ['/resume-detail-controls.mjs',['public/resume-detail-controls.mjs','text/javascript; charset=utf-8']],
 ['/resume-module-controls.mjs',['public/resume-module-controls.mjs','text/javascript; charset=utf-8']],
 ['/resume-module-reorder.mjs',['public/resume-module-reorder.mjs','text/javascript; charset=utf-8']],
 ['/workbench-v3.css',['public/workbench-v3.css','text/css; charset=utf-8']],
 ['/workbench-design.css',['public/workbench-design.css','text/css; charset=utf-8']],
 ['/workbench-components.css',['public/workbench-components.css','text/css; charset=utf-8']],
 ['/unified-surfaces.css',['public/unified-surfaces.css','text/css; charset=utf-8']],
 ['/workbench-layout.mjs',['public/workbench-layout.mjs','text/javascript; charset=utf-8']],
 ['/managed-analysis.mjs',['public/managed-analysis.mjs','text/javascript; charset=utf-8']],
 ['/managed-analysis-feedback.mjs',['public/managed-analysis-feedback.mjs','text/javascript; charset=utf-8']],
 ['/pool-summary.mjs',['public/pool-summary.mjs','text/javascript; charset=utf-8']],
 ['/match-evidence-state.mjs',['public/match-evidence-state.mjs','text/javascript; charset=utf-8']],
 ['/analysis-layout.mjs',['public/analysis-layout.mjs','text/javascript; charset=utf-8']],
 ['/analysis-d.css',['public/analysis-d.css','text/css; charset=utf-8']],
 ['/analysis-history-client.mjs',['public/analysis-history-client.mjs','text/javascript; charset=utf-8']],
  ['/analysis-d-layout.mjs',['public/analysis-d-layout.mjs','text/javascript; charset=utf-8']],
 ['/dialog-copy.mjs',['public/dialog-copy.mjs','text/javascript; charset=utf-8']],
 ['/workbench-controls.mjs',['public/workbench-controls.mjs','text/javascript; charset=utf-8']],
  ['/assistant',['public/assistant.html','text/html; charset=utf-8']],
  ['/mailbox',['public/workbench.html','text/html; charset=utf-8']],
  ['/automations',['public/workbench.html','text/html; charset=utf-8']],
  ['/workbench-client.mjs',['public/workbench-client.mjs','text/javascript; charset=utf-8']],
  ['/operation-feedback.mjs',['public/operation-feedback.mjs','text/javascript; charset=utf-8']],
  ['/automation-workspace.mjs',['public/automation-workspace.mjs','text/javascript; charset=utf-8']],
  ['/automation-workspace.css',['public/automation-workspace.css','text/css; charset=utf-8']],
  ['/mail-workspace.mjs',['public/mail-workspace.mjs','text/javascript; charset=utf-8']],
  ['/mail-sync-panel.mjs',['public/mail-sync-panel.mjs','text/javascript; charset=utf-8']],
  ['/mail-workspace.css',['public/mail-workspace.css','text/css; charset=utf-8']],
  ['/automation-schedule.mjs',['public/automation-schedule.mjs','text/javascript; charset=utf-8']],
  ['/workbench.css',['public/workbench.css','text/css; charset=utf-8']],
  ["/", ["public/home.html", "text/html; charset=utf-8"]],
  ["/analysis", ["public/index.html", "text/html; charset=utf-8"]],
  ["/settings", ["public/settings.html", "text/html; charset=utf-8"]],
  ["/api-config", ["public/settings.html", "text/html; charset=utf-8"]],
  ["/crawler", ["public/discovery-sources.html", "text/html; charset=utf-8"]],
  ["/job-search", ["public/job-search.html", "text/html; charset=utf-8"]],
  ["/job-search-client.mjs", ["public/job-search-client.mjs", "text/javascript; charset=utf-8"]],
  ["/discovery-sources-client.mjs", ["public/discovery-sources-client.mjs", "text/javascript; charset=utf-8"]],
  ["/my-jobs", ["public/profile.html", "text/html; charset=utf-8"]],
  ["/workspace", ["public/profile.html", "text/html; charset=utf-8"]],
  ["/shell-client.mjs", ["public/shell-client.mjs", "text/javascript; charset=utf-8"]],
  ["/shell-navigation.mjs", ["public/shell-navigation.mjs", "text/javascript; charset=utf-8"]],
  ["/assistant-turn-motion.mjs", ["public/assistant-turn-motion.mjs", "text/javascript; charset=utf-8"]],
  ["/agent-client.mjs", ["public/agent-client.mjs", "text/javascript; charset=utf-8"]],
  ["/assistant-a.css", ["public/assistant-a.css", "text/css; charset=utf-8"]],
  ["/opportunity-design.css", ["public/opportunity-design.css", "text/css; charset=utf-8"]],
  ["/pool-table.mjs", ["public/pool-table.mjs", "text/javascript; charset=utf-8"]],
  ["/pool-table-a.css", ["public/pool-table-a.css", "text/css; charset=utf-8"]],
  ["/pool-company-view.mjs", ["public/pool-company-view.mjs", "text/javascript; charset=utf-8"]],
  ["/pool-company-view.css", ["public/pool-company-view.css", "text/css; charset=utf-8"]],
  ["/pool-feedback.css", ["public/pool-feedback.css", "text/css; charset=utf-8"]],
  ["/pool-update-card.mjs", ["public/pool-update-card.mjs", "text/javascript; charset=utf-8"]],
  ["/pool-sync-panel.mjs", ["public/pool-sync-panel.mjs", "text/javascript; charset=utf-8"]],
  ["/pool-update-statistics.mjs", ["pool-update-statistics.mjs", "text/javascript; charset=utf-8"]],
  ["/public/job-pool-capacity.mjs", ["public/job-pool-capacity.mjs", "text/javascript; charset=utf-8"]],
  ["/job-risk-policy.mjs", ["job-risk-policy.mjs", "text/javascript; charset=utf-8"]],
  ["/pool-waiting-notice.mjs", ["public/pool-waiting-notice.mjs", "text/javascript; charset=utf-8"]],
  ["/manual-job-editor.mjs", ["public/manual-job-editor.mjs", "text/javascript; charset=utf-8"]],
  ["/workflow-a.css", ["public/workflow-a.css", "text/css; charset=utf-8"]],
  ["/poster-roles.mjs", ["public/poster-roles.mjs", "text/javascript; charset=utf-8"]],
  ["/notice-material-client.mjs", ["public/notice-material-client.mjs", "text/javascript; charset=utf-8"]],
  ["/import-wizard.mjs", ["public/import-wizard.mjs", "text/javascript; charset=utf-8"]],
  ["/source-bulk.mjs", ["public/source-bulk.mjs", "text/javascript; charset=utf-8"]],
  ["/source-ledger.mjs", ["public/source-ledger.mjs", "text/javascript; charset=utf-8"]],
  ["/source-management.css",["public/source-management.css","text/css; charset=utf-8"]],
  ["/source-priority.mjs", ["public/source-priority.mjs", "text/javascript; charset=utf-8"]],
  ["/roles-notebook.mjs", ["public/roles-notebook.mjs", "text/javascript; charset=utf-8"]],
  ["/opportunity-gallery.mjs", ["public/opportunity-gallery.mjs", "text/javascript; charset=utf-8"]],
  ["/agent-workspace.mjs", ["public/agent-workspace.mjs", "text/javascript; charset=utf-8"]],
  ["/agent-history-motion.mjs", ["public/agent-history-motion.mjs", "text/javascript; charset=utf-8"]],
    ["/pool-agent-sidebar.mjs", ["public/pool-agent-sidebar.mjs", "text/javascript; charset=utf-8"]],
    ["/pool-agent-sidebar.css", ["public/pool-agent-sidebar.css", "text/css; charset=utf-8"]],
  ["/ui-surfaces.mjs", ["public/ui-surfaces.mjs", "text/javascript; charset=utf-8"]],
  ["/ui-surfaces.css", ["public/ui-surfaces.css", "text/css; charset=utf-8"]],
  ["/agent-workspace.css", ["public/agent-workspace.css", "text/css; charset=utf-8"]],
  ["/agent-scenes.mjs", ["public/agent-scenes.mjs", "text/javascript; charset=utf-8"]],
  ["/agent-markdown.mjs", ["public/agent-markdown.mjs", "text/javascript; charset=utf-8"]],
  ['/agent-navigation.mjs',['public/agent-navigation.mjs','text/javascript; charset=utf-8']],
  ["/agent.css", ["public/agent.css", "text/css; charset=utf-8"]],
  ["/desktop-settings.mjs", ["public/desktop-settings.mjs", "text/javascript; charset=utf-8"]],
  ["/desktop-backup.mjs", ["public/desktop-backup.mjs", "text/javascript; charset=utf-8"]],
  ["/provider-guides.mjs", ["public/provider-guides.mjs", "text/javascript; charset=utf-8"]],
  ["/shell-view.mjs", ["public/shell-view.mjs", "text/javascript; charset=utf-8"]],
  ["/text-overflow-title.mjs", ["public/text-overflow-title.mjs", "text/javascript; charset=utf-8"]],
  ["/workbench-drawer.mjs", ["public/workbench-drawer.mjs", "text/javascript; charset=utf-8"]],
  ["/panel-motion.mjs", ["public/panel-motion.mjs", "text/javascript; charset=utf-8"]],
  ["/evidence-source.mjs", ["public/evidence-source.mjs", "text/javascript; charset=utf-8"]],
  ["/shell.css", ["public/shell.css", "text/css; charset=utf-8"]],
  ['/context-rail.mjs',['public/context-rail.mjs','text/javascript; charset=utf-8']],
  ['/context-rail.css',['public/context-rail.css','text/css; charset=utf-8']],
  ["/profile", ["public/profile-a.html", "text/html; charset=utf-8"]],
  ["/personal-profile", ["public/preparation.html", "text/html; charset=utf-8"]],
  ["/roles", ["public/roles.html", "text/html; charset=utf-8"]],
  ["/jobs", ["public/jobs.html", "text/html; charset=utf-8"]],
  ['/opportunities', ['public/opportunities.html', 'text/html; charset=utf-8']],
  ['/opportunities-client.mjs', ['public/opportunities-client.mjs', 'text/javascript; charset=utf-8']],
  ["/application-focus.mjs", ["public/application-focus.mjs", "text/javascript; charset=utf-8"]],
  ["/career-client.mjs", ["public/career-client.mjs", "text/javascript; charset=utf-8"]],
  ["/linked-resume-preview.mjs", ["public/linked-resume-preview.mjs", "text/javascript; charset=utf-8"]],
  ["/resume-screen-preview.mjs", ["public/resume-screen-preview.mjs", "text/javascript; charset=utf-8"]],
  ["/resume-edit-transition.mjs", ["public/resume-edit-transition.mjs", "text/javascript; charset=utf-8"]],
  ["/time-route-view.mjs", ["public/time-route-view.mjs", "text/javascript; charset=utf-8"]],
  ["/job-journey.mjs", ["public/job-journey.mjs", "text/javascript; charset=utf-8"]],
  ["/application-record-actions.mjs", ["public/application-record-actions.mjs", "text/javascript; charset=utf-8"]],
  ["/autosave.mjs", ["public/autosave.mjs", "text/javascript; charset=utf-8"]],
  ["/minute-picker.mjs", ["public/minute-picker.mjs", "text/javascript; charset=utf-8"]],
  ["/date-calendar.mjs", ["public/date-calendar.mjs", "text/javascript; charset=utf-8"]],
  ["/date-calendar.css", ["public/date-calendar.css", "text/css; charset=utf-8"]],
  ["/stage-time.mjs", ["public/stage-time.mjs", "text/javascript; charset=utf-8"]],
  ["/minute-picker.css", ["public/minute-picker.css", "text/css; charset=utf-8"]],
  ["/journey-editor.mjs", ["public/journey-editor.mjs", "text/javascript; charset=utf-8"]],
  ["/job-stage-flow.mjs", ["public/job-stage-flow.mjs", "text/javascript; charset=utf-8"]],
  ["/job-presentation.mjs", ["public/job-presentation.mjs", "text/javascript; charset=utf-8"]],
  ["/time-route.css", ["public/time-route.css", "text/css; charset=utf-8"]],
  ["/my-jobs-workspace.css", ["public/my-jobs-workspace.css", "text/css; charset=utf-8"]],
  ["/opportunities.css", ["public/opportunities.css", "text/css; charset=utf-8"]],
  ["/opportunities-refinement.css", ["public/opportunities-refinement.css", "text/css; charset=utf-8"]],
  ["/task-dialog.mjs", ["public/task-dialog.mjs", "text/javascript; charset=utf-8"]],
  ["/shell-navigation.css", ["public/shell-navigation.css", "text/css; charset=utf-8"]],
  ["/entry-polish.css", ["public/entry-polish.css", "text/css; charset=utf-8"]],
  ["/time-route-numerals.css", ["public/time-route-numerals.css", "text/css; charset=utf-8"]],
  ["/note-composer.css", ["public/note-composer.css", "text/css; charset=utf-8"]],
  ["/calendar-client.mjs", ["public/calendar-client.mjs", "text/javascript; charset=utf-8"]],
  ["/floating-notes.mjs", ["public/floating-notes.mjs", "text/javascript; charset=utf-8"]],
  ["/organizer", ["public/organizer.html", "text/html; charset=utf-8"]],
  ["/home-view.mjs", ["public/home-view.mjs", "text/javascript; charset=utf-8"]],
  ["/home-data.mjs", ["public/home-data.mjs", "text/javascript; charset=utf-8"]],
  ["/home-overview.css", ["public/home-overview.css", "text/css; charset=utf-8"]],
  ["/suite-workbench.css", ["public/suite-workbench.css", "text/css; charset=utf-8"]],
  ["/jobs-client.mjs", ["public/jobs-client.mjs", "text/javascript; charset=utf-8"]],
  ["/roles-client.mjs", ["public/roles-client.mjs", "text/javascript; charset=utf-8"]],
  ["/preparation", ["public/preparation.html", "text/html; charset=utf-8"]],
  ["/resume", ["public/preparation.html", "text/html; charset=utf-8"]],
  ['/resumes',['public/resume-manager.html','text/html; charset=utf-8']],
  ['/resume-manager.mjs',['public/resume-manager.mjs','text/javascript; charset=utf-8']],
  ['/resume-optimization-choices.mjs',['public/resume-optimization-choices.mjs','text/javascript; charset=utf-8']],
  ['/ai-status-chip.mjs',['public/ai-status-chip.mjs','text/javascript; charset=utf-8']],
  ['/job-mail-panel.mjs',['public/job-mail-panel.mjs','text/javascript; charset=utf-8']],
  ['/resume-optimization-page.mjs',['public/resume-optimization-page.mjs','text/javascript; charset=utf-8']],
  ['/resume-manager.css',['public/resume-manager.css','text/css; charset=utf-8']],
  ["/preparation/print", ["public/preparation-print.html", "text/html; charset=utf-8"]],
  ["/preparation-print.mjs", ["public/preparation-print.mjs", "text/javascript; charset=utf-8"]],
  ["/preparation-client.mjs", ["public/preparation-client.mjs", "text/javascript; charset=utf-8"]],
  ['/resume-layout.mjs',['public/resume-layout.mjs','text/javascript; charset=utf-8']],
  ['/resume-example.mjs',['public/resume-example.mjs','text/javascript; charset=utf-8']],
  ['/resume-avatar.mjs',['public/resume-avatar.mjs','text/javascript; charset=utf-8']],
  ['/resume-document-state.mjs',['public/resume-document-state.mjs','text/javascript; charset=utf-8']],
  ['/resume-experience-source.mjs',['public/resume-experience-source.mjs','text/javascript; charset=utf-8']],
  ['/choice-menu.mjs',['public/choice-menu.mjs','text/javascript; charset=utf-8']],
  ['/choice-menu.css',['public/choice-menu.css','text/css; charset=utf-8']],
  ['/resume-output.mjs',['public/resume-output.mjs','text/javascript; charset=utf-8']],
  ['/resume-editor.css',['public/resume-editor.css','text/css; charset=utf-8']],
  ['/refinement-round2.css',['public/refinement-round2.css','text/css; charset=utf-8']],
  ['/resume-module-editor.mjs',['public/resume-module-editor.mjs','text/javascript; charset=utf-8']],
  ['/resume-library-client.mjs',['public/resume-library-client.mjs','text/javascript; charset=utf-8']],
  ['/ai-models-client.mjs',['public/ai-models-client.mjs','text/javascript; charset=utf-8']],
  ['/ai-model-options.mjs',['public/ai-model-options.mjs','text/javascript; charset=utf-8']],
  ['/surface-motion.mjs',['public/surface-motion.mjs','text/javascript; charset=utf-8']],
  ['/surface-size.mjs',['public/surface-size.mjs','text/javascript; charset=utf-8']],
  ['/radio-indicator.mjs',['public/radio-indicator.mjs','text/javascript; charset=utf-8']],
  ['/ai-models.css',['public/ai-models.css','text/css; charset=utf-8']],
  ['/automation-form.css',['public/automation-form.css','text/css; charset=utf-8']],
  ['/gear-preferences.mjs',['public/gear-preferences.mjs','text/javascript; charset=utf-8']],
  ['/global-matching-client.mjs',['public/global-matching-client.mjs','text/javascript; charset=utf-8']],
  ['/matching-progress.mjs',['public/matching-progress.mjs','text/javascript; charset=utf-8']],
  ['/pool-matching.mjs',['public/pool-matching.mjs','text/javascript; charset=utf-8']],
  ['/presentation-settings.mjs',['public/presentation-settings.mjs','text/javascript; charset=utf-8']],
  ['/tour-feature-region.mjs',['public/tour-feature-region.mjs','text/javascript; charset=utf-8']],
  ...['tour','map','pointer','region','steps'].map(name=>['/roadmap-'+name+'.mjs',['public/roadmap-'+name+'.mjs','text/javascript; charset=utf-8']]),
  ['/roadmap-entry.js',['public/roadmap-entry.js','text/javascript; charset=utf-8']],
  ['/roadmap-tour.css',['public/roadmap-tour.css','text/css; charset=utf-8']],
  ['/product-tour-copy.mjs',['public/product-tour-copy.mjs','text/javascript; charset=utf-8']],
  ['/recruitment-link-forms.css',['public/recruitment-link-forms.css','text/css; charset=utf-8']],
  ['/product-tour.mjs',['public/product-tour.mjs','text/javascript; charset=utf-8']],
  ['/product-tour-topics.mjs',['public/product-tour-topics.mjs','text/javascript; charset=utf-8']],
  ['/product-tour-sections.mjs',['public/product-tour-sections.mjs','text/javascript; charset=utf-8']],
  ['/product-tour-examples.mjs',['public/product-tour-examples.mjs','text/javascript; charset=utf-8']],
  ['/vendor/driver.mjs',['../node_modules/driver.js/dist/driver.js.mjs','text/javascript; charset=utf-8']],
  ['/vendor/driver.css',['../node_modules/driver.js/dist/driver.css','text/css; charset=utf-8']],
  ["/profile-client.mjs", ["public/profile-client.mjs", "text/javascript; charset=utf-8"]],
  ["/profile-suite.mjs", ["public/profile-suite.mjs", "text/javascript; charset=utf-8"]],
  ["/suite-data.css", ["public/suite-data.css", "text/css; charset=utf-8"]],
  ["/suite-remaining.css", ["public/suite-remaining.css", "text/css; charset=utf-8"]],
  ["/suite-remaining.mjs", ["public/suite-remaining.mjs", "text/javascript; charset=utf-8"]],
  ["/profile-archive.mjs", ["public/profile-archive.mjs", "text/javascript; charset=utf-8"]],
  ["/profile-fields.mjs", ["public/profile-fields.mjs", "text/javascript; charset=utf-8"]],
  ["/task-client.mjs", ["public/task-client.mjs", "text/javascript; charset=utf-8"]],
  ["/processing-feedback.mjs", ["public/processing-feedback.mjs", "text/javascript; charset=utf-8"]],
  ["/pool-progress.mjs", ["pool-progress.mjs", "text/javascript; charset=utf-8"]],
  ["/request-json.mjs", ["public/request-json.mjs", "text/javascript; charset=utf-8"]],
  ["/task-actions.mjs", ["task-actions.mjs", "text/javascript; charset=utf-8"]],
  ["/client.mjs", ["public/client.mjs", "text/javascript; charset=utf-8"]],
  ["/session.mjs", ["session.mjs", "text/javascript; charset=utf-8"]],
  ["/pdf.mjs", ["pdf.mjs", "text/javascript; charset=utf-8"]],
  ["/resume-pdf-reader.mjs", ["public/resume-pdf-reader.mjs", "text/javascript; charset=utf-8"]],
  ["/docx-text.mjs", ["public/docx-text.mjs", "text/javascript; charset=utf-8"]],
  ["/resume-photo.mjs", ["public/resume-photo.mjs", "text/javascript; charset=utf-8"]],
  ["/pdfjs/pdf.mjs", ["../node_modules/pdfjs-dist/build/pdf.mjs", "text/javascript; charset=utf-8"]],
  ["/pdfjs/pdf.worker.mjs", ["../node_modules/pdfjs-dist/build/pdf.worker.mjs", "text/javascript; charset=utf-8"]],
  ["/styles.css", ["public/styles.css", "text/css; charset=utf-8"]],
]);
const notificationClips = new Map(['cycle','basketball','rope','wave'].map(kind => {
  const filename = 'notification-clip-'+kind+'.mjs';
  return ['/'+filename,['public/'+filename,'text/javascript; charset=utf-8']];
}));

// Keep browser assets aligned with the server modules loaded by this process.
// Build the archive with its own selected tab before the first paint.
let archiveDocument,desktopJobsDocument;
const assetBytes = new Map(await Promise.all([...assets].map(async ([route, [file, type]]) => {
  const bytes = await readFile(new URL(file, import.meta.url));
  // Desktop follow-up has its own editor and identity. The old profile
  // bundle only checks web beta access here, then immediately returns.
  if(route==='/my-jobs')desktopJobsDocument=Buffer.from(shellDocument(bytes.toString('utf8')
    .replace('<script type="module" src="/profile-client.mjs"></script>',''),route));
  if(route==='/profile')archiveDocument=Buffer.from(shellDocument(bytes.toString('utf8'),route,{archive:true}));
  return [route, type.startsWith('text/html') && route !== '/preparation/print' ?
    Buffer.from(shellDocument(bytes.toString('utf8'), route)) : bytes];
})));
async function readArchiveRequest(request) {
  const type=request.headers['content-type']?.split(';')[0];
  const bundle=type===PROFILE_BUNDLE_TYPE;
  if(!bundle&&type!=='application/json')throw Error('json_required');
  const limit=bundle?PROFILE_FILE_LIMIT:PROFILE_ARCHIVE_BYTES+1024;
  const tooLarge=bundle?'profile_bundle_too_large':'input_too_large';
  if(Number(request.headers['content-length'])>limit){request.resume();throw Error(tooLarge);}
  const revision=request.headers['x-archive-revision'],action=request.headers['x-archive-action'];
  if(bundle&&(!/^(0|[1-9]\d*)$/.test(revision??'')||!Number.isSafeInteger(Number(revision))||!['validate','restore'].includes(action))){request.resume();throw Error('invalid_profile_archive');}
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request.iterator({destroyOnReturn:false})) {
    bytes += chunk.length;
    if (bytes > limit) {request.resume();throw Error(tooLarge);}
    chunks.push(chunk);
  }
  const buffer=Buffer.concat(chunks,bytes);
  if(bundle)return {expected_revision:Number(revision),profile:await readProfileBundle(buffer),...(action==='validate'?{validateOnly:true}:{})};
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buffer));
}
function importPayload(url,input){
  if(url==='/api/profile/tasks')return input?.action==='/api/profile/organization/extract'&&importPayload(input.action,input.input);
  if(url==='/api/profile/organization/extract')return input?.organizerDraft?.mode==='import'&&!input.analysis_origin;
  return url==='/api/profile/organization'&&input?.action==='saveImportCheckpoint';
}
async function readJson(request) {
  if (request.headers["content-type"]?.split(";")[0] !== "application/json") throw new Error("json_required");
  let body = "";
  const largeImport=request.headers['x-workbench-import']==='1'&&['/api/profile/tasks','/api/profile/organization/extract','/api/profile/organization'].includes(request.url);
  const docFieldEdit=request.url==='/api/profile/agent/documents/edit';
  let bytes=0;
  const decoder=new TextDecoder('utf-8',{fatal:true});
  for await (const chunk of request) {
    body += typeof chunk==='string'?chunk:decoder.decode(chunk,{stream:true});
    bytes+=Buffer.byteLength(chunk);
    if ((largeImport||docFieldEdit)?bytes>64*1024*1024:body.length>1_000_000) throw new Error("input_too_large");
  }
  body+=decoder.decode();
  const value=JSON.parse(body);
  if(body.length>1_000_000){
    const fieldChange=docFieldEdit&&typeof value?.id==='string'&&['title','heading','body','answer','cell'].includes(value.field)&&typeof value.change?.insert==='string'&&/^[a-f0-9]{64}$/.test(value.change.beforeHash)&&/^[a-f0-9]{64}$/.test(value.change.afterHash);
    if(!fieldChange&&!importPayload(request.url,value))throw Error('input_too_large');
  }
  return value;
}

const streamingAnalysis=new WeakSet();
function progressReporter(request,response,field){
  if(request.headers.accept!=='application/x-ndjson')return ()=>{};
  return stage=>{
    if(response.destroyed||response.writableEnded)return;
    if(!streamingAnalysis.has(response)){
      response.writeHead(200,{'content-type':'application/x-ndjson; charset=utf-8','cache-control':'no-store'});
      streamingAnalysis.add(response);
    }
    response.write(JSON.stringify({[field]:stage})+'\n');
  };
}
function reportingStage(report,stage,analyze){
  return (...args)=>{report?.(stage);return analyze(...args);};
}
function sendJson(response, status, value) {
  if(streamingAnalysis.has(response)){
    if(!response.destroyed)response.end(JSON.stringify({status,value})+'\n');
    return;
  }
  response.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  response.end(JSON.stringify(value));
}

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
  semanticOptions = {}, aiModelOptions = {}, riskReviewOptions = {}, desktopResumeImport, configurationStatus, requestGuard, customDesktopPage, acceptanceEdition = false, roadmapTutorial = false, roadmapPractice = false, checkRecruitment, desktopProfileKey, cacheSessionAssets = false, publicSourceOptions = {}, discoverySourceOptions = {}, sourceSearchOptions = {}, opportunityDiscoveryOptions = {}, bossSourceOptions = {}, jobPlatformOptions = {}, screeningOptions = {}, agentOptions = {}, workbenchOptions = {}, governanceFactory, registerConsentPreview, registerPilotPreview,registerWorkbenchRuntime } = {}) {
  const taskContext = new AsyncLocalStorage();
  const riskModelContext = new AsyncLocalStorage();
  const workspaceContext = new AsyncLocalStorage();
  const profileContext = new AsyncLocalStorage();
  const analysisMaterials = new AsyncLocalStorage();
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
    const result=await aiModels.request(key,{...options,onActivity,organizationImport:task?.task_type==='/api/profile/organization/extract'&&importPayload(task.task_type,task.input),...(choice?{id:choice.id,configurationSignature:choice.signature}:snapshot?{id:snapshot.id}:reportModel??{}),signal:taskContext.getStore()?.signal?AbortSignal.any([options.signal,taskContext.getStore().signal].filter(Boolean)):options.signal,feature:choice?'organization':modelFeature(options.stage),...(analysisMaterials.getStore()?.model??{}),materialsScope:analysisMaterials.getStore()?.scope,taskId:task?.task_id??null,requireCapability:'structured'});
    task?.progress?.();
    if(snapshot&&(await aiModels.describe(key,'analysis',snapshot.id)).configurationSignature!==snapshot.signature)throw Error('ai_configuration_changed');return result;
  };
  const agentModel=createAIModelAgent(aiModels);
  const docProvider=agentOptions.model??createAgentProvider({getProvider:semanticOptions.getProvider??(async()=>semanticOptions.provider??aiProviderConfig(configurationEnv)),fetchImpl:semanticOptions.fetchImpl,...agentOptions.providerOptions});
  const assistantDocs=createAssistantDocuments({store:baseStore,request:async(key,messages,configurationSignature,signal)=>{
    if(modelExecution){
      if(!configurationSignature)throw Error('ai_configuration_changed');
      return aiModels.request(key,{feature:'assistant',configurationSignature,messages,signal});
    }
    if(!agentOptions.model&&(!configurationStatus||!(await configurationStatus()).configured))throw Error('agent_not_configured');
    return docProvider({key,input:messages,tools:[],signal:AbortSignal.any([signal,AbortSignal.timeout(120000)].filter(Boolean))});
  }});
  // Main-process-only connection for user-reviewed resume organization. Pilot
  // screening keeps its own authority, catalog, transport and default-deny rules.
  if (desktopResumeImport && (!desktopProfileKey || !requestGuard || !configurationStatus || typeof desktopResumeImport.getProvider !== 'function')) throw Error('desktop_resume_import_invalid');
  const desktopResumeAction = path => !!desktopResumeImport && ['/api/profile/import','/api/profile/replace-resume','/api/profile/organization/extract'].includes(path);
  const beta = createBetaAccess(betaConfig, now);
  const governance = governanceFactory?.({authenticateLocal:request=>beta.authenticate(request.headers.cookie),store:baseStore,
    planScreening:(key,input,metadata)=>jobScreening.plan(key,input,metadata)});
  if(governance && screeningOptions.execute)throw Error('governance_execute_override_denied');
  const sourceInspector = createSourceInspector({ store: baseStore, ...publicSourceOptions });
  const sourceDiscovery = createSourceDiscovery({ store: baseStore, now, log: logEvent, ...discoverySourceOptions });
  const bossSessions=opportunityDiscoveryOptions.bossService??bossSourceOptions.service??createBossSessionService({...bossSourceOptions,driver:bossSourceOptions.driver??createBossNormalBrowserDriver({directory:bossSourceOptions.browserDirectory,logEvent,minimumReaderVersion:2}),now});
  const platformSessions=Object.fromEntries(Object.keys(JOB_PLATFORMS).map(id=>[id,opportunityDiscoveryOptions.platformServices?.[id]??jobPlatformOptions[id]?.service??createBossSessionService({...jobPlatformOptions[id],driver:jobPlatformOptions[id]?.driver??createJobPlatformBrowser(id),now})]));
  const allPlatformSessions={boss:bossSessions,...platformSessions};
  const sourceCatalog=createSignedSourceCatalog({updateFile:configurationEnv.JOB_SOURCE_CATALOG_FILE,
    publicKeyFile:configurationEnv.JOB_SOURCE_CATALOG_PUBLIC_KEY_FILE,
    stateFile:baseStore.sourceCacheDirectory?join(baseStore.sourceCacheDirectory,'signed-catalog.json'):null});
  const opportunityDiscovery = createOpportunityDiscovery({getProbeCooldown:value=>sourceDiscovery.probeCooldown(value),store:baseStore,now,logEvent,bossService:bossSessions,platformServices:platformSessions,sourceCatalog,...opportunityDiscoveryOptions});
  const aiJobSources=createAIJobSources({store:baseStore,inspector:sourceInspector,now});
  const sourceSearch=createRecruitmentSourceSearch({aiJobSources,models:modelExecution?aiModels:null,store:baseStore,sourceDiscovery,opportunityDiscovery,directorySearch:desktopProfileKey?createPublicDirectorySearch({licensedPublicBoards:opportunityDiscoveryOptions.licensedPublicBoards}):undefined,
    probeSample:(key,url,signal)=>sourceSerial(key,async()=>{
      signal.throwIfAborted();
      const task=await tasksFor().read(key);
      if(task&&['pending','running'].includes(task.status))throw Error('discovery_source_busy');
      return sourceDiscovery.probeCandidate(key,url,{signal});
    }),...sourceSearchOptions});
  const sourceJobs=createSourceSearchJobs({search:sourceSearch.search.bind(sourceSearch),now});
  // Scheduled search uses public directory endpoints only; manual licences and model consent are not reused.
  const publicAutomationDirectory=workbenchOptions.automationDirectory??createPublicDirectorySearch({now});
  const publicJobSearch=async(key,{query,recentDays,searchLimit},signal)=>{
    const result=await publicAutomationDirectory({query,days:recentDays,limit:searchLimit,signal});
    if(!result)throw Error('automation_public_query_unsupported');
    if(!result.sources.length&&result.directoryResponses===0)throw Error('automation_public_directory_unavailable');
    const scan=await aiJobSources.search(key,{result,ordinary:[],days:recentDays,limit:searchLimit,signal,recordSummary:false,resolveTarget:workbenchOptions.resolveAutomationTarget??resolveSourceTarget});
    return {counts:{newJobs:scan.counts.new},added:scan.counts.new,updated:scan.counts.updated,duplicates:scan.counts.duplicate,checked:scan.verification.checked,active:scan.verification.jobWrites.active,searchLimit,recentDays,...(result.rateLimitedBoard?{status:'partial',rateLimitedBoard:result.rateLimitedBoard}:{})};
  };
  const workbench=createWorkbenchService({store:baseStore,discovery:opportunityDiscovery,publicJobSearch,aiModels:modelExecution?aiModels:undefined,now,...workbenchOptions});
  const suspendRuntime=()=>Promise.all([sourceJobs.suspend(),workbench.suspend(),aiModels.suspend(),globalMatching.suspend(),...Object.values(allPlatformSessions).map(service=>service.suspend())]);
  const resumeRuntime=async()=>{for(const service of Object.values(allPlatformSessions))service.resume();aiModels.resume();sourceJobs.resume();await workbench.resume();};

  const jobAgent=createJobAgent({store:baseStore,isDocumentGenerating:assistantDocs.isGenerating,providerOptions:{getProvider:semanticOptions.getProvider??(async()=>semanticOptions.provider??aiProviderConfig(configurationEnv)),fetchImpl:semanticOptions.fetchImpl},...agentOptions,...(modelExecution?{model:agentModel}:{}),additionalTools:[...workbenchTools({store:baseStore,service:workbench,now}),...(agentOptions.additionalTools??[])]});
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
    if(modelExecution){const info=await aiModels.describe(key,'analysis');return{configured:true,authorized:info.authorized,signature:info.configurationSignature,...info.model};}
    const provider=semanticOptions.getProvider?await semanticOptions.getProvider('JOB_RISK_REVIEW'):semanticOptions.provider??aiProviderConfig(configurationEnv);
    return{configured:!!provider?.model,authorized:true,id:'legacy',name:provider?.model??'',version:1,signature:jdHash(JSON.stringify([provider?.endpoint,provider?.model,provider?.protocol]))};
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
      ['ai_rate_limited','ai_balance_insufficient','ai_capability_required','ai_configuration_changed','ai_authorization_required','ai_cancelled'].includes(code) ? code :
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
    let task=await tasksFor().read(key);
    if(task&&['pending','running'].includes(task.status)){
      if(![OPPORTUNITY_DISCOVERY_ACTION,DISCOVERY_ACTION].includes(task.task_type)||!ids.has(task.input?.sourceId))throw Error('discovery_source_busy');
      (task.task_type===OPPORTUNITY_DISCOVERY_ACTION?opportunityDiscovery:sourceDiscovery).requestStop(key,task.task_id,task.input.sourceId);
      const taskId=task.task_id,deadline=Date.now()+10000;
      do{await new Promise(resolve=>setTimeout(resolve,25));task=await tasksFor().read(key);if(task?.task_id!==taskId)throw Error('discovery_task_changed');if(Date.now()>=deadline&&['pending','running'].includes(task.status))throw Error('discovery_stop_pending');}while(['pending','running'].includes(task.status));
    }
    const latest=await tasksFor().read(key);if(latest&&['pending','running'].includes(latest.status))throw Error('discovery_source_busy');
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
  const tasksFor = () => {
    const id = workspaceContext.getStore() ?? "";
    if (runners.has(id)) return runners.get(id);
    const runner = createTaskRunner({ store: profileStore, log: logEvent, timeoutMs: taskTimeoutMs,
    timeoutForTask:task=>task.task_type===OPPORTUNITY_DISCOVERY_ACTION&&isManualCatalogRequest(task.input)?
      Math.max(taskTimeoutMs,(opportunityDiscoveryOptions.catalogBudget??CATALOG_COLLECTION_BUDGET).runMs+15000):taskTimeoutMs,
    allowedActions: new Set([...TASK_ACTIONS, ...(id ? [] : [DISCOVERY_ACTION,SCREEN_ACTION,OPPORTUNITY_DISCOVERY_ACTION])]),
    jobWorkspaceId: id || null,
    governanceLifecycle:taskGovernance,
    invalidate: claimProfileOperation,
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
    runners.set(id, runner); return runner;
  };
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
        if(request.url?.startsWith('/api/profile/workbench')){
          try{
            const url=new URL(request.url,'http://localhost'),path=url.pathname;let result;
            if(request.method==='GET'&&path==='/api/profile/workbench')result=await workbench.view(key,url.searchParams.has('page')?url.searchParams:null);
            else if(request.method==='GET'&&path==='/api/profile/workbench/notifications'){
              const current=opportunityDiscovery.progress(key);
              const pool=current?.runId?current:(await baseStore.readDiscoveryPreferences(key)).lastResult;
              const settings=await baseStore.readNotificationSettings(key);
              const checkedAt=now();
              const [status,calendar,replies,inView,disposition]=await Promise.all([
                workbench.notificationSnapshot(key),
                settings.calendar===false?[]:baseStore.readCalendarNotifications(key,checkedAt),
                settings.assistant===false?[]:Promise.resolve(baseStore.readAgent?.(key)).then(a=>assistantNotifications(a?.sessions??[],checkedAt)),
                baseStore.readNotificationInView(key),
                baseStore.readNotificationDisposition(key)
              ]);
              result={...status,settings,calendar,replies,inView,disposition,sourceSearches:sourceJobs.notifications(key),motionObservedAt:checkedAt,motionReadAt:now(),pool:pool?.runId?{
                runId:pool.runId,requestedSourceId:pool.requestedSourceId,startedAt:pool.startedAt,finishedAt:pool.finishedAt,
                status:pool.status,source:pool.source,completedSources:pool.completedSources,totalSources:pool.totalSources,
                added:Array.isArray(pool.imported)?pool.imported.length:pool.added??pool.changeCounts?.imported,updated:Array.isArray(pool.updated)?pool.updated.length:pool.updated??pool.changeCounts?.updated,failed:Array.isArray(pool.failedSources)?pool.failedSources.length:undefined
              }:null};
            }
            else if(request.method==='GET'&&path==='/api/profile/workbench/history')result=await workbench.historyPage(key,url.searchParams);
            else if(request.method==='GET'&&path==='/api/profile/workbench/summary-page')result=await workbench.summaryPage(key,url.searchParams.get('run'),Number(url.searchParams.get('page')));
            else if(request.method==='GET'&&path==='/api/profile/workbench/connection-progress')result=workbench.connectionProgress(key);
            else if(request.method==='GET'&&path==='/api/profile/workbench/mail/association')result=await workbench.mailAssociation(key,url.searchParams.get('id'));
            else if(request.method==='GET'&&path==='/api/profile/workbench/mail')result=await workbench.mail(key,url.searchParams.get('id'));
            else if(request.method==='POST'){
              const input=await readJson(request);
              if(path==='/api/profile/workbench/notifications/settings')result=await baseStore.setNotificationSetting(key,input);
              else if(path==='/api/profile/workbench/notifications/in-view')result=await baseStore.rememberNotificationInView(key,input);
              else if(path==='/api/profile/workbench/notifications/disposition')result=await baseStore.editNotificationDisposition(key,input);
              else if(path==='/api/profile/workbench/account/sync-on-open'&&input.confirmed===true)result=await baseStore.setMailOnOpen(key,input);
              else if(path==='/api/profile/workbench/account/save')result=await workbench.saveAccount(key,input);
              else if(path==='/api/profile/workbench/account/connect')result=await workbench.testAccount(key,input,{save:true});
              else if(path==='/api/profile/workbench/account/test')result=await workbench.testAccount(key,input);
              else if(path==='/api/profile/workbench/account/sync-limit'&&input.confirmed===true)result=await workbench.setManualSyncLimit(key,input.id,input.limit);
              else if(path==='/api/profile/workbench/account/remove'&&input.confirmed===true)result=await workbench.removeAccount(key,input.id,{removeCache:input.removeCache===true});
              else if(path==='/api/profile/workbench/sync'&&input.confirmed===true)result=await workbench.startSync(key,input.accountId);
              else if(path==='/api/profile/workbench/mail/paste')result=await workbench.pasteMail(key,input);
              else if(path==='/api/profile/workbench/mail/body')result=await workbench.refreshMailBody(key,input);
              else if(path==='/api/profile/workbench/mail-stop')result=workbench.stopMail(key,input.accountId);
              else if(path==='/api/profile/workbench/run'&&input.confirmed===true)result=await workbench.startTask(key,input.id,{localOnly:input.localOnly===true});
              else if(path==='/api/profile/workbench/stop')result=workbench.stopTask(key);
              else if(path==='/api/profile/workbench/preview'&&WORK_SCHEMAS[input.action]){validateToolArgs(input.args,workbenchFormSchema(input.action,input.args));const p=workbench.prepare(await workflowSnapshot(key,input.args),input.action,input.args,now());result={preview:p.preview,revision:p.input.expectedRevision};}
              else if(path==='/api/profile/workbench/action'&&input.confirmed===true&&WORK_SCHEMAS[input.action]){
                validateToolArgs(input.args,workbenchFormSchema(input.action,input.args));const state=await workflowSnapshot(key,input.args),prepared=workbench.prepare(state,input.action,input.args,now());if(prepared.input.expectedRevision!==input.expectedRevision)throw Error('assistant_revision_conflict');result=await workbench.action(key,prepared.input);
              }else throw Error('assistant_invalid_input');
            }else{sendJson(response,404,{error:'not_found'});return;}
            sendJson(response,200,result);
          }catch(error){sendJson(response,['assistant_revision_conflict','career_revision_conflict'].includes(error.message)?409:400,{error:workbenchError(error),...(error.failure?{failure:error.failure}:{})});}return;
        }
        if(request.url?.startsWith('/api/profile/agent')){
          const url=new URL(request.url,'http://localhost'),path=url.pathname;
          try{
            let body;
            if(request.method==='GET'&&path==='/api/profile/agent')body=await jobAgent.view(key,{...(url.searchParams.has('context')?{context:JSON.parse(url.searchParams.get('context'))}:{}),...(url.searchParams.has('index')?{index:true}:{}),...(url.searchParams.has('session')?{sessionId:url.searchParams.get('session')}:{}),...(url.searchParams.has('before')?{before:Number(url.searchParams.get('before'))}:{})});
            else if(path.startsWith('/api/profile/agent/documents')){
              if(workspaceContext.getStore())throw Error('document_scope');
              if(request.method==='GET'&&path==='/api/profile/agent/documents')body=url.searchParams.has('id')?await assistantDocs.get(key,url.searchParams.get('id')):await assistantDocs.list(key);
              else if(request.method==='POST'&&path==='/api/profile/agent/documents/edit')body=await assistantDocs.edit(key,await readJson(request));
              else if(request.method==='POST'&&path==='/api/profile/agent/documents/generate'){
                if(!beta.allowPaid(request.headers.cookie)){sendJson(response,429,{error:'请求过于频繁，请稍后再试。'});return;}
                const controller=new AbortController();const abort=()=>controller.abort();response.once('close',abort);
                try{body=await assistantDocs.generate(key,await readJson(request),controller.signal,progressReporter(request,response,'accepted'))}finally{response.off('close',abort)}
              }else{sendJson(response,404,{error:'not_found'});return;}
            }
            else if(request.method==='POST'&&path==='/api/profile/agent/session')body=await jobAgent.create(key,await readJson(request));
            else if(request.method==='GET'&&path==='/api/profile/agent/context'){
              // Only the authenticated, separately seeded desktop practice origin may use GET.
              if(!roadmapPractice||!requestGuard||!desktopProfileKey||key!==desktopProfileKey){sendJson(response,404,{error:'not_found'});return;}
              const values=url.searchParams.getAll('context');
              if(values.length!==1||!values[0]||values[0].length>2048)throw Error('agent_invalid_arguments');
              body=await jobAgent.resolveContext(key,JSON.parse(values[0]));
            }
            else if(request.method==='POST'&&path==='/api/profile/agent/context')body=await jobAgent.resolveContext(key,await readJson(request));
            else if(request.method==='POST'&&path==='/api/profile/agent/session/manage')body=await jobAgent.manage(key,await readJson(request));
            else if(request.method==='POST'&&path==='/api/profile/agent/session/reorder')body=await jobAgent.reorder(key,await readJson(request));
            else if(request.method==='POST'&&path==='/api/profile/agent/experience-review'){
              body=await jobAgent.send(key,await readJson(request),{localReview:true});sendJson(response,202,body);return;
            }
            else if(request.method==='POST'&&path==='/api/profile/agent/message'){
              if(configurationStatus&&!modelExecution&&!(await configurationStatus()).configured&&!agentOptions.model)throw Error('agent_not_configured');
              if(!beta.allowPaid(request.headers.cookie)){sendJson(response,429,{error:'请求过于频繁，请稍后再试。'});return;}
              body=await jobAgent.send(key,await readJson(request));sendJson(response,202,body);return;
            }
            else if(request.method==='POST'&&path==='/api/profile/agent/decision')body=await jobAgent.decide(key,await readJson(request));
            else if(request.method==='POST'&&path==='/api/profile/agent/stop'){const input=await readJson(request);if(!input||Array.isArray(input)||typeof input!=='object')throw Error('agent_invalid_arguments');const fields=Object.keys(input);if(fields.length&&(fields.length!==2||typeof input.runId!=='string'||typeof input.sessionId!=='string'))throw Error('agent_invalid_arguments');body=jobAgent.stop(key,fields.length?input:null);}
            else {sendJson(response,404,{error:'not_found'});return;}
            sendJson(response,200,body);
          }catch(error){sendJson(response,['agent_busy','document_conflict'].includes(error.message)?409:400,{error:documentErrors[error.message]??AGENT_ERRORS[error.message]??({ai_model_missing:'请在 AI 配置选择求职助理使用的模型。',ai_model_required:'请在 AI 配置选择求职助理使用的模型。',ai_configuration_changed:'模型已改变，请重新确认生成。',ai_authorization_required:'请重新授权当前模型。',ai_busy:'已有模型请求正在处理，请稍后重试。',ai_network_failed:'无法连接服务商，请检查网络后重试。',ai_provider_failed:'模型请求未完成，请核对模型上下文容量或连接后重试。',ai_rate_limited:'服务商限流，请稍后重试。',ai_balance_insufficient:'服务商余额不足。',ai_auth_failed:'服务商拒绝授权，请检查 AI 配置。'}[error.message])??'求职助理操作未完成，请刷新后重试。'});}
          return;
        }
        if(request.url?.startsWith('/api/profile/opportunity-discovery')) {
          try {
            if(workspaceContext.getStore())throw Error('invalid_discovery_preferences');
            const path=new URL(request.url,'http://localhost').pathname;
            if(path.startsWith('/api/profile/opportunity-discovery/platforms/')){
              const match=/^\/api\/profile\/opportunity-discovery\/platforms\/(boss|zhilian|51job|liepin)(\/login|\/finish|\/cancel)?$/.exec(path);if(!match)throw Error('invalid_discovery_source');
              const platform=match[1],action=match[2]??'',platformSession=allPlatformSessions[platform];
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
            else if(path==='/api/profile/opportunity-discovery/sources'&&request.method==='GET')sendJson(response,200,{sources:await opportunityDiscovery.listSources(key)});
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
              if(!input||Object.keys(input).some(field=>!['force','sourceId','trigger','scope','restart'].includes(field))||input.force!==undefined&&typeof input.force!=='boolean'||input.sourceId!==undefined&&typeof input.sourceId!=='string'||input.trigger!==undefined&&!['manual','automatic'].includes(input.trigger)||
                 input.scope!==undefined&&(input.scope!=='failed'||input.sourceId!==undefined||(input.trigger??'manual')!=='manual')||
                 input.restart!==undefined&&(input.restart!==true||!isManualCatalogRequest(input)))throw Error('invalid_discovery_preferences');
              if(request[acceptedTask]){
                const task=taskContext.getStore();
                try{sendJson(response,200,{discovery:await opportunityDiscovery.refresh(key,{...input,catalogSession:isManualCatalogRequest(input),taskId:task.task_id,signal:freeDiscoveryTasks.get(task.task_id)?.signal})});}
                finally{freeDiscoveryTasks.delete(task.task_id);}
              }
              else {
                if(!(await baseStore.readDiscoveryPreferences(key)).preferences.enabled)throw Error('discovery_subscription_disabled');
                sendJson(response,202,{task:await sourceSerial(key,async()=>{if(input.sourceId)await opportunityDiscovery.requireSource(key,input.sourceId);return tasksFor().start(key,OPPORTUNITY_DISCOVERY_ACTION,input);})});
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
            if (request.method === 'GET' && parts.join('/') === 'sources') body = { sources: await baseStore.readDiscoverySources(key,{includeRemoved:true}), adapters: sourceDiscovery.registry.discoveryList(), pendingAdapters: sourceDiscovery.pendingAdapters };
            else if(request.method==='POST'&&parts.join('/')==='stop'){
              const input=await readJson(request);if(!input||Object.keys(input).sort().join()!=='sourceId,taskId'||typeof input.sourceId!=='string'||typeof input.taskId!=='string')throw Error('invalid_discovery_source');
              const task=await tasksFor().read(key);
              if(!task||task.task_id!==input.taskId||task.input?.sourceId!==input.sourceId||![OPPORTUNITY_DISCOVERY_ACTION,DISCOVERY_ACTION].includes(task.task_type))throw Error('discovery_task_changed');
              body=['pending','running'].includes(task.status)?(task.task_type===OPPORTUNITY_DISCOVERY_ACTION?opportunityDiscovery:sourceDiscovery).requestStop(key,input.taskId,input.sourceId):{status:'settled',taskId:task.task_id};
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
                const activeTask=await tasksFor().read(key);
                if(activeTask&&['pending','running'].includes(activeTask.status))throw Error('discovery_source_busy');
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
              body = { task: await sourceSerial(key,async()=>{await sourceDiscovery.requireRunnable(key,{sourceId:parts[1]});return tasksFor().start(key,DISCOVERY_ACTION,{sourceId:parts[1]});}) };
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
          const url=new URL(request.url,'http://localhost');
          try{
            if(request.method==='GET'&&url.pathname==='/api/profile/career'){
              sendJson(response,200,await baseStore.readCareer(key));return;
            }
            if(request.method==='GET'&&url.pathname==='/api/profile/career/pool-application'){
              sendJson(response,200,{application:await baseStore.readPoolApplication(key,url.searchParams.get('opportunity'))});return;
            }
            if(request.method==='GET'&&url.pathname==='/api/profile/career/notes'){
              sendJson(response,200,await baseStore.readCareerNotes(key,{compact:url.searchParams.get('compact')==='1',jobKey:url.searchParams.get('jobKey')}));return;
            }
            if(request.method==='GET'&&url.pathname==='/api/profile/career/job-options'){
              const result=await baseStore.queryJobOpportunities(key,new URLSearchParams({q:url.searchParams.get('q')??'',status:'all',riskGroup:'all',sort:'titleAZ',pageSize:'20'}));sendJson(response,200,{items:result.items.map(item=>({key:'o:'+item.id,title:item.title,company:item.company})),total:result.total});return;
            }
            if(request.method==='GET'&&url.pathname==='/api/profile/career/resources'){
              sendJson(response,200,await baseStore.readCareerResources(key,url.searchParams.get('jobKey'),url.searchParams.get('stageId'),url.searchParams.get('mailId')));return;
            }
            if(request.method==='GET'&&url.pathname==='/api/profile/career/print'){
              const {career}=await baseStore.readCareer(key),resume=career.resumes.find(row=>row.id===url.searchParams.get('id'));
              if(!resume){sendJson(response,404,{error:'career_item_not_found'});return;}
              response.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store','content-security-policy':"default-src 'none'; script-src 'self'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'",'x-content-type-options':'nosniff'});
              response.end(printResumeHtml(resume.content));return;
            }
            if(request.method==='POST'&&url.pathname==='/api/profile/career/edit'){
              const result=await baseStore.editCareer(key,await readJson(request));sendJson(response,200,{saved:true,...result});return;
            }
            sendJson(response,404,{error:'not_found'});
          }catch(error){
            const allowed=['invalid_career_input','career_job_not_found','career_item_not_found','career_revision_conflict','no_active_evidence','variant_required','jd_confirmation_required','invalid_job_workspace','invalid_application_input','invalid_application_date','application_revision_conflict','current_reviewed_resume_required','submitted_snapshot_immutable'];
            const code=allowed.includes(error.message)?error.message:'career_unavailable';
            sendJson(response,['career_revision_conflict','application_revision_conflict'].includes(code)?409:code==='career_unavailable'?502:400,{error:code});
          }return;
        }
        if(request.url?.startsWith('/api/profile/applications')) {
          const url=new URL(request.url,'http://localhost');
          try {
            if(request.method==='GET') {
              const apps=await baseStore.readApplications(key), workspaces=await baseStore.readWorkspaces(key);
              if(url.pathname==='/api/profile/applications/print') {
                const app=apps.find(a=>a.id===url.searchParams.get('id'));
                if(!app?.submitted_resume_snapshot) { sendJson(response,404,{error:'submitted_resume_not_found'}); return; }
                response.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store','content-security-policy':"default-src 'none'; script-src 'self'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'",'x-content-type-options':'nosniff'});
                response.end(printResumeHtml(app.submitted_resume_snapshot.content)); return;
              }
              if(url.pathname!=='/api/profile/applications') {sendJson(response,404,{error:'not_found'});return;}
              const profile=await baseStore.read(key);
              const visible=workspaces.map(w=>({id:w.id,title:w.title,company:w.company,updated_at:w.updated_at,
                jdHash:createHash('sha256').update(w.confirmed_job_text).digest('hex'),hasResume:!!w.variant,
                resumeNeedsCheck:!!w.variant&&(w.variant.status!=='reviewed'||variantIsStale(w.variant,profile,{jdText:w.confirmed_job_text})||!!w.job?.session?.committedAnalysis?.stale)}));
              sendJson(response,200,applicationOverview(apps,visible,{status:url.searchParams.get('status')??'',query:url.searchParams.get('query')??''})); return;
            }
            if(request.method!=='POST') {sendJson(response,405,{error:'method_not_allowed'});return;}
            const input=await readJson(request);
            if(url.pathname==='/api/profile/applications/start') { sendJson(response,200,{application:await baseStore.startApplication(key,input.job_workspace_id)}); return; }
            if(url.pathname==='/api/profile/applications/edit') {sendJson(response,200,{application:await baseStore.editApplication(key,input)});return;}
            sendJson(response,404,{error:'not_found'});
          } catch(error) {
            const allowed=['application_revision_conflict','application_workspace_conflict','career_revision_conflict','invalid_career_input','invalid_application_input','invalid_application_date','invalid_application_url','invalid_application_operation','application_event_not_found','application_key_event_required','current_reviewed_resume_required','submitted_snapshot_immutable','application_event_limit','job_workspace_not_found'];
            const code=allowed.includes(error.message)?error.message:'application_unavailable';
            sendJson(response,code.endsWith('conflict')?409:code==='application_unavailable'?502:400,{error:code});
          } return;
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
          if (request.method === "GET" && request.url === "/api/profile/roles") {
            const [roles,profile]=await Promise.all([baseStore.readRoles(key),baseStore.read(key)]);
            sendJson(response,200,{roles:presentRoleState(roles,profile)}); return;
          }
          if (request.method === "POST" && request.url === "/api/profile/roles/edit") {
            const input = await readJson(request);
            const roles=await baseStore.editRoles(key,input.operation,input.data);
            sendJson(response,200,{roles:presentRoleState(roles,await baseStore.read(key))}); return;
          }
          if (request.method === "POST" && request.url === "/api/profile/roles/explore") {
            const options = await readJson(request), current = await baseStore.read(key);
            const snapshot = explorationSnapshot(current), isCurrent = claimProfileOperation(key);
            const result = await exploreRoles(current, options);
            if (!isCurrent()) { sendJson(response, 409, { error: "superseded_request" }); return; }
            if (!result.ok) { sendJson(response, 502, { error: "exploration_unavailable", attempts: result.attempts }); return; }
            const latest = explorationFromOutput(current, result.value, result.input);
            const roles = await baseStore.commitExploration(key, latest, snapshot);
            sendJson(response,200,{roles:presentRoleState(roles,current)}); return;
          }
          sendJson(response, 404, { error: "not_found" }); return;
        }
        if (request.url === "/api/profile/workspaces") {
          if (request.method === "GET") {
            const items = await baseStore.migrate(key);
            sendJson(response, 200, { workspaces: items.map((item) => ({ id: item.id, title: item.title,
              company: item.company, jdText: item.jdText, created_at: item.created_at, updated_at: item.updated_at,
              origin_opportunity_id:item.origin_opportunity_id??null,origin_opportunity_version:item.origin_opportunity_version??null,
              advice: item.job?.session.committedAnalysis.decision?.applicationAdvice ?? null,
              needsUpdate: !!item.job?.session.committedAnalysis.stale,
              resumeStatus: item.variant ? item.variant.needsCheck ? "needs_check" : item.variant.status : null })) }); return;
          }
          if (request.method === "POST") {
            const input = await readJson(request);
            const roles = input.role_direction_id ? await baseStore.readRoles(key) : null;
            const direction = roles && [...roles.saved, ...(roles.latest?.directions ?? []), ...(roles.unbookmarked ?? [])]
              .find((item) => item.id === input.role_direction_id);
            if (input.role_direction_id && !direction) { sendJson(response, 400, { error: "role_direction_unavailable" }); return; }
            const item = await baseStore.createWorkspace(key, { jdText: input.jdText, title: input.title,
              company: input.company, ...(direction ? { roleDirectionContext: { id: direction.id, name: direction.name } } : {}) });
            sendJson(response, 201, { workspace: item }); return;
          }
        }
        if (request.url === "/api/profile/delete-workspace" && request.method === "POST") {
          const input = await readJson(request);
          await workspaceContext.run(input.workspace_id, async () => {
            claimProfileOperation(key); await baseStore.deleteWorkspace(key, input.workspace_id);
            jobWorkspace.forgetJob(key);
          });
          sendJson(response, 200, { deleted: true }); return;
        }
        if (request.url === "/api/profile/workspaces/edit" && request.method === "POST") {
          const input = await readJson(request);
          const item = await baseStore.editWorkspace(key, input.workspace_id, input);
          await workspaceContext.run(item.id, async () => { claimProfileOperation(key); jobWorkspace.forgetJob(key); });
          sendJson(response, 200, { workspace: item }); return;
        }
        if(request.url==='/api/profile/tasks/cancel'&&request.method==='POST'){
          try{const input=await readJson(request),task=await tasksFor().read(key);if(!['/api/profile/organization/extract','/api/profile/analyze'].includes(task?.task_type))throw Error('task_cancel_not_available');sendJson(response,200,{task:await tasksFor().stop(key,input.taskId)});}catch(e){sendJson(response,409,{error:/^task_/.test(e.message)?e.message:'task_stop_failed'});}return;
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
        if (request.url === "/api/profile/tasks") {
          if (request.method === "GET") {
            sendJson(response, 200, { task: await tasksFor().read(key) }); return;
          }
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
          const task = await tasksFor().start(key, input.action, input.input,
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
              sendJson(response,200,{record});}else if(url.searchParams.has('settings'))sendJson(response,200,{limit:await baseStore.readMatchingLimit(key)});else if(url.searchParams.has('progress')){const r=(await globalMatching.history(key)).find(r=>r.status==='running');sendJson(response,200,{running:r?{id:r.id,name:r.name,processed:r.roundReviewed??r.rows.length,total:r.roundSize??r.candidates.length,stage:r.stage,model:r.model.name}:null});}else sendJson(response,200,url.searchParams.has('candidates')?await globalMatching.candidatePage(key,url.searchParams.get('candidates'),Number(url.searchParams.get('page')??1)):id?await globalMatching.view(key,id,url.searchParams):{history:await globalMatching.publicHistory(key)});}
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
          try{
            const url=new URL(request.url,'http://localhost');
            if(request.method==='GET')sendJson(response,200,url.searchParams.has('ledger')?await aiModels.usage(key,url.searchParams.get('zone')||'UTC',url.searchParams.get('connectionId')):
              url.searchParams.has('catalog')?await aiModels.catalog.read(key,url.searchParams.get('catalog')):await aiModels.view(key));
            else if(request.method==='POST'){
              const input=await readJson(request);let result;
              if(input.action==='describeJobAnalysis')result=modelExecution?{modelExecution:true,description:await aiModels.describe(key,'analysis',undefined,input.materialsScope)}:{modelExecution:false};
              else if(input.action==='describe')result=await aiModels.describe(key,input.feature,input.id,input.materialsScope,input.target);
              else if(input.action==='automationInfo')result=await aiModels.automationInfo(key,input.taskId);
              else if(input.action==='authorizeAutomation')result=await aiModels.authorizeAutomation(key,input);
              else if(input.action==='revokeAutomation')result=await aiModels.revokeAutomation(key,input.taskId);
              else if(input.action==='organizationReadiness')result=modelExecution?{modelExecution:true,...await aiModels.organizationReadiness(key,input.id)}:{modelExecution:false};
              else if(['test','describeSelection','testSelection'].includes(input.action)){
                const controller=new AbortController(),abort=()=>{if(!response.writableEnded)controller.abort();};response.once('close',abort);
                try{
                  result=input.action==='test'?await aiModels.test(key,input.id,{signal:controller.signal,confirmed:input.confirmed,configurationSignature:input.configurationSignature,capability:input.capability})
                    :await aiModels.selectionProbe(key,input,controller.signal);
                }finally{response.off('close',abort);}
              }
              else if(input.action==='balance')result=await aiModels.balance(key,input.id,{connectionId:input.connectionId,revision:input.revision});
              else if(input.action==='refreshCatalog')result=await aiModels.catalog.refresh(key,input.id,{version:input.version,force:input.force===true});
              else result=await aiModels.edit(key,input);
              if(!response.destroyed)sendJson(response,200,result);
            }else sendJson(response,405,{error:'method_not_allowed'});
          }catch(e){if(!response.destroyed)sendJson(response,409,{error:/^ai_/.test(e.message)?e.message:'ai_settings_unavailable'});}return;
        }
        if(request.url?.split('?')[0]==='/api/profile/resumes/context'){
          try{const url=new URL(request.url,'http://localhost'),state=await workflowSnapshot(key,{jobKey:url.searchParams.get('job')}),c=(url.searchParams.get('mode')==='job_materials'?jobMaterialsContext:optimizationContext)(state,url.searchParams.get('id'),url.searchParams.get('job'));sendJson(response,200,{...(c.materials?{editableCount:c.materials.editable.length,materialCandidates:c.materials.candidates.length,exclusive:c.materials.exclusive,editingDraft:c.materials.hasDraft}:{}),ready:c.ready,jobText:c.jobText,jobTextSource:c.jobTextSource,requirements:c.requirements,factConflict:c.facts.conflicts.length>0,analysisId:c.analysis?.analysisId,workspaceId:c.job.workspace?.id,workspaceUpdatedAt:c.job.workspace?.updated_at,applicationRevision:c.job.application?.revision??0,alreadySubmitted:!!(c.job.application?.applied_at||c.job.application?.submitted_resume_snapshot),fingerprint:c.fingerprint});}catch(e){sendJson(response,409,{error:e.message});}return;
        }
        if(request.method==='POST'&&request.url==='/api/profile/resumes/optimize'){
          const controller=new AbortController();response.once('close',()=>{if(!response.writableEnded)controller.abort();});
          try{const input=await readJson(request),snapshot=await workflowSnapshot(key,input),proposal=await taskContext.run({signal:controller.signal},()=>proposeResumeOptimization(snapshot,input,async options=>{controller.signal.throwIfAborted();return execute(options);},async partial=>{controller.signal.throwIfAborted();await baseStore.saveResumeOptimization(key,partial);}));controller.signal.throwIfAborted();await baseStore.saveResumeOptimization(key,proposal);sendJson(response,200,proposal);}catch(e){if(!response.destroyed)sendJson(response,409,{error:/^(resume_|ai_)/.test(e.message)?e.message:'ai_invalid_response'});}return;
        }
        if(request.method==='POST'&&request.url==='/api/profile/resumes/submission'){
          try{sendJson(response,200,await baseStore.recordResumeSubmission(key,await readJson(request)));}catch(e){sendJson(response,409,{error:e.message});}return;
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
          try{
            const url=new URL(request.url,'http://localhost');
            if(request.method==='GET'){
              if(url.searchParams.has('forJob')){sendJson(response,200,await baseStore.readResumeJobEntry(key,url.searchParams.get('forJob'),{includeAvailable:url.searchParams.get('available')==='1'}));return;}
              const result=await baseStore.readIndependentResumes(key);
              if(url.searchParams.get('print')){const item=result.library?.items.find(r=>r.id===url.searchParams.get('print'));if(!item)throw Error('resume_not_found');const revision=url.searchParams.get('version'),saved=revision?item.versions?.find(v=>v.id===revision):null;if(revision&&!saved)throw Error('resume_version_not_found');response.writeHead(200,{'content-type':'text/html; charset=utf-8'});response.end(printResumeHtml(saved?.document??item.document));}
              else sendJson(response,200,result);
            }else if(request.method==='POST')sendJson(response,200,await baseStore.editIndependentResume(key,await readJson(request)));
            else sendJson(response,405,{error:'method_not_allowed'});
          }catch(e){const code=/^(resume_|invalid_resume)/.test(e.message)?e.message:'resume_library_unavailable';sendJson(response,code==='resume_not_found'?404:409,{error:code});}return;
        }
        if(request.url==='/api/profile/preparation/editor'){
          const general=request.headers['x-resume-scope']==='general',id=general?null:request.headers['x-job-workspace-id'];
          try{if(general&&request.headers['x-job-workspace-id']||!general&&(typeof id!=='string'||!id))throw Error('resume_workspace_conflict');
            const result=request.method==='GET'?await baseStore.readResumeEditor(key,id):request.method==='POST'?await baseStore.editResumeEditor(key,id,await readJson(request)):null;
            sendJson(response,result?200:405,result??{error:'method_not_allowed'});
          }catch(e){const allowed=['job_workspace_not_found','variant_revision_conflict','resume_draft_conflict','resume_workspace_conflict','resume_sources_changed','invalid_resume_editor','new_fact_requires_profile_evidence','edited_text_review_required','career_item_not_found','invalid_personal_information','invalid_experience','invalid_experience_details','请输入有效的邮箱地址','请输入有效的手机或联系电话'];sendJson(response,409,{error:allowed.includes(e.message)?e.message:'resume_editor_unavailable'});}return;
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
        let input;
        if(restoring){
          try{input=await readArchiveRequest(request);}catch(e){const large=['input_too_large','profile_bundle_too_large'].includes(e.message);sendJson(response,large?413:400,{error:large?e.message:'invalid_profile_archive'});return;}
        }else input=await readJson(request);
        if (restoring) {
          if (!input || Object.keys(input).some(k => !['expected_revision','profile','validateOnly'].includes(k)) || ('validateOnly' in input && input.validateOnly !== true)) throw Error('invalid_profile');
          const current = await profileStore.read(key);
          if (current.revision !== input.expected_revision) { sendJson(response,409,{error:'profile_revision_conflict'});return; }
          try{
            validateProfile(input.profile);
            if(request.headers['content-type']?.split(';')[0]!==PROFILE_BUNDLE_TYPE)profileArchiveText(input.profile);
          }catch{sendJson(response,400,{error:'invalid_profile_archive'});return;}
          if (input.validateOnly) { sendJson(response,200,{validated:true});return; }
        }
        if (desktopResumeAction(request.url) && input.source_reviewed !== true) { sendJson(response,400,{error:'confirmed_resume_required'});return; }
        const isCurrentOperation = claimProfileOperation(key);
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
          const extracted=await (async()=>{try{const r=await extractOrganizationFacts(input.resume_text,context);if(r.ok){validateProfile(r.value);if(r.value.resumeText!==input.resume_text)throw Error('invalid_extraction');}return r;}catch{return {ok:false,error:'extraction_failed'};}})();
          if(!isCurrentOperation()){sendJson(response,409,{error:'superseded_request'});return;}
          if(!extracted.ok){
            const codes={ai_organization_context_exceeded:'ai_organization_context_exceeded',ai_provider_failed:'resume_ai_service_failed',ai_rate_limited:'ai_rate_limited',ai_balance_insufficient:'ai_balance_insufficient',ai_auth_failed:'resume_ai_auth_failed',ai_invalid_response:'resume_structure_invalid',ai_key_required:'resume_ai_configuration_required',ai_capability_required:'ai_capability_required',ai_network_failed:'resume_ai_network_failed',ai_timeout:'resume_ai_timeout'};
            const failure=extractionFailure(extracted);
            sendJson(response,502,{...failure,error:codes[extracted.error]??failure.error});return;
          }
          try{const proposal=await baseStore.saveOrganization(key,input.resume_text,extracted.value,current.revision,analysisOrigin,input.organizerDraft);sendJson(response,200,{proposal});}catch(e){sendJson(response,409,{error:/^profile_revision_conflict$|^organization_origin_/.test(e.message)?e.message:'organization_save_failed'});}return;
        }
        if (request.url === "/api/profile/import") {
          const current = await profileStore.read(key);
          if (current.resumeText || current.experiences.length) {
            sendJson(response, 409, { error: "delete_or_export_existing_profile_first" }); return;
          }
          const extracted = await extractResumeSafely(input.resume_text);
          if (!isCurrentOperation()) { sendJson(response, 409, { error: "superseded_request" }); return; }
          if (!extracted.ok) {
            sendJson(response, 502, extractionFailure(extracted)); return;
          }
          const profile = replaceResumeSource(current, input.resume_text, extracted.value);
          try { await profileStore.save(key, profile, current.revision); }
          catch (error) { sendJson(response, error.message === 'profile_revision_conflict' ? 409 : 503,
            { error: error.message === 'profile_revision_conflict' ? error.message : 'resume_save_failed',
              ...(error.message === 'profile_revision_conflict' ? {} : { pendingProfile: profile, expectedRevision: current.revision }) }); return; }
          sendJson(response, 200, { profile }); return;
        }
        if (request.url === "/api/profile/delete-resume" || request.url === "/api/profile/replace-resume") {
          const current = await profileStore.read(key);
          if (current.revision !== input.expected_revision) {
            sendJson(response, 409, { error: "profile_revision_conflict" }); return;
          }
          let updated;
          if (request.url === "/api/profile/delete-resume") updated = removeResumeSource(current);
          else {
            if (typeof input.resume_text !== "string" || !input.resume_text.trim()) {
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
        if (request.url === "/api/profile/restore") {
          const current = await profileStore.read(key);
          if (current.revision !== input.expected_revision) {
            sendJson(response, 409, { error: "profile_revision_conflict" }); return;
          }
          const restored = { ...validateProfile(input.profile), revision: current.revision + 1 };
          await profileStore.save(key, restored, current.revision);
          const job = await getProfileJob(key, restored);
          sendJson(response, 200, { profile: restored, jobNeedsUpdate: !!job }); return;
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
        if (request.url === "/api/profile/answer") {
          const profile = await profileStore.read(key);
          if (job.session.committedAnalysis.stale ||
              job.session.committedAnalysis.evidenceSnapshotId !== evidenceSnapshotId(profile)) {
            sendJson(response, 409, { error: "analysis_uses_old_profile" }); return;
          }
          if (input.retry_pending && !job.session.pendingEvidence.length) {
            sendJson(response, 400, { error: "no_pending_update" }); return;
          }
          const question = job.session.committedAnalysis.systemFollowUps.find((item) =>
            item.id === input.follow_up_id);
          if (!input.retry_pending && !question) {
            sendJson(response, 400, { error: "unknown_follow_up" }); return;
          }
          const previousAnswer = question && job.session.userEvidence.find((item) => item.follow_up_id === question.id);
          if (!input.retry_pending && input.choice === "unknown" && question.kind !== "minimum_duration" && !previousAnswer) {
            if (job.session.committedAnalysis.answeredFollowUpIds.includes(question.id)) {
              sendJson(response, 200, { workspace: buildWorkspaceModel(job.session) }); return;
            }
            const updatedJob = { ...job, session: skipFollowUp(job.session, question.id) };
            await saveProfileJob(key, updatedJob, profile.revision);
            sendJson(response, 200, { workspace: buildWorkspaceModel(updatedJob.session) }); return;
          }
          const rawText = input.retry_pending ? "" : question.kind === "minimum_duration" ? "" :
            input.choice === "none" ? "我明确完全没有相关经历" : input.raw_text ?? "";
          const queued = input.retry_pending ? job.session : queueUserEvidence(job.session,
            { targetRequirementIds: question.requirement_ids, rawText,
              evidencePurpose: input.choice === "none" ? "negative" : input.choice === "unknown" ? "unknown" :
                input.evidence_purpose === "negative" ? "negative" : "factual",
              choice: question.kind === "minimum_duration" || input.choice === "unknown" ? input.choice : null,
              followUpId: question.id, replacesId: previousAnswer?.id ?? null });
          const result = await applyProfilePendingEvidence(queued, profile,
            { analyzeCandidate:supplementCandidate(queued) });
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
        if (request.url === "/api/profile/proactive") {
          const profile = await profileStore.read(key);
          const committed = job.session.committedAnalysis;
          if (committed.stale || committed.evidenceSnapshotId !== evidenceSnapshotId(profile)) {
            sendJson(response, 409, { error: "analysis_uses_old_profile" }); return;
          }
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
          const queued = input.retry_pending ? job.session : queueUserEvidence(job.session,
            { targetRequirementIds: [target.requirement_id], rawText, replacesId: existing?.id ?? null,
              evidencePurpose: input.choice === "none" || input.evidence_purpose === "negative" ? "negative" :
                input.choice === "unknown" ? "unknown" : "factual",
              choice: input.choice === "unknown" ? "unknown" : null });
          const apply=prior?applyProfilePendingEvidence:applyProfileProactiveEvidence;
          const result = await apply(queued, profile,{ analyzeCandidate:supplementCandidate(queued) });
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
          if(!approved.authorized){sendJson(response,403,{error:'ai_authorization_required'});return;}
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
    const assetURL = new URL(request.url, "http://localhost");
    const assetPath = assetURL.pathname;
    if(request.method==='GET'&&assetPath==='/applications'){
      const old=new URL(request.url,'http://localhost'),params=new URLSearchParams();const id=old.searchParams.get('id')??old.searchParams.get('application');if(id)params.set('application',id);if(old.searchParams.get('job'))params.set('job',old.searchParams.get('job'));if(old.searchParams.get('opportunity'))params.set('opportunity',old.searchParams.get('opportunity'));if(params.size)params.set('panel','records');response.writeHead(303,{location:'/my-jobs'+(params.size?'?'+params:'')});response.end();return;
    }
    if(request.method==='GET'&&['/jobs','/job-search','/workspace','/personal-profile'].includes(assetPath)){
      const old=new URL(request.url,'http://localhost'),params=new URLSearchParams();let target='/opportunities',hash='';
      if(assetPath==='/jobs'){for(const k of ['q','province','city','page','role'])if(old.searchParams.has(k))params.set(k,old.searchParams.get(k));}
      if(assetPath==='/job-search')hash='#match';
      if(assetPath==='/workspace'){target='/my-jobs';if(old.searchParams.has('job')){params.set('job',old.searchParams.get('job'));params.set('panel','analysis');}}
      if(assetPath==='/personal-profile'){target='/profile';params.set('panel','personal');}
      response.writeHead(303,{location:target+(params.size?'?'+params:'')+hash});response.end();return;
    }
    // PDF.js fetches only bundled CMaps, base fonts and rendering modules.
    const pdfResource=request.method==='GET'&&/^\/pdfjs\/(cmaps|standard_fonts|wasm)\/([A-Za-z0-9_-]+\.(?:bcmap|pfb|ttf|wasm|js))$/u.exec(assetPath);
    if(pdfResource&&({cmaps:['.bcmap'],standard_fonts:['.pfb','.ttf'],wasm:['.wasm']})[pdfResource[1]].some(extension=>pdfResource[2].endsWith(extension))||pdfResource?.[1]==='wasm'&&['openjpeg_nowasm_fallback.js','jbig2_nowasm_fallback.js'].includes(pdfResource[2])){
      try{
        const bytes=await readFile(new URL('../node_modules/pdfjs-dist/'+pdfResource[1]+'/'+pdfResource[2],import.meta.url));
        response.writeHead(200,{'content-type':pdfResource[2].endsWith('.wasm')?'application/wasm':pdfResource[2].endsWith('.js')?'text/javascript; charset=utf-8':'application/octet-stream','cache-control':'private, max-age=3600','x-content-type-options':'nosniff'});
        response.end(bytes);
      }catch{
        response.writeHead(404,{'content-type':'text/plain; charset=utf-8','x-content-type-options':'nosniff'});
        response.end('Not found');
      }
      return;
    }
    const clipAsset = notificationClips.get(assetPath);
    const asset = request.method === "GET" ? assets.get(assetPath) ?? clipAsset : null;
    if (!asset) {
      response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      response.end("Not found");
      return;
    }
    try {
      const baseContents = clipAsset ? await readFile(new URL(clipAsset[0], import.meta.url)) :
        assetPath==='/my-jobs'&&desktopProfileKey?desktopJobsDocument:
        assetPath==='/profile'&&assetURL.searchParams.get('view')==='archive'?archiveDocument:assetBytes.get(assetPath);
      let contents = baseContents;
      if(asset[1].startsWith('text/html;')&&(acceptanceEdition||roadmapTutorial)){
        contents=baseContents.toString('utf8');
        if(acceptanceEdition)contents=contents.replace(/<html(?=[\s>])/i,'<html data-acceptance-edition');
        if(roadmapTutorial)contents=contents
          .replace(/<html(?=[\s>])/i,'<html data-acceptance-roadmap'+(roadmapPractice?' data-roadmap-practice':''))
          .replace(/<head>/i,'<head><link rel="stylesheet" href="/roadmap-tour.css"><script src="/roadmap-entry.js"></script>');
      }
      // This map holds shipped files frozen at startup. Desktop uses a process-local memory partition.
      const cached = cacheSessionAssets && (asset[1].startsWith('text/javascript;') || asset[1].startsWith('text/css;'));
      response.writeHead(200, { "content-type": asset[1], "cache-control": cached ? "private, max-age=3600" : "no-store", "x-content-type-options": "nosniff" });
      response.end(contents);
    } catch {
      response.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
      response.end("Unable to load page");
    }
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
    profileContext.run(request.headers['x-profile-key'],()=>workspaceContext.run(request.headers['x-job-workspace-id'] || null, () => analysisMaterials.run(analysis,()=>handleRequest(request, response))))
      .catch(() => { if (!response.headersSent) sendJson(response, 500, { error: 'request_unavailable' }); else response.end(); });
  });
  if(governance)server.once('close',()=>governance.close());
  server.once('close',()=>jobAgent.close());
  server.once('close',()=>sourceJobs.close());
  server.once('close',()=>workbench.close());
  server.once('close',()=>aiModels.close());
  server.once('close',()=>globalMatching.close());
  server.once('close',()=>{for(const service of Object.values(allPlatformSessions))void service.close();});
  if(desktopProfileKey)server.once('listening',()=>void workbench.start(desktopProfileKey).catch(()=>{}));
  return server;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(process.env.PORT ?? 3000);
  createAppServer({ logEvent: (event) => process.stdout.write(JSON.stringify(event) + "\n") }).listen(port, "127.0.0.1", () => {
    process.stdout.write(`Local input page: http://127.0.0.1:${port}\n`);
  });
}
