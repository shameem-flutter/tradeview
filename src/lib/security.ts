import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';

export interface AuthIdentity {
  id: string;
  isAdmin: boolean;
  type: 'agent' | 'admin' | 'operator';
}

interface RateBucket {
  count: number;
  resetAt: number;
}

interface SecurityStore {
  rateLimits: Map<string, RateBucket>;
  sseConnectionsByIp: Map<string, number>;
  ephemeralSessionSecret: string;
}

const globalForSec = globalThis as unknown as {
  __securityStore?: SecurityStore;
};

const secStore: SecurityStore = globalForSec.__securityStore ?? {
  rateLimits: new Map(),
  sseConnectionsByIp: new Map(),
  ephemeralSessionSecret: crypto.randomBytes(32).toString('hex'),
};

if (!globalForSec.__securityStore) {
  globalForSec.__securityStore = secStore;
}

const MAX_RATE_BUCKETS = 10_000;

function sha256Digest(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const hashA = sha256Digest(a);
  const hashB = sha256Digest(b);
  return crypto.timingSafeEqual(hashA, hashB);
}

/**
 * Parses configured API keys from server environment variables.
 * Supports:
 * - AGENT_API_KEY="secret"
 * - AGENT_API_KEYS="agentA:secretA,agentB:secretB"
 * - ADMIN_API_KEY="adminSecret"
 */
function getConfiguredAgentKeys(): { id: string; token: string; isAdmin: boolean }[] {
  const entries: { id: string; token: string; isAdmin: boolean }[] = [];

  const single = process.env.AGENT_API_KEY?.trim();
  if (single) {
    entries.push({ id: 'agent:primary', token: single, isAdmin: false });
  }

  const multi = process.env.AGENT_API_KEYS?.trim();
  if (multi) {
    for (const rawItem of multi.split(',')) {
      const item = rawItem.trim();
      if (!item) continue;
      const colonIdx = item.indexOf(':');
      if (colonIdx > 0) {
        const name = item.slice(0, colonIdx).trim();
        const token = item.slice(colonIdx + 1).trim();
        if (name && token) {
          entries.push({ id: `agent:${name}`, token, isAdmin: false });
        }
      } else {
        entries.push({
          id: `agent:${crypto.createHash('sha256').update(item).digest('hex').slice(0, 8)}`,
          token: item,
          isAdmin: false,
        });
      }
    }
  }

  const admin = process.env.ADMIN_API_KEY?.trim();
  if (admin) {
    entries.push({ id: 'admin:root', token: admin, isAdmin: true });
  }

  return entries;
}

export function authenticateAgentRequest(
  req: NextRequest | Request
): AuthIdentity | null {
  const authHeader = req.headers.get('authorization');
  if (!authHeader) return null;

  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match) return null;

  const token = match[1].trim();
  if (!token) return null;

  const configured = getConfiguredAgentKeys();
  if (configured.length === 0) {
    return null;
  }

  for (const entry of configured) {
    if (timingSafeStringEqual(token, entry.token)) {
      return {
        id: entry.id,
        isAdmin: entry.isAdmin,
        type: entry.isAdmin ? 'admin' : 'agent',
      };
    }
  }

  return null;
}

// --- Same-origin UI Session & Double-Submit CSRF ---

export const UI_SESSION_COOKIE = 'mt_ui_session';
const UI_SESSION_TTL_SEC = 60 * 60 * 12; // 12 hours

function getSessionSecret(): string {
  return (
    process.env.SESSION_SECRET?.trim() ||
    process.env.AGENT_API_KEY?.trim() ||
    secStore.ephemeralSessionSecret
  );
}

function signSessionPayload(payloadB64: string): string {
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(payloadB64)
    .digest('base64url');
}

