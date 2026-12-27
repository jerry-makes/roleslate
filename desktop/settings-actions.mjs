// @ts-check
/** @typedef {Pick<Awaited<ReturnType<typeof import('./update-policy.mjs').createUpdatePolicy>>,
 * 'status'|'check'|'setAutoDownload'|'apply'|'defer'|'installReady'>} Policy */
/** @typedef {Pick<Awaited<ReturnType<typeof import('./system-behavior.mjs').desktopBehavior>>,
 * 'preferences'|'save'>} Preferences */

/**
 * Lifecycle methods and
 * native objects remain owned by the main process, never exposed over IPC.
 * @param {{system:Preferences, updatePolicy:Policy, packageMetadata:{version:string}}} services
 * @returns {import('../ui/desktop-contract').SettingsChannels}
 */
export function settingsActions({system,updatePolicy,packageMetadata}) {
  return {
    'update-status':updatePolicy.status,
    'update-check':updatePolicy.check,
    'update-auto-download':updatePolicy.setAutoDownload,
    'update-apply':updatePolicy.apply,
    'update-defer':updatePolicy.defer,
    'update-install-ready':updatePolicy.installReady,
    'system-preferences':system.preferences,
    'system-save':input=>system.save(input),
    'system-info':()=>({
      version:packageMetadata.version,platform:process.platform,
      electron:process.versions.electron,chromium:process.versions.chrome,
    }),
  };
}
