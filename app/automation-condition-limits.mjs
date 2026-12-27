// @ts-check
import {JOB_POOL_CAPACITY} from './public/job-pool-capacity.mjs';

// Shared by the form controls and the service. A newly created reminder starts
// at 3 in the editor. An existing plan with no stored window still means 7.
export const limits = Object.freeze({
  queryLength:120,
  count:JOB_POOL_CAPACITY,
  defaultSearch:10,
  lookback:Object.freeze({min:1,max:90,fallback:7}),
  reminder:Object.freeze({min:0,max:90,fallback:7,initial:3}),
  stale:Object.freeze({min:1,max:365,fallback:7})
});

export const defaultNotifications = Object.freeze(['interview','written_test','assessment','offer']);
export const notifications = Object.freeze([...defaultNotifications,'screening','applied','rejection','recruitment']);
