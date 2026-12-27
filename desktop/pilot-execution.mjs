// @ts-check
/** @import {LocalSettings} from "../ui/runtime-contract.ts" */
/** @import {Snapshot, ProposedBudget, ReviewInput, Preparation, ReopenOptions, FileReader, BudgetMaterial, EvidenceMaterial} from "../ui/pilot-contract.ts" */
import {BUDGET_STOP_CONDITIONS} from './budget-config.mjs';
import {describeWireRequest} from '../app/ai-governance/controller.mjs';
import {inputDigest} from '../app/ai-governance/context.mjs';
import {preparePilotLocalLive,pilotPreparationIpcAllowed} from './pilot-local-live-preparation.mjs';
import {atomicJson,readJson} from './settings.mjs';
import {ISOLATED_PARENT,assertIsolatedRoot} from '../scripts/web-dev-isolation.mjs';
import {join,basename} from 'node:path';
import {readdir,readFile,lstat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import Database from 'better-sqlite3';

// A proposal, not evidence, a quote, or consent. 25% is a disclosed risk allowance,
// not a tokenizer guarantee. Catalog still calculates and checks the whole hold.
/** @param {number} createdAt */
export function pilotExecutionBudget(createdAt) {
  if(!Number.isSafeInteger(createdAt)||createdAt<0||!Number.isSafeInteger(createdAt+86400000))throw Error('pilot_budget_anchor_invalid');
  return Object.freeze({maxSpendNano:'10000000000',maxRequestSpendNano:'10000000000',
    riskBufferNano:'2500000000',maxAttempts:1,expiresAt:createdAt+86400000,
    stopConditions:Object.freeze([...BUDGET_STOP_CONDITIONS])});
}

/** @param {string} name */
export const pilotExecutionIpcAllowed=name=>pilotPreparationIpcAllowed(name)||
  ['consent-prepare','consent-confirm','consent-inspect','consent-revoke'].includes(name);

export async function preparePilotExecution({createdAt=Date.now()}={}) {
  const budget=pilotExecutionBudget(createdAt),options=await preparePilotLocalLive();
  // An audit-only budget proposal, not ai-budget-config.json and not a grant.
  await atomicJson(join(options.userDataPath,'pilot-budget-proposal.json'),{status:'PROPOSED',currency:'CNY',budget,
    provider:'deepseek',model:'deepseek-flash',endpoint:'https://api.deepseek.com/responses',
    retry:0,concurrency:1,liveApproved:false,grant:null});
  return Object.freeze({...options,pilotPreparationOnly:false,pilotExecutionOnly:true,
    fetchImpl:async()=>{throw Error('pilot_execution_not_enabled');}});
}

const SESSION_FILE=join(ISOLATED_PARENT,'pilot-execution-current.json');
/** @param {unknown} name */
const sessionName=name=>typeof name==='string'&&/^pilot-local-live-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(name);
/** @param {string} path */
const fileOrNull=async path=>{try{
  const stat=await lstat(path);if(!stat.isFile()||stat.nlink!==1||stat.size>200000)throw Error('pilot_session_file_denied');
  return await readFile(path);
}catch(error){if(/** @type {NodeJS.ErrnoException} */ (error).code==='ENOENT')return null;throw error;}};
/** @param {string} path */
const exists=async path=>{try{return (await lstat(path)).isFile();}catch(error){if(/** @type {NodeJS.ErrnoException} */ (error).code==='ENOENT')return false;throw error;}};

// Reuse is restricted to an untouched, synthetic-only Pilot instance. A budget
// decision record is not Catalog evidence and never grants sending rights.
/** @param {string} name @param {{allowIsolatedCredential?:boolean}} [options] */
async function reopenPilotSession(name,{allowIsolatedCredential=false}={}){
  if(!sessionName(name))throw Error('pilot_session_identity_denied');
  const root=join(ISOLATED_PARENT,name);
  assertIsolatedRoot(root);
  const stat=await lstat(root);if(!stat.isDirectory())throw Error('pilot_session_directory_denied');
  const proposal=/** @type {ProposedBudget | null} */ (await readJson(join(root,'pilot-budget-proposal.json'),null));
  if(proposal?.status!=='PROPOSED'||proposal.currency!=='CNY'||proposal.provider!=='deepseek'||
    proposal.model!=='deepseek-flash'||proposal.endpoint!=='https://api.deepseek.com/responses'||
    proposal.retry!==0||proposal.concurrency!==1||proposal.liveApproved!==false||proposal.grant!==null||
    proposal.budget?.maxSpendNano!=='10000000000'||proposal.budget.maxRequestSpendNano!=='10000000000'||
    proposal.budget.riskBufferNano!=='2500000000'||proposal.budget.maxAttempts!==1||
    !Number.isSafeInteger(proposal.budget.expiresAt)||proposal.budget.expiresAt<=Date.now())
      throw Error('pilot_session_budget_denied');
  const snapshot=/** @type {Snapshot | null} */ (await readJson(join(root,'pilot-preparation-snapshot.json'),null));
  if(snapshot?.fixtureId!=='pilot-synthetic-v1'||snapshot.syntheticOnly!==true||snapshot.liveApproved!==false||
    snapshot.grant!==null||snapshot.candidateId!=='PILOT-SYNTHETIC-CANDIDATE-01'||
    snapshot.wireConsistency!=='PASS'||!snapshot.jdId||!snapshot.digests?.input||!snapshot.digests?.wire)
      throw Error('pilot_session_snapshot_denied');
  const settings=/** @type {import("../ui/runtime-contract.ts").LocalSettings | null} */ (await readJson(join(root,'settings','runtime.json'),null));
  if(settings&&!/^[-\w]{43}$/.test(settings.profileKey??''))throw Error('pilot_session_credentials_denied');
  const credentials=settings?.credentials??{},references=Object.entries(credentials);
  if(references.length&&(!allowIsolatedCredential||references.length!==1||references[0][0]!=='deepseek'||
    !/^[a-f0-9]{32}\.json$/.test(references[0][1]?.credential_ref??'')||
    /** @type {LocalSettings} */ (settings).main?.provider!=='deepseek'||/** @type {LocalSettings} */ (settings).main.strength!=='standard'||
    !['follow_main','independent'].includes(/** @type {LocalSettings} */ (settings).lightweight?.strategy)||
    /** @type {LocalSettings} */ (settings).lightweight.provider!=='deepseek'||/** @type {LocalSettings} */ (settings).lightweight.strength!=='standard'))
      throw Error('pilot_session_credentials_denied');
  const credentialDirectory=join(root,'credentials');
  try{
    const directory=await lstat(credentialDirectory);
    if(!directory.isDirectory()||directory.isSymbolicLink())throw Error('pilot_session_credentials_denied');
    const files=await readdir(credentialDirectory);
    if(files.length!==references.length||references.length&&files[0]!==references[0][1].credential_ref)
      throw Error('pilot_session_credentials_denied');
    if(references.length){
      const credential=await lstat(join(credentialDirectory,files[0]));
      if(!credential.isFile()||credential.isSymbolicLink()||credential.nlink!==1||credential.size>200000)
        throw Error('pilot_session_credentials_denied');
    }
  }catch(error){if(/** @type {NodeJS.ErrnoException} */ (error).code!=='ENOENT'||references.length)throw error;}
  const db=join(root,'data','ai-governance.sqlite');
  if(await exists(db)){
    const ledger=new Database(db,{readonly:true,fileMustExist:true});
    try{
      // Revoked, unused consent remains auditable but cannot authorize a send.
      if(/** @type {{count:number}} */ (ledger.prepare("SELECT COUNT(*) AS count FROM grants WHERE status != 'REVOKED'").get()).count!==0)
        throw Error('pilot_session_history_denied');
      for(const table of ['requests','task_claims','reservations','intents']){
        if(/** @type {{count:number}} */ (ledger.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get()).count!==0)throw Error('pilot_session_history_denied');
      }
    }finally{ledger.close();}
  }
  const materialPath=join(root,'materials');
  const configBytes=await fileOrNull(join(materialPath,'ai-budget-config.json'));
  const evidenceBytes=await fileOrNull(join(materialPath,'ai-budget-evidence.json'));
  if(Boolean(configBytes)!==Boolean(evidenceBytes))throw Error('pilot_session_materials_incomplete');
  if(configBytes){
    const config=/** @type {FileReader<BudgetMaterial>} */ (JSON.parse)(configBytes),evidence=/** @type {FileReader<EvidenceMaterial>} */ (JSON.parse)(/** @type {Buffer} */ (evidenceBytes));
    if(config.kind!=='PILOT_BUDGET_DECISION'||evidence.kind!=='PILOT_EXECUTION_BUDGET_DECISION_EVIDENCE'||
      config.instanceId!==name||evidence.instanceId!==name||config.currency!=='CNY'||config.limit!==10||
      config.expiresAt!==proposal.budget.expiresAt||config.attempt!==1||config.retry!==0||config.concurrency!==1||
      config.liveApproved!==false||config.grant!==null||evidence.liveApproved!==false||evidence.grant!==null||
      evidence.configContentHash!==createHash('sha256').update(configBytes).digest('hex')||
      evidence.providerPricingEvidence!==false||evidence.providerMeterEvidence!==false||
      evidence.nativeConsentGranted!==false)throw Error('pilot_session_materials_denied');
  }
  return Object.freeze({userDataPath:root,pilotPreparationOnly:false,pilotExecutionOnly:true,pilotSessionReused:true,
    budgetMaterialsPresent:Boolean(configBytes),aiEnvironment:Object.freeze({AI_MODE:'local',AI_PROVIDER:'deepseek',AI_MODEL:'deepseek-flash'}),
    fetchImpl:async()=>{throw Error('pilot_execution_not_enabled');}});
}

// The desktop entry owns this selection; renderer and HTTP requests cannot pick
// a session. An explicit id resolves legacy sessions that predate the pointer.
/** @param {ReopenOptions} [options] */
export async function openPilotExecutionSession({sessionId,remember=false,allowIsolatedCredential=false}={}){
  assertIsolatedRoot(join(ISOLATED_PARENT,'pilot-session-check'));
  if(sessionId!==undefined){
    const options=await reopenPilotSession(sessionId,{allowIsolatedCredential});
    if(remember)await atomicJson(SESSION_FILE,{sessionId});
    return options;
  }
  const pointer=await fileOrNull(SESSION_FILE);
  const selected=pointer===null?null:/** @type {FileReader<{sessionId:string} | null>} */ (JSON.parse)(pointer);
  if(selected!==null){
    if(Object.keys(selected).join()!=='sessionId')throw Error('pilot_session_pointer_denied');
    return reopenPilotSession(selected.sessionId,{allowIsolatedCredential});
  }
  const candidates=(await readdir(ISOLATED_PARENT,{withFileTypes:true}).catch(error=>{
    if(/** @type {NodeJS.ErrnoException} */ (error).code==='ENOENT')return [];throw error;
  }))
    .filter(entry=>entry.isDirectory()&&sessionName(entry.name));
  const materialized=[];
  for(const entry of candidates){
    const root=join(ISOLATED_PARENT,entry.name);assertIsolatedRoot(root);
    if(await fileOrNull(join(root,'materials','ai-budget-config.json'))&&
      await fileOrNull(join(root,'materials','ai-budget-evidence.json')))materialized.push(entry.name);
  }
  if(materialized.length>1)throw Error('pilot_session_ambiguous');
  const options=materialized.length?await reopenPilotSession(materialized[0],{allowIsolatedCredential}):await preparePilotExecution();
  await atomicJson(SESSION_FILE,{sessionId:basename(options.userDataPath)});
  return options;
}

// Startup may display the same Synthetic request without granting any rights.
// Missing Catalog evidence blocks Consent, not the read-only review window.
/** @param {ReviewInput} input */
export function createPilotExecutionReview({snapshot,budgetProposal,reason}) {
  const budget=budgetProposal?.budget;
  if(snapshot?.syntheticOnly!==true||snapshot.fixtureId!=='pilot-synthetic-v1'||snapshot.liveApproved!==false||snapshot.grant!==null||
    budgetProposal?.status!=='PROPOSED'||budgetProposal.currency!=='CNY'||budgetProposal.provider!=='deepseek'||
    budgetProposal.model!=='deepseek-flash'||budgetProposal.endpoint!=='https://api.deepseek.com/responses'||
    budgetProposal.liveApproved!==false||budgetProposal.grant!==null||budgetProposal.retry!==0||budgetProposal.concurrency!==1||
    budget?.maxSpendNano!=='10000000000'||budget.maxRequestSpendNano!=='10000000000'||budget.riskBufferNano!=='2500000000'||
    budget.maxAttempts!==1||!Number.isSafeInteger(budget.expiresAt))throw Error('pilot_execution_review_denied');
  const safeReason=['budget_evidence_required','budget_evidence_review_required','budget_evidence_not_approved',
    'pilot_execution_quote_blocked','pilot_execution_quote_denied','pilot_execution_policy_denied','pilot_execution_risk_denied',
    'budget_evidence_incomplete'].includes(reason)
    ?reason:'pilot_execution_context_invalid';
  return Object.freeze({status:'BLOCKED',nativeConfirmAvailable:false,reason:safeReason,
    missingFiles:safeReason==='budget_evidence_required'?['ai-budget-config.json','ai-budget-evidence.json']:[],
    provider:Object.freeze({name:'DeepSeek Official API',provider:'deepseek',model:'deepseek-flash',endpoint:'https://api.deepseek.com/responses'}),
    syntheticOnly:true,dataFields:structuredClone(snapshot.preview.inputScope),
    task:Object.freeze({capability:'LIGHTWEIGHT',trigger:'USER'}),
    runId:snapshot.preview.runId,digests:structuredClone(snapshot.digests),
    budget:Object.freeze({currency:'CNY',capNano:budget.maxSpendNano,riskBufferNano:budget.riskBufferNano,expiresAt:budget.expiresAt}),
    limits:Object.freeze({attempt:1,retry:0,concurrency:1}),quote:null,executionEnabled:false,liveApproved:false,grant:null});
}

// Main-owned boundary. Receives an existing product resolver's unsigned plan,
// never a renderer's quote/approval. No keys, dispatch, or authorization writes.
/** @param {Preparation} input */
export function createPilotExecutionProposal({snapshot,plan,bundle,now=Date.now}) {
  if(!bundle?.catalog||!bundle.policy)throw Error('pilot_execution_budget_required');
  const policy=bundle.policy,spec=plan?.spec;
  if(policy.currency!=='CNY'||policy.mode!=='BOUNDED_RISK'||policy.maxAttempts!==1||
    !Number.isSafeInteger(policy.expiresAt)||policy.expiresAt<=now()||policy.expiresAt>now()+86400000||
    JSON.stringify(policy.stopConditions)!==JSON.stringify(BUDGET_STOP_CONDITIONS))throw Error('pilot_execution_policy_denied');
  for(const scope of ['request','task','batch','day','global']){
    if(policy.budgets?.[scope]?.limitNano!=='10000000000'||policy.budgets[scope].maxRequests!==1)
      throw Error('pilot_execution_cap_denied');
  }
  if(!snapshot?.syntheticOnly||snapshot.fixtureId!=='pilot-synthetic-v1'||snapshot.liveApproved!==false||snapshot.grant!==null||
    !spec||spec.liveApproved!==false||spec.executionKind!=='LOCAL_LIVE'||spec.currency!=='CNY'||spec.mode!=='BOUNDED_RISK'||
    spec.provider!=='deepseek'||spec.model!=='deepseek-flash'||spec.endpoint!=='https://api.deepseek.com/responses'||
    spec.trigger!=='USER'||spec.capability!=='LIGHTWEIGHT'||spec.taskBindingMode!=='SERVER_ONCE'||
    spec.maxRequests!==1||spec.concurrency!==1||spec.expiresAt<=now()||spec.expiresAt>policy.expiresAt||
    plan.wires?.length!==1||plan.inputDigest!==snapshot.digests.input||
    inputDigest(plan.wires[0])!==inputDigest(snapshot.executionWire)||
    inputDigest(spec.budgets)!==inputDigest(policy.budgets))throw Error('pilot_execution_plan_denied');
  const {inspection,binding}=describeWireRequest(plan.wires[0]);
  if(inspection.bodyHash!==snapshot.digests.wire||inspection.requestHash!==snapshot.digests.request||
    Object.entries(binding).some(([key,value])=>spec.bindings?.[0]?.[key]!==value))throw Error('pilot_execution_wire_denied');
  const risk=plan.riskProposalForRequest?.(inspection);
  if(risk?.accepted!==false||risk.marginNano!=='2500000000')throw Error('pilot_execution_risk_denied');
  const quote=bundle.catalog.propose({request:inspection,priceId:plan.priceId,ruleId:plan.ruleId,
    modelRevision:plan.modelRevision,meter:plan.meterForRequest?.(inspection),riskProposal:risk});
  if(quote.status!=='PROPOSED')throw Error('pilot_execution_quote_blocked');
  if(quote.currency!=='CNY'||quote.versions.price.evidence.method==='MOCK'||quote.versions.rule.evidenceType!=='official'||
    quote.versions.versionHash!==spec.accountingVersionHash||quote.versions.versionHash!==policy.accountingVersionHash||
    BigInt(quote.reserveNano)>10000000000n||BigInt(quote.reserveNano)!==BigInt(/** @type {string} */ (quote.estimateNano))+2500000000n)
      throw Error('pilot_execution_quote_denied');
  return Object.freeze({status:'READY_FOR_USER_CONFIRM',ruleStatus:'PROPOSED',liveApproved:false,grant:null,
    executionEnabled:false,quote,requestHash:inspection.requestHash,inputDigest:plan.inputDigest,
    syntheticOnly:true,dataFields:[...plan.dataFields],
    task:Object.freeze({capability:spec.capability,trigger:spec.trigger}),
    limits:Object.freeze({attempt:1,retry:0,concurrency:1}),
    budget:Object.freeze({currency:'CNY',capNano:'10000000000',riskBufferNano:'2500000000',
      riskBufferBasis:'25_PERCENT_OF_CAP',expiresAt:policy.expiresAt}),
    meterMapping:Object.freeze({input:'usage.input_tokens',output:'usage.output_tokens',total:'usage.total_tokens',
      reasoning:'usage.output_tokens_details.reasoning_tokens',cached:'usage.input_tokens_details.cached_tokens'})});
}
