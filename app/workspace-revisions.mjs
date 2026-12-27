// @ts-check
/** @import {RevisionStorage, Resource, RiskGuard} from './workspace-ports.ts' */
/** @import {Variant} from './profile-workspaces.mjs' */
/** @import {Job} from './analysis-history-contract.ts' */
import {createHash} from 'node:crypto';
import {emptyCareer,archiveResume} from './career-management.mjs';
import {workspaceHistory,appendHistory} from './analysis-history.mjs';
import {validateStoredAIRisk,jdHash} from './job-ai-risk.mjs';
import {isTaskStatus} from './profile-task-scope.mjs';
import {isWorkspaceVariant} from './profile-workspaces.mjs';

// Recheck the target after entering the shared write queue. A response
// received before a job was edited or deleted must not replace its new state.
/** @param {RevisionStorage} storage */
export function createWorkspaceRevisions({serializeWrite,readEnvelope,atomicWrite}){
  return {
    /** @param {string} key @param {string} id @param {{operationId?:string}|null} value @param {RiskGuard} [guard] */
    saveWorkspaceRiskReview(key,id,value,{expectedJdHash,expectedOperationId,isCurrent=()=>true}={}){
      return serializeWrite(async()=>{validateStoredAIRisk(value);const current=await readEnvelope(key),item=current.workspaces.find(w=>w.id===id);if(!item)throw Error('job_workspace_not_found');
        if(jdHash(item.confirmed_job_text)!==expectedJdHash)throw Error('workspace_jd_conflict');
        if(!isCurrent()||expectedOperationId!==undefined&&item.aiRiskReview?.operationId!==expectedOperationId)throw Error('superseded_request');
        const next={...item,aiRiskReview:structuredClone(value)};await atomicWrite(key,{...current,workspaces:current.workspaces.map(w=>w.id===id?next:w)});return value;
      });
    },
    /** @param {string} key @param {string} id @param {"job"|"task"|"variant"} field @param {Resource} value @param {number} [expectedProfileRevision] @param {number|string|null} [expectedRevision] */
    saveWorkspaceResource(key, id, field, value, expectedProfileRevision, expectedRevision) {
      return serializeWrite(async () => {
        if (!["job", "variant", "task"].includes(field)) throw new Error("invalid_workspace_resource");
        const current = await readEnvelope(key), item = current.workspaces.find((item) => item.id === id);
        if (!item) throw new Error("job_workspace_not_found");
        if (expectedProfileRevision !== undefined && current.profile.revision !== expectedProfileRevision)
          throw new Error("profile_revision_conflict");
        if (field === "job" && (value?.session?.committedAnalysis?.stageBContractVersion !== "v2" ||
            !Array.isArray(value.sources))) throw new Error("invalid_job");
        if (field === "job" && /** @type {Job} */ (value).session.committedAnalysis.jdText !== item.confirmed_job_text) throw new Error("workspace_jd_conflict");
        if (field === "variant" && !isWorkspaceVariant(/** @type {Variant} */ (value))) throw new Error("invalid_variant");
        if (field === "variant" && ((item.variant?.revision ?? 0) !== expectedRevision ||
            value.revision !== /** @type {number} */ (expectedRevision) + 1)) throw new Error("variant_revision_conflict");
        if(field==='variant'&&item.variant?.status==='reviewed'){
          current.career??=emptyCareer();const saved=archiveResume(current,/** @type {typeof item & Parameters<typeof archiveResume>[1]} */ (item));
          if(!current.career.resumes.some(r=>r.id===saved.id))current.career.resumes.push(saved);
        }
        if (field === "task" && (item.task?.task_id ?? null) !== expectedRevision) throw new Error("superseded_task");
        if (field === "task" && (value.job_workspace_id !== id || typeof value.task_id !== "string" ||
            !isTaskStatus(value.status))) throw new Error("invalid_task");
        const analysis=/** @type {Job} */ (value);
        if(field==='job'&&analysis.session.committedAnalysis.decision&&!analysis.session.pendingEvidence?.length&&!analysis.session.error){
          appendHistory(current,workspaceHistory(item,item.job));
          const kind=item.job?.session?.committedAnalysis?.analysisId===analysis.session.committedAnalysis.analysisId?'update':'analysis';
          appendHistory(current,workspaceHistory(item,analysis,kind));
        }
        const next = { ...item, [field]: value, updated_at: new Date().toISOString(),
          ...(field==='job'&&item.origin_opportunity_id?{analysisOpportunityBinding:{id:item.origin_opportunity_id,
            version:item.origin_opportunity_version??null,contentHash:item.origin_opportunity_hash??null,
            confirmedJdHash:createHash('sha256').update(item.confirmed_job_text).digest('hex')}}:{}) };
        await atomicWrite(key, { ...current, workspaces: current.workspaces.map((old) => old.id === id ? next : old) });
        return value;
      });
    },
  };
}
