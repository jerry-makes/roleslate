// @ts-check
// Finite local Beta execution limits; unrelated to semantic generation parameters.
/** @param {string} name @param {number} fallback @param {Record<string,string|undefined>} [env] */
export function executionTimeout(name, fallback, env = process.env) {
  const value = env[name] === undefined || env[name] === "" ? fallback : Number(env[name]);
  if (!Number.isSafeInteger(value) || value <= 0 || value > 3_600_000)
    throw new Error(`Invalid execution timeout: ${name}`);
  return value;
}
export const providerTimeout = () => executionTimeout("AI_PROVIDER_TIMEOUT_MS", 180_000);
export const taskDeadline = () => executionTimeout("AI_TASK_DEADLINE_MS", 900_000);
