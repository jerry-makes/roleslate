// @ts-check
/**
 * @import {ConsentHost, ConsentInput, Proposal, Pending, EstimateSnapshot} from "../ui/consent-contract.ts"
 * @import {Risk} from "../app/ai-governance/billing-contract.ts"
 */
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { assertGovernanceRoot,inputDigest } from '../app/ai-governance/context.mjs';
import { describeWireRequest } from '../app/ai-governance/controller.mjs';
import { openGovernanceLedger } from '../app/ai-governance/ledger.mjs';
import { DEEPSEEK_ENDPOINT,DEEPSEEK_MODEL } from '../app/ai-governance/live-transport.mjs';

/** @param {Record<string, unknown>} value @param {string} key */
const inputId=(value,key)=>{
  if(!value||Object.keys(value).length!==1||typeof value[key]!=='string'||!value[key]||value[key].length>200)throw Error('consent_input_denied');
  return value[key];
};
/** @param {ConsentInput} value */
const planInput=value=>{
  if(!value||typeof value.runId!=='string'||!value.runId||value.runId.length>200||
    Object.keys(value).some(key=>!['runId','mode','tokenBudget'].includes(key))||
    value.mode!==undefined&&!['economy','balanced','coverage'].includes(value.mode)||
    value.tokenBudget!==undefined&&(!Number.isInteger(value.tokenBudget)||value.tokenBudget<100||value.tokenBudget>100000))
    throw Error('consent_input_denied');
  return value;
};

