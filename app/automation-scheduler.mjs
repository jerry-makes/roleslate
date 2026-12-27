// @ts-check
import {randomUUID} from 'node:crypto';
import {nextSchedule,effectiveZone,scheduleSources} from './public/automation-schedule.mjs';

/**
 * @typedef {import('../ui/assistant-contract.ts').AssistantSnapshot} Stored
 * @typedef {Stored['automations'][number] & {lastStatus?:string,scheduleDestination?:string}} Task
 * @typedef {import('./workbench-activity.mjs').Request} Request
 * @typedef {Task & {nextRunAt:string}} Due
 * @typedef {Stored['accounts'][number] & import('./mail-startup.mjs').Identity & {
 *   lastStatus:string,lastError?:string,lastFailure?:unknown,
 *   lastSync?:{status:string,startedAt?:string,finishedAt?:string}
 * }} Account
 * @typedef {Stored['runs'][number] & {
 *   title?:string,taskId?:string,type?:string,finishedAt?:string,error?:string,triggerSources?:string[]
 * }} History
 * @typedef {{automations:Task[],accounts:Account[],runs:History[]}} Records
 * @typedef {{scheduled:true,expected:{revision:number,at:string}|{revision:number,startup:true},triggerSources:string[]}} Claim
 * @typedef {{
 *   now():number,store:{readAssistantData(key:string):Promise<Records>},
 *   edit(key:string,fn:(d:Records)=>void):Promise<unknown>,
 *   lane(t:Request):string,blocked(key:string,t:Task):boolean,
 *   activeFor(key:string):{id:string|null}[],runs:ReadonlyMap<string,{key:string}>,
 *   connections:ReadonlyMap<string,unknown>,mailFlights:ReadonlyMap<string,unknown>,
 *   autoEnabled(t:Task,dest:string|null|undefined):boolean,
 *   currentDestination(key:string,d:Pick<Records,'automations'>):Promise<string|null|undefined>,
 *   runTask(key:string,id:string,args:Claim):Promise<unknown>,
 *   startMail(key:string,data:Records,tasks:Task[]):Promise<void>,
 *   registered:Set<string>,readonly closed:boolean,readonly suspended:boolean
 * }} SchedulerHost
 */

