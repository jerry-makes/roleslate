// @ts-check
import {validateOrganization} from './profile-organization.mjs';
import {validateProfile} from "./profile.mjs";
import {validateRoleState} from "./role-exploration.mjs";
import {emptyDiscovery, validateDiscovery} from "./job-discovery.mjs";
import {validateApplications} from './applications.mjs';
import {DATA_SCHEMA_VERSION} from './data-migrations.mjs';
import {validateJobOpportunities} from './job-opportunities.mjs';
import {validateJobContexts} from './job-context.mjs';
import {validateJobActionPlans} from './job-action-plan.mjs';
import {validateDiscoverySources} from './discovery-source.mjs';
import {validateDiscoveryPreferences} from './discovery-preferences.mjs';
import {validatePoolUpdateHistory} from './pool-update-statistics.mjs';
import {validateCareer} from './career-management.mjs';
import {validateAgent} from './agent-state.mjs';
import {validateAssistantData} from './assistant-data.mjs';
import {validateResumeLibrary} from './independent-resumes.mjs';
import {validateAI, validateLedger} from './ai-models.mjs';
import {validateGlobalMatches} from './global-matching.mjs';
import {validHistory} from './analysis-history.mjs';
import {validateStoredTask, validateOtherTasks} from './profile-task-scope.mjs';
import {checkStoredJob, normalizeStoredWorkspaces} from './profile-workspaces.mjs';

/**
 * On-disk shapes at the validator boundary. Older saves contain only the
 * profile itself. The clone must be validated before exposing any of it.
 * @typedef {object} DiscoverySnapshot
 * @property {Parameters<typeof validateDiscoveryPreferences>[0]} preferences
 * @property {number} revision
 * @property {string|null} lastRefresh
 * @property {{runId:string, failures:{id:string}[]}[]} [failureRuns]
 * @property {Parameters<typeof validatePoolUpdateHistory>[0]} [poolUpdateHistory]
 * @property {Record<string, boolean>} [sourceRemoved]
 * @property {Record<string, boolean>} [sourceEnabled]
 * @property {Record<string, unknown>} [sourceStates]
 */
/**
 * @typedef {object} StoredFields
 * @property {number} [data_schema_version]
 * @property {unknown} [profile]
 * @property {import('./profile-workspaces.mjs').Variant & {revision:number}|null} [variant]
 * @property {Parameters<typeof checkStoredJob>[0]} [job]
 * @property {boolean} [workspaceMigration]
 * @property {import('./profile-checkpoint-contract').Checkpoint[]} [importCheckpoints]
 * @property {number} [organizationGeneration]
 * @property {unknown[]} [retiredOrganizationDrafts]
 * @property {DiscoverySnapshot & Record<string,unknown>} [opportunityDiscovery]
 * @property {Parameters<typeof normalizeStoredWorkspaces>[0]} [workspaces]
 * @property {Parameters<typeof validateRoleState>[0]} [roles]
 * @property {Parameters<typeof validateDiscovery>[0]} [discovery]
 * @property {Parameters<typeof validateApplications>[0]} [applications]
 * @property {Parameters<typeof validateJobOpportunities>[0]} [jobOpportunities]
 * @property {Parameters<typeof validateJobContexts>[0]} [jobOpportunityContexts]
 * @property {Parameters<typeof validateJobActionPlans>[0]} [jobActionPlans]
 * @property {Parameters<typeof validateDiscoverySources>[0]} [discoverySources]
 * @property {Parameters<typeof validateCareer>[0]} [career]
 * @property {Parameters<typeof validateAgent>[0]} [agent]
 * @property {Parameters<typeof validateAssistantData>[0]} [assistantData]
 * @property {Parameters<typeof validateResumeLibrary>[0]} [resumeLibrary]
 * @property {Parameters<typeof validateOrganization>[0]} [organization]
 * @property {Parameters<typeof validateAI>[0]} [aiSettings]
 * @property {Parameters<typeof validateLedger>[0]} [aiLedger]
 * @property {Parameters<typeof validHistory>[0]} [analysisHistory]
 * @property {Parameters<typeof validateGlobalMatches>[0]} [globalMatches]
 */
/** @typedef {StoredFields & import('./profile-task-scope.mjs').TaskEnvelope} StoredProfile */

/** @param {unknown} input */
export function validateStoredData(input) {
  const stored = /** @type {StoredProfile} */ (structuredClone(input));
  if (stored.data_schema_version != null && stored.data_schema_version !== DATA_SCHEMA_VERSION) throw new Error('upgrade_required');
  const profile = validateProfile(stored.profile ?? stored);
  const variant = stored.profile ? stored.variant ?? null : null;
  const job = stored.profile ? stored.job ?? null : null;
  if (variant && (variant.schemaVersion !== 1 || !Number.isSafeInteger(variant.revision) || variant.revision < 1 || !Array.isArray(variant.experiences))) throw new Error('invalid_variant');
  checkStoredJob(job);
  const task = stored.profile ? stored.task ?? null : null; validateStoredTask(task);
  validateOtherTasks(stored,validateStoredTask);
  const workspaces = normalizeStoredWorkspaces(stored.workspaces ?? []);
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
