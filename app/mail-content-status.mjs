// @ts-check
// The parser, classification and schedule suggestions must agree on whether
// the authored message is complete. Keep this module free of MIME dependencies.
export const MAIL_BODY_BYTES = 262144;
export const MAIL_BODY_CHARS = 30000;

/** @typedef {{truncated?:boolean,bodyState?:string}} BodyStatus */
/** @param {BodyStatus} mail */
export function incompleteBody(mail) {
  return !!mail.truncated ||
    ['parse_failed','too_large','unsupported','encrypted'].includes(mail.bodyState ?? '');
}
