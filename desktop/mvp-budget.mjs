// @ts-check
/** @import {Metering} from "../ui/budget-contract.ts" */
import { createHash } from 'node:crypto';
import { createAccountingCatalog } from '../app/ai-governance/accounting.mjs';
import { inputDigest } from '../app/ai-governance/context.mjs';
import { validateAiUsage } from './runtime.mjs';
import { BUDGET_STOP_CONDITIONS } from './budget-config.mjs';

export const DEEPSEEK_PRICE_REFERENCE = Object.freeze({
  provider: 'deepseek', model: 'deepseek-flash', modelRevision: 'DeepSeek-V4.1-Flash', currency: 'CNY',
  sourceUrl: 'https://api-docs.deepseek.com/zh-cn/quick_start/pricing/',
  checkedAt: '2026-10-14T00:00:00+08:00',
  peakRatesNanoPerToken: Object.freeze({ inputMiss: '2000', inputHit: '40', output: '8000' }),
});

/** @param {unknown} value */
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
/** @param {string} value */
const toNanoCny = value => {
  const [yuan, fraction = ''] = value.split('.');
  return (BigInt(yuan) * 1_000_000_000n + BigInt((fraction + '00').slice(0, 2)) * 10_000_000n).toString();
};
/** @param {import("../app/ai-governance/billing-contract.ts").Usage} usage */
export function estimateDeepSeekUsageCnyNano(usage) {
  const input=usage?.input_tokens,output=usage?.output_tokens,cached=usage?.input_tokens_details?.cached_tokens??0;
  if(!Number.isSafeInteger(input)||input<0||!Number.isSafeInteger(output)||output<0||!Number.isSafeInteger(cached)||cached<0||cached>input)return null;
  return (BigInt(input-cached)*2000n+BigInt(cached)*40n+BigInt(output)*8000n).toString();
}
/** @template T @param {T} value @returns {T} */
const freeze = value => {
  if (value && typeof value === 'object') { for (const child of Object.values(value)) freeze(child); Object.freeze(value); }
  return value;
};

// Ordinary local Desktop uses a small, visible reference estimate instead of
// blocking startup on a separate Pilot evidence review. It is never a provider
// price guarantee; actual usage is reconciled through the existing catalog.
/** @param {import("../ui/budget-contract.ts").ReferenceOptions} [options] */
export function createMvpBudgetConfiguration({ metadata, limits, now = Date.now } = {}) {
  if (metadata?.provider !== DEEPSEEK_PRICE_REFERENCE.provider || metadata.model !== DEEPSEEK_PRICE_REFERENCE.model ||
      metadata.endpoint !== 'https://api.deepseek.com/responses') throw Error('mvp_budget_provider_mismatch');
  const usage = validateAiUsage(limits);
  const rates = DEEPSEEK_PRICE_REFERENCE.peakRatesNanoPerToken;
  const snapshot = { ...DEEPSEEK_PRICE_REFERENCE, rates, note: 'Canonical in-app reference record from the official pricing page; not a page-byte hash.' };
  const evidenceHash = digest(snapshot);
  const modelRevision = DEEPSEEK_PRICE_REFERENCE.modelRevision;
  const price = {
    id: 'deepseek-flash-cny-reference-2026-09-10-v1', provider: metadata.provider, model: metadata.model,
    modelRevision, currency: 'CNY', unit: 'nano_currency_per_token',
    validFrom: '2026-09-10T04:00:00.000Z', validUntil: '2099-01-01T00:00:00.000Z',
    verificationMaxAgeMs: Number.MAX_SAFE_INTEGER,
    evidence: { method: 'po_official_snapshot', url: DEEPSEEK_PRICE_REFERENCE.sourceUrl,
      verifiedAt: DEEPSEEK_PRICE_REFERENCE.checkedAt, contentHash: evidenceHash },
    rates: { inputMiss: rates.inputMiss, inputHit: rates.inputHit, output: rates.output,
      reasoning: rates.output, fixedRequest: '0' },
    peakPolicy: { estimateUsing: 'peak', assumeCacheHit: false }, extraChargesKnown: true,
  };
  const rule = { id: 'deepseek-responses-mvp-reference-v1', provider: metadata.provider, model: metadata.model,
    modelRevision, protocol: 'responses', endpoint: metadata.endpoint, outputUsageIncludesReasoning: true,
    outputCapIncludesReasoning: true, inputBoundEvidence: null, evidenceType: 'official', evidenceReference: evidenceHash };
  const catalog = createAccountingCatalog({ prices: [price], rules: [rule], trustedEvidence: [evidenceHash], now });
  const versions = catalog.snapshot(price.id, rule.id), expiresAt = Date.parse(price.validUntil);
  const maxSpendNano = toNanoCny(usage.maxSpendCny), maxRequests = usage.maxRequests;
  const riskPerRequest = (BigInt(maxSpendNano) / 4n / BigInt(maxRequests)).toString();
  const meterVersion = 'serialized-wire-bytes-estimate-v1';
  const configurationHash = inputDigest([usage, versions.versionHash, meterVersion]);
  const policy = freeze({ mode: 'BOUNDED_RISK', currency: 'CNY', maxAttempts: maxRequests, expiresAt,
    priceId: price.id, ruleId: rule.id, modelRevision, accountingVersionHash: versions.versionHash,
    configurationHash, maxRequests, screening: { mode: 'balanced', tokenBudget: 10000 },
    stopConditions: [...BUDGET_STOP_CONDITIONS],
    budgets: Object.fromEntries(['request','task','batch','day','global'].map(scope => [scope,
      { limitNano: maxSpendNano, maxRequests }])),
    meterForRequest: /** @type {Metering["meterForRequest"]} */ (inspection => ({ kind: 'ESTIMATE', inputTokens: Math.max(1, inspection.bytes),
      requestHash: inspection.requestHash, version: meterVersion, evidenceReference: evidenceHash })),
    riskProposalForRequest: /** @type {Metering["riskProposalForRequest"]} */ (inspection => ({ accepted: false, reference: configurationHash,
      requestHash: inspection.requestHash, versionHash: versions.versionHash,
      expiresAt: new Date(expiresAt).toISOString(), marginNano: riskPerRequest })),
  });
  return Object.freeze({ catalog, policy, configurationHash, usage, priceReference: DEEPSEEK_PRICE_REFERENCE });
}
