// @ts-check
// Non-secret settings/domain boundary. Keys remain server-side environment references.
export function readAppSettings(env = process.env) {
  return { ai_provider: env.AI_PROVIDER || "deepseek", model: env.AI_MODEL || "deepseek-flash",
    base_url: env.AI_BASE_URL || "https://api.deepseek.com", api_key_reference: `env:${env.AI_API_KEY_ENV || "DEEPSEEK_API_KEY"}`,
    enabled_job_sources: [], default_location: "", search_preferences: {} };
}
export function aiProviderConfig(env = process.env) {
  const settings = readAppSettings(env), url = new URL(settings.base_url);
  if (!["deepseek", "openai-compatible"].includes(settings.ai_provider) || url.protocol !== "https:" || url.username || url.password || url.search || url.hash)
    throw new Error("invalid_ai_provider_config");
  const keyName = settings.api_key_reference.slice(4);
  if (!/^[A-Z][A-Z0-9_]*$/.test(keyName)) throw new Error("invalid_ai_provider_config");
  return { provider: settings.ai_provider, model: settings.model,
    endpoint: settings.base_url.replace(/\/$/, "") + "/responses", credentialSource: settings.api_key_reference,
    getApiKey: () => env[keyName] };
}
