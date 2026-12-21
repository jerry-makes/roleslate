import {createHash,randomUUID} from 'node:crypto';
import {mailSuggestions} from './mail-suggestions.mjs';
import {mailInScope} from './agent-read-filters.mjs';
import {calendarEntries,managedJobs} from './career-management.mjs';
import {requestedJobs} from './agent-tools.mjs';
import {normalizeReminderClock,requestedRoute,reminderParts,reminderClock as clock,reminderDates as dates} from './public/agent-navigation.mjs';
import {redactAgentText} from './agent-state.mjs';

const tidy=value=>String(value??'').normalize('NFKC').trim();
const compact=value=>tidy(value).replace(/\s/g,'').toLowerCase();
const quotes=text=>[...text.matchAll(/[「“《"]([^」”》"\n]+)[」”》"]/gu)].map(m=>m[1]);
const pad=n=>String(n).padStart(2,'0');
const dayAt=(instant,timeZone)=>new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).format(instant);
const clockAt=(instant,timeZone)=>new Intl.DateTimeFormat('en-GB',{timeZone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(instant);
const sameWhen=(a,b)=>a===b||a?.includes('T')&&b?.includes('T')&&Date.parse(a)===Date.parse(b);
const digits=s=>/^\d+$/.test(s)?Number(s):s==='两'?2:s.includes('十')?10*(digits(s.split('十')[0]||'一'))+digits(s.split('十')[1]||'0'):'零一二三四五六七八九'.indexOf(s);

// Resolve a local wall time, rejecting both gaps and repeated hours at DST transitions.
function resolveTime(day,time,zone,offset){
 if(!time)return day;
 const utc=Date.parse(day+'T'+time+':00Z');
 if(!Number.isFinite(utc))return;
 if(Number.isFinite(offset))return new Date(utc-offset*60000).toISOString();
 const candidates=new Set();
 for(const t of [utc-86400000,utc,utc+86400000]){
   const local=Date.parse(dayAt(t,zone)+'T'+clockAt(t,zone)+':00Z');
   const at=utc-(local-t);
   if(dayAt(at,zone)===day&&clockAt(at,zone)===time)candidates.add(at);
 }
 if(candidates.size===1)return new Date([...candidates][0]).toISOString();
}

function parseDate(text,today){
 const matches=[...text.matchAll(dates)];
 if(matches.length!==1)return;
 const [[d,y,month,day]]=matches;
 if(month){
   let year=Number(y||today.slice(0,4));
   let date=year+'-'+pad(month)+'-'+pad(day);
   if(!y&&date<today)date=(year+1)+date.slice(4);
   if(Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date)return date;
   return;
 }
 const base=new Date(today+'T00:00Z');
 let delta=['今天','明天','后天','大后天'].indexOf(d);
 if(delta<0){
   const weekday='一二三四五六日'.indexOf(d.at(-1).replace('天','日'));
   delta=weekday-(base.getUTCDay()+6)%7;
   if(d.startsWith('下'))delta+=d.startsWith('下下')?14:7;
   else if(delta<0&&!/^[本这]/.test(d))delta+=7;
 }
 return new Date(+base+delta*86400000).toISOString().slice(0,10);
}
function parseClock(text){
 const times=[...text.matchAll(clock)];
 if(!times.length)return /早上|下午|中午|上午|晚上|傍晚|几点|\d+:\d+/.test(text)?null:'';
 if(times.length!==1||/全天/.test(text))return null;
 const [[,ampm,h,m,sub]]=times;
 let hour=digits(h);
 const minute=m?Number(m):({半:30,一刻:15,三刻:45})[sub]??digits(sub||'0');
 if(hour<0||hour>23||minute<0||minute>59||ampm&&hour>12)return null;
 if(ampm)hour=hour%12+(/下午|晚上|傍晚/.test(ampm)||ampm==='中午'&&(hour===12||hour<6)?12:0);
 return pad(hour)+':'+pad(minute);
}

const ask=(text,field)=>({text,field});
const needDate=()=>ask('这件事安排在哪一天？','date');
const needTime=()=>ask('具体安排在哪一天、几点？','time');
const noMail=()=>({text:'在本地已同步的邮件里没找到这封通知。',guide:{kind:'mail'}});
const existing=id=>({text:'日程里已有这项安排。',links:[{href:'/organizer?calendar='+encodeURIComponent(id),label:'查看日程'}]});
const kinds={interview:'面试',written_test:'笔试',assessment:'测评'};
function identifyMail(state,request){
 const {source,zone,limit,selected,answer}=request;
 const original=compact(source).replace(/^(?:先)?(?:查|读|核对)[^,。]*(?:进度|薪资|工资|投递|项目经历)[^,。]*[,。](?:再|然后)?/u,'');
 const kind=Object.values(kinds).find(k=>original.includes(k));
 const quoted=quotes(original).map(compact);
 const filter=request.mailFilter?compact(request.mailFilter).replace(/[「」“”]/g,''):'';
 let rows=(state.assistantData?.messages??[]).filter(m=>mailInScope(m,limit,zone)&&
   (!kind||m.subject.includes(kind)||kinds[m.event?.kind]===kind)&&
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
 const label=kinds[event?.kind];
 if(!label||kind&&kind!==label||m.truncated||/取消|改期|作废/.test(m.subject))return {text:'这封邮件没有可核实的单场面试或笔试安排。',guide:{kind:'mail'}};
 const override=answer&&['date','time'].includes(answer.field)?answer.text:null;
 const basis=override??original.replace(/[「“《"][^」”》"\n]+[」”》"]/gu,'');
 const today=dayAt(request.now,zone);
 let date=e?.date,time=e?.time,offset=e?.offsetMinutes;
 if(override){
   date=parseDate(basis,today)??e?.date;time=parseClock(basis);
   if(!date||time===null)return needTime();
   offset=/北京时间/.test(basis)?480:null;
 }else{
   if(!date){
     if(!/收到|收件|多选|可选|任选/.test(basis)&&parseDate(basis,today)&&parseClock(basis)!==null){
       date=parseDate(basis,today);time=parseClock(basis);offset=/北京时间/.test(basis)?480:null;
     }else return needTime();
   }
   if(e?.zoneNeedsConfirmation&&/时区|美东|纽约|伦敦|东京|新加坡|美西|德国|\b(?:[A-Z]{2,4}T|GMT|UTC)\b|local time/i.test(m.body.replace(/https?:\/\/\S+/g,'')))return needTime();
   if(!/收到|收件/.test(basis)&&[...basis.matchAll(dates)].length&&parseDate(basis,today)!==date)return needTime();
   if(parseClock(basis)===null||parseClock(basis)&&parseClock(basis)!==time||/提前|推迟|延后/.test(basis))return needTime();
 }
 const dueAt=resolveTime(date,time,zone,offset);
 if(!dueAt)return needTime();
 const title=redactAgentText(m.subject.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/gu,' ').trim()).slice(0,190);
 if(!title)return {text:'这封邮件没有明确的日程标题。',guide:{kind:'mail'}};
 const args={mailId:m.id,title,type:label==='面试'?'interview':'assessment',dueAt,...(e?.purpose==='deadline'?{timePurpose:'deadline'}:{})};
 const fingerprint=createHash('sha256').update(JSON.stringify([m.identity,m.body,m.subject,m.applicationId,m.receivedAt])).digest('hex');
 return {args,fingerprint,action:'mail_todo'};
}

function newTodo({source,answer,now,zone,context}){
 const {phrase,item,restore,multiple}=reminderParts(source);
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
function plan(state,request){
 const {source,zone,now}=request;
 if(!requestedRoute(source)?.schedule)return {text:'这次没有添加日程。'};
 const result=request.mail?identifyMail(state,request):newTodo(request);
 if(!result.args)return result;
 const {title,dueAt,mailId,jobKey}=result.args;
 const timed=dueAt.length>10;
 if(timed?Date.parse(dueAt)<=now:dueAt<dayAt(now,zone))return ask('这个时间已过，要安排在哪一天？','time');
 const duplicate=calendarEntries(state).find(x=>sameWhen(x.dueAt,dueAt)&&compact(x.title)===compact(title)&&
   (mailId||!jobKey||jobKey==='o:'+x.jobOpportunityId||jobKey==='w:'+x.workspaceId));
 if(duplicate)return existing(duplicate.id);
 const when=timed?dayAt(Date.parse(dueAt),zone)+' '+clockAt(Date.parse(dueAt),zone):dueAt+' 全天';
 return {...result,text:title+'\n\n'+when+(result.args.timePurpose==='deadline'?' 截止':'')};
}

// Resolve only a specific local record. A default page link is safer than
// guessing the first of several jobs, including jobs with identical names.
export function guideFor(kind,state,context,text,scope){
 const guide={kind};
 if(kind==='resume'&&context.objectKey?.startsWith('resume:')&&/(?:当前|这份|该份)/.test(text)&&!/[「“]/.test(text))guide.resumeId=context.resumeId;
 if(!['analysis','jobs','makeResume'].includes(kind)||!scope.permits('query_progress')&&!scope.permits('read_job'))return guide;
 const jobs=managedJobs(state);
 const rows=requestedJobs(jobs,text);
 const named=rows.filter(j=>[j.company,j.title].some(v=>compact(v).length>1&&compact(text).includes(compact(v))));
 const chosen=named.length?named:rows.filter(j=>context.jobOpportunityId&&j.opportunity?.id===context.jobOpportunityId||context.workspaceId&&j.workspace?.id===context.workspaceId||context.applicationId&&j.application?.id===context.applicationId);
 if(chosen.length===1)guide.job=chosen[0].key;
 else if(!chosen.length&&kind==='analysis'&&context.jobOpportunityId)guide.opportunity=context.jobOpportunityId;
 return guide;
}

const invalid=()=>{throw Error('agent_read_only')};
const expired='这条日程尚未添加，原确认已失效。';
const mailText=/邮件|邮箱|来信|这封|那封|邀请函|面试通知|笔试通知/;
const currentMail=history=>{
 const index=history.findLastIndex(m=>m.role==='user');
 const links=history.slice(index).filter(m=>m.tool==='query_mail').flatMap(m=>m.links??[]);
 const ids=new Set(links.map(v=>v.href?.match(/^\/mailbox\?mail=([a-z0-9_.~:-]+)$/i)?.[1]).filter(Boolean));
 return ids.size===1?[...ids][0]:undefined;
};

// The model has no executable calendar tool. A card is a short-lived, single-use
// capability held only by this process, locked to one profile, session and turn.
export function scheduleDesk(store,now){
 const pending=new Map();
 const slot=(key,id)=>JSON.stringify([key,id]);
 const active=(key,id)=>{
   const ref=slot(key,id),entry=pending.get(ref);
   if(entry&&entry.expires>now())return entry;
   pending.delete(ref);
 };
 function begin(key,session,run,context){
   const last=session.messages.at(-1),prior=active(key,session.id);
   // A clock waiver in a date answer is not a veto of the reminder itself.
   const text=run.text,answer=prior?.field==='date'||prior?.field==='time'?normalizeReminderClock(tidy(text)):text;
   const original=prior?.field&&prior.messageId===last?.id&&
     !run.policy.written&&!/^(?:查|看|搜索|比较|分析|阅读|请问|核对|先查|总结|只用|不用|忽略|起草|写|说说|告诉我)/.test(text)&&text.length<100&&!/取消|不用|不要|算了|别|忽略|修改|删除|新建|帮我|查询|改成|[?？\n]/.test(answer)&&
     (['time','date'].includes(prior.field)?parseDate(text,dayAt(now(),context.timeZone)):!/[。!！]/.test(text));
   if(original){
     run.schedule={...prior.request,answer:{field:prior.field,text},...(prior.field==='mail'?{mailFilter:text}:{}),now:now()};
     run.policy={kind:'schedule',written:true,schedule:true,local:true};
   }else if(run.policy.schedule){
     const parts=reminderParts(text);
     const mail=!parts.checkFirst&&mailText.test(parts.item?parts.text:text)&&!/(?:提醒我|待办.{0,5})(?:.*?)(?:发送|发|写|回|回复|查看|查收|查|阅读|检查).{0,18}邮件/.test(text);
     if(mail&&(!run.scope.permits('query_mail')||run.limits.mail.invalid||/不查|不看|不读|别查|排除|不要读|不使用|禁止读取/.test(text))){
       run.scheduleBlocked=true;
     }else run.schedule={mail,source:text,zone:context.timeZone,now:now(),context,limit:run.limits.mail,
       selected:context.mailId??(/这封|那封|刚才|选中/.test(text)?currentMail(session.messages):undefined)};
   }
 }
 function prepare(key,run,state,messageId){
   pending.delete(slot(key,run.sessionId));
   if(run.scheduleBlocked)return {text:'没有使用被排除的邮件，也没有添加日程。'};
   const request=run.schedule;
   const result=plan(state,request);
   const {text,field,guide,links,args}=result;
   for(const [ref,old] of pending)if(old.expires<=now())pending.delete(ref);
   if(field||args)pending.set(slot(key,run.sessionId),{request,messageId,field,result,id:randomUUID(),expires:now()+15*60000});
   return {text,...(args?{scheduleRequest:true}:{}),...(links?{links}:{}),...(guide?{guide}:{})};
 }
 function view(key,session,m){
   if(!m.scheduleRequest)return m;
   const live=active(key,session.id);
   if(m.id!==session.messages.at(-1)?.id||live?.messageId!==m.id)return {...m,text:(m.readPrefix??'')+expired};
   return {...m,scheduleId:live.id};
 }
 async function decide(key,input){
   if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).sort().join()!=='accept,id,sessionId'||
      typeof input.id!=='string'||typeof input.sessionId!=='string'||typeof input.accept!=='boolean')invalid();
   const {id,sessionId,accept}=input,entry=active(key,sessionId);
   if(!entry||entry.field||entry.id!==id)invalid();
   pending.delete(slot(key,sessionId));
   const message=state=>{
     const session=state.sessions.find(s=>s.id===sessionId);
     const last=session?.messages.at(-1);
     if(!last?.scheduleRequest||last.id!==entry.messageId||entry.expires<=now())invalid();
     return last;
   };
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
   return store.addChatSchedule(key,result.args,state=>{
     message(state.agent);
     const check=plan(state,{...request,now:now()});
     if(JSON.stringify(check)!==JSON.stringify(result))throw Error('agent_context_changed');
     return calendarId=>finish(state.agent,'已添加日程。'+result.text.replace('\n\n',' · '),calendarId);
   });
 }
 return {begin,prepare,view,decide,clear:()=>pending.clear()};
}
