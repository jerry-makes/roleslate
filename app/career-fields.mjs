// @ts-check
import {NOTE_ICONS,NOTE_NAME_LIMIT,noteDefaults} from './note-contract.mjs';

/** @returns {never} */
export function fail(){throw Error('invalid_career_input');}

/** @param {unknown} value @param {number} max */
export function text(value,max,required=false){
  if(typeof value!=='string'||value.length>max||required&&!value.trim())fail();
  return value.trim();
}

/** @param {unknown} value */
export const stamp=value=>typeof value==='string'&&Number.isFinite(Date.parse(value));

/** @param {unknown} value */
export function due(value){
  if(!value)return null;
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{3})?)?(?:Z|[+-]\d{2}:\d{2})?)?$/.test(value)
    ||!stamp(value)||new Date(value.slice(0,10)+'T00:00:00Z').toISOString().slice(0,10)!==value.slice(0,10))fail();
  return value;
}

/** @param {unknown} value @param {string[]} keys @returns {value is Record<string,unknown>} */
function only(value,keys){
  return !!value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).every(k=>keys.includes(k));
}

/** @param {unknown} input @returns {import('./note-contract.mjs').NoteAppearance} */
export function noteAppearance(input={}){
  if(!only(input,['name','icon','x','y','width','height','expanded','pinned','positionFixed','scope','owner']))fail();
  /** @type {Record<string,unknown>} */
  const value={...noteDefaults,...input};
  if(value.name!==undefined)value.name=text(value.name,NOTE_NAME_LIMIT,true);
  if(!NOTE_ICONS.some(key=>key===value.icon)||!(value.scope==='global'||value.scope==='job'))fail();
  for(const coord of [value.x,value.y]){
    if(typeof coord!=='number'||!Number.isFinite(coord)||coord<0||coord>1)fail();
  }
  for(const flag of [value.expanded,value.pinned,value.positionFixed]){
    if(typeof flag!=='boolean')fail();
  }
  for(const size of [value.width,value.height]){
    if(size!==undefined&&(typeof size!=='number'||!Number.isSafeInteger(size)||size<1))fail();
  }
  if(value.owner!==undefined){
    const o=value.owner;
    if(!only(o,['page','dialog','objectId'])||typeof o.page!=='string'||o.page.length>160||!/^\/[a-zA-Z0-9/_-]*$/.test(o.page))fail();
    if(o.dialog!==undefined||o.objectId!==undefined){
      text(o.dialog,80,true);
      text(o.objectId,300,true);
    }
  }
  return /** @type {import('./note-contract.mjs').NoteAppearance} */ (value);
}
