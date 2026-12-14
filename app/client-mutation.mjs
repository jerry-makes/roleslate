import {createHash} from 'node:crypto';
const fingerprint=input=>createHash('sha256').update(JSON.stringify(input)).digest('hex');
// Bounded local receipts keep the request digest and acknowledgement, so an
// interrupted autosave can retry the same atomic write without duplicating it.
export function mutationReceipt(state,input){
  if(input?.mutationId===undefined)return null;
  if(typeof input.mutationId!=='string'||!/^[0-9a-f-]{36}$/i.test(input.mutationId))throw Error('invalid_career_input');
  const receipt=state.career?.writeReceipts?.find(r=>r.id===input.mutationId);
  if(receipt&&receipt.hash!==fingerprint(input))throw Error('career_revision_conflict');
  return receipt??null;
}
export function rememberMutation(state,input,result=null){
  if(input.mutationId===undefined)return;
  state.career.writeReceipts=[...(state.career.writeReceipts??[]),{id:input.mutationId,hash:fingerprint(input),result}].slice(-64);
}
