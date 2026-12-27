// @ts-check
// Existing semantic actions are always MAIN. Helper classes are contract fixtures,
// not executable discovery features. Unknown actions fail closed.
export const taskSlots = Object.freeze({
  A: 'MAIN', B: 'MAIN', B2: 'MAIN', X: 'MAIN', R: 'MAIN', E: 'MAIN', F: 'MAIN',
  JOB_FIELD_NORMALIZATION: 'LIGHTWEIGHT', JOB_SIMPLE_CLASSIFICATION: 'LIGHTWEIGHT',
  JOB_SEMANTIC_DEDUPE: 'LIGHTWEIGHT', JOB_SIMPLE_SUMMARY: 'LIGHTWEIGHT',
});
/**
 * @typedef {typeof taskSlots[keyof typeof taskSlots]} TaskSlot
 * @param {string} action
 * @returns {TaskSlot}
 */
export function requiredSlot(action) {
  const slot = Object.hasOwn(taskSlots, action) && taskSlots[/** @type {keyof typeof taskSlots} */ (action)];
  if (!slot) throw new Error('unsupported_task');
  return slot;
}

/**
 * Share the effective slot rule across status, dependency reporting and
 * request selection. The caller owns the disabled-task check.
 * @template Main
 * @template {{strategy:string}} Lightweight
 * @param {{main:Main,lightweight:Lightweight}} settings
 * @param {TaskSlot} slot
 * @returns {Main | Lightweight}
 */
export function selectedSlot(settings, slot) {
  return slot === 'MAIN' || settings.lightweight.strategy === 'follow_main'
    ? settings.main : settings.lightweight;
}
