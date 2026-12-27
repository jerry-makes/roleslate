// @ts-check
import {createProgressPanel} from './appearance-page.mjs';
import {poolElapsedText, poolProgressMetricLabels, poolProgressMetricText, poolProgressStage, poolProgressValues} from './pool-progress.mjs';
export {installProgressPanelDrag} from './appearance-page.mjs';

/** @param {Parameters<typeof createProgressPanel>[0]} channels */
export function createPoolSyncPanel(channels) {
  return createProgressPanel(channels, {
    stage: poolProgressStage, elapsed: poolElapsedText, values: poolProgressValues,
    labels: poolProgressMetricLabels, text: poolProgressMetricText
  });
}
