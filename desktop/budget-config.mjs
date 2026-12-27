// @ts-check
/** @import {BudgetInput, Options, Metering} from "../ui/budget-contract.ts" */
import {readFile,lstat} from 'node:fs/promises';
import {createAccountingCatalog} from '../app/ai-governance/accounting.mjs';
import {inputDigest} from '../app/ai-governance/context.mjs';

export const BUDGET_STOP_CONDITIONS=Object.freeze(['UNKNOWN','usage_missing','timeout','budget_exceeded','input_changed','authorization_expired']);
/** @param {unknown} value */
const money=value=>typeof value==='string'&&/^[1-9][0-9]*$/.test(value);
/** @template T @param {T} value @returns {T} */
const freeze=value=>{if(value&&typeof value==='object'){for(const child of Object.values(value))freeze(child);Object.freeze(value);}return value;};
// Non-secret configuration only. Evidence trust is supplied by main, never self-certified by the file.
/** @param {BudgetInput} config @param {Options} [options] */
export function createBudgetConfiguration(config,{metadata,trustedEvidence=[],allowMock=false,now=Date.now}={}) {
  if(!config)throw Error('budget_config_required');
  const value=structuredClone(config),{price,rule,meter,budget}=value;
  if(Object.keys(value).some(k=>!['provider','model','endpoint','currency','price','rule','meter','budget','screening'].includes(k)))throw Error('budget_config_invalid');
  if(!metadata||value.provider!==metadata.provider||value.model!==metadata.model||value.endpoint!==metadata.endpoint||
    value.provider!=='deepseek'||value.model!=='deepseek-flash'||value.endpoint!=='https://api.deepseek.com/responses'||
    price?.provider!==value.provider||price?.model!==value.model||price?.currency!==value.currency||rule?.endpoint!==value.endpoint)throw Error('budget_provider_mismatch');
  if(!meter||meter.kind!=='ESTIMATE'||!meter.version||!meter.evidenceReference||!meter.requests||Object.keys(meter).some(k=>!['kind','version','evidenceReference','requests'].includes(k))||
    Object.entries(meter.requests).some(([hash,tokens])=>! /^[a-f0-9]{64}$/.test(hash)||!Number.isSafeInteger(tokens)||tokens<0))throw Error('budget_meter_invalid');
  if(!budget||!money(budget.maxSpendNano)||!money(budget.maxRequestSpendNano)||!money(budget.riskBufferNano)||
    BigInt(budget.maxRequestSpendNano)>BigInt(budget.maxSpendNano)||!Number.isSafeInteger(budget.maxAttempts)||budget.maxAttempts<1||budget.maxAttempts>4||
    !Number.isSafeInteger(budget.expiresAt)||budget.expiresAt<=now()||
    JSON.stringify(budget.stopConditions)!==JSON.stringify(BUDGET_STOP_CONDITIONS)||
    Object.keys(budget).some(k=>!['maxSpendNano','maxRequestSpendNano','riskBufferNano','maxAttempts','expiresAt','stopConditions'].includes(k)))throw Error('budget_policy_invalid');
  const catalog=createAccountingCatalog({prices:[price],rules:[rule],trustedEvidence,allowMock,now});
  if(!allowMock&&!trustedEvidence.includes(meter.evidenceReference))throw Error('budget_meter_evidence_not_approved');
  const versions=catalog.snapshot(price.id,rule.id),expiresAt=Math.min(budget.expiresAt,Date.parse(price.validUntil));
  if(expiresAt<=now())throw Error('budget_price_expired');
  /** @type {Metering["riskProposalForRequest"]} */
  const proposalFor=inspection=>({accepted:false,reference:inputDigest(value),requestHash:inspection.requestHash,versionHash:versions.versionHash,
    expiresAt:new Date(expiresAt).toISOString(),marginNano:budget.riskBufferNano});
  const policy={mode:'BOUNDED_RISK',currency:value.currency,maxAttempts:budget.maxAttempts,expiresAt,
    priceId:price.id,ruleId:rule.id,modelRevision:price.modelRevision,accountingVersionHash:versions.versionHash,
    screening:value.screening,stopConditions:[...BUDGET_STOP_CONDITIONS],
    budgets:Object.fromEntries(['request','task','batch','day','global'].map(scope=>[scope,{limitNano:scope==='request'?budget.maxRequestSpendNano:budget.maxSpendNano,maxRequests:budget.maxAttempts}])),
    meterForRequest:/** @type {Metering["meterForRequest"]} */ (inspection=>{
      if(!Object.hasOwn(meter.requests,inspection.requestHash))return null;
      return {kind:meter.kind,inputTokens:meter.requests[inspection.requestHash],requestHash:inspection.requestHash,version:meter.version,evidenceReference:meter.evidenceReference};
    }),riskProposalForRequest:proposalFor};
  return Object.freeze({catalog,policy:freeze(policy),configurationHash:inputDigest(value)});
}

/** @param {string} path @param {Options} [options] */
export async function loadBudgetConfiguration(path,options) {
  try{
    const stat=await lstat(path);if(stat.isSymbolicLink()||!stat.isFile()||stat.size>200000)throw Error('budget_config_invalid');
    return createBudgetConfiguration(JSON.parse(await readFile(path,'utf8')),options);
  }catch(error){if(/** @type {NodeJS.ErrnoException} */ (error).code==='ENOENT')return null;throw Error('budget_config_unavailable');}
}
