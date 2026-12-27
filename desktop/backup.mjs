// @ts-check
/** @typedef {import('../ui/backup-contract').LogicalCandidate} LogicalCandidate */
/** @typedef {import('../ui/backup-contract').AnalysisLinks} AnalysisLinks */
/** @typedef {import('../ui/backup-contract').StoredSections} StoredSections */
/** @typedef {import('../ui/backup-contract').StreamCandidate} StreamCandidate */
/** @typedef {import('../ui/backup-contract').BackupServiceInput} BackupServiceInput */
/** @typedef {import('../ui/backup-contract').ReviewedFile} ReviewedFile */
/** @typedef {import('../ui/backup-contract').ValidatedArchive} ValidatedArchive */
/** @typedef {import('../ui/backup-contract').ArchiveState} ArchiveState */
/** @typedef {import('../ui/backup-contract').Restorable} Restorable */
/** @typedef {import('../ui/backup-contract').BackupPreferences} BackupPreferences */
/** @typedef {import('../ui/backup-contract').JobArchiveCounts} JobArchiveCounts */
/** @typedef {import('../ui/backup-contract').RecoveryRecord} RecoveryRecord */

import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readdir, rm, open, rename } from 'node:fs/promises';
import {gzipSync,gunzipSync} from 'node:zlib';
import { join } from 'node:path';
import { archiveCounts } from './backup-counts.mjs';
export { backupCounts } from './backup-counts.mjs';
import { atomicJson, readJson } from './settings.mjs';
import { validateStoredData } from '../app/profile-store.mjs';
import { DATA_SCHEMA_VERSION, migrateData } from '../app/data-migrations.mjs';
import {exactKeys, taskHistory, validatePreferences} from './backup-records.mjs';
export {validatePreferences} from './backup-records.mjs';
import {JOB_OPPORTUNITY_LIMIT} from '../app/job-opportunities.mjs';
import {isLargeBackup,writeLargeBackup,inspectLargeBackup,fileHash,stageLogicalArchive} from './large-backup.mjs';

