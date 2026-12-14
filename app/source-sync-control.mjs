// Server validates profile, task and source before accepting a stop request.
// A queued stop also covers the pending -> running task boundary.
export function createSourceSyncControls(){
 const active=new Map(),pending=new Map();
 return {
  begin(key,taskId,sourceId){
   if(active.has(key))throw Error('task_in_progress');
   const entry={taskId,sourceId,control:new AbortController()},queued=pending.get(key);
   pending.delete(key);active.set(key,entry);
   if(queued&&queued.taskId===taskId&&queued.sourceId===sourceId)entry.control.abort(Error('discovery_source_stop_requested'));
   return entry.control;
  },
  stop(key,taskId,sourceId){
   const entry=active.get(key);
   if(entry){if(entry.taskId!==taskId||entry.sourceId!==sourceId)throw Error('discovery_task_changed');entry.control.abort(Error('discovery_source_stop_requested'));}
   else pending.set(key,{taskId,sourceId});
   return {status:'stopping',taskId,sourceId};
  },
  finish(key,control){if(active.get(key)?.control===control)active.delete(key);}
 };
}