/** @param {SchedulerHost} host */
export function createScheduler(host){
  const {now,store,edit,lane,blocked,activeFor,runs,mailFlights,connections,
    autoEnabled,currentDestination,runTask,startMail,registered}=host;
  /** @type {Set<string>} */
  const ticks=new Set();
  /** @type {NodeJS.Timeout|undefined} */
  let timer;
  /** @param {Task} task */
  function refreshSystemZone(task){
    if(task.timeZoneMode==='system'&&task.timeZone!==effectiveZone(task)){
      task.timeZone=effectiveZone(task);
      task.nextRunAt=nextSchedule(now(),task);
      task.revision++;
    }
  }

  /** @param {string} key @param {Records} data */
  function interruptAbandoned(key,data){
    for(const run of data.runs){
      if(run.status!=='running'||runs.get(run.id)?.key===key)continue;
      run.status='interrupted';
      run.finishedAt=new Date(now()).toISOString();
      run.error='应用已关闭，上次执行未完成，可手动重试。';
      const task=data.automations.find(t=>t.id===run.taskId);
      if(task)task.lastStatus='interrupted';
    }
    for(const account of data.accounts){
      if(!['syncing','connecting','stopping'].includes(account.lastStatus))continue;
      if(mailFlights.has(key+':'+account.id)||connections.has(key+':'+account.id))continue;
      account.lastStatus='interrupted';
      account.lastError='上次邮箱操作已中断，可重新测试连接或继续同步。';
      account.lastFailure=null;
      if(account.lastSync?.status==='running'){
        account.lastSync={...account.lastSync,status:'interrupted',finishedAt:new Date(now()).toISOString()};
      }
    }
  }

  /** @param {string} key */
  async function recover(key,starting=false){
    const destination=await currentDestination(key,await store.readAssistantData(key));
    await edit(key,data=>{
      interruptAbandoned(key,data);
      for(const task of data.automations){
        if(!autoEnabled(task,destination))continue;
        refreshSystemZone(task);
        if(task.nextRunAt&&Date.parse(task.nextRunAt)<=now()){
          const combined=starting&&task.triggers?.includes('startup')&&now()-Date.parse(task.nextRunAt)<=30_000;
          if(!combined){
            data.runs.push({
              id:randomUUID(),taskId:task.id,title:task.title,type:task.type,status:'missed',
              triggerSources:scheduleSources(task,task.nextRunAt),startedAt:new Date(now()).toISOString()
            });
            task.lastStatus='missed';
          }
          task.nextRunAt=nextSchedule(now(),task);
          if(task.frequency==='once')task.enabled=false;
        }
      }
    });
  }
  // Only a not-yet-started, entirely local check may run late. The original
  // nextRunAt stays in storage until claimed, and is compared inside edit().
  const catchUpMs=5*60_000;
  /** @param {Request} t */
  const safeCheck=t=>lane(t)==='local'&&['check_mail','check_calendar','check_applications','check_followups','daily_overview'].includes(t.type);
  /** @param {Request} t */
  const graceFor=t=>safeCheck(t)?catchUpMs:30_000;
  /** @template {Task} T @param {T[]} tasks @param {(task:T)=>Promise<void>} perform */
  function byResource(tasks,perform){
    /** @type {Map<string,T[]>} */
    const groups=new Map();
    for(const task of tasks){
      const group=lane(task);
      const batch=groups.get(group);
      if(batch)batch.push(task);
      else groups.set(group,[task]);
    }
    return Promise.all([...groups.values()].map(async batch=>{
      for(const task of batch){
        if(host.closed||host.suspended)return;
        await perform(task);
      }
    }));
  }
  /** @param {string} key @param {Due} t */
  async function dispatch(key,t){
    if(activeFor(key).some(r=>r.id===t.id))return;
    const age=now()-Date.parse(t.nextRunAt);
    const busy=blocked(key,t),once=t.frequency==='once',local=safeCheck(t);
    if(busy&&(once||local&&age<=catchUpMs))return;
    if(!once&&(busy||age>graceFor(t))){
      await edit(key,a=>{
        const row=a.automations.find(a=>a.id===t.id);
        if(!row?.enabled||row.nextRunAt!==t.nextRunAt||row.revision!==t.revision)return;
        row.lastStatus=busy&&!local?'deduplicated':'missed';
        row.nextRunAt=nextSchedule(now(),row);
        a.runs.push({id:randomUUID(),taskId:row.id,title:row.title,type:row.type,status:row.lastStatus,
          triggerSources:scheduleSources(t,t.nextRunAt),startedAt:new Date(now()).toISOString()});
      });
      return;
    }
    await runTask(key,t.id,{scheduled:true,expected:{at:t.nextRunAt,revision:t.revision},
      triggerSources:scheduleSources(t,t.nextRunAt)}).catch(()=>{});
  }
  /** @param {string} key */
  async function tick(key){
    if(host.closed||host.suspended||ticks.has(key))return;
    ticks.add(key);
    try{
      let d=await store.readAssistantData(key);
      if(d.automations.some(t=>t.timeZoneMode==='system'&&t.timeZone!==effectiveZone(t))){
        await edit(key,a=>a.automations.forEach(refreshSystemZone));
        d=await store.readAssistantData(key);
      }
      const due=d.automations.filter(
        /** @returns {t is Due} */
        t=>!!(t.enabled&&t.nextRunAt&&Date.parse(t.nextRunAt)<=now())
      );
      const destination=await currentDestination(key,{automations:due});
      // Do not hold the scan guard while waiting for network I/O. A new
      // 15-second scan can dispatch an unrelated resource meanwhile.
      return byResource(due.filter(t=>autoEnabled(t,destination)),t=>dispatch(key,t));
    }finally{ticks.delete(key);}
  }
  /** @param {string} key */
  async function start(key){
    if(registered.has(key))return;
    registered.add(key);
    const initial=await store.readAssistantData(key),startupSources=new Map(initial.automations.filter(t=>t.nextRunAt&&Date.parse(t.nextRunAt)<=now()&&now()-Date.parse(t.nextRunAt)<=30000).map(t=>[t.id,scheduleSources(t,t.nextRunAt)]));
    await recover(key,true);
    if(!timer&&!host.closed){timer=setInterval(()=>{for(const k of registered)void tick(k).catch(()=>{});},15000);timer.unref();}
    if(!host.closed&&!host.suspended){
      const d=await store.readAssistantData(key);
      const destination=await currentDestination(key,d);
      const launchTasks=d.automations.filter(t=>autoEnabled(t,destination)&&t.triggers?.includes('startup'));
      void startMail(key,d,launchTasks).catch(()=>{});
      await byResource(launchTasks,async t=>{
        await runTask(key,t.id,{scheduled:true,expected:{startup:true,revision:t.revision},triggerSources:['startup',...(startupSources.get(t.id)??[])]}).catch(()=>{});
      });
    }
  }
  function stopTimer(){clearInterval(timer)}
  return {graceFor,recover,tick,start,stopTimer};
}
