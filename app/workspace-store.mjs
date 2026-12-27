// @ts-check
/** @import {Opportunity} from './discovery-contract.ts' */
/** @import {NewWorkspace} from './profile-workspaces.mjs' */
/** @import {WorkspaceStorage,WorkspaceEdit} from './workspace-ports.ts' */
import {migrateEnvelope,workspaceRecord,editWorkspaceRecord} from './profile-workspaces.mjs';

// Metadata CRUD uses the same write queue as analysis, applications and
// resume revisions. Deletion must clear both kinds of links in one write.
/** @param {WorkspaceStorage} ports */
export function createWorkspaceStore({readCoreEnvelope,readEnvelope,atomicWrite,serializeWrite}){
  return {
    // Persist migration under the same atomic write lock before exposing multi-job operations.
    /** @param {string} key */
    migrate(key) { return serializeWrite(async () => {
      const ready=await readCoreEnvelope(key);if(ready.workspaceMigration)return ready.workspaces;
      const current = migrateEnvelope(await readEnvelope(key)); await atomicWrite(key, current); return current.workspaces;
    }); },
    /** @param {string} key */
    async readWorkspaces(key) { return (await readCoreEnvelope(key)).workspaces; },
    /** @param {string} key @param {string} id */
    async readWorkspace(key, id) {
      const item = (await readCoreEnvelope(key)).workspaces.find((item) => item.id === id);
      if (!item) throw new Error("job_workspace_not_found"); return item;
    },
    /** @param {string} key @param {NewWorkspace} input */
    createWorkspace(key, input) { return serializeWrite(async () => {
      const current = migrateEnvelope(await readEnvelope(key));
      const item = workspaceRecord(input);
      await atomicWrite(key, { ...current, workspaces: [...current.workspaces, item] }); return item;
    }); },
    /** @param {string} key @param {string} id @param {WorkspaceEdit} input */
    editWorkspace(key, id, input) { return serializeWrite(async () => {
      const current = await readEnvelope(key), existing = current.workspaces.find((item) => item.id === id);
      if (!existing) throw new Error("job_workspace_not_found");
      const next = editWorkspaceRecord(existing,input);
      await atomicWrite(key, { ...current, workspaces: current.workspaces.map((row) => row.id === id ? next : row) }); return next;
    }); },
    /** @param {string} key @param {string} id */
    deleteWorkspace(key, id) { return serializeWrite(async () => {
      const current = await readEnvelope(key);
      if (!current.workspaces.some((item) => item.id === id)) throw new Error("job_workspace_not_found");
      if(current.applications.some(a=>a.job_workspace_id===id)) throw new Error('workspace_has_application');
      /** @param {Opportunity} item */
      const unlink = (item) => item.converted_workspace_id === id ? { ...item, converted_workspace_id: null } : item;
      await atomicWrite(key, { ...current, workspaces: current.workspaces.filter((item) => item.id !== id),
        jobOpportunities: current.jobOpportunities.map(item => item.metadata.workspaceId === id ? { ...item, status: 'saved', metadata: {}, updatedAt: new Date().toISOString() } : item),
        discovery: { saved: current.discovery.saved.map(unlink), latest: current.discovery.latest ?
          { ...current.discovery.latest, results: current.discovery.latest.results.map(unlink) } : null },
        ...(id === "legacy" ? { job: null, variant: null } : {}) });
    }); },
  };
}
