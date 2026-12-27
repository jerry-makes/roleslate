// @ts-check
import {mailApplications,recentMailEvents} from './mail-sync-state.mjs';
import {mailboxPage} from './mailbox-page.mjs';
import {runPage,recentRuns} from './automation-run-pages.mjs';
import {mailJobCandidates,identifyMailJob,removedMailJobs} from './mail-job-matching.mjs';
import {eventLabel} from './mail-events.mjs';
import {mailTimeElapsed} from './mail-suggestions.mjs';
import {mailReading} from './mail-body.mjs';
import {mailStages} from './stage-times.mjs';
import {emptyAssistantData,automationVersion,mailVersion,mailSuggestions,mailCandidates} from './assistant-data.mjs';
import {poolOutcome} from './notification-events.mjs';

/**
 * @typedef {import('../ui/src/workbench-contract.ts').StoredMail & {syncedAt:string,mailbox?:string,alertEligible?:boolean}} Letter
 * @typedef {import('../ui/src/workbench-contract.ts').Run & {
 *   type:string,scheduled?:boolean,triggerSources?:string[],finishedAt?:string,result?:Counters
 * }} RecordedRun
 * @typedef {import('../ui/src/notification-contract.ts').PoolResult & {
 *   total?:number,recruitment?:number,matched?:number,count?:number,read?:number
 * }} Counters
 * @typedef {{id:string,email:string,lastSyncedAt?:string,lastSync?:Counters & {status:string},lastResult?:Counters}} Account
 * @typedef {{id:string,title:string,type:string,enabled:boolean,aiModelId?:string,aiConsent?:unknown,scheduleDestination?:string,nextRunAt?:string|null}} Automation
 * @typedef {{ready:boolean,destination?:string,confirmation?:unknown,model?:{name:string},needsStructured?:boolean}} Access
 * @typedef {{revision:number,automations:Automation[],accounts:Account[],messages:Letter[],runs:RecordedRun[]}} WorkData
 * @typedef {Parameters<typeof mailApplications>[0] & Parameters<typeof mailStages>[0] & {assistantData?:WorkData}} WorkSnapshot
 * @typedef {{
 *   key:string,accountId:string|null,kind:string,stage:string,startedAt:string,lastProgressAt:string,
 *   source?:string,controller:AbortController,processed?:number,added?:number,duplicates?:number,
 *   recruitment?:number,total?:number|null
 * }} Flight
 * @typedef {{
 *   store:{
 *     readAssistantData(key:string):Promise<WorkData>,
 *     readMailOnOpen?(key:string,accounts:Account[]):Promise<string[]>,
 *     readMailJobRows?(key:string,mail:Letter,eligible:WorkSnapshot['workspaces'],excluded:Set<string>):Promise<WorkSnapshot['jobOpportunities']>
 *   },
 *   snapshot(key:string):Promise<WorkSnapshot>,
 *   aiModels?:{automationAccess?(key:string):Promise<Access|undefined>,automationInfo(key:string,id:string):Promise<Access|undefined>},
 *   vault?:{has?(key:string,id:string):Promise<boolean>,available():boolean},
 *   activeFor(key:string):{runId:string}[],blocked(key:string,task:Automation):boolean,
 *   mailFlights:ReadonlyMap<string,Flight>,connections:ReadonlyMap<string,Flight>,now():number
 * }} Queries
 */

