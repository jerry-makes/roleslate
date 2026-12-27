// @ts-check
import {join} from 'node:path';
import {buildSupportBundle} from '../app/public/support-bundle.mjs';
import {checkedSupportReport, supportHandoffNote, supportExportFile} from '../app/public/support-diagnostics.mjs';

/** @typedef {ReturnType<typeof import('./settings-log-files.mjs').createSettingsLogFiles>} SettingsLogs */
/** @typedef {{
 *   app:{getVersion():string}, runtime:{profileKey:string, status():{
 *     provider?:unknown, strength?:unknown, model?:unknown, configured?:unknown,
 *     connection?:unknown, main?:unknown, lightweight?:unknown
 *   }},
 *   store:{storageDiagnostics(key:string):Promise<object>}, server:{listening:boolean},
 *   backup():{data_schema_version:unknown, last_backup_at:unknown, last_migration:unknown},
 *   error():unknown, clipboard:{writeText(value:string):void}, settingsLogs:SettingsLogs,
 *   window:unknown, fileDialogs:{showSaveDialog(window:unknown, options:{
 *     title:string, defaultPath:string, filters:{name:string, extensions:string[]}[]
 *   }):Promise<{canceled:boolean, filePath:string}>},
 *   generatedFiles:{folder(name:string):Promise<string>},
 *   writeFile(path:string, content:string|Uint8Array, options:{mode:number}):Promise<void>
 * }} Host */

/**
 * The main process owns paths, dialogs, the clipboard and the raw storage snapshot.
 * Keep report validation ahead of any clipboard or file-dialog operation.
 * @param {Host} host
 * @returns {import('../ui/desktop-contract').SupportActions}
 */
export function supportActions(host) {
  const {runtime, store, app, server, settingsLogs, generatedFiles, fileDialogs, clipboard, writeFile} = host;
  const diagnostics = async () => ({
    ...(await store.storageDiagnostics(runtime.profileKey)),
    version: app.getVersion(), os: process.platform, node: process.versions.node, electron: process.versions.electron,
    provider: runtime.status().provider, strength: runtime.status().strength, model: runtime.status().model,
    configured: runtime.status().configured, connection: runtime.status().connection,
    main: runtime.status().main, lightweight: runtime.status().lightweight,
    localServer: server.listening ? 'running' : 'stopped', errorCategory: host.error(),
    dataSchemaVersion: host.backup().data_schema_version,
    lastBackupAt: host.backup().last_backup_at, lastMigration: host.backup().last_migration,
  });

  /** @param {string} title @param {string} folder @param {string} name @param {string} extension */
  async function choose(title, folder, name, extension) {
    return fileDialogs.showSaveDialog(host.window, {
      title, defaultPath: join(await generatedFiles.folder(folder), name),
      filters: [{name: extension.toUpperCase(), extensions: [extension]}],
    });
  }

  return {
    diagnostics,
    reports: {
      'support-copy': input => {
        const report = checkedSupportReport(input);
        clipboard.writeText(JSON.stringify(report, null, 2));
        return {ok: true};
      },
      'support-copy-note': input => {
        clipboard.writeText(supportHandoffNote(input));
        return {ok: true};
      },
      'support-export-bundle': async input => {
        const bundle = /** @type {{report?:unknown, images?:Parameters<typeof buildSupportBundle>[1]}|null} */ (input);
        const bytes = await buildSupportBundle(bundle?.report, bundle?.images);
        const selection = await choose('保存离线排障包', '排查资料', 'career-support-bundle.zip', 'zip');
        if (selection.canceled) return {canceled: true};
        await writeFile(selection.filePath, bytes, {mode: 0o600});
        return {ok: true};
      },
      'settings-log-save': settingsLogs.save,
      'settings-log-reveal': settingsLogs.reveal,
      'support-export': async input => {
        const file = supportExportFile(input);
        const selection = await choose('保存排查资料', '排查资料', file.name, file.extension);
        if (selection.canceled || !selection.filePath) return {canceled: true};
        await writeFile(selection.filePath, file.text, {mode: 0o600});
        return {ok: true};
      },
      'copy-diagnostics': async () => {
        clipboard.writeText(JSON.stringify(await diagnostics(), null, 2));
        return {ok: true};
      },
      'export-diagnostics': async () => {
        const selection = await choose('导出诊断', '导出诊断', 'desktop-diagnostics.json', 'json');
        if (selection.canceled) return {canceled: true};
        await writeFile(selection.filePath, JSON.stringify(await diagnostics(), null, 2), {mode: 0o600});
        return {ok: true};
      },
    },
  };
}
