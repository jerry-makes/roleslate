// @ts-check
/** @typedef {import('../ui/src/agent-store-contract.ts').DocumentSection} Section */
/** @typedef {import('../ui/src/agent-store-contract.ts').StoredDocument} Stored */
/** @param {string} code */
const fail=code=>{throw Error(code)};
/** @param {unknown} x @param {number} [max] */
export const isText=(x,max=Infinity)=>typeof x==='string'&&x.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff\ud800-\udfff]/u.test(x);
/** @type {(okay: unknown, code?: string) => asserts okay} */
export const check=(okay,code='document_invalid')=>{if(!okay)fail(code)};
/** @param {Section} raw
 * @param {string} id
 * @returns {Section}
 */
export function section(raw,id) {
  check(raw && isText(raw.heading) && ['text','table','qa'].includes(raw.type));
  const {heading} = raw;
  if (raw.type === 'qa') {
    check(isText(raw.answer));
    return {id,heading,type:raw.type,answer:raw.answer};
  }
  if (raw.type === 'text') {
    check(isText(raw.body));
    return {id,heading,type:raw.type,body:raw.body};
  }
  check(Array.isArray(raw.rows) && raw.rows.length >= 1);
  const width = raw.rows[0]?.length;
  check(width >= 1 && raw.rows.every(row =>
    Array.isArray(row) && row.length === width && row.every(cell => isText(cell))));
  return {id,heading,type:raw.type,rows:raw.rows.map(row => [...row])};
}

/** @template {Stored} T
 * @param {T} document
 * @returns {T}
 */
export function validStoredDocument(document) {
  check(document && typeof document.id === 'string' && typeof document.sessionId === 'string' &&
    isText(document.title) && Number.isSafeInteger(document.revision) && document.revision > 0 &&
    ['summary','qa'].includes(document.kind));
  check(Array.isArray(document.sections) && document.sections.length > 0 && Array.isArray(document.exports));
  for (const entry of document.sections) {
    check(typeof entry.id === 'string' && (document.kind === 'qa') === (entry.type === 'qa'));
    section(entry, entry.id);
  }
  return document;
}
