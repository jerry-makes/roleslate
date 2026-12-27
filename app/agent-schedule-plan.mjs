// @ts-check
/**
 * @typedef {import('./agent-read-filters.mjs').Mail & import('./mail-content-status.mjs').BodyStatus & {
 *   id:string, identity?:string, applicationId?:string, todoId?:string, body:string,
 *   receivedAt:string, event?:{kind:string}
 * }} Invitation
 * @typedef {import('../ui/src/career-contract.ts').CareerState & {assistantData?:{messages?:Invitation[]}}} CalendarState
 * @typedef {'mail'|'title'|'time'|'date'} Field
 * @typedef {{jobOpportunityId?:string,workspaceId?:string,mailId?:string,timeZone:string}} Context
 * @typedef {{
 *   source:string,mail:boolean,zone:string,now:number,context:Context,
 *   limit:import('./agent-read-filters.mjs').MailWindow,selected?:string,
 *   mailFilter?:string,answer?:{field:Field,text:string}
 * }} Request
 * @typedef {{title:string,dueAt:string,type:'interview'|'assessment'|'todo'}} Event
 * @typedef {{mailId:string,timePurpose?:'deadline',jobKey?:never} & Event} MailTodo
 * @typedef {{action:'mail_todo',args:MailTodo,fingerprint:string}|{action:'create_reminder',args:Event & {jobKey:string|null,mailId?:never}}} Candidate
 * @typedef {{text:string,guide?:{kind:'mail'},links?:{href:string,label:string}[],field?:Field,args?:never}} Question
 * @typedef {Question | (Candidate & {text:string,guide?:never,links?:never,field?:never})} Plan
 */
import {createHash} from 'node:crypto';
import {dayAt,clockAt,sameWhen,parseDate,parseClock,resolveTime} from './agent-schedule-time.mjs';
import {mailSuggestions} from './mail-suggestions.mjs';
import {mailInScope} from './agent-read-filters.mjs';
import {calendarEntries} from './career-management.mjs';
import {normalizeReminderClock,requestedRoute,reminderParts,reminderClock as clock,reminderDates as dates} from './public/agent-navigation.mjs';
import {redactAgentText} from './agent-state.mjs';

