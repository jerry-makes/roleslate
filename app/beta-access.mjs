import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

const positiveInteger = (value, name) => {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) throw new Error(`Invalid ${name}`);
  return parsed;
};

export function readBetaConfig(env = process.env) {
  if (typeof env.BETA_ACCESS_CODE !== "string" || env.BETA_ACCESS_CODE.trim().length < 16) {
    throw new Error("BETA_ACCESS_CODE must be configured with at least 16 non-whitespace characters");
  }
  if (env.BETA_ALLOW_INSECURE_LOCALHOST && !["true", "false"].includes(env.BETA_ALLOW_INSECURE_LOCALHOST)) {
    throw new Error("Invalid BETA_ALLOW_INSECURE_LOCALHOST");
  }
  return {
    accessCode: env.BETA_ACCESS_CODE,
    ttlSeconds: positiveInteger(env.BETA_SESSION_TTL_SECONDS, "BETA_SESSION_TTL_SECONDS"),
    windowSeconds: positiveInteger(env.BETA_RATE_LIMIT_WINDOW_SECONDS, "BETA_RATE_LIMIT_WINDOW_SECONDS"),
    maxRequests: positiveInteger(env.BETA_RATE_LIMIT_MAX, "BETA_RATE_LIMIT_MAX"),
    allowInsecureLocalhost: env.BETA_ALLOW_INSECURE_LOCALHOST === "true",
  };
}

const digest = (text) => createHash("sha256").update(text).digest();
const isLoopback = (address) => ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(address);
const isLocalHost = (host = "") => /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host);
const cookieToken = (header = "") => {
  const field = header.split(";").map((part) => part.trim()).find((part) => part.startsWith("beta_session="));
  return field?.slice("beta_session=".length) ?? null;
};

export function createBetaAccess(config, now = Date.now) {
  const { accessCode, ttlSeconds, windowSeconds, maxRequests, allowInsecureLocalhost } = config;
  if (typeof accessCode !== "string" || accessCode.trim().length < 16 ||
      ![ttlSeconds, windowSeconds, maxRequests].every((value) => Number.isSafeInteger(value) && value > 0)) {
    throw new Error("Invalid Beta access configuration");
  }
  const expected = digest(accessCode);
  const sessions = new Map();
  const prune = () => {
    for (const [token, state] of sessions) if (state.expiresAt <= now()) sessions.delete(token);
  };
  const get = (header) => {
    prune();
    const token = cookieToken(header);
    return token && sessions.has(token) ? { token, state: sessions.get(token) } : null;
  };
  return {
    issue(code, request) {
      prune();
      if (typeof code !== "string" || !timingSafeEqual(digest(code), expected)) return null;
      const token = randomBytes(32).toString("base64url");
      sessions.set(token, { expiresAt: now() + ttlSeconds * 1000, windowStart: now(), used: 0 });
      const secure = !(allowInsecureLocalhost && isLoopback(request.socket.remoteAddress) &&
        isLocalHost(request.headers.host));
      return { cookie: `beta_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${ttlSeconds}` +
        (secure ? "; Secure" : ""), expiresInSeconds: ttlSeconds };
    },
    authenticate(header) { return get(header); },
    allowPaid(header) {
      const current = get(header);
      if (!current) return false;
      const state = current.state;
      if (now() - state.windowStart >= windowSeconds * 1000) {
        state.windowStart = now(); state.used = 0;
      }
      if (state.used >= maxRequests) return false;
      state.used++;
      return true;
    },
    activeSessions() { prune(); return sessions.size; },
  };
}
