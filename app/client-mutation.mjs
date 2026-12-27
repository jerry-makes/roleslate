// @ts-check
/** @typedef {import('./career-storage').CareerRecords['writeReceipts']} SavedReceipts */
/** @typedef {NonNullable<SavedReceipts>[number] & {result?:unknown}} Receipt */
/** @typedef {{mutationId?:string}} Mutation */
import {createHash} from 'node:crypto';
/** @param {unknown} input */
const fingerprint=input=>createHash('sha256').update(JSON.stringify(input)).digest('hex');
// Bounded local receipts keep the request digest and acknowledgement, so an
// interrupted autosave can retry the same atomic write without duplicating it.
/** @param {{career?:{writeReceipts?:Receipt[]}}} state @param {Mutation|null|undefined} input */
export function mutationReceipt(state,input){
  if(input?.mutationId===undefined)return null;
  if(typeof input.mutationId!=='string'||!/^[0-9a-f-]{36}$/i.test(input.mutationId))throw Error('invalid_career_input');
  const receipt=state.career?.writeReceipts?.find(r=>r.id===input.mutationId);
  if(receipt&&receipt.hash!==fingerprint(input))throw Error('career_revision_conflict');
  return receipt??null;
}
/** @param {{career:{writeReceipts?:Receipt[]}}} state @param {Mutation} input @param {unknown} [result] */
export function rememberMutation(state,input,result=null){
  if(input.mutationId===undefined)return;
  state.career.writeReceipts=[...(state.career.writeReceipts??[]),{id:input.mutationId,hash:fingerprint(input),result}].slice(-64);
}
