// One durable result per independent operation. Jobs keep their own single
// task. The original "task" field stays the active/latest compatibility view.
export function taskScope(action){
 switch(action){
  case '/api/profile/job-discovery/run':
  case '/api/profile/opportunity-discovery/refresh':return 'collection';
  case '/api/profile/roles/explore':return 'exploration';
  case '/api/profile/organization/extract':return 'organization';
  default:return 'profile';
 }
}

export const scopes=['collection','exploration','organization','profile'];
const active=task=>['pending','running'].includes(task.status);
const tasks=state=>[state.task,...(state.otherTasks??[])].filter(Boolean);

export function validateOtherTasks(state,check){
 if(state.otherTasks===undefined)return;
 if(!state.task||!Array.isArray(state.otherTasks)||state.otherTasks.length>=scopes.length)throw Error('invalid_task');
 const entries=tasks(state);
 if(entries.length!==1+state.otherTasks.length)throw Error('invalid_task');
 for(const task of entries)check(task);
 if(new Set(entries.map(t=>t.task_id)).size!==entries.length||
    new Set(entries.map(t=>taskScope(t.task_type))).size!==entries.length)throw Error('invalid_task');
}

export function selectTask(state,scope,id){
 return tasks(state).find(task=>(scope===undefined||taskScope(task.task_type)===scope)&&
  (id===undefined||task.task_id===id))??null;
}

export function replaceTask(state,task,expectedId){
 const scope=taskScope(task.task_type);
 if((selectTask(state,scope)?.task_id??null)!==expectedId)throw Error('superseded_task');
 const entries=[task,...tasks(state).filter(t=>taskScope(t.task_type)!==scope)];
 // Keep active work visible to legacy maintenance guards, even when a
 // shorter, independent operation finished most recently.
 const primary=entries.find(active)??task;
 const next={...state,task:primary};
 if(entries.length>1)next.otherTasks=entries.filter(t=>t!==primary);
 return next;
}
