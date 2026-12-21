// The dozens of synthetic edits use the same profile operations and SQLite
// schema as normal. Stage them in memory and publish only one validated snapshot
// to the private practice directory. No work here opens a user database.
import {openJobRepository} from '../app/job-sqlite.mjs';
import {createProfileStore} from '../app/profile-store.mjs';
import {DATA_SCHEMA_VERSION} from '../app/data-migrations.mjs';
import {seedRoadmapPractice} from './roadmap-practice-data.mjs';

export async function preparePracticeSnapshot(directory,{store,key,mailVault,modelVault}){
  const db=openJobRepository(':memory:');
  try{
    const storageFactory=(_directory,{empty,validate})=>{
      let state=empty();
      const publish=value=>{
        const {jobOpportunities,jobOpportunityContexts,jobActionPlans,...base}=value;
        state=structuredClone({...base,job_storage:'sqlite',data_schema_version:DATA_SCHEMA_VERSION});
        return value;
      };
      const check=id=>{if(id!==key)throw Error('invalid_practice_key')};
      return {
        use(id,run){check(id);return run(db)},
        // This in-memory draft has no side tables. Apply the same selectors as hybrid storage.
        readBase(id,_include,select){
          check(id);
          return structuredClone(select?select(state):state);
        },
        read(id){check(id);return validate({...structuredClone(state),...db.snapshot()})},
        commitBase(id,value){check(id);return publish(validate(value))},
        updateBaseField(id,field,edit){check(id);publish(validate({...state,[field]:edit(structuredClone(state[field]??[]))}))},
        commitWorkflow(id,value,baseline){
          check(id);
          const next=validate(value);
          if(db.prepareWorkflowCommit(next,baseline,state))db.finalize();
          return publish(next);
        },
      };
    };
    const draft=createProfileStore(directory,{storageFactory});
    const examples=await seedRoadmapPractice({store:draft,key,mailVault,modelVault});
    await store.replaceSnapshot(key,await draft.snapshot(key));
    return examples;
  }finally{db.close()}
}
