// @ts-check
import {createUpdateCard} from './appearance-page.mjs';
import {comparePoolAnnouncements,comparePoolMetrics,validatePoolUpdateHistory} from './pool-update-statistics.mjs';
import {createPoolSyncPanel} from './pool-sync-panel.mjs';
import {setNotificationView} from './notification-center.mjs';
import {anchoredPopover,dropdownChevron} from './ui-surfaces.mjs';

/** @param {Parameters<typeof createUpdateCard>[0]} options */
export function installPoolUpdateCard(options) {
  return createUpdateCard(options, {
    createPoolSyncPanel, setNotificationView, anchoredPopover, dropdownChevron,
    comparePoolMetrics, comparePoolAnnouncements, validatePoolUpdateHistory
  });
}
