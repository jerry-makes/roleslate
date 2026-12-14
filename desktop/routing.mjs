// Existing semantic actions are always MAIN. Helper classes are contract fixtures,
// not executable discovery features. Unknown actions fail closed.
export const taskSlots = Object.freeze({
  A: 'MAIN', B: 'MAIN', B2: 'MAIN', X: 'MAIN', R: 'MAIN', E: 'MAIN', F: 'MAIN',
  JOB_FIELD_NORMALIZATION: 'LIGHTWEIGHT', JOB_SIMPLE_CLASSIFICATION: 'LIGHTWEIGHT',
  JOB_SEMANTIC_DEDUPE: 'LIGHTWEIGHT', JOB_SIMPLE_SUMMARY: 'LIGHTWEIGHT',
});
export function requiredSlot(action) {
  const slot = Object.hasOwn(taskSlots, action) && taskSlots[action];
  if (!slot) throw new Error('unsupported_task');
  return slot;
}
