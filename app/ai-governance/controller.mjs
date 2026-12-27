// @ts-check
/** @import {CoordinatorPorts,Prepare,Attempt,Outcome} from "./ledger-contract.ts" */
import { inspectRequest } from './accounting.mjs';
import { inputDigest } from './context.mjs';

// Binding uses exact production wire content. No new prompt builder or Provider router.
/** @param {import("./billing-contract.ts").WireRequest} wire */
export function describeWireRequest({provider,endpoint,serializedBody,serializerVersion}) {
  const inspection=inspectRequest({provider,endpoint,serializedBody,serializerVersion});
  const body=JSON.parse(serializedBody),input=JSON.parse(body.input);
  if(body.text?.format?.name!=='job_screening' || !input.candidate || !Array.isArray(input.jobs) || !input.jobs.length)throw Error('unsupported_wire_contract');
  return {inspection,binding:{candidateHash:inputDigest(input.candidate),jdHash:inputDigest(input.jobs),inputHash:inspection.requestHash,
    promptVersion:inputDigest(body.instructions),schemaVersion:inputDigest(body.text.format.schema)}};
}

// No transport or alternate task runner. These hooks belong at the existing semantic executor seam.
// Execution type comes from a verified grant, never a caller-supplied mode flag.
/** @param {CoordinatorPorts} options */
export function createGovernanceController({authority,ledger,catalog,now=Date.now}) {
  /** @type {WeakMap<object, Attempt>} */
  const handles=new WeakMap(),owner=ledger.startOwner(); let stopped=false;
  /** @param {object} handle */
  const requireHandle=handle=>{const value=handles.get(handle);if(!value)throw Error('untrusted_attempt');return value;};
  return Object.freeze({
    /** @param {object} approval */
    register(approval) {
      if(stopped)throw Error('controller_stopped');
      return ledger.registerAuthorization(authority.inspectApproval(approval));
    },
    /** @param {Prepare} input @returns {object} */
    prepare({intent,authorizationId,wire,priceId,ruleId,modelRevision,meter,riskAcceptance}) {
      if(stopped)throw Error('controller_stopped');
      const trusted=authority.inspectIntent(intent);
      if(trusted.trigger!=='USER' || trusted.capability!=='LIGHTWEIGHT')throw Error('capability_or_trigger_disabled');
      const {inspection,binding}=describeWireRequest(wire);
      for(const [key,value] of Object.entries(binding))if(trusted.binding[key]!==value)throw Error('wire_input_mismatch');
      const mode=riskAcceptance?'LIMITED_RISK':'STRICT';
      const quoteInput=structuredClone({request:inspection,priceId,ruleId,modelRevision,meter,mode,riskAcceptance});
      const quote=catalog.quote(quoteInput);
      if(quote.status!=='QUOTED')throw Error('budget_quote_blocked');
      const id=ledger.reserve({authorizationId,intent:trusted,inspection,quote});
      const handle=Object.freeze(Object.create(null));handles.set(handle,{id,intent,quote,quoteInput,state:'RESERVED'});return handle;
    },
    /** @param {object} handle */
    dispatch(handle) {
      if(stopped)throw Error('controller_stopped');
      const attempt=requireHandle(handle);
      // Revalidate local access/intent expiry immediately before crossing the send seam.
      const intent=authority.inspectIntent(attempt.intent);
      if(intent.expiresAt<=now() || attempt.state!=='RESERVED')throw Error('dispatch_denied');
      const currentQuote=catalog.quote(attempt.quoteInput);
      if(currentQuote.status!=='QUOTED' || currentQuote.reserveNano!==attempt.quote.reserveNano)throw Error('dispatch_budget_recheck_failed');
      const permit=ledger.dispatch(attempt.id,owner);attempt.state='DISPATCHING';
      return permit;
    },
    /** @param {object} handle @param {Outcome} outcome */
    finish(handle,{responseModel,usage,success,failureReason}) {
      const attempt=requireHandle(handle);if(!['DISPATCHING','UNKNOWN'].includes(attempt.state))throw Error('attempt_not_dispatching');
      if(typeof success!=='boolean')throw Error('validation_outcome_required');
      const receipt=catalog.reconcile({quote:attempt.quote,responseModel,usage});
      const status=ledger.settle(attempt.id,receipt,{success,failureReason});attempt.state=status;
      if(receipt.stopFurtherRequests)stopped=true;
      return {requestId:attempt.id,status,receipt};
    },
    /** @param {object} handle @param {string} reason */
    failUnknown(handle,reason) {
      const attempt=requireHandle(handle);if(attempt.state!=='DISPATCHING')throw Error('attempt_not_dispatching');
      ledger.unknown(attempt.id,reason);attempt.state='UNKNOWN';stopped=true;
    },
    /** @param {object} handle */
    cancelUnsent(handle) {const attempt=requireHandle(handle);ledger.cancelUnsent(attempt.id);attempt.state='CANCELLED_UNSENT';},
    /** @param {object} handle */
    read(handle) {return ledger.read(requireHandle(handle).id);},
    stop() {ledger.stopOwner(owner);stopped=true;},
    // Explicit owner interruption; startup never guesses that another process is dead.
    interrupt() {const count=ledger.interruptOwner(owner);stopped=true;return count;},
  });
}
