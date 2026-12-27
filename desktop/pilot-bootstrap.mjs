// @ts-check
/** @import {PilotOptions, Bootstrap} from "../ui/consent-contract.ts" */
import { assertIsolatedRoot } from '../scripts/web-dev-isolation.mjs';
import { consumeMockTransportContext,consumeTransportContext,createDesktopRootPolicy } from '../app/ai-governance/context.mjs';
import { createOfficialDeepSeekTransport,createLocalLiveTransport,DEEPSEEK_ENDPOINT,DEEPSEEK_MODEL } from '../app/ai-governance/live-transport.mjs';
import { createProductGovernanceFactory } from '../app/ai-governance/product.mjs';
import { createAccountingCatalog } from '../app/ai-governance/accounting.mjs';
import { createLocalConsentRuntime } from './local-consent.mjs';

// Legacy probe stays MOCK_ONLY. Construction itself performs no credential
// discovery, network dispatch or server startup; dev:web does not import it.
/** @param {PilotOptions} options */
export function createPilotBootstrap({root,instanceId,networkStub,getMockCredential}=/** @type {PilotOptions} */ ({})) {
  if(root!==undefined)assertIsolatedRoot(root);
  const transport=createOfficialDeepSeekTransport({networkStub,getCredential:getMockCredential,
    consumeContext:(context,wire)=>consumeMockTransportContext(context,{root,instanceId,...wire})});
  return Object.freeze({
    status:Object.freeze({liveApproved:false,canSendLive:false,confirmation:'NOT_GRANTED',transport:'MOCK_ONLY'}),
    confirm(){throw Error('pilot_live_approval_unavailable');},
    transport,
  });
}

// Server/main-process construction only. No HTTP or IPC accepts grants, quotes,
// keys, mode flags, or verifier callbacks. Default catalog has no price evidence.
/** @param {Bootstrap} options */
export function createLocalDesktopBootstrap({root,instanceId,env={},runtime,networkStub,fetchImpl,
  catalog=createAccountingCatalog(),plans=[],verifyPlan=async()=>false,now=Date.now,consentOptions}=/** @type {Bootstrap} */ ({})) {
  const mode=env.AI_MODE??'mock';
  if(!['mock','local'].includes(mode))throw Error('invalid_ai_mode');
  if((env.AI_PROVIDER??'deepseek')!=='deepseek'||(env.AI_MODEL??DEEPSEEK_MODEL)!==DEEPSEEK_MODEL)throw Error('invalid_local_provider');
  const executionKind=mode==='mock'?'MOCK':'LOCAL_LIVE';
  const rootPolicy=createDesktopRootPolicy({root,instanceId});
  const consentRuntime=executionKind==='LOCAL_LIVE'&&consentOptions?createLocalConsentRuntime({
    ...consentOptions,root,instanceId,rootPolicy,catalog,now}):null;
  /** @param {string} stage */
  const provider=async(stage)=>{
    if(stage!=='JOB_SIMPLE_CLASSIFICATION')throw Error('governance_capability_disabled');
    if(executionKind==='MOCK')return {provider:'deepseek',model:DEEPSEEK_MODEL,endpoint:DEEPSEEK_ENDPOINT,getApiKey:()=> 'synthetic-mock-only'};
    // Packaged Desktop never falls back to .env when secure credentials fail.
    const value=runtime?await runtime.provider(stage):{provider:'deepseek',model:DEEPSEEK_MODEL,endpoint:DEEPSEEK_ENDPOINT,getApiKey:()=>env.DEEPSEEK_API_KEY};
    if(value.provider!=='deepseek'||value.model!==DEEPSEEK_MODEL||value.endpoint!==DEEPSEEK_ENDPOINT)throw Error('invalid_local_provider');
    return value;
  };
  /** @param {object} context @param {import("../app/ai-governance/execution-contract.ts").Payload} wire */
  const consumeContext=(context,wire)=>consumeTransportContext(context,{root,instanceId,rootPolicy,executionKind,...wire});
  const transport=executionKind==='MOCK'?createOfficialDeepSeekTransport({consumeContext,networkStub,
    getCredential:async()=> 'synthetic-mock-only'}):createLocalLiveTransport({consumeContext,fetchImpl,
    getCredential:async()=> (await provider('JOB_SIMPLE_CLASSIFICATION')).getApiKey()});
  return Object.freeze({
    status:Object.freeze({executionKind,liveApproved:false,authorization:'REQUIRED',transport:executionKind}),
    consentRuntime,
    semanticOptions:Object.freeze({getProvider:provider,fetchImpl:async()=>{throw Error('ungoverned_transport_denied');}}),
    governanceFactory:createProductGovernanceFactory({root,rootPolicy,catalog,plans,verifyPlan,executionKind,now,
      ...(consentRuntime?{getPlans:()=>consentRuntime.plans(),verifyPlan:spec=>consentRuntime.verifyPlan(spec)}:{}),
      installationId:instanceId,allowDeniedTasks:true,
      ...(executionKind==='MOCK'?{mockTransport:transport}:{localLiveTransport:transport})}),
  });
}
