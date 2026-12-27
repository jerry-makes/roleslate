// @ts-check
// The renderer and local service share names only. HTTP method, validation
// and write authorization still belong to the request handler.
export const workbenchRoute = Object.freeze(/** @type {const} */ ({
  view: '',
  notifications: '/notifications',
  history: '/history',
  summaryPage: '/summary-page',
  connectionProgress: '/connection-progress',
  association: '/mail/association',
  mail: '/mail',
  notificationSettings: '/notifications/settings',
  inView: '/notifications/in-view',
  disposition: '/notifications/disposition',
  syncOnOpen: '/account/sync-on-open',
  saveAccount: '/account/save',
  connect: '/account/connect',
  testAccount: '/account/test',
  syncLimit: '/account/sync-limit',
  removeAccount: '/account/remove',
  sync: '/sync',
  paste: '/mail/paste',
  mailBody: '/mail/body',
  stopMail: '/mail-stop',
  run: '/run',
  stop: '/stop',
  preview: '/preview',
  action: '/action'
}));

const base = '/api/profile/workbench';
export const workbenchUrl = Object.freeze(
  /** @type {Record<keyof typeof workbenchRoute, string>} */ (
    Object.fromEntries(Object.entries(workbenchRoute).map(([key, path]) => [key, base + path]))
  )
);
