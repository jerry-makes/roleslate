import { evidenceSnapshotId } from "./profile.mjs";
import { markProfileJobStale } from "./profile-analysis.mjs";

// One boundary for scoped Job/Variant/task access and in-flight Job identity.
// A null workspace deliberately retains the existing single-Job compatibility path.
export function createJobWorkspace(baseStore, getWorkspaceId) {
  const jobs = new Map(), operations = new Map();
  const scopedKey = (key) => `${key}:${getWorkspaceId() ?? ""}`;
  const store = new Proxy(baseStore, { get(target, name) {
    const id = getWorkspaceId();
    if (!id) return typeof target[name] === "function" ? target[name].bind(target) : target[name];
    if (["readJob", "readVariant", "readTask"].includes(name)) return async (key) =>
      (await target.readWorkspace(key, id))[{ readJob: "job", readVariant: "variant", readTask: "task" }[name]];
    if (name === "saveJob") return (key, value, revision) => target.saveWorkspaceResource(key, id, "job", value, revision);
    if (name === "saveVariant") return (key, value, revision, profileRevision) =>
      target.saveWorkspaceResource(key, id, "variant", value, profileRevision, revision);
    if (name === "saveTask") return (key, value, previous) =>
      target.saveWorkspaceResource(key, id, "task", value, undefined, previous);
    if (name === "save") return (key, value, revision, job) => target.save(key, value, revision, job, id);
    return typeof target[name] === "function" ? target[name].bind(target) : target[name];
  } });
  return {
    store,
    async getJob(key, profile = null) {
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
    async saveJob(key, job, profileRevision) {
      await store.saveJob(key, job, profileRevision);
      jobs.set(scopedKey(key), job);
    },
    rememberJob(key, job) { jobs.set(scopedKey(key), job); },
    isCurrentJob(key, job) { return jobs.get(scopedKey(key)) === job; },
    claimOperation(key,scope='profile') {
      const scoped = scopedKey(key)+':'+scope, token = (operations.get(scoped) ?? 0) + 1;
      operations.set(scoped, token);
      return () => operations.get(scoped) === token;
    },
    invalidateProfile(key) {
      for (const item of operations.keys()) if (item.startsWith(key + ":"))
        operations.set(item, operations.get(item) + 1);
    },
    forgetJob(key) { jobs.delete(scopedKey(key)); },
    forgetProfile(key) {
      for (const item of jobs.keys()) if (item.startsWith(key + ":")) jobs.delete(item);
    },
  };
}
