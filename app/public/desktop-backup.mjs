// @ts-check
import {watchActionFeedback} from './action-feedback.mjs';
import {processingFeedback} from './processing-feedback.mjs';
import {connectBackupPanel} from './appearance-page.mjs';
import {dialogCopy} from './dialog-copy.mjs';
import {createDrawer} from './workbench-drawer.mjs';

/** @param {HTMLElement} root @param {import('../../ui/src/BackupController').BackupBridge} [api] */
export function renderDesktopBackup(root, api = /** @type {typeof window & {desktopAPI:{backup:import('../../ui/src/BackupController').BackupBridge}}} */ (window).desktopAPI.backup) {
  return connectBackupPanel(root, api, {watchActionFeedback, processingFeedback, dialogCopy, createDrawer});
}
