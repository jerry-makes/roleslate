// @ts-check
/** @typedef {import('../ui/src/workbench-contract.ts').Message} Message */

export const MAIL_PAGE_SIZE = 30;
export const MAIL_QUERY_LIMIT = 500;
export function emptyMailCounts() {
  return {all:0,relevant:0,read:0,unread:0,ignored:0,actions:0};
}

/** @typedef {keyof ReturnType<typeof emptyMailCounts>|'pending'|'linked'} Filter */

/** @param {Message} m @param {Filter} filter */
export function matches(m,filter){
  if(filter==='actions')return m.needsReview;
  if(filter==='all')return true;
  if(filter==='ignored')return m.ignored;
  if(m.ignored)return false;
  if(filter==='unread')return !m.readAt;
  if(filter==='read')return !!m.readAt;
  if(filter==='linked')return !!m.applicationId;
  return m.relevant&&(filter!=='pending'||m.status==='pending');
}

/** @param {number} total */
export const mailPageCount = total => Math.max(1, Math.ceil(total / MAIL_PAGE_SIZE));

/** @param {string} text */
export const mailQuery = text => text.trim().toLocaleLowerCase();

/**
 * @param {Message} message
 * @param {{company?:string;title?:string}|undefined} linked
 * @param {string} query
 */
export function matchesMailQuery(message, linked, query) {
  return !query || [message.subject, message.sender, message.bodyPreview, linked?.company, linked?.title]
    .join(' ').toLocaleLowerCase().includes(query);
}
