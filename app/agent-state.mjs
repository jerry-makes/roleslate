// @ts-check
/** @typedef {import('../ui/src/agent-store-contract.ts').StoredSession} Session */
/** @typedef {import('../ui/src/agent-store-contract.ts').StoredAgent} Agent */
// Small local conversation history, stored with the existing profile envelope.
import {validStoredDocument} from './assistant-document-schema.mjs';
/** @returns {Agent} */
export const emptyAgent = () => ({sessions:[]});
/** @param {string} text */
function messageTitle(text){
  const line=text.split(/[\r\n]+/).map(value=>value.trim()).filter(value=>/[\p{L}\p{N}]/u.test(value)&&!/^(你好|您好|嗨|谢谢|谢谢你|好的|收到|hi|hello|ok)[！!。.，,？?\s]*$/i.test(value)).join(' ');
  if(!line)return '';
  const words=Array.from(line.replace(/^(?:你好[，,]\s*|(?:请问|请帮我|能不能帮我|麻烦帮我)\s*)/u,'').replace(/\s+/g,' ').replace(/[。！？!?]+$/u,'').trim()||line);
  return words.length>24?words.slice(0,23).join('')+'…':words.join('');
}
/** Notification summaries also use the title reader without session operations.
 * @param {{title:string,titleSource?:string,messages:ReadonlyArray<{role:string,text?:string}>}} session
 */
export function sessionTitle(session){
  if(session.titleSource||session.title!=='新会话')return session.title;
  for(const message of session.messages)if(message.role==='user'){
    // Stored user messages always have text, even in a partial notification view.
    const title=messageTitle(/** @type {string} */ (message.text));
    if(title)return title;
  }
  return session.title;
}
/** @param {Session} session */
export function lastUserSubmission(session){
  if(session.lastSubmittedAt)return session.lastSubmittedAt;
  let newest=-Infinity;
  for(const message of session.messages){
    if(message.role!=='user'||message.at===undefined)continue;
    const at=Date.parse(message.at);
    if(at>newest)newest=at;
  }
  return Number.isFinite(newest)?new Date(newest).toISOString():null;
}

// Called inside the profile write transaction, so simultaneous accepts keep their order.
/** @param {Agent} state @param {Session} session @param {number} now */
export function recordUserSubmission(state,session,now){
  let at=now;
  for(const other of state.sessions){
    if(other.lastSubmittedAt)at=Math.max(at,Date.parse(other.lastSubmittedAt)+1);
  }
  session.lastSubmittedAt=new Date(at).toISOString();
  return session.lastSubmittedAt;
}
/** @param {Session} session @param {string} text */
export function nameSessionFromUser(session,text){
  if(session.titleSource!=='default')return;
  const title=messageTitle(text);
  if(title){session.title=title;session.titleSource='auto';}
}
/** @returns {never} */
function invalidState() {
  throw Error('invalid_agent_state');
}

/** @param {Agent['historyOrder']} order */
function checkOrder(order) {
  if (order === undefined) return;
  if (!order || typeof order !== 'object' || Array.isArray(order) ||
      Object.entries(order).some(([group,list]) =>
        !['pinned','recent'].includes(group) || !Array.isArray(list) ||
        list.some(id => typeof id !== 'string') || new Set(list).size !== list.length)) invalidState();
}

/** @param {Session} session
 * @param {Set<string>} ids
 */
function checkSession(session, ids) {
  if (typeof session.id !== 'string' || ids.has(session.id) || typeof session.title !== 'string' ||
      session.title.length > 100 || !Array.isArray(session.messages) || !Array.isArray(session.operations)) invalidState();
  ids.add(session.id);
  if ((session.titleSource !== undefined && !['default','auto','manual'].includes(session.titleSource)) ||
      (session.pinned !== undefined && typeof session.pinned !== 'boolean')) invalidState();
  const context = session.context;
  if (context !== undefined && (!context || typeof context.page !== 'string' || typeof context.timeZone !== 'string')) invalidState();
  for (const timestamp of [session.lastSubmittedAt, session.updatedAt]) {
    if (timestamp !== undefined && !Number.isFinite(Date.parse(timestamp))) invalidState();
  }
  for (const message of session.messages) {
    if (!['user','assistant','event'].includes(message.role) ||
        typeof message.text !== 'string' || typeof message.id !== 'string') invalidState();
  }
  for (const operation of session.operations) {
    if (typeof operation.id !== 'string' || typeof operation.tool !== 'string' ||
        !['pending','cancelled','executing','completed','failed'].includes(operation.status) ||
        !operation.args || typeof operation.args !== 'object' ||
        typeof operation.binding !== 'string' || !Number.isFinite(operation.expiresAt)) invalidState();
  }
}

/** @template {Agent} T
 * @param {T} value
 * @returns {T}
 */
export function validateAgent(value) {
  if (!value || Object.keys(value).some(key => !['sessions','documents','documentDirectory','historyOrder'].includes(key)) ||
      !Array.isArray(value.sessions)) invalidState();
  if (value.documentDirectory !== undefined && typeof value.documentDirectory !== 'string') invalidState();
  if (value.documents !== undefined) {
    if (!Array.isArray(value.documents)) invalidState();
    for (const doc of value.documents) validStoredDocument(doc);
  }
  checkOrder(value.historyOrder);
  const ids = new Set();
  for (const session of value.sessions) checkSession(session,ids);
  return value;
}

/** @param {unknown} value */

export const redactAgentText=value=>String(value??'').replace(/\bsk-[a-zA-Z0-9_-]{10,}\b/g,'[密钥已隐藏]').replace(/Bearer\s+[^\s"']+/gi,'Bearer [已隐藏]');
