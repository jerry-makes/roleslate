// @ts-check
import {DATA_SCHEMA_VERSION} from '../app/data-migrations.mjs';

/**
 * @typedef {Record<string, unknown>} Base
 * @typedef {Base & {jobOpportunities?: unknown[], jobOpportunityContexts?: unknown, jobActionPlans?: unknown}} Envelope
 * @typedef {{snapshot():Partial<Envelope>,prepareWorkflowCommit(next:import('../app/job-storage-protocol').JobRecords,baseline:import('../ui/hybrid-storage').WorkflowVersions,previous:Base):unknown,finalize():unknown}} PracticeRepository
 * @typedef {{empty():Base,validate(value:Base):Envelope}} Schema
 */

/**
 * Stage the lesson in its own in-memory repository. Only the completed snapshot
 * leaves this adapter. Other profile fields stay separate from the three job tables.
 * @template {PracticeRepository} DB
 * @param {DB} db
 * @param {string} key
 */
export function practiceStorage(db,key){
  /** @param {string} _directory @param {Schema} schema */
  return function storageFactory(_directory,{empty,validate}){
    let state=empty();
    /** @param {Envelope} value */
    function publish(value){
      const {jobOpportunities,jobOpportunityContexts,jobActionPlans,...base}=value;
      state=structuredClone({...base,job_storage:'sqlite',data_schema_version:DATA_SCHEMA_VERSION});
      return value;
    }
    /** @param {string} id */
    function check(id){if(id!==key)throw Error('invalid_practice_key')}
    return {
      /** @template R @param {string} id @param {(db:DB)=>R} run */
      use(id,run){check(id);return run(db)},
      /** @overload @param {string} id @param {string[]} _include @returns {Base} */
      /** @template R @overload @param {string} id @param {string[]} _include @param {(value:Base)=>R} select @returns {R} */
      /** @template [R=Base] @param {string} id @param {string[]} _include @param {(value:Base)=>R} [select] */
      readBase(id,_include,select){
        check(id);
        return structuredClone(select?select(state):state);
      },
      /** @param {string} id */
      read(id){check(id);return validate({...structuredClone(state),...db.snapshot()})},
      /** @param {string} id @param {Base} value */
      commitBase(id,value){check(id);return publish(validate(value))},
      /** @param {string} id @param {string} field @param {(current:unknown)=>unknown} edit */
      updateBaseField(id,field,edit){
        check(id);
        publish(validate({...state,[field]:edit(structuredClone(state[field]??[]))}));
      },
      /** @param {string} id @param {Base} value @param {import('../ui/hybrid-storage').WorkflowVersions} baseline */
      commitWorkflow(id,value,baseline){
        check(id);
        const next=/** @type {Envelope & import('../app/job-storage-protocol').JobRecords} */ (validate(value));
        if(db.prepareWorkflowCommit(next,baseline,state))db.finalize();
        return publish(next);
      },
    };
  };
}
