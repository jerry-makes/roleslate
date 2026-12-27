// @ts-check
import {experienceKinds} from './public/profile-content.mjs';

// The two consumers have different historical iteration orders. A new profile
// category must not opt itself into either selection policy.
/** @param {(keyof typeof experienceKinds)[]} order @returns {Record<string,string>} */
export function materialLabels(order) {
  return Object.fromEntries(order.map(kind=>[kind,experienceKinds[kind]]));
}