export const BACKUP_EXTENSION = 'jobworkbench-backup';
export const MAX_BACKUP_BYTES = 256 * 1024 * 1024;
export const MAX_LOGICAL_BACKUP_BYTES = 512 * 1024 * 1024;
export const MAX_BACKUP_STRING_CHARS = 1024 * 1024;
export const MAX_BACKUP_SECTION_RECORDS = 10000;
const LEGACY_BACKUP_BYTES = 64 * 1024 * 1024;
const forbidden = /^(?:api[_-]?key|authorization|cookie|token|credentials?|credential_ref|encrypted|encrypted_blob|profileKey|access[_-]?token|session[_-]?token|password|secret|__proto__|prototype|constructor)$/i;
const sections = ['profile', 'variant', 'job', 'task', 'workspaces', 'roles', 'discovery', 'discoverySources', 'opportunityDiscovery', 'jobOpportunities', 'jobOpportunityContexts', 'jobActionPlans', 'applications', 'career', 'agent', 'assistantData', 'resumeLibrary', 'organization', 'workspaceMigration', 'data_schema_version'];
/** @param {unknown} value */
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
/** @type {(category:string)=>never} */
const fail = category => { throw new Error(category); };
/** @param {unknown} value @returns {unknown} */
function clean(value, reject = false, depth = 0) {
  if (depth > 80) fail('backup_structure_limit');
  if(typeof value==='string'&&value.length>MAX_BACKUP_STRING_CHARS)fail('backup_string_limit');
  if (Array.isArray(value)) return value.map(item => clean(item, reject, depth + 1));
  if (value && typeof value === 'object') {
    /** @type {Record<string,unknown>} */
    const next = {};
    for (const [name, item] of Object.entries(value)) {
      if (forbidden.test(name)) { if (reject) fail('backup_sensitive_field'); continue; }
      next[name] = clean(item, reject, depth + 1);
    }
    return next;
  }
  return value;
}
/** @param {StoredSections} input */
function exportState(input) {
  const state = /** @type {StoredSections} */ (clean(Object.fromEntries(sections.filter(name => input[name] !== undefined).map(name => [name, input[name]]))));
  state.task = taskHistory(state.task);
  for (const row of state.workspaces ?? []) row.task = taskHistory(row.task);
  return state;
}
// Validate current domain structures without re-running semantic actions or changing snapshots.
/** @overload @param {unknown} input @returns {asserts input is ArchiveState} */
/** @param {unknown} input */
function validateState(input) {
  exactKeys(input, sections); clean(input, true);
  for(const name of ['workspaces','applications','jobOpportunities','jobOpportunityContexts','jobActionPlans'])
    if(Array.isArray(input[name])&&input[name].length>(name.startsWith('job')?JOB_OPPORTUNITY_LIMIT:MAX_BACKUP_SECTION_RECORDS))fail('backup_record_limit');
  const checked = /** @type {AnalysisLinks} */ (validateStoredData(input));
  const ids = new Set(checked.workspaces.map(row => row.id));
  for (const item of [...checked.discovery.saved, ...(checked.discovery.latest?.results ?? [])]) {
    if (item.converted_workspace_id && !ids.has(item.converted_workspace_id)) fail('backup_dangling_workspace');
    // A removed direction may be retained as historical context, not an active dependency.
  }
  for (const task of [checked.task, ...checked.workspaces.map(row => row.task)]) {
    if (task?.job_workspace_id && !ids.has(task.job_workspace_id)) fail('backup_dangling_workspace');
  }
  for (const workspace of [{ job: checked.job }, ...checked.workspaces]) {
    const analysis = workspace.job?.session?.committedAnalysis;
    if (!analysis) continue;
    const requirements = analysis.requirements;
    if (!Array.isArray(requirements) || new Set(requirements.map(row => row.requirement_id)).size !== requirements.length) fail('backup_invalid_requirements');
    const requirementIds = new Set(requirements.map(row => row.requirement_id));
    for (const row of requirements) {
      if (typeof row.requirement_id !== 'string' || !row.requirement_id || !['gate','core','bonus'].includes(row.classification) ||
          typeof row.jd_source_quote !== 'string' || !row.jd_source_quote.trim() || !analysis.jdText.includes(row.jd_source_quote)) fail('backup_invalid_requirements');
    }
    // A committed analysis above belongs to this validated job snapshot.
    const sourceRows = /** @type {NonNullable<typeof workspace.job>} */ (workspace.job).sources;
    const sources = new Set(sourceRows.map(row => row.id));
    const assessments = analysis.candidateAnalysis?.assessments ?? [];
    if (new Set(sourceRows.map(row => row.id)).size !== sourceRows.length || sourceRows.some(row => typeof row.id !== 'string' || !['resume','user_provided'].includes(row.source) || typeof row.raw_text !== 'string')) fail('backup_invalid_sources');
    for (const assessment of assessments) {
      if (!requirementIds.has(assessment.requirement_id)) fail('backup_dangling_requirement');
      const requirement = /** @type {typeof requirements[number]} */ (requirements.find(row => row.requirement_id === assessment.requirement_id));
      const allowed = requirement.classification === 'gate' ? ['met','not_met','uncertain'] : requirement.classification === 'core' ? ['strong_support','partial_support','confirmed_gap','uncertain'] : [];
      if (!allowed.includes(assessment.status)) fail('backup_invalid_assessment');
      for (const link of assessment.candidate_evidence ?? []) {
        if (!sources.has(link.source_id)) fail('backup_dangling_source');
        const source = sourceRows.find(row => row.id === link.source_id && row.source === link.source);
        if (!source || typeof link.source_quote !== 'string' || !link.source_quote.trim() || !source.raw_text.includes(link.source_quote)) fail('backup_untraceable_source');
      }
    }
    for (const followUp of analysis.systemFollowUps ?? []) if ((followUp.requirement_ids ?? []).some(id => !requirementIds.has(id))) fail('backup_dangling_requirement');
    if ((analysis.systemFollowUps ?? []).length > 3) fail('backup_invalid_follow_up');
    for (const id of Object.keys(analysis.durationChoices ?? {})) if (!requirementIds.has(id) || !['yes','no','unknown'].includes(/** @type {Record<string,string>} */ (analysis.durationChoices)[id])) fail('backup_invalid_duration_choice');
  }
  // Return original validated bytes-as-data: validation defaults must not rewrite historical results.
  return structuredClone(input);
}
/** @param {StoredSections} state @param {unknown} preferences @param {{appVersion?:string,createdAt?:string,platform?:string}} [options] */
export function encodeBackup(state, preferences, { appVersion, createdAt = new Date().toISOString(), platform = process.platform } = {}) {
  const data = { state: exportState(state), settings: validatePreferences(preferences) };
  data.state = migrateData(data.state).data;
  validateState(data.state);
  const manifest = { product: 'career-workbench', format:'career-workbench-logical', format_version: 2, compression:'gzip', app_version: appVersion ?? 'unknown',
    data_schema_version: DATA_SCHEMA_VERSION, created_at: createdAt, platform,
    included_sections: [...sections, 'model_preferences', 'ui_preferences'],
    excluded_sensitive_sections: ['credentials','encrypted_blobs','credential_refs','auth_headers','logs','diagnostics','cache','temporary_files','.env','runtime','installers','task_inputs'], secrets_included: false };
  const checksums = { manifest: hash(manifest), state: hash(data.state), settings: hash(data.settings) };
  const bytes = Buffer.from(JSON.stringify({ manifest, data, checksums }));
  if (bytes.length > MAX_LOGICAL_BACKUP_BYTES) fail('backup_size_limit');
  const compressed=gzipSync(bytes);
  if(compressed.length>MAX_BACKUP_BYTES)fail('backup_size_limit');
  return compressed;
}
/** @param {Buffer} bytes @returns {ValidatedArchive} */
export function decodeBackup(bytes,{maxCompressedBytes=MAX_BACKUP_BYTES,maxLogicalBytes=MAX_LOGICAL_BACKUP_BYTES}={}) {
  // Optional smaller bounds are for deterministic safety tests; callers cannot raise hard limits.
  if (!Buffer.isBuffer(bytes) || bytes.length > Math.min(maxCompressedBytes,MAX_BACKUP_BYTES)) fail('backup_size_limit');
  const compressed=bytes[0]===0x1f&&bytes[1]===0x8b;
  let logical=bytes;
  if(compressed){try{logical=gunzipSync(bytes,{maxOutputLength:Math.min(maxLogicalBytes,MAX_LOGICAL_BACKUP_BYTES)});}catch(error){fail(/** @type {NodeJS.ErrnoException} */ (error).code==='ERR_BUFFER_TOO_LARGE'?'backup_size_limit':'backup_invalid_compression');}}
  else if(bytes.length>LEGACY_BACKUP_BYTES)fail('backup_size_limit');
  /** @type {LogicalCandidate} */
  let archive; try { archive = JSON.parse(logical.toString('utf8')); } catch { fail('backup_invalid_json'); }
  exactKeys(archive, ['manifest','data','checksums']);
  exactKeys(archive.manifest, ['product','format','format_version','compression','app_version','data_schema_version','created_at','platform','included_sections','excluded_sensitive_sections','secrets_included']);
  exactKeys(archive.data, ['state','settings']); exactKeys(archive.checksums, ['manifest','state','settings']);
  const m = archive.manifest;
  if (m.product !== 'career-workbench' || !(compressed?m.format_version===2&&m.format==='career-workbench-logical'&&m.compression==='gzip':m.format_version===1&&m.compression===undefined) || m.secrets_included !== false ||
      !Number.isFinite(Date.parse(m.created_at)) || typeof m.app_version !== 'string' || typeof m.platform !== 'string' ||
      !Array.isArray(m.included_sections) || !Array.isArray(m.excluded_sensitive_sections)) fail('backup_format_invalid');
  if (!Number.isSafeInteger(m.data_schema_version) || m.data_schema_version < 0 || m.data_schema_version !== (archive.data.state.data_schema_version ?? 0)) fail('backup_invalid_schema');
  for (const [name, value] of /** @type {const} */ ([['manifest',m], ['state',archive.data.state], ['settings',archive.data.settings]])) {
    if (archive.checksums[name] !== hash(value)) fail('backup_checksum_mismatch');
  }
  clean(archive, true);
  const migrated = migrateData(archive.data.state);
  validateState(migrated.data); validatePreferences(archive.data.settings);
  return { manifest: m, state: migrated.data, settings: archive.data.settings, migrations: migrated.steps };
}
/** @param {StoredSections & ArchiveState} state */
const activeTasks = state => [state.task, ...state.workspaces.map(row => row.task)].some(task => /** @type {ReadonlyArray<string|undefined>} */ (['pending','running']).includes(task?.status));
/** @param {string} path */
async function readBounded(path) {
  const file = await open(path, 'r');
  try {
    if ((await file.stat()).size > MAX_BACKUP_BYTES) fail('backup_size_limit');
    const chunks = []; let total = 0;
    for (;;) {
      const buffer = Buffer.alloc(65536), { bytesRead } = await file.read(buffer);
      if (!bytesRead) break;
      total += bytesRead; if (total > MAX_BACKUP_BYTES) fail('backup_size_limit');
      chunks.push(buffer.subarray(0, bytesRead));
    }
    return Buffer.concat(chunks, total);
  } finally { await file.close(); }
}