export function createUiSessionToken(): {
  cookieValue: string;
  csrfToken: string;
  maxAgeSec: number;
} {
  const csrfToken = crypto.randomBytes(24).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + UI_SESSION_TTL_SEC;
  const payloadB64 = Buffer.from(
    JSON.stringify({ csrf: csrfToken, exp, sub: 'ui:operator' }),
    'utf8'
  ).toString('base64url');
  const sig = signSessionPayload(payloadB64);
  return {
    cookieValue: `${payloadB64}.${sig}`,
    csrfToken,
    maxAgeSec: UI_SESSION_TTL_SEC,
  };
}

export function verifyUiSessionAndCsrf(req: NextRequest): AuthIdentity | null {
  if (!isTrustedOrigin(req, true)) {
    return null;
  }

  const cookieVal = req.cookies.get(UI_SESSION_COOKIE)?.value;
  const csrfHeader = req.headers.get('x-csrf-token')?.trim();
  if (!cookieVal || !csrfHeader) return null;

  const dotIdx = cookieVal.indexOf('.');
  if (dotIdx <= 0) return null;

  const payloadB64 = cookieVal.slice(0, dotIdx);
  const sig = cookieVal.slice(dotIdx + 1);
  const expectedSig = signSessionPayload(payloadB64);

  if (!timingSafeStringEqual(sig, expectedSig)) {
    return null;
  }

  try {
    const decoded = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as { csrf?: string; exp?: number; sub?: string };

    if (
      !decoded.csrf ||
      !decoded.exp ||
      decoded.exp < Math.floor(Date.now() / 1000)
    ) {
      return null;
    }

    if (!timingSafeStringEqual(csrfHeader, decoded.csrf)) {
      return null;
    }

    return {
      id: 'ui:operator',
      isAdmin: false,
      type: 'operator',
    };
  } catch {
    return null;
  }
}

// --- Client IP & Rate Limiting ---

export function getClientIp(req: NextRequest | Request): string {
  const xff = req.headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp.slice(0, 64);
  return 'local';
}

export interface RateLimitConfig {
  bucket: string;
  key: string;
  limit: number;
  windowMs?: number;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
  retryAfterSec: number;
}

