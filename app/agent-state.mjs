// Small local conversation history, stored with the existing profile envelope.
import {validStoredDocument} from './assistant-document-schema.mjs';
export const emptyAgent = () => ({sessions:[]});
function messageTitle(text){
  const line=text.split(/[\r\n]+/).map(value=>value.trim()).filter(value=>/[\p{L}\p{N}]/u.test(value)&&!/^(你好|您好|嗨|谢谢|谢谢你|好的|收到|hi|hello|ok)[！!。.，,？?\s]*$/i.test(value)).join(' ');
  if(!line)return '';
  const words=Array.from(line.replace(/^(?:你好[，,]\s*|(?:请问|请帮我|能不能帮我|麻烦帮我)\s*)/u,'').replace(/\s+/g,' ').replace(/[。！？!?]+$/u,'').trim()||line);
  return words.length>24?words.slice(0,23).join('')+'…':words.join('');
}
export function sessionTitle(session){
  if(session.titleSource||session.title!=='新会话')return session.title;
  for(const message of session.messages)if(message.role==='user'){
    const title=messageTitle(message.text);
    if(title)return title;
  }
  return session.title;
}
export function lastUserSubmission(session){
  if(session.lastSubmittedAt)return session.lastSubmittedAt;
  let newest=-Infinity;
  for(const message of session.messages){
    if(message.role!=='user')continue;
    const at=Date.parse(message.at);
    if(at>newest)newest=at;
  }
  return Number.isFinite(newest)?new Date(newest).toISOString():null;
}

// Called inside the profile write transaction, so simultaneous accepts keep their order.
export function recordUserSubmission(state,session,now){
  let at=now;
  for(const other of state.sessions){
    if(other.lastSubmittedAt)at=Math.max(at,Date.parse(other.lastSubmittedAt)+1);
  }
  session.lastSubmittedAt=new Date(at).toISOString();
  return session.lastSubmittedAt;
}
export function nameSessionFromUser(session,text){
  if(session.titleSource!=='default')return;
  const title=messageTitle(text);
  if(title){session.title=title;session.titleSource='auto';}
}
export function validateAgent(value){
  if(!value||Object.keys(value).some(k=>!['sessions','documents','documentDirectory','historyOrder'].includes(k))||!Array.isArray(value.sessions))throw Error('invalid_agent_state');
  if(value.documentDirectory!==undefined&&typeof value.documentDirectory!=='string')throw Error('invalid_agent_state');
  if(value.documents!==undefined){if(!Array.isArray(value.documents))throw Error('invalid_agent_state');for(const d of value.documents)validStoredDocument(d);}
  const ids=new Set();
  if(value.historyOrder!==undefined){
    const order=value.historyOrder;
    if(!order||typeof order!=='object'||Array.isArray(order)||Object.entries(order).some(([group,list])=>
      !['pinned','recent'].includes(group)||!Array.isArray(list)||list.some(id=>typeof id!=='string')||new Set(list).size!==list.length))throw Error('invalid_agent_state');
  }
  for(const s of value.sessions){
    if(typeof s.id!=='string'||ids.has(s.id)||typeof s.title!=='string'||s.title.length>100||!Array.isArray(s.messages)||!Array.isArray(s.operations))throw Error('invalid_agent_state');ids.add(s.id);
    if(s.titleSource!==undefined&&!['default','auto','manual'].includes(s.titleSource)||s.pinned!==undefined&&typeof s.pinned!=='boolean')throw Error('invalid_agent_state');
    if(s.context!==undefined&&(!s.context||typeof s.context.page!=='string'||typeof s.context.timeZone!=='string'))throw Error('invalid_agent_state');
    if(s.lastSubmittedAt!==undefined&&!Number.isFinite(Date.parse(s.lastSubmittedAt)))throw Error('invalid_agent_state');
    if(s.updatedAt!==undefined&&!Number.isFinite(Date.parse(s.updatedAt)))throw Error('invalid_agent_state');
    for(const m of s.messages)if(!['user','assistant','event'].includes(m.role)||typeof m.text!=='string'||typeof m.id!=='string')throw Error('invalid_agent_state');
    for(const p of s.operations)if(typeof p.id!=='string'||typeof p.tool!=='string'||!['pending','cancelled','executing','completed','failed'].includes(p.status)||!p.args||typeof p.args!=='object'||typeof p.binding!=='string'||!Number.isFinite(p.expiresAt))throw Error('invalid_agent_state');
  }
  return value;
}
export const redactAgentText=value=>String(value??'').replace(/\bsk-[a-zA-Z0-9_-]{10,}\b/g,'[密钥已隐藏]').replace(/Bearer\s+[^\s"']+/gi,'Bearer [已隐藏]');
