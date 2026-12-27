// @ts-check
import {join} from 'node:path';
import {initialWindowSize, normalMinimum} from './window-placement.mjs';
import {windowPreferences} from './security.mjs';

/** @typedef {{appId?:string, title?:string}} Identity */
// Launcher and data identity deliberately remain independent of the visible title.
/** @param {Identity | null | undefined} profile */
export function workbenchTitle(profile) {
  return profile?.title ?? 'RoleSlate 求职工作台';
}

/**
 * @typedef {object} WindowLaunch
 * @property {string} here
 * @property {string} displayTitle
 * @property {ReturnType<typeof import('./window-lifecycle.mjs').openingBounds>} initialBounds
 * @property {string} backgroundColor
 * @property {import('electron').Session} session
 * @property {boolean} pinnedSidebar
 * @property {boolean} roadmapTutorial
 * @property {boolean} roadmapSeen
 * @property {boolean} roadmapPracticeAvailable
 * @property {string[]} tours
 * @property {import('../ui/src/presentation.ts').Presentation} presentation
 */

/** @param {WindowLaunch} options @returns {import('electron').BrowserWindowConstructorOptions} */
export function workbenchWindowOptions({
  here, displayTitle, initialBounds, backgroundColor, session, pinnedSidebar,
  roadmapTutorial, roadmapSeen, roadmapPracticeAvailable, tours, presentation
}) {
  return {
    ...initialWindowSize, ...normalMinimum, ...initialBounds, show:false,
    backgroundColor,
    title: displayTitle, icon: join(here, 'assets', 'icon.png'),
    webPreferences: {
      ...windowPreferences, preload:join(here, 'preload.cjs'), session,
      additionalArguments:[
        ...(pinnedSidebar ? ['--career-pinned-sidebar'] : []),
        ...(roadmapTutorial ? ['--career-roadmap=' + (roadmapSeen ? 'seen' : 'new')] : []),
        ...(roadmapPracticeAvailable ? ['--career-roadmap-practice'] : []),
        '--career-tours=' + tours.join(','),
        '--career-presentation=' + encodeURIComponent(JSON.stringify(presentation))
      ]
    }
  };
}
