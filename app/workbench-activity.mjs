// @ts-check
/**
 * @typedef {import('../ui/assistant-contract.ts').AssistantSnapshot['automations'][number]} Automation
 * @typedef {Pick<Automation,'type'|'conditions'|'aiModelId'> & {id?:string,accountId?:string|null}} Request
 * @typedef {import('./workbench-queries.mjs').Flight} Flight
 * @typedef {{key:string,runId:string,id:string|null,type:string|null,resource?:string,controller:AbortController}} Run
 */

/** @param {Request} task */
function lane(task) {
  if (task.type==='update_jobs'||task.type==='search_public_jobs') return 'collection';
  if (task.type==='sync_mail'||task.type==='check_mail'&&task.conditions?.syncFirst) return 'mail:'+task.accountId;
  return task.aiModelId?'model':'local';
}

// One registry per workbench instance. A run reserves its place before the
// first asynchronous read. Keep the original run identity for self exclusion.
/** @param {(key:string)=>boolean} manualCollectionBusy */
export function createWorkActivity(manualCollectionBusy) {
  /** @type {Map<string,Run>} */ const runs=new Map();
  /** @type {Map<string,Flight>} */ const mailFlights=new Map();
  /** @type {Map<string,Flight>} */ const connections=new Map();

  /** @param {string} key */
  const activeFor=key=>[...runs.values()].filter(run=>run.key===key);
  const hasActiveWork=()=>!!(runs.size||mailFlights.size||connections.size);

  /** @param {string} key @param {Request} task @param {Run} [owner] */
  function blocked(key,task,owner) {
    const resource=lane(task);
    if (task.type==='update_jobs'&&manualCollectionBusy(key)) return true;
    if (activeFor(key).some(run=>run!==owner&&
        (run.resource===resource||task.id&&run.id===task.id))) return true;
    return resource.startsWith('mail:')&&
      (mailFlights.has(key+':'+task.accountId)||connections.has(key+':'+task.accountId));
  }

  /** @param {string} key @param {string|null} accountId @param {AbortSignal} [signal] */
  function mailboxBusy(key,accountId,signal) {
    const owner=signal&&activeFor(key).find(run=>run.controller.signal===signal);
    return blocked(key,{type:'sync_mail',accountId},owner);
  }

  /** @param {string} key @param {string|null} [accountId] */
  function stopMail(key,accountId) {
    const flight=mailFlights.get(key+':'+accountId)??connections.get(key+':'+(accountId??'new'));
    if (!flight) return {stopped:true};
    flight.stage='stopping';
    flight.controller.abort();
    return {stopping:true};
  }

  /** @param {string} key @param {string} [runId] */
  function stopTask(key,runId) {
    const active=activeFor(key);
    if (runId===undefined&&active.length>1) throw Error('automation_busy');
    const target=runId===undefined?active[0]:active.find(run=>run.runId===runId);
    if (!target) return {stopped:true};
    target.controller.abort();
    return {stopping:true};
  }

  function abortAll() {
    for (const run of runs.values()) run.controller.abort();
    for (const item of [...mailFlights.values(),...connections.values()]) item.controller.abort();
  }

  return {runs,mailFlights,connections,activeFor,hasActiveWork,lane,blocked,mailboxBusy,stopMail,stopTask,abortAll};
}
