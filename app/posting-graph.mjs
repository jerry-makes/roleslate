// @ts-check
/** @import {Posting} from '../ui/source-transport' */

/** @param {unknown} value @returns {Posting[]} */
export function postings(value) {
  if (Array.isArray(value)) return value.flatMap(postings);
  if (!value || typeof value !== "object") return [];
  const item = /** @type {Posting} */ (value);
  return [item["@type"]].flat().includes("JobPosting") ? [item] : postings(item["@graph"]);
}