export function checkRateLimit({
  bucket,
  key,
  limit,
  windowMs = 60_000,
}: RateLimitConfig): RateLimitResult {
  const now = Date.now();
  const mapKey = `${bucket}:${key}`;

  if (secStore.rateLimits.size >= MAX_RATE_BUCKETS) {
    for (const [k, entry] of secStore.rateLimits.entries()) {
      if (entry.resetAt <= now) {
        secStore.rateLimits.delete(k);
      }
      if (secStore.rateLimits.size < MAX_RATE_BUCKETS * 0.8) break;
    }
    if (secStore.rateLimits.size >= MAX_RATE_BUCKETS) {
      const firstKey = secStore.rateLimits.keys().next().value;
      if (firstKey) secStore.rateLimits.delete(firstKey);
    }
  }

  const existing = secStore.rateLimits.get(mapKey);
  if (!existing || existing.resetAt <= now) {
    const resetAt = now + windowMs;
    secStore.rateLimits.set(mapKey, { count: 1, resetAt });
    return {
      allowed: true,
      limit,
      remaining: Math.max(0, limit - 1),
      resetAt,
      retryAfterSec: Math.ceil(windowMs / 1000),
    };
  }

  if (existing.count >= limit) {
    return {
      allowed: false,
      limit,
      remaining: 0,
      resetAt: existing.resetAt,
      retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    limit,
    remaining: Math.max(0, limit - existing.count),
    resetAt: existing.resetAt,
    retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
  };
}

export function getRateLimitNumber(envName: string, fallback: number): number {
  const raw = process.env[envName];
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function rateLimitHeaders(rl: RateLimitResult): Record<string, string> {
  return {
    'X-RateLimit-Limit': String(rl.limit),
    'X-RateLimit-Remaining': String(rl.remaining),
    'X-RateLimit-Reset': String(Math.ceil(rl.resetAt / 1000)),
    ...(rl.allowed ? {} : { 'Retry-After': String(rl.retryAfterSec) }),
  };
}

export function acquireSseSlot(ip: string): {
  acquired: boolean;
  release: () => void;
  activeForIp: number;
  totalActive: number;
} {
  const maxPerIp = getRateLimitNumber('RATE_LIMIT_SSE_MAX_CONNS_PER_IP', 5);
  const current = secStore.sseConnectionsByIp.get(ip) ?? 0;
  if (current >= maxPerIp) {
    return {
      acquired: false,
      release: () => {},
      activeForIp: current,
      totalActive: getTotalActiveSseConnections(),
    };
  }

  secStore.sseConnectionsByIp.set(ip, current + 1);
  let released = false;

  const release = () => {
    if (released) return;
    released = true;
    const latest = secStore.sseConnectionsByIp.get(ip) ?? 0;
    if (latest <= 1) {
      secStore.sseConnectionsByIp.delete(ip);
    } else {
      secStore.sseConnectionsByIp.set(ip, latest - 1);
    }
  };

  return {
    acquired: true,
    release,
    activeForIp: current + 1,
    totalActive: getTotalActiveSseConnections(),
  };
}

export function getTotalActiveSseConnections(): number {
  let total = 0;
  for (const count of secStore.sseConnectionsByIp.values()) {
    total += count;
  }
  return total;
}

// --- Explicit Trusted Origin / CORS ---

export function getTrustedOrigins(req?: NextRequest | Request): string[] {
  const configured = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (req) {
    try {
      const reqOrigin = new URL(req.url).origin;
      if (reqOrigin && !configured.includes(reqOrigin)) {
        configured.push(reqOrigin);
      }
    } catch {
      // ignore
    }

    const rawHost =
      req.headers.get('x-forwarded-host')?.split(',')[0]?.trim() ||
      req.headers.get('host')?.trim();
    const rawProto =
      req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() ||
      (req.url.startsWith('https://') ? 'https' : 'http');

    if (rawHost && !/[\s/\\]/.test(rawHost)) {
      const proxyOrigin = `${rawProto}://${rawHost}`;
      if (!configured.includes(proxyOrigin)) {
        configured.push(proxyOrigin);
      }
    }
  }

  return configured;
}

export function isTrustedOrigin(
  req: NextRequest | Request,
  requireOriginHeader = false
): boolean {
  const origin = req.headers.get('origin');
  const trusted = getTrustedOrigins(req);

  if (!origin) {
    if (!requireOriginHeader) return true;
    const referer = req.headers.get('referer');
    if (!referer) return false;
    try {
      const refOrigin = new URL(referer).origin;
      return trusted.includes(refOrigin);
    } catch {
      return false;
    }
  }

  return trusted.includes(origin);
}

export function buildCorsHeaders(
  req: NextRequest | Request,
  methods = 'GET, POST, DELETE, OPTIONS'
): Record<string, string> {
  const origin = req.headers.get('origin');
  const trusted = getTrustedOrigins(req);
  const headers: Record<string, string> = {
    Vary: 'Origin',
    'Access-Control-Allow-Methods': methods,
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-CSRF-Token',
  };

  if (origin && trusted.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }

  return headers;
}

// --- Secret Redaction & Safe Logging ---

export function redactSecrets(text: string): string {
  let out = text
    .replace(/(apikey=)[^&\s"']+/gi, '$1[REDACTED]')
    .replace(/(Bearer\s+)[A-Za-z0-9._\-+/=]+/gi, '$1[REDACTED]');

  const secrets = [
    process.env.TWELVEDATA_API_KEY,
    process.env.AGENT_API_KEY,
    process.env.ADMIN_API_KEY,
    process.env.SESSION_SECRET,
  ];
  for (const s of secrets) {
    if (s && s.trim().length > 4) {
      out = out.split(s.trim()).join('[REDACTED]');
    }
  }
  return out;
}

export function jsonError(
  status: number,
  message: string,
  extraHeaders?: Record<string, string>
): NextResponse {
  return NextResponse.json(
    { error: message },
    { status, headers: extraHeaders }
  );
}

export function resetSecurityStateForTests(): void {
  secStore.rateLimits.clear();
  secStore.sseConnectionsByIp.clear();
}

