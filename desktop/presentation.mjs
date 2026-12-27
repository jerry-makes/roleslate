// @ts-check
import {readFile, writeFile, mkdir, rename, stat, unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {defaults,isPointerMode,isSidebarMode,isColorMode,isAccent} from '../app/public/presentation-values.mjs';
import {randomUUID} from 'node:crypto';

/** @typedef {import('../ui/src/presentation.ts').Presentation} Presentation */

/** @param {unknown} value @returns {Presentation} */
export function validatePresentation(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some(key => !Object.hasOwn(defaults, key) &&
        !['defaultAccent', 'sidebarMode', 'treeFolded', 'pointerMode'].includes(key)))
    throw Error('invalid_presentation_preferences');
  if ('pointerMode' in value &&
      !isPointerMode(value.pointerMode))
    throw Error('invalid_presentation_preferences');
  if (('sidebarMode' in value &&
       !isSidebarMode(value.sidebarMode)) ||
      ('treeFolded' in value && typeof value.treeFolded !== 'boolean'))
    throw Error('invalid_presentation_preferences');

  const result = {...defaults, ...value};
  if (!['compact', 'standard', 'large'].includes(result.fontSize) ||
      typeof result.reduceMotion !== 'boolean' ||
      !isColorMode(result.colorMode) || !isAccent(result.accent) ||
      ('defaultAccent' in result && typeof result.defaultAccent !== 'boolean'))
    throw Error('invalid_presentation_preferences');
  return {...result, fontSize:defaults.fontSize};
}

/** @param {string} directory */
export async function createPresentationStore(directory) {
  const path = join(directory, 'presentation-v1.json');
  let initial = {...defaults};
  try {
    if ((await stat(path)).size <= 4096) {
      const stored = JSON.parse(await readFile(path, 'utf8'));
      if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
        delete stored.interfaceStyle;
        delete stored.wallpaper;
      }
      initial = validatePresentation(stored);
    }
  } catch {}

  /** @type {Promise<unknown>} */
  let queue = Promise.resolve();
  return {
    initial,
    /** @param {unknown} input */
    save(input) {
      const value = validatePresentation(input);
      const operation = queue.then(async () => {
        await mkdir(directory, {recursive:true, mode:0o700});
        const temporary = join(directory, 'presentation-' + randomUUID() + '.tmp');
        try {
          await writeFile(temporary, JSON.stringify(value), {mode:0o600, flag:'wx'});
          await rename(temporary, path);
        } catch (error) {
          await unlink(temporary).catch(() => {});
          throw error;
        }
        return {ok:true};
      });
      queue = operation.catch(() => {});
      return operation;
    }
  };
}

/**
 * @param {Pick<Presentation, 'accent' | 'defaultAccent'>} pref
 * @param {boolean} dark
 */
export function windowThemeColor(pref, dark) {
  const selected = pref.defaultAccent === true ? 'purple' : pref.accent;
  const hex = /** @type {Record<string, string|null>} */ ({
    purple:pref.defaultAccent === false ? '#6351a3' : null, blue:'#2456a8', teal:'#14665d'
  })[selected] ?? selected;
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return dark ? '#171b24' : '#f5f4f8';
  const neutral = dark ? [17, 21, 27] : [253, 253, 254], weight = dark ? 0.08 : 0.04;
  return '#' + neutral.map((c, i) =>
    Math.round(c * (1 - weight) + parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) * weight)
      .toString(16).padStart(2, '0')).join('');
}
