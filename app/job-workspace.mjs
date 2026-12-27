// @ts-check
/** @import {JobResources,ScopedJob,WorkspaceProfile} from './workspace-ports.ts' */
import { evidenceSnapshotId } from "./profile.mjs";
import { markProfileJobStale } from "./profile-analysis.mjs";

// One boundary for scoped Job/Variant/task access and in-flight Job identity.
// A null workspace deliberately retains the existing single-Job compatibility path.
/** @template {JobResources} Store @param {Store} baseStore @param {()=>string|null|undefined} getWorkspaceId */
export function createJobWorkspace(baseStore, getWorkspaceId) {
  const jobs = /** @type {Map<string, ScopedJob>} */ (new Map()), operations = /** @type {Map<string, number>} */ (new Map());
  /** @param {string} key */
  const scopedKey = (key) => `${key}:${getWorkspaceId() ?? ""}`;
  const store = new Proxy(/** @type {Store & Record<PropertyKey,unknown>} */ (baseStore), { get(target, name) {
    const id = getWorkspaceId();
    if (!id) return typeof target[name] === "function" ? target[name].bind(target) : target[name];
    if (/** @type {PropertyKey[]} */ (["readJob", "readVariant", "readTask"]).includes(name)) return async (/** @type {string} */ key) =>
      (await target.readWorkspace(key, id))[/** @type {const} */ ({ readJob: "job", readVariant: "variant", readTask: "task" })[/** @type {"readJob"|"readVariant"|"readTask"} */ (name)]];
    if (name === "saveJob") return /** @satisfies {JobResources["saveJob"]} */ ((key, value, revision) => target.saveWorkspaceResource(key, id, "job", value, revision));
    if (name === "saveVariant") return /** @satisfies {JobResources["saveVariant"]} */ ((key, value, revision, profileRevision) =>
      target.saveWorkspaceResource(key, id, "variant", value, profileRevision, revision));
    if (name === "saveTask") return /** @satisfies {JobResources["saveTask"]} */ ((key, value, previous) =>
      target.saveWorkspaceResource(key, id, "task", value, undefined, previous));
    if (name === "save") return /** @satisfies {JobResources["save"]} */ ((key, value, revision, job) => target.save(key, value, revision, job, id));
    return typeof target[name] === "function" ? target[name].bind(target) : target[name];
  } });
  return {
    store,
    /** @param {string} key @param {WorkspaceProfile|null} [profile] */
    async getJob(key, profile = null) {
      /** @type {ScopedJob|null|undefined} */
      let job = jobs.get(scopedKey(key));
      if (!job) {
        job = await store.readJob(key);
        if (job) jobs.set(scopedKey(key), job);
      }
      if (job && profile && job.session.committedAnalysis.evidenceSnapshotId !== evidenceSnapshotId(profile) &&
          !job.session.committedAnalysis.stale) {
        if(getWorkspaceId())job=await store.readJob(key);
        if(job&&job.session.committedAnalysis.evidenceSnapshotId!==evidenceSnapshotId(profile)&&!job.session.committedAnalysis.stale)
          job={...job,session:markProfileJobStale(job.session)};
        if(job)jobs.set(scopedKey(key),job);
        else jobs.delete(scopedKey(key));
      }
      return job;
    },
    /** @param {string} key @param {ScopedJob} job @param {number} profileRevision */
    async saveJob(key, job, profileRevision) {
      await store.saveJob(key, job, profileRevision);
      jobs.set(scopedKey(key), job);
    },
    /** @param {string} key @param {ScopedJob} job */
    rememberJob(key, job) { jobs.set(scopedKey(key), job); },
    /** @param {string} key @param {ScopedJob|null|undefined} job */
    isCurrentJob(key, job) { return jobs.get(scopedKey(key)) === job; },
    /** @param {string} key */
    claimOperation(key,scope='profile') {
      const scoped = scopedKey(key)+':'+scope, token = (operations.get(scoped) ?? 0) + 1;
      operations.set(scoped, token);
      return () => operations.get(scoped) === token;
    },
    /** @param {string} key */
    invalidateProfile(key) {
      for (const item of operations.keys()) if (item.startsWith(key + ":"))
        operations.set(item, /** @type {number} */ (operations.get(item)) + 1);
    },
    /** @param {string} key */
    forgetJob(key) { jobs.delete(scopedKey(key)); },
    /** @param {string} key */
    forgetProfile(key) {
      for (const item of jobs.keys()) if (item.startsWith(key + ":")) jobs.delete(item);
    },
  };
}
