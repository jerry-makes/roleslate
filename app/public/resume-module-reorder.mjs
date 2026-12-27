// @ts-check
import {reducedSurfaceMotion} from './surface-motion.mjs';

import {bindResumeOrder} from './appearance-page.mjs';
export {cancelModuleReorder} from './appearance-page.mjs';

/** @param {Parameters<typeof bindResumeOrder>[0]} root @param {Parameters<typeof bindResumeOrder>[1]} presentation
 * @param {Parameters<typeof bindResumeOrder>[2]} commit @param {Parameters<typeof bindResumeOrder>[3]} moveEntries */
export function setupModuleReorder(root, presentation, commit, moveEntries) {
  return bindResumeOrder(root, presentation, commit, moveEntries, reducedSurfaceMotion);
}
