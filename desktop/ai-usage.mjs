export const DEFAULT_AI_USAGE = Object.freeze({ maxRequests: 1, maxSpendCny: '10.00' });

export function validateAiUsage(value) {
  if (!value || Object.keys(value).some(key => !['maxRequests', 'maxSpendCny'].includes(key)) ||
      !Number.isSafeInteger(value.maxRequests) || value.maxRequests < 1 || value.maxRequests > 4 ||
      typeof value.maxSpendCny !== 'string' || !/^\d{1,4}(?:\.\d{1,2})?$/.test(value.maxSpendCny) ||
      Number(value.maxSpendCny) < 0.10 || Number(value.maxSpendCny) > 1000) {
    throw new Error('invalid_usage_limits');
  }
  return { maxRequests: value.maxRequests, maxSpendCny: Number(value.maxSpendCny).toFixed(2) };
}
