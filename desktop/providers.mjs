// @ts-check
// Only presets exercised by this repository are executable. No invented tiers.
const deepseekPresets = Object.freeze({ basic: null, standard: Object.freeze({ model: 'deepseek-flash', reasoning: 'high', maxOutputTokens: 32768 }), strong: null });
export const providers = Object.freeze([{ id: 'deepseek', name: 'DeepSeek', display_name: 'DeepSeek', label: 'DeepSeek API',
  defaultStrength: 'standard', docs: 'https://platform.deepseek.com/',
  api_key_url: 'https://platform.deepseek.com/api_keys', billing_url: 'https://platform.deepseek.com/top_up', setup_guide_id: 'deepseek',
  endpoint: 'https://api.deepseek.com/responses', capabilities: ['responses', 'structured-output'],
  guide_id: 'deepseek', supports_main_slot: true, supports_lightweight_slot: true,
  credential_requirements: { type: 'api_key', authentication: 'bearer' },
  supported_models: [{ id: 'deepseek-flash', capabilities: ['responses', 'structured-output'] }],
  presets: deepseekPresets, strength_presets: deepseekPresets }]);
/**
 * @param {string} providerId
 * @param {import('./runtime-view.mjs').Slot['strength']} strength
 * @param {readonly import('../ui/runtime-contract.ts').Provider[]} registry
 */
export function resolvePreset(providerId, strength, registry = providers) {
  const provider = registry.find(item => item.id === providerId);
  const preset = provider && Object.hasOwn(provider.presets, strength) && provider.presets[strength];
  if (!preset) throw new Error('unsupported_preset');
  return { ...preset, provider: provider.id, endpoint: provider.endpoint };
}
