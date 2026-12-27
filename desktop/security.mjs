// @ts-check
import { timingSafeEqual } from 'node:crypto';
export const windowPreferences = Object.freeze({ nodeIntegration: false, contextIsolation: true,
  sandbox: true, webSecurity: true });
export const desktopCsp = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'";
/** @param {Pick<import("node:http").IncomingMessage,"headers">} request @param {string} origin @param {string} token */
export function requestAllowed(request, origin, token) {
  if (request.headers.host !== new URL(origin).host ||
      request.headers.origin && request.headers.origin !== origin ||
      request.headers['sec-fetch-site'] === 'cross-site') return false;
  const provided = (request.headers.cookie ?? '').split(';').map(item => item.trim())
    .find(item => item.startsWith('desktop_session='))?.slice(16) ?? '';
  return Buffer.byteLength(provided) === Buffer.byteLength(token) && timingSafeEqual(Buffer.from(provided), Buffer.from(token));
}
/** @param {string} url */
export function externalUrl(url) {
  try { const parsed = new URL(url); return ['https:', 'http:'].includes(parsed.protocol) && !parsed.username && !parsed.password; }
  catch { return false; }
}
/** @param {import("electron").IpcMainInvokeEvent | import("electron").IpcMainEvent} event @param {string} origin @param {import("electron").WebContents} contents */
export function trustedSender(event, origin, contents) {
  return event.sender === contents && event.senderFrame === contents.mainFrame &&
    new URL(event.senderFrame.url).origin === origin;
}