/** @param {Queries} ports */
export function createWorkQueries({store,snapshot,aiModels,vault,activeFor,blocked,mailFlights,connections,now}){
  /** @param {Flight} f */
  const progressRow=f=>({accountId:f.accountId,kind:f.kind,stage:f.stage,startedAt:f.startedAt,lastProgressAt:f.lastProgressAt,source:f.source,stopping:f.controller.signal.aborted,processed:f.processed??0,added:f.added??0,duplicates:f.duplicates??0,recruitment:f.recruitment??0,total:f.total??null,elapsedMs:Math.max(0,now()-Date.parse(f.startedAt))});
  /** @param {string} key */
  const connectionProgress=key=>({connections:[...connections.values()].filter(f=>f.key===key).map(progressRow),syncs:[...mailFlights.values()].filter(f=>f.key===key).map(progressRow)});

  // A legacy schedule or a change of account needs an explicit restart.
  /** @param {Automation} t @param {string|null|undefined} destination */
  const autoEnabled=(t,destination)=>t.enabled&&(!t.aiModelId||!!destination&&t.scheduleDestination===destination);
  /** @param {string} key @param {Pick<WorkData,"automations">} d */
  async function currentDestination(key,d){
    if(d.automations.some(t=>t.enabled&&t.aiModelId&&t.scheduleDestination)){
      try{return (await aiModels?.automationAccess?.(key))?.destination;}catch{}
    }
    return null;
  }
  /** @param {string} key */
  async function notificationSnapshot(key){
    const d=await store.readAssistantData(key);
    /** @param {RecordedRun} r */
    const timed=r=>r.scheduled||r.triggerSources?.some(t=>['daily','weekly','schedule','hourly','interval','time','startup'].includes(t));
    const destination=await currentDestination(key,d);
    const upcoming=d.automations
      .filter(t=>autoEnabled(t,destination)&&t.nextRunAt)
      .map(({id,title,nextRunAt})=>({id,title,nextRunAt:/** @type {string} */(nextRunAt)}))
      .sort((a,b)=>a.nextRunAt.localeCompare(b.nextRunAt));
    /** @param {Partial<Counters>} counts */
    const countFields=({added,processed,total,recruitment,updated,matched,count,read}={})=>({added,processed,total,recruitment,updated,matched,count,read});
    const active=new Set(activeFor(key).map(r=>r.runId));
    // Keep the run and its reason in history, but do not generate a second
    // notification for an update that never had a source to check.
    const recent=d.runs.filter(r=>!(r.type==='update_jobs'&&r.status==='completed'&&poolOutcome(r.result)==='idle')).slice(-100);
    const runRows=recent.filter(r=>active.has(r.id)||(r.status!=='running'&&(timed(r)||r.taskId!=null))).slice(-25);
    return {runs:runRows.map(({id,taskId,title,type,status,startedAt,finishedAt,result})=>({id,taskId,title,type,status,startedAt,finishedAt,result:countFields(result)})),
      mailEvents:recentMailEvents(d.messages),
      upcoming:upcoming.slice(0,8),
      accounts:d.accounts.filter(a=>a.lastSync||a.lastSyncedAt||mailFlights.has(key+':'+a.id)).map(({id,email,lastSync,lastSyncedAt,lastResult})=>({id,email,lastSync:lastSync?{...countFields(lastSync),status:lastSync.status,startedAt:lastSync.startedAt,finishedAt:lastSync.finishedAt}:lastSyncedAt?{...countFields(lastResult),status:'completed',finishedAt:lastSyncedAt}:null})),
      syncs:connectionProgress(key).syncs.filter(s=>s.kind==='sync')};
  }
  /** @param {string} key @param {URLSearchParams} params */
  async function historyPage(key,params){
    const data=await store.readAssistantData(key);
    return runPage(data,params);
  }
  /** @param {string} key @param {WorkData} d */
  async function taskViews(key,d){
    /** @type {Access|undefined} */
    let access;
    if(d.automations.some(t=>t.aiModelId)){
      try{access=await aiModels?.automationAccess?.(key);}catch{access={ready:false};}
    }
    return Promise.all(d.automations.map(async t=>{
      if(!t.aiModelId)return t;
      const {aiConsent,scheduleDestination,...row}=t;
      let info=access;
      if(!info)try{info=await aiModels?.automationInfo(key,t.id);}catch{}
      const enabled=autoEnabled(t,info?.destination);
      return {...row,enabled,runDestination:info?.confirmation,runModel:info?.model?.name,requiresResume:!!t.enabled&&!enabled,aiReady:!!info?.ready,...(info?.needsStructured?{needsStructured:true}:{})};
    }));
  }
  /** @param {string} key @param {URLSearchParams} [mailOptions] */
  async function view(key,mailOptions){
    const s=await snapshot(key),d=s.assistantData??/** @type {import('../ui/assistant-contract.ts').AssistantSnapshot & WorkData} */(emptyAssistantData());
    const accounts=await Promise.all(d.accounts.map(async a=>({...a,authorized:!!vault&&(vault.has?await vault.has(key,a.id):true)})));
    const {choices:applicationChoices,byId:choices}=mailApplications(s);
    const automations=(await taskViews(key,d)).map((t,i)=>({...t,
      targetVersion:automationVersion(d.automations[i],d.accounts),runBlocked:blocked(key,t)}));
    const {accountCounts,messages,total,page,tabs,source,sourceLabels}=mailboxPage(d.messages,accounts,choices,mailOptions,now());
    const runningIds=activeFor(key).map(r=>r.runId);
    const {recent,historyTasks,missedCount}=recentRuns(d.runs,automations,runningIds,mailOptions?.get('screen')==='tasks');
    return {...d,runs:recent,runCount:d.runs.length,historyTasks,missedCount,automations,accounts:accounts.map(a=>({...a,mailCounts:accountCounts.get(a.id)??{all:0,pending:0}})),applicationChoices,messages,...(mailOptions?{mailPage:{total,page,tabs,source,sources:Array.from(sourceLabels,([key,label])=>({key,label}))}}:{}),
      mailRunning:[...mailFlights.entries()].filter(([id])=>id.startsWith(key+':')).map(([,f])=>f.accountId),runningIds,running:runningIds[0]??null,
      ...connectionProgress(key),
      mailOnOpenIds:store.readMailOnOpen?await store.readMailOnOpen(key,d.accounts).catch(()=>null):[],
      secureStorage:!!vault?.available(),scope:'首次读取收件箱近30天，之后从上次位置继续；默认每次最多200封；不改变已读状态，不保存附件。'};
  }

  /** @param {string} key @param {string} id */
  const mailAssociation=async(key,id)=>{
    const state=await snapshot(key),m=state.assistantData?.messages.find(row=>row.id===id);
    if(!m)throw Error('assistant_invalid_input');
    const apps=mailApplications(state);
    return {applicationChoices:apps.choices,applicationId:m.applicationId??null,linkedApplication:apps.byId.get(m.applicationId)??null};
  };
  /** @param {string} key @param {string} id */
  const mail=async(key,id)=>{
    const s=await snapshot(key),m=s.assistantData?.messages.find(row=>row.id===id);
    if(!m)throw Error('assistant_invalid_input');
    const removed=removedMailJobs(s),apps=mailApplications(s,removed);
    let matchingState=s;
    if(store.readMailJobRows){
      const eligible=s.workspaces.filter(w=>!removed.workspaceIds.has(w.id));
      matchingState={...s,jobOpportunities:await store.readMailJobRows(key,m,eligible,removed.opportunityIds)};
    }
    const advice=mailSuggestions(m.subject,m.body,m);
    return {...m,targetVersion:mailVersion(m),...advice,timeElapsed:mailTimeElapsed(advice.timeEvidence,now()),eventLabel:eventLabel(advice.event),...mailReading(m.body),linkedApplication:apps.byId.get(m.applicationId)??null,hasApplicationChoices:apps.choices.length>0,
      recruitmentRelated:advice.relevant,jobIdentification:identifyMailJob(m),candidates:mailCandidates(s,m,removed),
      jobCandidates:mailJobCandidates(matchingState,m,removed),...mailStages(s,m)};
  };
  return {autoEnabled,currentDestination,connectionProgress,notificationSnapshot,historyPage,taskViews,view,mail,mailAssociation};
}
