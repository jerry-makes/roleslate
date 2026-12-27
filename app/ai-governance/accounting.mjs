// @ts-check
/** @import {Price, BillingRule, CatalogOptions, WireRequest, Inspection, Blocked, Estimate, Reservation, Offer, Risk, Settlement, Receipt} from "./billing-contract.ts" */
// Pure governance accounting. No HTTP, credentials, database, task creation or live authorization.
import { createHash } from 'node:crypto';

/** @param {string} text */
const digest = text => createHash('sha256').update(text).digest('hex');
/** @param {unknown} value */
const units = value => {
  if (typeof value !== 'string' || !/^(0|[1-9][0-9]*)$/.test(value)) throw Error('invalid_money_units');
  return BigInt(value);
};
/** @param {number | undefined} value @returns {value is number} */
const tokens = value => Number.isSafeInteger(value) && /** @type {number} */ (value) >= 0;
/** @template T @param {T} value @returns {T} */
const freeze = value => {
  if (value && typeof value === 'object') { for (const child of Object.values(value)) freeze(child); Object.freeze(value); }
  return value;
};
/** @param {Price | BillingRule} value */
const identity = value => JSON.stringify([value.provider, value.model, value.modelRevision]);
/** @param {string[]} reasons @returns {Blocked} */
const denied = reasons => ({ status: 'BLOCKED', reasons, reserveNano: null, estimateNano: null, boundNano: null });

/** @param {WireRequest} wire @returns {Inspection} */
export function inspectRequest({ provider, endpoint, serializedBody, serializerVersion }) {
  if (typeof serializedBody !== 'string' || !provider || !serializerVersion) throw Error('request_identity_required');
  const url = new URL(endpoint);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) throw Error('invalid_endpoint');
  const body = JSON.parse(serializedBody);
  if (!body || Array.isArray(body) || typeof body.model !== 'string' || !body.model || !Number.isSafeInteger(body.max_output_tokens) || body.max_output_tokens < 1) throw Error('request_contract_unknown');
  return freeze({ provider, endpoint: url.href, model: body.model, serializerVersion,
    bodyHash: digest(serializedBody), requestHash: digest(JSON.stringify([provider,url.href,serializerVersion,serializedBody])),
    bytes: Buffer.byteLength(serializedBody), outputCap: body.max_output_tokens,
    thinkingMode: body.reasoning?.effort ?? 'provider_default', stream: body.stream ?? 'provider_default' });
}

