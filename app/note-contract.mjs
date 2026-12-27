// @ts-check
// Shared by the renderer and archive validation. Only data constants and pure
// operations belong here. No DOM, filesystem or Electron imports.
export const NOTE_ICONS=/** @type {const} */ (['triangle','leaf','star','heart','bookmark']);
export const NOTE_NAME_LIMIT=160;
export const NOTE_TEXT_LIMIT=10000;
export const noteDefaults=/** @type {const} */ ({
  icon:'leaf',x:.88,y:.62,expanded:false,pinned:false,positionFixed:false,scope:'global'
});

/**
 * @typedef {typeof NOTE_ICONS[number]} NoteIcon
 * @typedef {{page:string,dialog?:string,objectId?:string}} NoteOwner
 * @typedef {{name?:string,icon:NoteIcon,x:number,y:number,width?:number,height?:number,
 *  expanded:boolean,pinned:boolean,positionFixed:boolean,scope:'global'|'job',owner?:NoteOwner}} NoteAppearance
 */

/** @param {number} index */
export function notePosition(index) {
  return {x:1-(Math.floor(index/8)%3)*.06,y:.15+(index%8)*.08};
}
