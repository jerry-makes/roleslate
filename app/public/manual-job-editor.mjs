// @ts-check
import {taskDialog} from './task-dialog.mjs';
import {mountManualJobEditor} from './appearance-page.mjs';

/** @param {Parameters<typeof mountManualJobEditor>[0]} options */
export function manualJobEditor(options) {
  return mountManualJobEditor(options,taskDialog);
}