/** @param {CatalogOptions} [options] */
export function createAccountingCatalog({ prices = [], rules = [], trustedEvidence = [], allowMock = false, now = Date.now } = {}) {
  /** @type {Map<string, Price>} */
  const priceVersions = new Map();
  /** @type {Map<string, BillingRule>} */
  const ruleVersions = new Map();
  const approvedEvidence = new Set(trustedEvidence);
  for (const original of prices) {
    const price = structuredClone(original);
    if (!price.id || priceVersions.has(price.id) || !price.provider || !price.model || !price.modelRevision ||
        !['CNY','USD'].includes(price.currency) || price.unit !== 'nano_currency_per_token' ||
        !Number.isFinite(Date.parse(price.validFrom)) || !Number.isFinite(Date.parse(price.validUntil)) ||
        Date.parse(price.validUntil) <= Date.parse(price.validFrom) ||
        !Number.isSafeInteger(price.verificationMaxAgeMs) || price.verificationMaxAgeMs < 1 ||
        !/^[a-f0-9]{64}$/.test(price.evidence?.contentHash ?? '') ||
        !Number.isFinite(Date.parse(price.evidence?.verifiedAt)) ||
        !['official_live_read','po_official_snapshot',...(allowMock ? ['MOCK'] : [])].includes(price.evidence?.method)) throw Error('invalid_price_version');
    const source = new URL(price.evidence.url);
    if (source.protocol !== 'https:' || source.username || source.password) throw Error('invalid_price_evidence');
    if (price.evidence.method !== 'MOCK' && !approvedEvidence.has(price.evidence.contentHash)) throw Error('price_evidence_not_approved');
    for (const rate of ['inputMiss','inputHit','output','reasoning','fixedRequest']) units(price.rates?.[rate]);
    if (!price.peakPolicy || price.extraChargesKnown !== true) throw Error('unknown_price_charges');
    priceVersions.set(price.id, freeze(price));
  }
  for (const original of rules) {
    const rule = structuredClone(original);
    if (!rule.id || ruleVersions.has(rule.id) || !rule.provider || !rule.model || !rule.modelRevision ||
        rule.protocol !== 'responses' || typeof rule.outputUsageIncludesReasoning !== 'boolean' ||
        ![true,false,null].includes(rule.outputCapIncludesReasoning) || !rule.evidenceReference ||
        !['official','MOCK'].includes(rule.evidenceType) || rule.evidenceType === 'MOCK' && !allowMock) throw Error('invalid_billing_rule_version');
    if (rule.evidenceType === 'official' && !approvedEvidence.has(rule.evidenceReference)) throw Error('billing_evidence_not_approved');
    ruleVersions.set(rule.id, freeze(rule));
  }
  /** @param {string} priceId @param {string} ruleId */
  function snapshot(priceId, ruleId) {
    const price = priceVersions.get(priceId), rule = ruleVersions.get(ruleId);
    if (!price || !rule || identity(price) !== identity(rule)) throw Error('billing_version_mismatch');
    return freeze({ price, rule, versionHash: digest(JSON.stringify([price,rule])) });
  }
  /** @param {Estimate} input @param {boolean} [proposal] @returns {Blocked | Reservation} */
  function calculateQuote({ request, priceId, ruleId, modelRevision, meter, mode = 'STRICT', riskAcceptance }, proposal=false) {
    let versions; try { versions = snapshot(priceId,ruleId); } catch { return denied(['billing_version_missing_or_mismatched']); }
    const { price, rule } = versions, at = now();
    if (request.provider !== price.provider || request.model !== price.model || modelRevision !== price.modelRevision || request.endpoint !== rule.endpoint) return denied(['request_model_or_endpoint_mismatch']);
    if (at < Date.parse(price.validFrom) || at >= Date.parse(price.validUntil) || Date.parse(price.evidence.verifiedAt) > at ||
        at-Date.parse(price.evidence.verifiedAt) > price.verificationMaxAgeMs) return denied(['price_not_current']);
    if (!['STRICT','LIMITED_RISK'].includes(mode)) return denied(['unknown_budget_mode']);
    if (!meter || !tokens(meter.inputTokens) || meter.requestHash !== request.requestHash || !meter.version || !meter.evidenceReference) return denied(['input_meter_unknown']);
    const inputProven = meter.kind === 'VERIFIED_UPPER_BOUND' && rule.inputBoundEvidence &&
      meter.evidenceReference === rule.inputBoundEvidence && meter.coversSchema === true && meter.coversMessages === true && meter.coversThinking === true;
    const outputProven = rule.outputCapIncludesReasoning === true;
    if (mode === 'STRICT' && (!inputProven || !outputProven)) return denied(['complete_token_bound_unverified']);
    if (mode === 'LIMITED_RISK' && (!['ESTIMATE','VERIFIED_UPPER_BOUND'].includes(meter.kind) ||
        riskAcceptance?.accepted !== !proposal || !riskAcceptance.reference || riskAcceptance.versionHash !== versions.versionHash ||
        riskAcceptance.requestHash !== request.requestHash || Date.parse(riskAcceptance.expiresAt) <= at ||
        !Number.isFinite(Date.parse(riskAcceptance.expiresAt)))) return denied(['explicit_risk_acceptance_required']);
    let margin; try { margin = mode === 'LIMITED_RISK' ? units(/** @type {Risk} */ (riskAcceptance).marginNano) : 0n; } catch { return denied(['risk_margin_invalid']); }
    // Peak reservation, never assume a cache hit. Total output caps can bound separate thinking charges.
    let outputCost = BigInt(request.outputCap) * units(price.rates.output);
    if (!rule.outputUsageIncludesReasoning) {
      if (rule.outputCapIncludesReasoning === true) {
        const outputRate = units(price.rates.output) > units(price.rates.reasoning) ? units(price.rates.output) : units(price.rates.reasoning);
        outputCost = BigInt(request.outputCap) * outputRate;
      } else {
        if (mode === 'STRICT' || !tokens(riskAcceptance?.reasoningTokenEstimate)) return denied(['separate_reasoning_bound_unverified']);
        outputCost += BigInt(/** @type {number} */ (/** @type {Risk} */ (riskAcceptance).reasoningTokenEstimate)) * units(price.rates.reasoning);
      }
    }
    const inputRate = units(price.rates.inputMiss) > units(price.rates.inputHit) ? units(price.rates.inputMiss) : units(price.rates.inputHit);
    const cost = BigInt(meter.inputTokens) * inputRate + outputCost + units(price.rates.fixedRequest);
    return freeze({ status: proposal ? 'PROPOSED' : 'QUOTED', mode, currency: price.currency, versions, requestHash: request.requestHash,
      meter: structuredClone(meter), outputCap: request.outputCap, reserveNano: (cost+margin).toString(),
      estimateNano: mode === 'LIMITED_RISK' ? cost.toString() : null, boundNano: mode === 'STRICT' ? cost.toString() : null,
      outputBoundVerified: outputProven, providerAbsoluteCap: false });
  }
  /** @param {Estimate} input */
  const quote = input => calculateQuote(input);
  // Same arithmetic; this result is explicitly not executable or reconcilable.
  /** @param {Offer} input */
  const propose = ({riskProposal,...input}) => calculateQuote({...input,mode:'LIMITED_RISK',riskAcceptance:riskProposal},true);
  /** @param {Settlement} input @returns {Receipt} */
  function reconcile({ quote: reservation, responseModel, usage }) {
    if (reservation?.status !== 'QUOTED') throw Error('quote_required');
    /** @param {string} reason @returns {Extract<Receipt, {status:"UNKNOWN"}>} */
    const unknown = reason => ({ status: 'UNKNOWN', reason, actualNano: null, heldNano: reservation.reserveNano, stopFurtherRequests: true });
    const { price, rule } = reservation.versions;
    // Always use the locked send-time version, even if current prices have changed/expired.
    if (responseModel !== price.model) return unknown('response_model_mismatch');
    if (!usage || !tokens(usage.input_tokens) || !tokens(usage.output_tokens) || !tokens(usage.total_tokens)) return unknown('usage_missing_or_invalid');
    const reasoning = usage.output_tokens_details?.reasoning_tokens;
    if (!tokens(reasoning) || rule.outputUsageIncludesReasoning && reasoning > usage.output_tokens) return unknown('reasoning_usage_unknown_or_invalid');
    const expectedTotal = usage.input_tokens + usage.output_tokens + (rule.outputUsageIncludesReasoning ? 0 : reasoning);
    if (!Number.isSafeInteger(expectedTotal) || usage.total_tokens !== expectedTotal) return unknown('usage_total_mismatch');
    const cached = usage.input_tokens_details?.cached_tokens;
    if (cached !== undefined && (!tokens(cached) || cached > usage.input_tokens)) return unknown('cached_usage_invalid');
    const actual = BigInt(usage.input_tokens-(cached??0))*units(price.rates.inputMiss) + BigInt(cached??0)*units(price.rates.inputHit) +
      BigInt(usage.output_tokens)*units(price.rates.output) + (rule.outputUsageIncludesReasoning ? 0n : BigInt(reasoning)*units(price.rates.reasoning)) + units(price.rates.fixedRequest);
    const excess = actual > units(reservation.reserveNano) || reservation.mode === 'STRICT' && usage.input_tokens > reservation.meter.inputTokens || rule.outputCapIncludesReasoning === true &&
      (rule.outputUsageIncludesReasoning ? usage.output_tokens : usage.output_tokens+reasoning) > reservation.outputCap;
    return freeze({ status: excess ? 'OVER_RESERVATION' : 'RECONCILED', currency: price.currency,
      actualNano: actual.toString(), releasedNano: (units(reservation.reserveNano)>actual ? units(reservation.reserveNano)-actual : 0n).toString(),
      estimateErrorNano: reservation.estimateNano === null ? null : (actual-units(reservation.estimateNano)).toString(),
      usage: structuredClone(usage), rateCertainty: cached === undefined ? 'CONSERVATIVE_UNCACHED' : 'LOCKED_RATE_VERSION',
      stopFurtherRequests: excess, providerInvoiceVerified: false });
  }
  return Object.freeze({ snapshot, quote, propose, reconcile });
}