/** @param {string} path @param {Buffer} bytes */
async function atomicArchive(path,bytes){
 const temporary=path+'.'+randomUUID()+'.tmp';
 try{const file=await open(temporary,'wx',0o600);try{await file.writeFile(bytes);await file.sync();}finally{await file.close();}await rename(temporary,path);}finally{await rm(temporary,{force:true});}
}
/** @param {ArchiveState} state @param {BackupPreferences} settings @param {JobArchiveCounts} counts @param {{appVersion?:string}} [options] */
function largeHeader(state,settings,counts,{appVersion}={}){
 const value=migrateData(exportState(state)).data;validateState(value);const preferences=validatePreferences(settings),manifest={product:'career-workbench',format:'career-workbench-sqlite-stream',format_version:3,compression:'gzip',app_version:appVersion??'unknown',data_schema_version:DATA_SCHEMA_VERSION,created_at:new Date().toISOString(),platform:process.platform,included_sections:[...sections,'model_preferences','ui_preferences'],excluded_sensitive_sections:['credentials','credential_refs','auth_headers','logs','diagnostics','cache','temporary_files','.env','runtime','installers','task_inputs'],secrets_included:false};
 return {manifest,state:value,settings:preferences,counts,checksums:{manifest:hash(manifest),state:hash(value),settings:hash(preferences)}};
}
/** @param {StreamCandidate} header @returns {ValidatedArchive} */
function validateLargeHeader(header){
 exactKeys(header,['manifest','state','settings','counts','checksums']);exactKeys(header.manifest,['product','format','format_version','compression','app_version','data_schema_version','created_at','platform','included_sections','excluded_sensitive_sections','secrets_included']);exactKeys(header.checksums,['manifest','state','settings']);exactKeys(header.counts,['jobOpportunities','jobOpportunityContexts','jobActionPlans','additionalLegacyOpportunities']);clean(header,true);
 const m=header.manifest;if(m.product!=='career-workbench'||m.format!=='career-workbench-sqlite-stream'||m.format_version!==3||m.compression!=='gzip'||m.secrets_included!==false||!Number.isFinite(Date.parse(m.created_at))||typeof m.app_version!=='string'||typeof m.platform!=='string'||m.data_schema_version!==(header.state.data_schema_version??0)||!Array.isArray(m.included_sections)||!Array.isArray(m.excluded_sensitive_sections))fail('backup_format_invalid');
 for(const [name,value]of /** @type {const} */ ([['manifest',m],['state',header.state],['settings',header.settings]]))if(header.checksums[name]!==hash(value))fail('backup_checksum_mismatch');
 for(const field of /** @type {const} */ (['jobOpportunities','jobOpportunityContexts','jobActionPlans']))if((header.state[field]?.length??0)!==0||!Number.isSafeInteger(header.counts[field])||header.counts[field]<0||header.counts[field]>JOB_OPPORTUNITY_LIMIT)fail('backup_record_limit');
 if(!Number.isSafeInteger(header.counts.additionalLegacyOpportunities)||header.counts.additionalLegacyOpportunities<0||header.counts.additionalLegacyOpportunities>MAX_BACKUP_SECTION_RECORDS)fail('backup_record_limit');const migrated=migrateData(header.state);validateState(migrated.data);validatePreferences(header.settings);return {manifest:m,state:migrated.data,settings:header.settings,migrations:migrated.steps};
}
/** @param {BackupServiceInput} options */
export async function createBackupService({ store, runtime, directory, appVersion, write = atomicJson, writeArchive=atomicArchive,largeThreshold=1000 }) {
  if(!Number.isInteger(largeThreshold)||largeThreshold<0||largeThreshold>10000)fail('backup_record_limit');
  await mkdir(join(directory, 'recovery'), { recursive: true });
  const metadataPath = join(directory, 'metadata.json'), journalPath = join(directory, 'transaction.json');
  let metadata = /** @type {Record<string,unknown>} */ (await readJson(metadataPath, { last_backup_at: null, last_migration: null }));
  /** @type {{token:string, archive:ReviewedFile}|null} */
  let staged = null;
  let busy = false;
  /** @template T @param {()=>Promise<T>} action */
  const exclusive = async action => { if (busy) fail('backup_busy'); busy = true; try { return await action(); } finally { busy = false; } };
  const current = () => store.snapshot(runtime.profileKey);
  const currentBase=()=>store.snapshotBase?.(runtime.profileKey)??current();
  const currentCount=async()=>store.storageDiagnostics?(await store.storageDiagnostics(runtime.profileKey)).jobCount:0;
  /** @param {string} path @returns {Promise<ReviewedFile>} */
  const readArchive=async path=>await isLargeBackup(path)?inspectLargeBackup({path,directory,validateHeader:validateLargeHeader,clean}):decodeBackup(await readBounded(path));
  /** @param {string} path @param {BackupPreferences} preferences */
  const writeCurrent=async(path,preferences)=>{if(await currentCount()>largeThreshold)return writeLargeBackup({store,key:runtime.profileKey,path,directory,clean,header:(state,counts)=>largeHeader(state,preferences,counts,{appVersion})});await saveArchive(path,encodeBackup(await current(),preferences,{appVersion}));};
  /** @param {string} path @param {Buffer} bytes */
  const saveArchive = async (path, bytes) => writeArchive(path,bytes);
  /** @param {Buffer} bytes */
  const safety = async bytes => {
    const name = new Date().toISOString().replaceAll(':','-') + '-' + randomUUID() + '.' + BACKUP_EXTENSION;
    await saveArchive(join(directory, 'recovery', name), bytes); return name;
  };
  const retain = async () => {
    const names = (await readdir(join(directory, 'recovery'))).filter(name => /^[\dTZ.-]+-[a-f0-9-]+\.jobworkbench-backup$/.test(name)).sort().reverse();
    for (const name of names.slice(3)) await rm(join(directory, 'recovery', name));
  };
  /** @param {Restorable} archive */
  const apply = async(archive,forceDatabase=false) => {
    let replacement=archive;
    try{if(forceDatabase&&!archive.large)replacement=await stageLogicalArchive(archive,directory);if(replacement.large){if(await fileHash(replacement.databasePath)!==replacement.databaseSHA256)fail('backup_checksum_mismatch');await store.replaceDatabaseSnapshot(runtime.profileKey,replacement.databasePath,replacement.state);}else await store.replaceSnapshot(runtime.profileKey,replacement.state);await runtime.restorePreferences(replacement.settings);}
    finally{if(replacement!==archive)await replacement.dispose?.();}
  };
  /** @param {RecoveryRecord} journal */
  const finishRollback = async journal => {
    if(journal.format===3){exactKeys(journal,['format','previousArchive','settings']);if(typeof journal.previousArchive!=='string'||!/^[\dTZ.-]+-[a-f0-9-]+\.jobworkbench-backup$/.test(journal.previousArchive))fail('backup_unknown_entry');validatePreferences(journal.settings);const archive=await readArchive(join(directory,'recovery',journal.previousArchive));try{await apply({...archive,settings:journal.settings},true);}finally{await archive.dispose?.();}await rm(journalPath,{force:true});return;}
    exactKeys(journal, ['previous', 'settings']);
    validateState(migrateData(journal.previous).data); validatePreferences(journal.settings);
    await apply({ state: /** @type {ArchiveState} */ (migrateData(journal.previous).data), settings: journal.settings });
    await rm(journalPath, { force: true });
  };
  return {
    status: async () => ({ data_schema_version: DATA_SCHEMA_VERSION, ...metadata }),
    async startup({backgroundReadyIntegrity=false}={}) {
      const journal = /** @type {RecoveryRecord|null} */ (await readJson(journalPath, null));
      if (journal) await finishRollback(journal);
      const base=await store.rawBaseSnapshot?.(runtime.profileKey);
      if(base?.job_storage==='sqlite'&&base.data_schema_version===DATA_SCHEMA_VERSION){
        await store.storageDiagnostics(runtime.profileKey,{backgroundReadyIntegrity:backgroundReadyIntegrity&&!journal});return;
      }
      const raw = await store.rawSnapshot(runtime.profileKey);
      if (!raw) { await store.replaceSnapshot(runtime.profileKey, await current()); return; }
      const migrated = migrateData(raw);
      if (!migrated.steps.length) return;
      // Preserve old bytes before any migration, including malformed legacy inputs.
      const name = 'migration-' + randomUUID() + '.json';
      await write(join(directory, 'recovery', name), { data: clean(raw) });
      // Legacy standalone Profile is normalized by the pure registry, then validated.
      validateStoredData(migrated.data); clean(migrated.data, true);
      const next = { ...metadata, last_migration: { from: raw.data_schema_version ?? 0, to: DATA_SCHEMA_VERSION, at: new Date().toISOString() } };
      await write(metadataPath, next);
      try { await store.replaceSnapshot(runtime.profileKey, migrated.data); }
      catch (error) { await write(metadataPath, metadata); throw error; }
      metadata = next;
    },
    /** @param {string} path @param {BackupPreferences["ui"]} [ui] */
    export: (path, ui) => exclusive(async () => {
      const preferences = { ...runtime.preferences(), ...(ui ? { ui } : {}) };
      await writeCurrent(path,preferences);
      const next = { ...metadata, last_backup_at: new Date().toISOString() };
      // The exported file is already durable. Metadata failure must not call a valid backup a failed export.
      try { await write(metadataPath, next); metadata = next; return { ok: true }; }
      catch { return { ok: true, warning: '备份已导出，但本机备份时间未能保存。' }; }
    }),
    /** @param {string} path */
    inspect: path => exclusive(async () => {
      await staged?.archive.dispose?.();staged = null;
      const archive = await readArchive(path);
      // A restored agent must not redirect future automatic writes to a
      // machine path supplied by the backup. Keep this device's choice.
      try{
        const local=await store.readAgent?.(runtime.profileKey);
        if(archive.state.agent)delete archive.state.agent.documentDirectory;
        if(local?.documentDirectory){
          archive.state.agent??={sessions:[]};
          archive.state.agent.documentDirectory=local.documentDirectory;
        }
      }catch(error){await archive.dispose?.();throw error;}
      const token = randomUUID(); staged = { token, archive };
      return { token, manifest: archive.manifest, migrations: archive.migrations, counts: archiveCounts(archive) };
    }),
    /** @param {string} [token] */
    cancel(token) {
      if (token !== undefined && token !== staged?.token) return {canceled:false};
      if (busy) fail('backup_busy');
      void staged?.archive.dispose?.().catch(()=>{}); staged = null;
      return {canceled:true};
    },
    /** @param {string} token @param {BackupPreferences["ui"]} [ui] */
    restore: (token, ui) => exclusive(async () => {
      if (!staged || staged.token !== token) fail('backup_preview_required');
      if(staged.archive.large||await currentCount()>largeThreshold){
        if(activeTasks(await currentBase()))fail('backup_task_running');const replacement=staged.archive;staged=null;const preferences=validatePreferences({...runtime.preferences(),...(ui?{ui}:{})}),name=new Date().toISOString().replaceAll(':','-')+'-'+randomUUID()+'.'+BACKUP_EXTENSION;
        try{await writeCurrent(join(directory,'recovery',name),preferences);const journal={format:/** @type {const} */ (3),previousArchive:name,settings:preferences};await write(journalPath,journal);try{await apply(replacement,true);await rm(journalPath,{force:true});}catch(error){try{await finishRollback(journal);}catch{fail('restore_rollback_required');}throw error;}try{await retain();}catch{return {ok:true,reload_required:true,warning:'恢复成功，但旧安全备份未能清理。'};}return {ok:true,reload_required:true};}finally{await replacement.dispose?.();}
      }
      if (activeTasks(await current())) fail('backup_task_running');
      const replacement = staged.archive; staged = null;
      const preferences = validatePreferences({ ...runtime.preferences(), ...(ui ? { ui } : {}) });
      const previous = /** @type {StoredSections} */ (clean(await current()));
      await safety(encodeBackup(previous, preferences, { appVersion }));
      const journal = { previous, settings: preferences };
      await write(journalPath, journal);
      try {
        await apply(replacement);
        await rm(journalPath, { force: true });
      } catch (error) {
        try { await finishRollback(journal); } catch { fail('restore_rollback_required'); }
        throw error;
      }
      try { await retain(); } catch { return { ok: true, reload_required: true, warning: '恢复成功，但旧安全备份未能清理。' }; }
      return { ok: true, reload_required: true };
    }),
  };
}
