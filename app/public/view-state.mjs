// @ts-check
// Per-tab presentation state only. No business records or authorization are stored here.
const key='career-view-state-v1';
/** @param {string} name @returns {Record<string,unknown>} */
export function readViewState(name){try{const all=JSON.parse(sessionStorage.getItem(key)||'{}'),value=all?.[name];return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}catch{return {};}}
/** @param {string} name @param {Record<string,unknown>} patch */
export function writeViewState(name,patch){try{const all=JSON.parse(sessionStorage.getItem(key)||'{}');const next=all&&typeof all==='object'&&!Array.isArray(all)?all:{};next[name]={...readViewState(name),...patch};sessionStorage.setItem(key,JSON.stringify(next));return true;}catch{return false;}}
