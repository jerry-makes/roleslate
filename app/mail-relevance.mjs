import {recognizeMail} from './mail-events.mjs';

// A manually reviewed decision takes precedence even when reopening an old row.
export function isRecruitmentMail(mail){
 return recognizeMail(mail).relevant;
}
