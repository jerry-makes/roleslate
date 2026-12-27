// @ts-check
/** @typedef {import('../../ui/src/presentation.ts').Presentation} Presentation */

// Evaluate on use so the desktop can share presentation values without a DOM.
export const prefersReducedMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches||document.documentElement.dataset.reduceMotion==='true';

export const presentationKey = 'career-presentation-v1';
/** @type {Readonly<Presentation>} */
export const defaults = Object.freeze({
  fontSize:'compact', reduceMotion:false, colorMode:'light', accent:'purple'
});

/** @param {unknown} value @returns {value is Presentation['colorMode']} */
export const isColorMode = value => value === 'light' || value === 'dark' || value === 'system';
/** @param {unknown} value @returns {value is NonNullable<Presentation['pointerMode']>} */
export const isPointerMode = value => value === 'theme' || value === 'system';
/** @param {unknown} value @returns {value is NonNullable<Presentation['sidebarMode']>} */
export const isSidebarMode = value => value === 'tree' || value === 'areas';
/** @param {unknown} value @returns {value is 'purple'|'blue'|'teal'} */
const isPreset = value => value === 'purple' || value === 'blue' || value === 'teal';
/** @param {unknown} value @returns {value is `#${string}`} */
const isCustom = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
/** @param {unknown} value @returns {value is string} */
export const isAccent = value => isPreset(value) || isCustom(value);

// The renderer tolerates incomplete legacy storage. Desktop writes validate
// the original object independently and must never use this fallback.
/** @param {Partial<Record<keyof Presentation, unknown>>} p @returns {Presentation} */
export function presentationSnapshot(p) {
  return {
    fontSize:defaults.fontSize,
    reduceMotion:p.reduceMotion === true,
    colorMode:isColorMode(p.colorMode) ? p.colorMode : defaults.colorMode,
    accent:isAccent(p.accent) ? p.accent : defaults.accent,
    ...(isPointerMode(p.pointerMode) ? {pointerMode:p.pointerMode} : {}),
    ...(isSidebarMode(p.sidebarMode) ? {sidebarMode:p.sidebarMode} : {}),
    ...(typeof p.treeFolded === 'boolean' ? {treeFolded:p.treeFolded} : {}),
    ...(typeof p.defaultAccent === 'boolean' ? {defaultAccent:p.defaultAccent} : {})
  };
}

/** @param {Partial<Record<keyof Presentation,unknown>>} p @param {HTMLElement} root @param {()=>boolean} systemDark */
export function applyAttributes(p, root, systemDark) {
  const mode = isColorMode(p.colorMode) ? p.colorMode : defaults.colorMode;
  const dark = mode === 'dark' || (mode === 'system' && systemDark());
  if (root.dataset.roadmapPractice === undefined) {
    root.dataset.pointerMode = p.pointerMode === 'system' ? 'system' : 'theme';
  }
  root.dataset.fontSize = defaults.fontSize;
  root.dataset.colorMode = dark ? 'dark' : 'light';
  root.dataset.colorPreference = mode;
  root.dataset.theme = dark ? 'dark' : 'white';
  const accent = p.defaultAccent === true ? defaults.accent : p.accent;
  root.toggleAttribute('data-picked-purple', p.defaultAccent === false && accent === 'purple');
  if (isCustom(accent)) {
    root.dataset.accent = 'custom';
    root.style.setProperty('--user-accent', accent);
  } else {
    root.dataset.accent = isPreset(accent) ? accent : defaults.accent;
    root.style.removeProperty('--user-accent');
  }
  root.dataset.reduceMotion = String(p.reduceMotion === true);
}
