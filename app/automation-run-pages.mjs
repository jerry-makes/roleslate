// @ts-check
/** @typedef {import('../ui/src/workbench-contract.ts').Run} Run */

/**
 * @template {Run} T
 * @param {{runs:T[],revision:number}} data
 * @param {URLSearchParams} params
 */
export function runPage(data,params){
  const page=Number(params.get('page')??1),task=params.get('task'),status=params.get('status');
  const from=params.get('from'),until=params.get('until');
  if(!Number.isSafeInteger(page)||page<1||[from,until].some(s=>s&&!Number.isFinite(Date.parse(s))))throw Error('assistant_invalid_input');
  if(params.has('revision')&&Number(params.get('revision'))!==data.revision)throw Error('assistant_revision_conflict');
  const start=from?Date.parse(from):-Infinity,end=until?Date.parse(until):Infinity;
  const exact=params.get('run'),size=200,offset=(page-1)*size,rows=[];
  let total=0;
  for(let i=data.runs.length-1;i>=0;i--){
    const run=data.runs[i];
    if(exact!==null&&(!exact||run.id!==exact))continue;
    if(task&&(run.taskId??'manual')!==task||status&&run.status!==status)continue;
    if(from||until){
      const stamp=Date.parse(run.startedAt??'');
      if(!(stamp>=start&&stamp<end))continue;
    }
    if(total>=offset&&rows.length<size)rows.push(run);
    total++;
  }
  return {rows,total,page,size,revision:data.revision};
}

/**
 * @template {Run} T
 * @param {T[]} runs
 * @param {{id:string}[]} automations
 * @param {string[]} runningIds
 * @param {boolean} taskScreen
 */
export function recentRuns(runs,automations,runningIds,taskScreen){
  const taskHistory=new Map();
  let missedCount=0;
  for(const run of runs){
    taskHistory.set(run.taskId??'manual',run);
    if(run.status==='missed')missedCount++;
  }
  const latestIds=new Set(automations.map(t=>taskHistory.get(t.id)?.id));
  const recent=taskScreen?runs.filter(r=>latestIds.has(r.id)||runningIds.includes(r.id)):runs.slice(-200);
  return {recent,historyTasks:[...taskHistory].map(([id,run])=>({id,title:run.title})),missedCount};
}
