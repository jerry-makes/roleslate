// @ts-check
// One durable result per independent operation. Jobs keep their own single
// task. The original "task" field stays the active/latest compatibility view.
export const scopes=/** @type {const} */ (['collection','exploration','organization','profile']);
const statuses=/** @type {const} */ (['pending','running','completed','failed','interrupted']);
/** @typedef {typeof scopes[number]} TaskScope */
/** @typedef {typeof statuses[number]} TaskStatus */
/** @typedef {{task_id:string,task_type:string,status:TaskStatus,input:object}} StoredTask */
/** @typedef {{task?:StoredTask|null,otherTasks?:StoredTask[]}} TaskEnvelope */

/** @param {string} action @returns {TaskScope} */
export function taskScope(action){
 switch(action){
  case '/api/profile/job-discovery/run':
  case '/api/profile/opportunity-discovery/refresh':return 'collection';
  case '/api/profile/roles/explore':return 'exploration';
  case '/api/profile/organization/extract':return 'organization';
  default:return 'profile';
 }
}

/** @param {unknown} status @returns {status is TaskStatus} */
export function isTaskStatus(status){
 return statuses.some(value=>value===status);
}

// Reading old snapshots checks the complete payload. Workspace writes have
// separate revision and ownership checks and share only the status domain.
/** @param {unknown} value */
export function validateStoredTask(value){
 if(!value)return;
 const task=/** @type {Partial<StoredTask>} */ (value);
 if(typeof task.task_id!=='string'||typeof task.task_type!=='string'||!isTaskStatus(task.status)||
    !task.input||typeof task.input!=='object'||Array.isArray(task.input))throw new Error('invalid_task');
}

/** @param {StoredTask} task */
const active=task=>task.status==='pending'||task.status==='running';
/** @param {TaskEnvelope} state */
const tasks=state=>[state.task,...(state.otherTasks??[])].filter(task=>!!task);

/** @param {TaskEnvelope} state @param {(task:StoredTask)=>void} check */
export function validateOtherTasks(state,check){
 if(state.otherTasks===undefined)return;
 if(!state.task||!Array.isArray(state.otherTasks)||state.otherTasks.length>=scopes.length)throw Error('invalid_task');
 const entries=tasks(state);
 if(entries.length!==1+state.otherTasks.length)throw Error('invalid_task');
 for(const task of entries)check(task);
 if(new Set(entries.map(t=>t.task_id)).size!==entries.length||
    new Set(entries.map(t=>taskScope(t.task_type))).size!==entries.length)throw Error('invalid_task');
}

/** @param {TaskEnvelope} state @param {TaskScope} [scope] @param {string} [id] */
export function selectTask(state,scope,id){
 return tasks(state).find(task=>(scope===undefined||taskScope(task.task_type)===scope)&&
  (id===undefined||task.task_id===id))??null;
}

/**
 * @template {TaskEnvelope} State
 * @param {State} state
 * @param {StoredTask} task
 * @param {string|null} expectedId
 */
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
