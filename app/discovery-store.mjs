// @ts-check
/** @import {DiscoveryStorage,DiscoveryPage,Opportunity,WorkspaceInput,Latest,RoleInput} from './discovery-contract.ts' */
import {validateDiscovery} from './job-discovery.mjs';
import {editRoleState,explorationSnapshot,validateRoleState} from './role-exploration.mjs';
import {migrateEnvelope,workspaceRecord} from './profile-workspaces.mjs';

// These writes must share the profile queue: exploration uses its revision
// snapshot and conversion links both records in a single atomic write.
/** @param {DiscoveryStorage} storage */
export function createDiscoveryStore({readCoreEnvelope,readEnvelope,atomicWrite,serializeWrite}){
  return {
    /** @param {string} key */
    async readDiscovery(key) { return (await readCoreEnvelope(key)).discovery; },
    /** @param {string} key @param {DiscoveryPage} latest */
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
    /** @param {string} key @param {string} id @param {string} operation @param {{source_url?:string}} [value] */
    editOpportunity(key, id, operation, value) { return serializeWrite(async () => {
      const current = await readEnvelope(key), discovery = current.discovery;
      const existing = [...discovery.saved, ...(discovery.latest?.results ?? [])].find((row) => row.id === id);
      if (!existing) throw new Error("opportunity_not_found");
      /** @type {Opportunity} */
      let item;
      if (operation === "save") item = { ...existing, saved: true };
      else if (operation === "delete") item = { ...existing, saved: false };
      else if (operation === "preview") {
        const page=/** @type {NonNullable<typeof value>} */ (value);
        const known = Object.fromEntries(Object.entries(page).filter(([field, data]) =>
          data != null || !["title", "company", "location", "employment_type", "published_at", "published_at_source"].includes(field)));
        item = { ...existing, ...known, fetched_url: page.source_url, source_url: existing.source_url,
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
    /** @param {string} key @param {string} id @param {string} confirmedText @param {WorkspaceInput} [metadata] */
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
    /** @param {string} key */
    async readRoles(key) { return (await readCoreEnvelope(key)).roles; },
    /** @param {string} key @param {Latest} latest @param {ReturnType<typeof explorationSnapshot>} expectedSnapshot */
    commitExploration(key, latest, expectedSnapshot) { return serializeWrite(async () => {
      const current = await readEnvelope(key);
      if (explorationSnapshot(current.profile) !== expectedSnapshot) throw new Error("profile_revision_conflict");
      const roles = validateRoleState({ ...current.roles, latest });
      await atomicWrite(key, { ...current, roles }); return roles;
    }); },
    /** @param {string} key @param {string} operation @param {RoleInput['data']} [data] */
    editRoles(key, operation, data) { return serializeWrite(async () => {
      const current = await readEnvelope(key);
      const roles = editRoleState(current.roles, operation, data);
      await atomicWrite(key, { ...current, roles }); return roles;
    }); },
  };
}
