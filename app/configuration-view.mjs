// @ts-check
import { readAppSettings } from './app-settings.mjs';
export function configurationView(env = process.env) {
  const settings = readAppSettings(env);
  const variable = settings.api_key_reference.slice(4);
  return { provider: settings.ai_provider, model: settings.model,
    keyVariable: variable, configured: !!env[variable]?.trim(),
    jobSources: settings.enabled_job_sources,
    policy: 'Provider Policy 未通过；仅限当前非商业 Beta 风险接受。',
    runtime: 'DeepSeek Gate 2 v1.3 FAIL' };
}
