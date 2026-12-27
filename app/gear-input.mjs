// @ts-check
import {validSearchFilters} from './verified-search-filters.mjs';
import {optionalSearchBound} from './source-search-budget.mjs';

/** @typedef {import('../ui/src/gear-contract').GearUpdate} GearUpdate */
/** @param {unknown} value */
const positive = value => typeof value === 'string' && /^0*[1-9][0-9]*$/.test(value);
/** @param {unknown} value */
const flag = value => typeof value === 'boolean';

// The list limit accepts digit strings, even where days and token limits require
// safe integers. An empty match limit still differs from an empty search limit.
/** @type {Record<string,(value:unknown)=>boolean>} */
const rules = {
  searchFilters:validSearchFilters,
  searchFiltersEnabled:flag,
  searchDeadlineEnabled:flag,
  searchRegionEnabled:flag,
  sourceSearchTokenBudget:optionalSearchBound,
  searchLimit:value=>value===''||positive(value),
  searchDays:optionalSearchBound,
  searchDaysEnabled:flag,
  resumeMatchLimit:positive,
  reassess:flag,
};

/** @param {unknown} input @returns {{kind:'pin',pin:{id:string,pinned:boolean}}|{kind:'preferences',patch:GearUpdate}} */
export function checkGearInput(input) {
  if (input && Object.keys(input).length===1 && Object.hasOwn(input,'sourcePin')) {
    const pin=/** @type {{sourcePin:{id?:unknown,pinned?:unknown}}} */(input).sourcePin;
    if(!pin||Object.keys(pin).sort().join()!=='id,pinned'||typeof pin.pinned!=='boolean'||
      typeof pin.id!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9_:.-]{0,199}$/.test(pin.id))throw Error('invalid_gear_preferences');
    return {kind:'pin',pin:/** @type {{id:string,pinned:boolean}} */(pin)};
  }
  if (!input || Array.isArray(input) || typeof input !== 'object' || !Object.keys(input).length ||
      Object.entries(input).some(([name,value])=>!Object.hasOwn(rules,name)||!rules[name](value))) {
    throw Error('invalid_gear_preferences');
  }
  return {kind:'preferences',patch:/** @type {GearUpdate} */ (input)};
}
