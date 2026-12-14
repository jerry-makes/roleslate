import { chromium } from "playwright-core";
import { parseJobSource, readPublicPage, resolveSourceTarget } from "./job-source.mjs";

export function createJobBrowserReader({ resolve, read = readPublicPage, timeoutMs = 15000, maxBytes = 512000,
  launch = () => chromium.launch({ channel: "msedge", headless: true,
    proxy: { server: "http://127.0.0.1:9", bypass: "<-loopback>" },
    args: ["--disable-background-networking", "--force-webrtc-ip-handling-policy=disable_non_proxied_udp", "--js-flags=--max-old-space-size=128"] }) } = {}) {
  return async (url) => {
    // Validate before browser creation; every intercepted resource is resolved and pinned independently.
    let browser, context, timer, total = 0, count = 0, blocked = false;
    const signal = AbortSignal.timeout(timeoutMs);
    try {
      const work = async () => {
        await resolveSourceTarget(url, resolve);
        browser = await launch();
        if (signal.aborted) { await browser.close(); throw new Error("source_timeout"); }
        context = await browser.newContext({ serviceWorkers: "block", acceptDownloads: false });
        if (signal.aborted) { await context.close(); throw new Error("source_timeout"); }
        await context.routeWebSocket("**/*", (socket) => socket.close());
        await context.route("**/*", async (route) => {
          const request = route.request();
          try {
            if (signal.aborted || request.method() !== "GET" || ++count > 30 || ["image", "media", "font"].includes(request.resourceType())) return route.abort();
            const target = await resolveSourceTarget(request.url(), resolve);
            const output = await read(target, { signal, maxBytes: Math.min(maxBytes, 2_000_000 - total), resource: true });
            if (output.status >= 300 && output.status < 400 && output.location) {
              await resolveSourceTarget(new URL(output.location, request.url()).href, resolve);
              await route.fulfill({ status: output.status, headers: { location: new URL(output.location, request.url()).href } }); return;
            }
            if (output.status !== 200) { if (request.isNavigationRequest()) blocked = true; return route.abort(); }
            total += Buffer.byteLength(output.text);
            if (total > 2_000_000) return route.abort();
            // No Set-Cookie/authentication state is copied into this isolated browser.
            await route.fulfill({ status: 200, contentType: output.type, body: output.text });
          } catch { if (request.isNavigationRequest()) blocked = true; await route.abort().catch(() => {}); }
        });
        const page = await context.newPage();
        context.on("page", (extra) => { if (extra !== page) extra.close().catch(() => {}); });
        await page.goto(url, { waitUntil: "domcontentloaded", timeout: timeoutMs });
        await page.waitForLoadState("networkidle", { timeout: Math.min(3000, timeoutMs) }).catch(() => {});
        const raw = await page.content();
        if (blocked || Buffer.byteLength(raw) > maxBytes || /(?:cf-chl-|challenge-platform|captcha-container|g-recaptcha|h-captcha)/i.test(raw)) throw new Error("SOURCE_REQUIRES_MANUAL_IMPORT");
        // Rendered DOM only; scripts are not treated as job text.
        const result = parseJobSource(raw, "text/html", page.url());
        return { ...result, extraction: `browser_${result.extraction}` };
      };
      return await Promise.race([work(), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("source_timeout")), timeoutMs); })]);
    } finally {
      clearTimeout(timer); await context?.close().catch(() => {}); await browser?.close().catch(() => {});
    }
  };
}
