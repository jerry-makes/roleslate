// @ts-check
import {recognizeMail} from './mail-events.mjs';

// A manually reviewed decision takes precedence even when reopening an old row.
/** @param {Parameters<typeof recognizeMail>[0]} mail */
export function isRecruitmentMail(mail){
 return recognizeMail(mail).relevant;
}
