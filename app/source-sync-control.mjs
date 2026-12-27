// @ts-check
/** @typedef {{taskId:string|undefined;sourceId:string|undefined}} Run */
// Server validates profile, task and source before accepting a stop request.
// A queued stop also covers the pending -> running task boundary.
export function createSourceSyncControls(){
 const active=/** @type {Map<string, Run & {control:AbortController}>} */ (new Map()),
       pending=/** @type {Map<string, Run>} */ (new Map());
 return {
  /** @param {string} key @param {string|undefined} taskId @param {string|undefined} sourceId */
  begin(key,taskId,sourceId){
   if(active.has(key))throw Error('task_in_progress');
   const entry={taskId,sourceId,control:new AbortController()},queued=pending.get(key);
   pending.delete(key);active.set(key,entry);
   if(queued&&queued.taskId===taskId&&queued.sourceId===sourceId)entry.control.abort(Error('discovery_source_stop_requested'));
   return entry.control;
  },
  /** @param {string} key @param {string|undefined} taskId @param {string|undefined} sourceId */
  stop(key,taskId,sourceId){
   const entry=active.get(key);
   if(entry){if(entry.taskId!==taskId||entry.sourceId!==sourceId)throw Error('discovery_task_changed');entry.control.abort(Error('discovery_source_stop_requested'));}
   else pending.set(key,{taskId,sourceId});
   return {status:'stopping',taskId,sourceId};
  },
  /** @param {string} key @param {AbortController} control */
  finish(key,control){if(active.get(key)?.control===control)active.delete(key);}
 };
}
