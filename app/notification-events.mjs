import {sessionTitle} from './agent-state.mjs';
import {sessionContext} from './public/agent-scenes.mjs';

export const notificationKinds=Object.freeze(['source','pool','automation','mail','calendar','assistant']);
const day=86400000, lead=30*60000;
const validTime=t=>Number.isFinite(t);
const localDate=stamp=>{const d=new Date(stamp);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
export function calendarNotifications(items,now=Date.now()){
 const today=localDate(now), rows=[];
 for(const {id,title,dueAt,completed} of items){
  if(!dueAt||completed)continue;
  const allDay=/^\d{4}-\d{2}-\d{2}$/.test(dueAt);
  const due=Date.parse(allDay?dueAt+'T00:00:00':dueAt);
  if(!validTime(due)||!(allDay?dueAt===today:now>=due-lead&&now<=due+day))continue;
  rows.push({id,title,dueAt,time:new Date(allDay?due:due-lead).toISOString(),allDay});
 }
 return rows.sort((a,b)=>Date.parse(a.dueAt)-Date.parse(b.dueAt)).slice(0,32);
}
export function assistantNotifications(sessions,now=Date.now()){
 const rows=[];const earliest=now-7*day;
 for(const session of sessions){
  if(sessionContext(session)?.page!=='/assistant'||Date.parse(session.updatedAt)<earliest)continue;
  // Recent completed messages only. The toast never contains conversation text.
  let count=0;
  for(let i=session.messages.length-1;i>=0&&count<32;i--){
   const message=session.messages[i],at=Date.parse(message.at);
   if(at<earliest)break;
   if(message.role!=='assistant'||message.completionStatus==='incomplete'||!validTime(at)||at>now)continue;
   rows.push({id:message.id,sessionId:session.id,title:sessionTitle(session),time:message.at});count++;
  }
 }
 return rows.sort((a,b)=>b.time.localeCompare(a.time)).slice(0,32);
}
