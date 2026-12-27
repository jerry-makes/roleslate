// @ts-check
import {selectedSlot} from './routing.mjs';

/**
 * @typedef {import('../ui/backup-contract.ts').BackupPreferences} Preferences
 * @typedef {Preferences['main'] & {unsupported?: boolean, connection: string}} Slot
 * @typedef {{
 *   main: Slot,
 *   lightweight: Slot & Preferences['lightweight'],
 *   aiUsage: NonNullable<Preferences['aiUsage']>,
 *   ui?: Preferences['ui'],
 *   credentials: Record<string,unknown>
 * }} State
 * @typedef {{id:string,display_name?:string}} ProviderLabel
 */

/**
 * Only project the configured flag. Keep all file operations, validation and
 * provider calls in the runtime; the view does not retain a settings snapshot.
 * @template {ProviderLabel} Provider
 * @param {State} settings
 * @param {readonly Provider[]} registry
 * @param {(id:string,strength:Slot['strength'])=>{model:string}} presetFor
 * @param {()=>boolean} available
 */
export function runtimeStatus(settings, registry, presetFor, available) {
  /** @param {Slot} slot */
  function describe(slot) {
    const {provider, strength, unsupported} = slot;
    return {
      provider,
      providerName: registry.find(item => item.id === provider)?.display_name ?? provider,
      strength,
      model: unsupported ? null : presetFor(provider, strength).model,
      available: !unsupported,
      configured: !unsupported && !!settings.credentials[provider],
      connection: unsupported ? 'unsupported' : slot.connection,
    };
  }

  const {strategy} = settings.lightweight;
  return {
    ...describe(settings.main),
    main: describe(settings.main),
    aiUsage: {...settings.aiUsage},
    lightweight: strategy === 'disabled'
      ? {strategy, configured:false}
      : {strategy, ...describe(selectedSlot(settings, 'LIGHTWEIGHT'))},
    encryptionAvailable: available(),
    providers: registry,
    version: null,
  };
}

/** @param {State} settings @param {string} providerId */
export function providerDependencies(settings, providerId) {
  /** @type {import('./routing.mjs').TaskSlot[]} */
  const slots = ['MAIN'];
  if (settings.lightweight.strategy !== 'disabled') slots.push('LIGHTWEIGHT');
  return slots.filter(slot => selectedSlot(settings, slot).provider === providerId);
}

/**
 * A followed or disabled lightweight slot still has its own saved choice.
 * Backups need that choice, not the effective slot used for a request.
 * @param {State} settings
 * @returns {Preferences}
 */
export function runtimePreferences(settings) {
  const {main, lightweight, aiUsage, ui} = settings;
  return {
    main: {provider:main.provider, strength:main.strength},
    lightweight: {
      strategy: lightweight.strategy,
      provider: lightweight.provider,
      strength: lightweight.strength,
    },
    aiUsage: {...aiUsage},
    ui: ui ?? {},
  };
}
