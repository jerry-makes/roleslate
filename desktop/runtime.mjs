// @ts-check
/**
 * @typedef {import('../ui/runtime-contract.ts').RuntimeOptions} Options
 * @typedef {import('../ui/runtime-contract.ts').Capability} Capability
 * @typedef {import('../ui/backup-contract.ts').BackupPreferences} Preferences
 * @typedef {import('./runtime-view.mjs').Slot} Slot
 */
import { join } from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { readdir, rename, rm } from 'node:fs/promises';
import { atomicJson, readJson } from './settings.mjs';
import { providers, resolvePreset } from './providers.mjs';
import { requiredSlot, selectedSlot } from './routing.mjs';
import { providerDependencies, runtimePreferences, runtimeStatus } from './runtime-view.mjs';
import { validatePreferences } from './backup.mjs';
import { DEFAULT_AI_USAGE, validateAiUsage } from './ai-usage.mjs';

const messages = { encryption_unavailable: '系统加密存储不可用，未保存密钥。',
  unsupported_preset: '当前厂商暂无此档位。', invalid_key: '请输入有效的 API Key。',
  storage_failed: '配置保存失败，原配置保持不变。', invalid_config: '配置不被支持，原配置保持不变。' };
export { DEFAULT_AI_USAGE, validateAiUsage } from './ai-usage.mjs';
/** @param {Options} options */
export async function createDesktopRuntime({ directories, safeStorage, fetchImpl = fetch, registry = providers }) {
  const path = join(directories.settings, 'runtime.json');
  // The profile key cannot be reconstructed from the hashed filenames. Never
  // infer ownership from age, a single matching extension, or a backup name.
  let loaded = /** @type {import('../ui/runtime-contract.ts').DiskSettings|undefined} */ (await readJson(path, undefined));
  const files = await readdir(directories.data);
  const profiles = files.filter(name => /^[0-9a-f]{64}\.(json|sqlite)$/i.test(name));
  if (profiles.length) {
    const id = typeof loaded?.profileKey === 'string' &&
      createHash('sha256').update(loaded.profileKey).digest('hex');
    if (!id || !profiles.some(name => name.toLowerCase().startsWith(id + '.'))) {
      throw new Error('profile_selection_required');
    }
  }
  if (loaded === undefined) loaded = { provider: 'deepseek', strength: 'standard', credential: null,
    profileKey: randomBytes(32).toString('base64url'), connection: 'untested', aiUsage: DEFAULT_AI_USAGE };
  if (!loaded || typeof loaded !== 'object') throw new Error('local_settings_unavailable');
  /** @param {string} id @param {Slot["strength"]} strength */
  const presetFor = (id, strength) => resolvePreset(id, strength, registry);
  if (loaded.version !== 2) {
    presetFor(loaded.provider, loaded.strength);
    loaded = { version: 2, profileKey: loaded.profileKey,
      credentials: loaded.credential ? { [loaded.provider]: { credential_ref: loaded.credential, configured_at: null, updated_at: null } } : {},
      main: { provider: loaded.provider, strength: loaded.strength, connection: loaded.connection },
      lightweight: { strategy: 'follow_main', provider: loaded.provider, strength: loaded.strength, connection: 'untested' },
      aiUsage: loaded.aiUsage ?? DEFAULT_AI_USAGE };
  }
  loaded.aiUsage = validateAiUsage(loaded.aiUsage ?? DEFAULT_AI_USAGE);
  /** @param {Preferences["main"] & {unsupported?:boolean}} slot @param {Capability} name */
  const validateSlot = (slot, name) => { presetFor(slot.provider, slot.strength); const definition = registry.find(item => item.id === slot.provider); if (!definition?.[name]) throw new Error('invalid_config'); };
  /** @param {Preferences["main"] & {unsupported?:boolean}} slot @param {Capability} name */
  const validateRestoredSlot = (slot, name) => {
    if (!slot?.unsupported) return validateSlot(slot, name);
    if (typeof slot.provider !== 'string' || !/^[a-z][a-z0-9_-]{0,63}$/.test(slot.provider) || !['basic','standard','strong'].includes(slot.strength)) throw new Error('invalid_config');
  };
  validateRestoredSlot(loaded.main, 'supports_main_slot');
  if (!['follow_main', 'independent', 'disabled'].includes(loaded.lightweight.strategy)) throw new Error('invalid_config');
  if (loaded.lightweight.strategy === 'independent') validateRestoredSlot(loaded.lightweight, 'supports_lightweight_slot');
  for (const entry of Object.values(loaded.credentials)) if (!/^[\w-]+\.json$/.test(entry.credential_ref)) throw new Error('local_settings_unavailable');
  if (!/^[\w-]{43}$/.test(loaded.profileKey)) throw new Error('local_settings_unavailable');
  // Only validated v2 settings are retained by the runtime methods.
  let settings = loaded;
  await atomicJson(path, settings);
  /** @type {Promise<unknown>} */
  let serial = Promise.resolve();
  /** @template T @param {()=>Promise<T>} action */
  const locked = action => { const next = serial.then(action); serial = next.catch(() => {}); return next; };
  const available = () => safeStorage.isEncryptionAvailable() &&
    safeStorage.getSelectedStorageBackend?.() !== 'basic_text';
  /** @param {string} providerId */
  const key = async providerId => {
    const credential = settings.credentials[providerId]?.credential_ref;
    if (!credential) return '';
    if (!available()) throw new Error('encryption_unavailable');
    const data = /** @type {{encrypted?:string}|null} */ (await readJson(join(directories.credentials, credential), null));
    if (!data?.encrypted) throw new Error('credential_unavailable');
    return safeStorage.decryptString(Buffer.from(data.encrypted, 'base64'));
  };
  const status = () => runtimeStatus(settings, registry, presetFor, available);
  /** @param {string} providerId */
  const dependencies = providerId => providerDependencies(settings, providerId);
  /** @param {unknown} error */
  const resultError = error => ({ ok: false, error: messages[/** @type {keyof typeof messages} */ (/** @type {Error} */ (error).message)] ?? '本机操作失败，请重试。' });
  return {
    profileKey: settings.profileKey, status, dependencies,
    preferences() { return runtimePreferences(settings); },
    /** @param {unknown} input */
    saveUsage(input) { return locked(async () => {
      try {
        const aiUsage = validateAiUsage(input);
        await atomicJson(path, { ...settings, aiUsage }); settings = { ...settings, aiUsage };
        return { ok: true, status: status() };
      } catch (error) { return resultError(error); }
    }); },
    /** @param {unknown} input */
    restorePreferences(input) { return locked(async () => {
      const preferences = validatePreferences(input);
      /** @template {Preferences['main']} T @param {T} value @param {Capability} role */
      const slot = (value, role) => {
        let unsupported = false;
        try { validateSlot(value, role); } catch { unsupported = true; }
        return { ...value, connection: 'untested', ...(unsupported ? { unsupported: true } : {}) };
      };
      const next = { ...settings, main: slot(preferences.main, 'supports_main_slot'),
        lightweight: slot(preferences.lightweight, 'supports_lightweight_slot'),
        ...(preferences.aiUsage ? { aiUsage: preferences.aiUsage } : {}),
        ui: preferences.ui ?? {}, uiRestoreId: randomBytes(16).toString('hex') };
      await atomicJson(path, next); settings = next;
      return { ok: true, status: status() };
    }); },
    uiRestoreId() { return settings.uiRestoreId ?? null; },
    async provider(action = 'A') {
      const slot = requiredSlot(action);
      if (slot === 'LIGHTWEIGHT' && settings.lightweight.strategy === 'disabled') throw new Error('lightweight_disabled');
      const selected = selectedSlot(settings, slot);
      if (selected.unsupported) throw new Error('unsupported_preset');
      const preset = presetFor(selected.provider, selected.strength);
      const apiKey = await key(selected.provider);
      return { ...preset, getApiKey: () => apiKey };
    },
    /** @param {import('../ui/runtime-contract.ts').SelectRequest} input */
    configure(input) { return locked(async () => {
      try {
        if (!input || Object.keys(input).some(name => !['slot', 'strategy', 'provider', 'strength'].includes(name))) throw new Error('invalid_config');
        const next = structuredClone(settings);
        if (input.slot === 'MAIN') { next.main = { provider: input.provider, strength: input.strength, connection: 'untested' }; validateSlot(next.main, 'supports_main_slot'); }
        else if (input.slot === 'LIGHTWEIGHT' && ['follow_main', 'independent', 'disabled'].includes(input.strategy)) {
          next.lightweight = { ...next.lightweight, strategy: input.strategy };
          if (input.strategy === 'independent') { next.lightweight = { strategy: input.strategy, provider: input.provider, strength: input.strength, connection: 'untested' }; validateSlot(next.lightweight, 'supports_lightweight_slot'); }
        } else throw new Error('invalid_config');
        await atomicJson(path, next); settings = next; return { ok: true, status: status() };
      } catch (error) { return resultError(error); }
    }); },
    /** @param {import('../ui/runtime-contract.ts').SaveRequest} input */
    save(input) { return locked(async () => {
      /** @type {string|undefined} */
      let newPath;
      try {
        if (!input || Object.keys(input).some(name => !['provider', 'strength', 'key', 'slot'].includes(name)) || input.slot !== undefined && !['MAIN', 'LIGHTWEIGHT'].includes(input.slot)) throw new Error('invalid_key');
        presetFor(input.provider, input.strength);
        if (!available()) throw new Error('encryption_unavailable');
        if (typeof input.key !== 'string' || !input.key.trim() || input.key.length > 4096 || /[\r\n]/.test(input.key)) throw new Error('invalid_key');
        const name = randomBytes(16).toString('hex') + '.json';
        newPath = join(directories.credentials, name);
        await atomicJson(newPath, { encrypted: safeStorage.encryptString(input.key.trim()).toString('base64') });
        const now = new Date().toISOString();
        /** @type {import('../ui/runtime-contract.ts').LocalSettings} */
        const next = { ...settings,
          credentials: { ...settings.credentials, [input.provider]: { credential_ref: name,
            configured_at: settings.credentials[input.provider]?.configured_at ?? now, updated_at: now } } };
        if (input.slot === 'LIGHTWEIGHT') { next.lightweight = { strategy: 'independent', provider: input.provider, strength: input.strength, connection: 'untested' }; validateSlot(next.lightweight, 'supports_lightweight_slot'); }
        else { next.main = { provider: input.provider, strength: input.strength, connection: 'untested' }; validateSlot(next.main, 'supports_main_slot'); }
        if (next.lightweight.provider === input.provider) next.lightweight = { ...next.lightweight, connection: 'untested' };
        if (next.main.provider === input.provider) next.main = { ...next.main, connection: 'untested' };
        await atomicJson(path, next);
        const old = settings.credentials[input.provider]?.credential_ref; settings = next;
        if (old) await import('node:fs/promises').then(fs => fs.rm(join(directories.credentials, old), { force: true })).catch(() => {});
        return { ok: true, status: status() };
      } catch (error) {
        if (newPath) await import('node:fs/promises').then(fs => fs.rm(/** @type {string} */ (newPath), { force: true })).catch(() => {});
        return resultError(error);
      }
    }); },
    delete(providerId = settings.main.provider) { return locked(async () => {
      if (!registry.some(item => item.id === providerId)) return resultError(new Error('invalid_config'));
      const reference = settings.credentials[providerId]?.credential_ref;
      const oldPath = reference && join(directories.credentials, reference);
      const retired = oldPath && oldPath + '.retired';
      let moved = false, committed = false;
      try {
        if (oldPath) { await rename(oldPath, retired); moved = true; }
        const next = structuredClone(settings); delete next.credentials[providerId];
        if (next.main.provider === providerId) next.main.connection = 'untested';
        if (next.lightweight.provider === providerId) next.lightweight.connection = 'untested';
        await atomicJson(path, next); settings = next; committed = true;
        if (retired) await rm(retired, { force: true }).catch(() => {});
        return { ok: true, status: status() };
      } catch (error) {
        if (moved && !committed) await rename(retired, oldPath).catch(() => {});
        return resultError(error);
      }
    }); },
    async test() { return { ok: status().configured, category: status().configured ? 'configured' : 'not_configured', status: status() }; },
  };
}
