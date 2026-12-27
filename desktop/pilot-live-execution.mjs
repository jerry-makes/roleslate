// @ts-check
/** @import {LiveReview, ScreeningPlan} from "../ui/pilot-contract.ts" */
import {SCREEN_ACTION} from '../app/job-screening.mjs';
import {pilotPreparationRequestAllowed} from './pilot-local-live-preparation.mjs';
import {openPilotExecutionSession} from './pilot-execution.mjs';

// The live entry must be launched before native Confirm. Reopening an ACTIVE
// grant is deliberately refused by openPilotExecutionSession; no replay path.
/** @param {{sessionId?:string,send?:typeof fetch}} [options] */
export async function openPilotLiveExecutionSession({sessionId,send=fetch}={}) {
  if(!sessionId||typeof send!=='function')throw Error('pilot_live_session_denied');
  const options=await openPilotExecutionSession({sessionId,allowIsolatedCredential:true});
  return Object.freeze({...options,pilotLiveExecutionOnly:true,fetchImpl:send});
}

// The existing API settings page saves the primary DeepSeek credential without
// a slot. LIGHTWEIGHT follows that provider by default, so this local-only
// operation must remain usable in the isolated Pilot. It grants no task rights.
/** @param {string} name @param {unknown} input */
export function pilotLiveCredentialActionAllowed(name,input) {
  if(name==='save')return !!input&&/** @type {Record<string, unknown>} */ (input).provider==='deepseek'&&/** @type {Record<string, unknown>} */ (input).strength==='standard'&&
    (/** @type {Record<string, unknown>} */ (input).slot===undefined||/** @type {Record<string, unknown>} */ (input).slot==='LIGHTWEIGHT')&&
    Object.keys(input).every(key=>['provider','strength','key','slot'].includes(key));
  if(name==='delete')return input===undefined||!!input&&/** @type {Record<string, unknown>} */ (input).provider==='deepseek'&&
    Object.keys(input).length===1;
  return false;
}

// Early Desktop route gate. The product governance layer repeats binding,
// budget, grant and wire checks immediately before the actual HTTP send.
/** @param {{method:string,url?:string}} request @param {LiveReview | null} review @param {ScreeningPlan[]} plans @param {number} [now] */
export function pilotLiveRequestAllowed(request,review,plans,now=Date.now()) {
  if(pilotPreparationRequestAllowed(request))return true;
  if(request.method!=='POST'||request.url!==SCREEN_ACTION||review?.status!=='READY_FOR_USER_CONFIRM'||
      review.quote?.status!=='PROPOSED'||!Array.isArray(plans)||plans.length!==1)return false;
  const plan=plans[0],spec=plan.spec;
  return spec?.phase==='Phase4B'&&spec.capability==='LIGHTWEIGHT'&&spec.trigger==='USER'&&
    spec.executionKind==='LOCAL_LIVE'&&spec.liveApproved===true&&spec.provider==='deepseek'&&
    spec.model==='deepseek-flash'&&spec.endpoint==='https://api.deepseek.com/responses'&&
    spec.mode==='BOUNDED_RISK'&&spec.currency==='CNY'&&spec.maxRequests===1&&spec.concurrency===1&&
    spec.expiresAt>now&&plan.inputDigest===review.inputDigest&&
    spec.bindings?.length===1&&spec.bindings[0].inputHash===review.requestHash&&
    spec.budgets?.request?.limitNano===review.budget?.capNano;
}
