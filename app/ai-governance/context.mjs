// @ts-check
/** @import {DesktopRoot, Dispatch, Target, Binding, AuthorityOptions, Principal, Intent, TaskIntent, Plan, Grant} from "./execution-contract.ts" */
import { createHash } from 'node:crypto';
import { assertIsolatedRoot } from '../../scripts/web-dev-isolation.mjs';
import { lstatSync,readdirSync } from 'node:fs';
import { resolve,dirname,join,isAbsolute } from 'node:path';

/** @param {unknown} value */
export const inputDigest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const CAPABILITIES = Object.freeze(['LIGHTWEIGHT','MAIN','RESUME_EXTRACTION','CONVERSATION','BATCH_AI']);
export const TRIGGERS = Object.freeze(['USER','SCHEDULED','AUTO_RESUME','MAINTENANCE']);
/** @returns {object} */
const opaque = () => Object.freeze(Object.create(null));
/** @param {unknown} value */
const sha = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
/** @type {WeakMap<object,Dispatch & {used: boolean}>} */
const transportContexts = new WeakMap();
/** @type {WeakMap<object,DesktopRoot>} */
const desktopRoots = new WeakMap();
export const EXECUTION_KINDS=Object.freeze(['MOCK','LOCAL_LIVE']);

// Main-process bootstrap capability, never an HTTP/renderer configuration field.
/** @param {DesktopRoot} options */
export function createDesktopRootPolicy({root,instanceId}) {
  if(!isAbsolute(root)||typeof instanceId!=='string'||!instanceId)throw Error('desktop_root_required');
  const handle=opaque();desktopRoots.set(handle,{root:resolve(root),instanceId});
  assertGovernanceRoot(root,handle);return handle;
}
/** @param {string} root @param {object} [policy] */
export function assertGovernanceRoot(root,policy) {
  if(!policy)return assertIsolatedRoot(root);
  const record=desktopRoots.get(policy);
  if(!record||resolve(root)!==record.root)throw Error('governance_root_denied');
  /** @param {string} path */
  const check=path=>{
    let value;try{value=lstatSync(path);}catch(error){if(/** @type {NodeJS.ErrnoException} */ (error).code==='ENOENT')return null;throw error;}
    if(value.isSymbolicLink()||!value.isDirectory()&&!value.isFile()||value.isFile()&&value.nlink>1)throw Error('governance_root_redirected');
    return value;
  };
  for(let path=record.root;;path=dirname(path)){check(path);if(path===dirname(path))break;}
  /** @param {string} path @returns {void} */
  const visit=path=>{if(check(path)?.isDirectory())for(const name of readdirSync(path))visit(join(path,name));};
  visit(record.root);
}
/** @param {Plan & {root:string}} spec @param {object} [policy] */
export function validExecutionAuthorization(spec,policy) {
  if(spec?.executionKind==='MOCK')return spec.liveApproved===false;
  const root=desktopRoots.get(/** @type {object} */ (policy)),consent=spec?.localConsent;
  return spec?.executionKind==='LOCAL_LIVE'&&spec.liveApproved===true&&!!root&&
    resolve(spec.root)===root.root&&consent?.accepted===true&&consent.instanceId===root.instanceId&&
    typeof consent.reference==='string'&&!!consent.reference;
}

// Only server modules can mint these non-serializable, one-use handles. This is
// a MOCK dispatch identity, never a native approval or a convertible LIVE grant.
/** @param {Omit<Dispatch,"executionKind" | "rootPolicy">} options */
export function createMockTransportContext({root,instanceId,endpoint,serializedBody,claim}) {
  return createTransportContext({root,instanceId,endpoint,serializedBody,claim,executionKind:'MOCK'});
}
/** @param {Dispatch} options */
export function createTransportContext({root,instanceId,endpoint,serializedBody,claim,revalidate,executionKind,rootPolicy}) {
  assertGovernanceRoot(root,rootPolicy);
  if(!instanceId || typeof claim!=='function' || revalidate!==undefined&&typeof revalidate!=='function')throw Error('transport_context_denied');
  if(!EXECUTION_KINDS.includes(executionKind)||executionKind==='LOCAL_LIVE'&&!desktopRoots.has(/** @type {object} */ (rootPolicy)))throw Error('transport_context_denied');
  const handle=opaque();
  transportContexts.set(handle,{root,instanceId,endpoint,serializedBody,claim,revalidate,used:false,executionKind,rootPolicy});
  return handle;
}

