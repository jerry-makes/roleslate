// @ts-check
/**
 * @typedef {import('../ui/src/agent-store-contract.ts').StoredAgent} History
 * @typedef {History['sessions'][number]} Session
 * @typedef {Session['messages'][number]} Message
 * @typedef {import('./agent-schedule-plan.mjs').Request} Request
 * @typedef {import('./agent-schedule-plan.mjs').Plan} Plan
 * @typedef {import('./agent-schedule-plan.mjs').CalendarState} State
 * @typedef {import('./agent-schedule-plan.mjs').Candidate} Candidate
 * @typedef {NonNullable<Session['context']>} Context
 * @typedef {{permits(name:string):boolean}} Scope
 * @typedef {{kind:string,job?:string,resumeId?:string,opportunity?:string}} Guide
 * @typedef {{kind:string,local?:boolean,written?:boolean,schedule?:boolean}} Policy
 * @typedef {{sessionId:string, text:string, scope:Scope, policy:Policy, limits:{mail:Request['limit']},
 *   scheduleBlocked?:boolean, schedule?:Request}} Turn
 * @typedef {{request:Request, messageId:string, id:string, expires:number, result:Plan,
 *   field?:import('./agent-schedule-plan.mjs').Field}} Pending
 * @typedef {{sessionId:string, id:string, accept:boolean}} Decision
 * @typedef {{
 *   editAgent(key:string,edit:(history:History)=>History):Promise<unknown>,
 *   addChatSchedule(key:string,args:Candidate['args'],verify:(state:State & {agent:History})=>(id:string)=>void):Promise<{saved:true,calendarId:string}>
 * }} Store
 */
import {randomUUID} from 'node:crypto';
import {dayAt,parseDate} from './agent-schedule-time.mjs';
import {managedJobs} from './career-management.mjs';
import {requestedJobs} from './agent-tools.mjs';
import {normalizeReminderClock,reminderParts} from './public/agent-navigation.mjs';
import {compact,plan,tidy} from './agent-schedule-plan.mjs';

// Resolve only a specific local record. A default page link is safer than
// guessing the first of several jobs, including jobs with identical names.
/** @param {string} kind @param {State} state @param {Context} context @param {string} text @param {Scope} scope */
export function guideFor(kind,state,context,text,scope){
 /** @type {Guide} */
 const guide={kind};
 if(kind==='resume'&&context.objectKey?.startsWith('resume:')&&/(?:当前|这份|该份)/.test(text)&&!/[「“]/.test(text))guide.resumeId=context.resumeId;
 if(!['analysis','jobs','makeResume'].includes(kind)||!scope.permits('query_progress')&&!scope.permits('read_job'))return guide;
 const jobs=managedJobs(state);
 /** @type {typeof jobs} */
 const rows=requestedJobs(jobs,text);
 const named=rows.filter(j=>[j.company,j.title].some(v=>compact(v).length>1&&compact(text).includes(compact(v))));
 const chosen=named.length?named:rows.filter(j=>context.jobOpportunityId&&j.opportunity?.id===context.jobOpportunityId||context.workspaceId&&j.workspace?.id===context.workspaceId||context.applicationId&&j.application?.id===context.applicationId);
 if(chosen.length===1)guide.job=chosen[0].key;
 else if(!chosen.length&&kind==='analysis'&&context.jobOpportunityId)guide.opportunity=context.jobOpportunityId;
 return guide;
}

/** @type {()=>never} */
const invalid=()=>{throw Error('agent_read_only')};
/** @param {unknown} value @returns {asserts value is Decision} */
function assertDecision(value){
   const input=/** @type {Partial<Decision>|null} */(value);
   if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).sort().join()!=='accept,id,sessionId'||
      typeof input.id!=='string'||typeof input.sessionId!=='string'||typeof input.accept!=='boolean')invalid();
}
const expired='这条日程尚未添加，原确认已失效。';
const mailText=/邮件|邮箱|来信|这封|那封|邀请函|面试通知|笔试通知/;
/** @param {Message[]} history */
const currentMail=history=>{
 const index=history.findLastIndex(m=>m.role==='user');
 const links=history.slice(index).filter(m=>m.tool==='query_mail').flatMap(m=>m.links??[]);
 const ids=new Set(links.map(v=>v.href?.match(/^\/mailbox\?mail=([a-z0-9_.~:-]+)$/i)?.[1]).filter(Boolean));
 return ids.size===1?[...ids][0]:undefined;
};