/** @param {unknown} value */
export const tidy=value=>String(value??'').normalize('NFKC').trim();
/** @param {unknown} value */
export const compact=value=>tidy(value).replace(/\s/g,'').toLowerCase();
/** @param {string} text */
const quotes=text=>[...text.matchAll(/[「“《"]([^」”》"\n]+)[」”》"]/gu)].map(m=>m[1]);
/** @param {string} text @param {Field} field @returns {Question} */
const ask=(text,field)=>({text,field});
const needDate=()=>ask('这件事安排在哪一天？','date');
const needTime=()=>ask('具体安排在哪一天、几点？','time');
/** @returns {Question} */
const noMail=()=>({text:'在本地已同步的邮件里没找到这封通知。',guide:{kind:'mail'}});
/** @param {string} id @returns {Question} */
const existing=id=>({text:'日程里已有这项安排。',links:[{href:'/organizer?calendar='+encodeURIComponent(id),label:'查看日程'}]});
/** @type {Record<string,string>} */
const kinds={interview:'面试',written_test:'笔试',assessment:'测评'};
/** @param {CalendarState} state @param {Request} request @returns {Candidate | Question} */
function identifyMail(state,request){
 const {source,zone,limit,selected,answer}=request;
 const original=compact(source).replace(/^(?:先)?(?:查|读|核对)[^,。]*(?:进度|薪资|工资|投递|项目经历)[^,。]*[,。](?:再|然后)?/u,'');
 const kind=Object.values(kinds).find(k=>original.includes(k));
 const quoted=quotes(original).map(compact);
 const filter=request.mailFilter?compact(request.mailFilter).replace(/[「」“”]/g,''):'';
 let rows=(state.assistantData?.messages??[]).filter(m=>mailInScope(m,limit,zone)&&
   (!kind||m.subject.includes(kind)||kinds[m.event?.kind??'']===kind)&&
   quoted.every(term=>compact(m.subject+' '+m.sender).includes(term)));
 if(filter)rows=rows.filter(m=>compact(m.subject+' '+m.sender).includes(filter));
 if(!quoted.length&&!filter){
   const name=original.replace(/^(?:再|接着|然后|顺便)(?=请|帮我|把|将|给我|替我)/u,'').replace(/(?:请|麻烦|帮我|替我|给我|只用|仅用|请用|先查一下|先查|查一下|查查|根据|从|提取|查找|查看|读取|核对|把|将|一下|查|看|那封|这封|最新的?|刚才的?|选中的?|当前的?|已同步的?|本地的?|这份|那份|我收到的|我的|安排|创建|添加|新建|安排一下|对照)/g,'').split(/面试|笔试|测评|邮件|来信|邀请函/)[0].replace(/(?:的|发来|发给我|发的|这封|那封|公司|招聘)+$/g,'');
   // Prefer the literal name (it may contain 的). In a possessive phrase
   // retain both the sender and the position, never match the employer alone.
   if(name.length>=2){
     const literal=rows.filter(m=>compact(m.subject+' '+m.sender).includes(name));
     const pair=/^([^的]{2,})的([^的]{2,})$/u.exec(name);
     rows=literal.length||!pair?literal:rows.filter(m=>{
       const subject=compact(m.subject),employer=pair[1],role=pair[2];
       return subject.includes(role)&&(subject.startsWith(employer)||compact(m.sender).includes(employer));
     });
   }
   else if(selected)rows=rows.filter(m=>m.id===selected);
   else if(/这封|那封|刚才|当前|选中/.test(source))return ask('是哪家公司的邮件？','mail');
 }
 if(!rows.length)return noMail();
 if(rows.length>1&&/最新|最近一封/.test(source)&&rows.every(m=>Number.isFinite(Date.parse(m.receivedAt)))){
   rows.sort((a,b)=>Date.parse(b.receivedAt)-Date.parse(a.receivedAt));
   if(Date.parse(rows[0].receivedAt)>Date.parse(rows[1].receivedAt))rows.length=1;
 }
 if(rows.length!==1)return ask('要安排哪封邮件里的日程？请告诉我公司名或邮件标题。','mail');
 const m=rows[0];
 const found=calendarEntries(state).find(x=>x.sourceMailId===m.id||x.recordId===m.todoId&&m.todoId);
 if(found)return existing(found.id);
 const {event,timeEvidence:e}=mailSuggestions(m.subject,m.body,m);
 const label=kinds[event?.kind??''];
 if(!label||kind&&kind!==label||m.truncated||/取消|改期|作废/.test(m.subject))return {text:'这封邮件没有可核实的单场面试或笔试安排。',guide:{kind:'mail'}};
 const override=answer&&['date','time'].includes(answer.field)?answer.text:null;
 const basis=override??original.replace(/[「“《"][^」”》"\n]+[」”》"]/gu,'');
 const today=dayAt(request.now,zone);
 let date=e?.date,time=e?.time,offset=e?.offsetMinutes;
 const requestedDay=parseDate(basis,today),requestedTime=parseClock(basis);
 if(override){
   date=requestedDay??e?.date;time=requestedTime;
   if(!date||time===null)return needTime();
   offset=/北京时间/.test(basis)?480:null;
 }else{
   if(!date){
     if(!/收到|收件|多选|可选|任选/.test(basis)&&requestedDay&&requestedTime!==null){
       date=requestedDay;time=requestedTime;offset=/北京时间/.test(basis)?480:null;
     }else return needTime();
   }
   if(e?.zoneNeedsConfirmation&&/时区|美东|纽约|伦敦|东京|新加坡|美西|德国|\b(?:[A-Z]{2,4}T|GMT|UTC)\b|local time/i.test(m.body.replace(/https?:\/\/\S+/g,'')))return needTime();
   if(!/收到|收件/.test(basis)&&[...basis.matchAll(dates)].length&&requestedDay!==date)return needTime();
   if(requestedTime===null||requestedTime&&requestedTime!==time||/提前|推迟|延后/.test(basis))return needTime();
 }
 const dueAt=resolveTime(date,time,zone,offset);
 if(!dueAt)return needTime();
 const title=redactAgentText(m.subject.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/gu,' ').trim()).slice(0,190);
 if(!title)return {text:'这封邮件没有明确的日程标题。',guide:{kind:'mail'}};
 /** @type {MailTodo} */
 const args={mailId:m.id,title,type:label==='面试'?'interview':'assessment',dueAt,...(e?.purpose==='deadline'?{timePurpose:'deadline'}:{})};
 const fingerprint=createHash('sha256').update(JSON.stringify([m.identity,m.body,m.subject,m.applicationId,m.receivedAt])).digest('hex');
 return {args,fingerprint,action:'mail_todo'};
}

/** @param {Request} request @returns {Candidate | Question} */
function newTodo({source,answer,now,zone,context}){
 /** @type {ReturnType<typeof reminderParts> & {item?:string}} */
 const parts=reminderParts(source);
 const {phrase,item,restore,multiple}=parts;
 if(multiple&&(!item||item.startsWith('□')))return ask('要安排哪一件事？','title');
 const when=answer&&['date','time'].includes(answer.field)?normalizeReminderClock(tidy(answer.text)):phrase;
 if(/时区|美东|美西|伦敦|东京|提前|延后|\b(?:UTC|GMT|CST|PST|EST)\b/i.test(when))return needTime();
 const day=parseDate(when,dayAt(now,zone));
 const clockValue=parseClock(when);
 const time=answer?.field==='date'&&clockValue===''?parseClock(phrase):clockValue;
 if(!day)return needDate();
 if(time===null)return needTime();
 const dueAt=resolveTime(day,time,zone,when.includes('北京时间')?480:null);
 if(!dueAt)return needTime();
 const content=item??phrase
   .replace(/^.*(?:然后|接着|顺便|(?:再|并)帮我给?|再给我|并给我|再加|再建)/u,'')
   .replace(dates,'').replace(clock,'').replace(/北京时间|全天|提醒我|帮我记一下|(?:请|帮我|给我|替我|麻烦|记得|到时|安排在)/g,'')
   .replace(/(?:新建|创建|新增|添加|建|加|记|设|设置|安排|列入|转成|放入|存入|记录|加入|加到|记到|放到|放进)?(?:一|个|件|条|项|下|本地|我的|新|在|的)*(?:待办事项|日程|日历|待办|提醒)(?:里|中)?/g,'')
   .replace(/^(?:把|为|将|在|于|到|标题为|内容为|标题是|内容是|叫|是|为|,|:|\s)+/g,'').replace(/[。,.!?:，、\s]+$/g,'');
 const title=tidy(answer?.field==='title'?answer.text:restore(content.trim()));
 if(!title||title.length>200||/^[□,。]+$/.test(title))return ask('提醒你做什么？','title');
 if(/(?:并且|另外|还要|同时|以及|、|;|再帮我|然后)|[\r\n]/.test(title))return ask('先安排哪一件事？','title');
 const jobKey=context.jobOpportunityId?'o:'+context.jobOpportunityId:context.workspaceId?'w:'+context.workspaceId:null;
 return {action:'create_reminder',args:{title,dueAt,type:/面试/.test(title)?'interview':/笔试|测评/.test(title)?'assessment':'todo',jobKey}};
}
/** @param {CalendarState} state @param {Request} request @returns {Plan} */
export function plan(state,request){
 const {source,zone,now}=request;
 const route=requestedRoute(source);
 if(!route||!('schedule' in route)||!route.schedule)return {text:'这次没有添加日程。'};
 const result=request.mail?identifyMail(state,request):newTodo(request);
 if(!result.args)return result;
 const {title,dueAt,mailId,jobKey}=result.args;
 const timed=dueAt.length>10;
 if(timed?Date.parse(dueAt)<=now:dueAt<dayAt(now,zone))return ask('这个时间已过，要安排在哪一天？','time');
 const duplicate=calendarEntries(state).find(x=>sameWhen(x.dueAt,dueAt)&&compact(x.title)===compact(title)&&
   (mailId||!jobKey||jobKey==='o:'+x.jobOpportunityId||jobKey==='w:'+x.workspaceId));
 if(duplicate)return existing(duplicate.id);
 const when=timed?dayAt(Date.parse(dueAt),zone)+' '+clockAt(Date.parse(dueAt),zone):dueAt+' 全天';
 return {...result,text:title+'\n\n'+when+('timePurpose' in result.args&&result.args.timePurpose==='deadline'?' 截止':'')};
}