/** @param {object} handle @param {Omit<Target,"executionKind" | "rootPolicy">} options */
export function consumeMockTransportContext(handle,{root,instanceId,endpoint,serializedBody}) {
  return consumeTransportContext(handle,{root,instanceId,endpoint,serializedBody,executionKind:'MOCK'});
}
/** @param {object} handle @param {Target} options */
export function consumeTransportContext(handle,{root,instanceId,endpoint,serializedBody,executionKind,rootPolicy}) {
  const record=transportContexts.get(handle);
  if(!record || record.used)throw Error('transport_context_denied');
  record.used=true;
  assertGovernanceRoot(root,rootPolicy);
  if(record.root!==root || record.instanceId!==instanceId ||
      record.rootPolicy!==rootPolicy||record.executionKind!==executionKind||
      record.endpoint!==endpoint || record.serializedBody!==serializedBody)throw Error('transport_context_denied');
  const claim=()=>{
    assertGovernanceRoot(root,rootPolicy);
    const permit=record.claim(); // Durable final-boundary check before HTTP send.
    if(executionKind==='LOCAL_LIVE'&&(permit?.executionKind!=='LOCAL_LIVE'||permit.liveApproved!==true))throw Error('transport_context_denied');
    return Object.freeze({executionKind,liveApproved:executionKind==='LOCAL_LIVE'});
  };
  // Consume before awaiting: rejection/interruption must never make this handle reusable.
  return record.revalidate?Promise.resolve().then(()=>/** @type {NonNullable<Dispatch["revalidate"]>} */ (record.revalidate)()).then(valid=>{
    if(valid!==true)throw Error('transport_context_denied');return claim();
  }):claim();
}

/** @param {Binding} binding */
export function validateBinding(binding) {
  if (!binding || !['sampleId','taskId','actionId','promptVersion','schemaVersion'].every(k => typeof binding[k] === 'string' && binding[k].length > 0 && binding[k].length <= 200) ||
      !['candidateHash','jdHash','inputHash'].every(k => sha(binding[k]))) throw Error('invalid_input_binding');
}

// Bootstrap is server-only. Neither this factory nor its handles are exposed by a route.
// Verifiers must use the existing Beta session/desktop local-access model, never a client boolean.
/** @param {AuthorityOptions} options */
export function createContextAuthority({ root, verifyLocalAccess, verifyOperatorApproval, now = Date.now,rootPolicy }) {
  assertGovernanceRoot(root,rootPolicy);
  if (typeof verifyLocalAccess !== 'function' || typeof verifyOperatorApproval !== 'function') throw Error('trusted_verifiers_required');
  /** @type {WeakMap<object,Principal>} */
  const principals = new WeakMap();
  /** @type {WeakMap<object,{principal:object, value:TaskIntent}>} */
  const intents = new WeakMap();
  /** @type {WeakMap<object,Grant>} */
  const grants = new WeakMap();
  /** @param {object} handle */
  const requirePrincipal = handle => {
    const p = principals.get(handle);
    if (!p || p.expiresAt <= now()) throw Error('local_access_denied');
    return p;
  };
  return Object.freeze({
    /** @param {unknown} proof */
    async authenticate(proof) {
      assertGovernanceRoot(root,rootPolicy);
      const verified = await verifyLocalAccess(proof);
      if (!verified || typeof verified.installationId !== 'string' || !verified.installationId ||
          typeof verified.sessionId !== 'string' || !verified.sessionId || !Number.isSafeInteger(verified.expiresAt) || verified.expiresAt <= now()) throw Error('local_access_denied');
      const handle = opaque();
      // Pseudonymous local installation, not a fabricated account/user identity. Session secret is discarded.
      principals.set(handle, { principalId: inputDigest(['local-installation',verified.installationId,root]), expiresAt: verified.expiresAt });
      return handle;
    },
    /** @param {object} principal @param {Intent} options */
    intent(principal, { trigger, capability, binding, operationId }) {
      assertGovernanceRoot(root,rootPolicy);
      const p = requirePrincipal(principal); validateBinding(binding);
      if (!TRIGGERS.includes(trigger) || !CAPABILITIES.includes(capability) || typeof operationId !== 'string' || !operationId) throw Error('invalid_intent');
      const handle = opaque();
      intents.set(handle, { principal, value:Object.freeze({ intentId: inputDigest([p.principalId,operationId]), principalId:p.principalId,
        trigger, capability, binding: Object.freeze(structuredClone(binding)), root, expiresAt:p.expiresAt }) });
      return handle;
    },
    /** @param {object} principal @param {unknown} proof @param {Plan} specification */
    async approval(principal, proof, specification) {
      const p = requirePrincipal(principal); assertGovernanceRoot(root,rootPolicy);
      const spec = structuredClone(specification);
      // Mode selection cannot replace a separate, server-verified local consent.
      if (!validExecutionAuthorization({...spec,root},rootPolicy) ||
          await verifyOperatorApproval(proof,inputDigest(spec),p.principalId) !== true) throw Error('approval_denied');
      const handle = opaque(); grants.set(handle, { ...spec, principalId:p.principalId, root }); return handle;
    },
    /** @param {object} handle */
    inspectIntent(handle) {
      assertGovernanceRoot(root,rootPolicy); const record = intents.get(handle);
      if (!record || record.value.expiresAt <= now()) throw Error('untrusted_or_expired_intent');
      requirePrincipal(record.principal);
      return structuredClone(record.value);
    },
    /** @param {object} handle */
    inspectApproval(handle) {
      assertGovernanceRoot(root,rootPolicy); const value = grants.get(handle);
      if (!value) throw Error('untrusted_approval');
      return structuredClone(value);
    },
    /** @param {object} principal */
    revokeLocalAccess(principal) {requirePrincipal(principal);principals.delete(principal);},
  });
}
