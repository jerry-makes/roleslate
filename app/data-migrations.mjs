// @ts-check
// Migrations accept a standalone legacy profile as well as a versioned envelope.
// Structural and domain validation belongs to the caller, after migration.
/** @typedef {Record<string,unknown> & Partial<Record<import('../ui/hybrid-storage').EditField,unknown[]>> & {data_schema_version?: number, jobOpportunities?: readonly unknown[]}} Snapshot */
/** @typedef {(data: Snapshot) => Snapshot} Migration */

// Storage versions are deliberately independent of app, Profile and model contract versions.
export const DATA_SCHEMA_VERSION = 7;
/** @type {Map<number, Migration>} */
export const migrations = new Map([[0, data => ({
  variant: null, job: null, task: null, workspaces: [], roles: { latest: null, saved: [] },
  discovery: { latest: null, saved: [] }, applications: [], workspaceMigration: false,
  ...(data.profile ? data : { profile: data }), data_schema_version: 1,
})], [1, data => ({ ...data, jobOpportunities: [], data_schema_version: 2 })],
  [2, data => ({ ...data, jobOpportunities: (data.jobOpportunities ?? []).map(item => ({ .../** @type {object} */ (item), sourceDetails: null })), data_schema_version: 3 })],
  [3, data => ({ ...data, jobOpportunityContexts: [], data_schema_version: 4 })],
  [4, data => ({ ...data, jobActionPlans: [], data_schema_version: 5 })],
  [5, data => ({ ...data, data_schema_version: 6 })],
  [6, data => ({ ...data, discoverySources: [], data_schema_version: 7 })]]);
/**
 * @param {Snapshot} input
 * @param {number} [target]
 * @param {ReadonlyMap<number, Migration>} [registry]
 */
export function migrateData(input, target = DATA_SCHEMA_VERSION, registry = migrations) {
  let data = structuredClone(input), version = data.data_schema_version ?? 0;
  if (!Number.isSafeInteger(version) || version < 0) throw new Error('invalid_data_schema');
  if (version > target) throw new Error('upgrade_required');
  const steps = [];
  while (version < target) {
    const step = registry.get(version);
    if (!step) throw new Error('migration_step_missing');
    data = step(structuredClone(data));
    if (data.data_schema_version !== version + 1) throw new Error('invalid_migration_step');
    steps.push(`${version}→${version + 1}`); version++;
  }
  return { data, steps };
}