// The model has no executable calendar tool. A card is a short-lived, single-use
// capability held only by this process, locked to one profile, session and turn.
/** @param {Store} store @param {()=>number} now */
export function scheduleDesk(store,now){
 /** @type {Map<string,Pending>} */
 const pending=new Map();
 /** @param {string} key @param {string} id */
 const slot=(key,id)=>JSON.stringify([key,id]);
 /** @param {string} key @param {string} id */
 const active=(key,id)=>{
   const ref=slot(key,id),entry=pending.get(ref);
   if(entry&&entry.expires>now())return entry;
   pending.delete(ref);
 };
 /** @param {string} key @param {Session} session @param {Turn} run @param {Context} context */
 function begin(key,session,run,context){
   const last=session.messages.at(-1),prior=active(key,session.id);
   // A clock waiver in a date answer is not a veto of the reminder itself.
   const text=run.text,answer=prior?.field==='date'||prior?.field==='time'?normalizeReminderClock(tidy(text)):text;
   const field=prior?.field;
   const original=field&&prior.messageId===last?.id&&
     !run.policy.written&&!/^(?:查|看|搜索|比较|分析|阅读|请问|核对|先查|总结|只用|不用|忽略|起草|写|说说|告诉我)/.test(text)&&text.length<100&&!/取消|不用|不要|算了|别|忽略|修改|删除|新建|帮我|查询|改成|[?？\n]/.test(answer)&&
     (['time','date'].includes(field)?parseDate(text,dayAt(now(),context.timeZone)):!/[。!！]/.test(text));
   if(original&&field){
     run.schedule={...prior.request,answer:{field,text},...(prior.field==='mail'?{mailFilter:text}:{}),now:now()};
     run.policy={kind:'schedule',written:true,schedule:true,local:true};
   }else if(run.policy.schedule){
     /** @type {ReturnType<typeof reminderParts> & {item?:string,checkFirst?:boolean}} */
     const parts=reminderParts(text);
     const mail=!parts.checkFirst&&mailText.test(parts.item?parts.text:text)&&!/(?:提醒我|待办.{0,5})(?:.*?)(?:发送|发|写|回|回复|查看|查收|查|阅读|检查).{0,18}邮件/.test(text);
     if(mail&&(!run.scope.permits('query_mail')||run.limits.mail.invalid||/不查|不看|不读|别查|排除|不要读|不使用|禁止读取/.test(text))){
       run.scheduleBlocked=true;
     }else run.schedule={mail,source:text,zone:context.timeZone,now:now(),context,limit:run.limits.mail,
       selected:context.mailId??(/这封|那封|刚才|选中/.test(text)?currentMail(session.messages):undefined)};
   }
 }
 /** @param {string} key @param {Turn} run @param {State} state @param {string} messageId */
 function prepare(key,run,state,messageId){
   pending.delete(slot(key,run.sessionId));
   if(run.scheduleBlocked)return {text:'没有使用被排除的邮件，也没有添加日程。'};
   const request=/** @type {Request} */(run.schedule);
   const result=plan(state,request);
   const {text,field,guide,links,args}=result;
   for(const [ref,old] of pending)if(old.expires<=now())pending.delete(ref);
   if(field||args)pending.set(slot(key,run.sessionId),{request,messageId,field,result,id:randomUUID(),expires:now()+15*60000});
   return {text,...(args?{scheduleRequest:true}:{}),...(links?{links}:{}),...(guide?{guide}:{})};
 }
 /** @param {string} key @param {Session} session @param {Message} m */
 function view(key,session,m){
   if(!m.scheduleRequest)return m;
   const live=active(key,session.id);
   if(m.id!==session.messages.at(-1)?.id||live?.messageId!==m.id)return {...m,text:(m.readPrefix??'')+expired};
   return {...m,scheduleId:live.id};
 }
 /** @param {string} key @param {unknown} input */
 async function decide(key,input){
   assertDecision(input);
   const {id,sessionId,accept}=input,entry=active(key,sessionId);
   if(!entry||entry.field||entry.id!==id)invalid();
   pending.delete(slot(key,sessionId));
   /** @param {History} state */
   const message=state=>{
     const session=state.sessions.find(s=>s.id===sessionId);
     const last=session?.messages.at(-1);
     if(!last?.scheduleRequest||last.id!==entry.messageId||entry.expires<=now())invalid();
     return last;
   };
   /** @param {History} state @param {string} text @param {string} [link] */
   const finish=(state,text,link)=>{
     const m=message(state);
     m.text=(m.readPrefix??'')+text;m.scheduleReceipt=true;delete m.scheduleRequest;delete m.readPrefix;
     if(link)m.links=[{href:'/organizer?calendar='+encodeURIComponent(link),label:'查看日程'}];
   };
   if(!accept){
     await store.editAgent(key,state=>{finish(state,'已取消，未添加日程。');return state;});
     return {saved:false};
   }
   const {request,result}=entry;
   return store.addChatSchedule(key,/** @type {Candidate} */(result).args,state=>{
     message(state.agent);
     const check=plan(state,{...request,now:now()});
     if(JSON.stringify(check)!==JSON.stringify(result))throw Error('agent_context_changed');
     return calendarId=>finish(state.agent,'已添加日程。'+result.text.replace('\n\n',' · '),calendarId);
   });
 }
 return {begin,prepare,view,decide,clear:()=>pending.clear()};
}