// Main-process-only: the resolver constructs plans from product references;
// renderer cannot supply grants, quotes, approval flags or verifier functions.
/** @param {ConsentHost} options */
export function createLocalConsentRuntime({root,rootPolicy,instanceId,catalog,resolvePlan,confirmNative,verifyConfiguration,now=Date.now}=/** @type {ConsentHost} */ ({})) {
  assertGovernanceRoot(root,rootPolicy);
  if(!rootPolicy||!instanceId||typeof resolvePlan!=='function'||typeof confirmNative!=='function')throw Error('consent_bootstrap_denied');
  const ledger=openGovernanceLedger({root,rootPolicy,now});
  /** @type {Map<string, Pending>} */
  const pending=new Map();
  /** @type {Map<string, Proposal>} */
  const approved=new Map();
  const principalId=inputDigest(['local-installation',instanceId,root]);
  let closed=false,busy=false;
  const check=()=>{if(closed)throw Error('consent_closed');assertGovernanceRoot(root,rootPolicy);};
  /** @param {Proposal} plan @returns {EstimateSnapshot} */
  const validate=plan=>{
    check();const spec=structuredClone(plan?.spec);
    if(!spec||spec.executionKind!=='LOCAL_LIVE'||spec.liveApproved!==false||spec.phase!=='Phase4B'||
      spec.provider!=='deepseek'||spec.model!==DEEPSEEK_MODEL||spec.endpoint!==DEEPSEEK_ENDPOINT||
      spec.capability!=='LIGHTWEIGHT'||spec.trigger!=='USER'||spec.taskBindingMode!=='SERVER_ONCE'||!['STRICT_BOUND','BOUNDED_RISK'].includes(spec.mode)||
      !Number.isSafeInteger(spec.expiresAt)||spec.expiresAt<=now()||!Number.isSafeInteger(spec.maxRequests)||spec.maxRequests<1||spec.maxRequests>4||spec.concurrency!==1||
      !Array.isArray(spec.bindings)||spec.bindings.length!==spec.maxRequests||!Array.isArray(plan.wires)||plan.wires.length!==spec.maxRequests||
      !plan.retention||resolve(plan.retention.directory)!==resolve(root)||!Number.isFinite(Date.parse(plan.retention.until))||Date.parse(plan.retention.until)<=now()||
      typeof plan.retention.rawResponse!=='boolean')throw Error('consent_plan_denied');
    const quotes=plan.wires.map((wire,i)=>{
      const {inspection,binding}=describeWireRequest(wire),expected=spec.bindings[i];
      if(expected.taskId!=='SERVER_ONCE'||expected.actionId!=='/api/profile/job-search/screen'||!['R1','R2','R3','R4'].includes(expected.sampleId)||
        Object.entries(binding).some(([key,value])=>expected[key]!==value)||inspection.bytes>2_000_000)throw Error('consent_binding_denied');
      const proposed=spec.mode==='BOUNDED_RISK'&&typeof plan.riskProposalForRequest==='function';
      const args={request:inspection,priceId:plan.priceId,ruleId:plan.ruleId,modelRevision:plan.modelRevision,
        meter:plan.meterForRequest?.(inspection),mode:spec.mode==='BOUNDED_RISK'?'LIMITED_RISK':'STRICT',riskAcceptance:plan.riskForRequest?.(inspection)};
      const quote=proposed?catalog.propose({...args,riskProposal:/** @type {Required<Pick<Proposal,"riskProposalForRequest">>} */ (plan).riskProposalForRequest(inspection)}):catalog.quote(args);
      if(quote.status!==(proposed?'PROPOSED':'QUOTED')||quote.currency!==spec.currency||quote.versions.versionHash!==spec.accountingVersionHash)throw Error('consent_budget_blocked');
      return quote;
    });
    const total=quotes.reduce((sum,q)=>sum+BigInt(q.reserveNano),0n),accounts=ledger.accounts();
    for(const scope of ['request','task','batch','day','global']){
      const budget=spec.budgets?.[scope],amount=scope==='request'?quotes.reduce((max,q)=>BigInt(q.reserveNano)>max?BigInt(q.reserveNano):max,0n):total;
      if(!budget||!/^\d+$/.test(budget.limitNano)||BigInt(budget.limitNano)<amount||budget.maxRequests<spec.maxRequests)throw Error('consent_budget_blocked');
    }
    // Existing usage remains a final ledger concern; show holds in the consent
    // snapshot, never release/reset them to create room for a new grant.
    return {spec,quotes,retention:structuredClone(plan.retention),accounts,wireHashes:plan.wires.map(w=>inputDigest(w)),
      snapshotHash:inputDigest([spec,quotes,plan.configurationHash??null,plan.retention,plan.wires,accounts,plan.stopConditions??null])};
  };
  /** @param {string} id */
  const publicGrant=id=>{
    check();const record=ledger.inspectAuthorization(id);
    if(!record||record.spec.principalId!==principalId||record.spec.executionKind!=='LOCAL_LIVE')throw Error('consent_grant_denied');
    return {id,status:record.expired?'EXPIRED':record.status==='ACTIVE'&&!approved.has(id)?'RECONFIRMATION_REQUIRED':record.status,
      expiresAt:record.spec.expiresAt,bindings:record.spec.bindings,claims:record.claims,provider:record.spec.provider,model:record.spec.model,
      endpoint:record.spec.endpoint,mode:record.spec.mode,budgets:record.spec.budgets};
  };
  return Object.freeze({
    /** @param {ConsentInput} input */
    async prepare(input){
      check();planInput(input);for(const [id,record]of pending)if(record.expiresAt<=now())pending.delete(id);
      if(busy||pending.size)throw Error('consent_busy');
      busy=true;
      try{
        const plan=await resolvePlan(structuredClone(input)),snapshot=validate(plan);
        if(ledger.inspectAuthorization(snapshot.spec.id))throw Error('consent_grant_already_registered');
        const challengeId=randomUUID(),expiresAt=Math.min(snapshot.spec.expiresAt,now()+5*60_000);
        pending.set(challengeId,{input:structuredClone(input),plan,snapshot,expiresAt});
        return {challengeId,expiresAt,provider:snapshot.spec.provider,model:snapshot.spec.model,endpoint:snapshot.spec.endpoint,
          maxRequests:snapshot.spec.maxRequests,concurrency:1,retries:0,mode:snapshot.spec.mode,quotes:snapshot.quotes,
          retention:snapshot.retention,budgets:snapshot.spec.budgets,accounts:snapshot.accounts,
          estimatedCostNano:snapshot.quotes.reduce((n,q)=>n+BigInt(/** @type {string} */ (q.estimateNano??q.boundNano)),0n).toString(),
          riskAcceptance:false,stopConditions:plan.stopConditions??[],
          requests:plan.wires.map(w=>JSON.parse(w.serializedBody)),bindings:snapshot.spec.bindings};
      }finally{busy=false;}
    },
    /** @param {Record<string,unknown>} input */
    async confirm(input){
      check();const id=inputId(input,'challengeId'),record=pending.get(id);
      if(busy||!record||record.expiresAt<=now())throw Error('consent_challenge_denied');
      pending.delete(id);busy=true; // single-use even when native confirmation fails
      try{
        const fresh=await resolvePlan(record.input),snapshot=validate(fresh);
        if(snapshot.snapshotHash!==record.snapshot.snapshotHash)throw Error('consent_input_changed');
        const result=await confirmNative({provider:snapshot.spec.provider,model:snapshot.spec.model,endpoint:snapshot.spec.endpoint,
          mode:snapshot.spec.mode,maxRequests:snapshot.spec.maxRequests,currency:snapshot.spec.currency,expiresAt:snapshot.spec.expiresAt,
          budgets:snapshot.spec.budgets,quotes:snapshot.quotes,riskAcceptance:false,stopConditions:fresh.stopConditions??[],
          retention:snapshot.retention,bindings:snapshot.spec.bindings,
          dataFields:['candidate.evidence','candidate.skills','jobs.title','jobs.company','jobs.location','jobs.employmentType',
            'jobs.requirementsExcerpt','jobs.responsibilitiesExcerpt','jobs.sourceReference'],
          promptSummary:'生产 LIGHTWEIGHT 初筛 Prompt；仅依据提供事实，未知保持待核验。',
          schemaSummary:'jobId、screeningState、shortReason、supportingEvidenceIds、unknowns'});
        check();if(result?.response!==1)return {status:'CANCELLED'};
        const after=validate(await resolvePlan(record.input));
        if(record.expiresAt<=now()||after.snapshotHash!==snapshot.snapshotHash)throw Error('consent_input_changed');
        if(ledger.inspectAuthorization(snapshot.spec.id))throw Error('consent_grant_already_registered');
        /** @type {Map<string, Risk>} */
        const witnesses=new Map();
        if(snapshot.quotes.some(q=>q.status==='PROPOSED')){
          for(const [i,wire]of fresh.wires.entries()){
            const {inspection}=describeWireRequest(wire),proposal=/** @type {Required<Pick<Proposal,"riskProposalForRequest">>} */ (fresh).riskProposalForRequest(inspection);
            const witness={...proposal,accepted:true,reference:id};
            const quote=catalog.quote({request:inspection,priceId:fresh.priceId,ruleId:fresh.ruleId,modelRevision:fresh.modelRevision,
              meter:/** @type {Required<Pick<Proposal,"meterForRequest">>} */ (fresh).meterForRequest(inspection),mode:'LIMITED_RISK',riskAcceptance:witness});
            if(inputDigest({...quote,status:'PROPOSED'})!==inputDigest(snapshot.quotes[i]))throw Error('consent_budget_blocked');
            witnesses.set(inspection.requestHash,Object.freeze(witness));
          }
        }
        const spec={...snapshot.spec,root,principalId,liveApproved:true,
          ...(witnesses.size?{riskAcceptance:{accepted:true,reference:id,requestHashes:[...witnesses.keys()]}}:{}),
          localConsent:{accepted:true,instanceId,reference:id},retention:snapshot.retention};
        ledger.registerAuthorization(spec);
        approved.set(spec.id,{...fresh,spec,...(witnesses.size?{riskForRequest:inspection=>witnesses.get(inspection.requestHash)}:{})});return publicGrant(spec.id);
      }finally{busy=false;}
    },
    /** @param {Record<string,unknown>} input */
    inspect(input){return publicGrant(inputId(input,'grantId'));},
    /** @param {Record<string,unknown>} input */
    revoke(input){const id=inputId(input,'grantId');publicGrant(id);ledger.revokeAuthorization(id);approved.delete(id);return publicGrant(id);},
    plans(){check();return [...approved.values()].filter(plan=>{const row=ledger.inspectAuthorization(plan.spec.id);return row?.status==='ACTIVE'&&!row.expired;})
      .map(plan=>({...plan,spec:structuredClone(plan.spec),wires:structuredClone(plan.wires),retention:structuredClone(plan.retention)}));},
    /** @param {import("../app/ai-governance/execution-contract.ts").Plan} spec */
    verifyPlan(spec){check();const plan=approved.get(spec.id),row=ledger.inspectAuthorization(spec.id);
      const valid=!!plan&&row?.status==='ACTIVE'&&!row.expired&&inputDigest(plan.spec)===inputDigest(spec);
      return verifyConfiguration?Promise.resolve().then(()=>verifyConfiguration(plan?.configurationHash)).then(current=>valid&&current===true,()=>false):valid;},
    close(){if(closed)return;closed=true;pending.clear();approved.clear();ledger.close();},
  });
}
