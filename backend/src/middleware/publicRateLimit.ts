import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import type { IncomingMessage } from 'node:http';

import { getPool } from '../db';

const DEFAULT_LIMIT = 120;
const DEFAULT_WINDOW_MS = 60_000;
const CLEANUP_EVERY = 100;
let requestsSinceCleanup = 0;
const localCounters = new Map<string, { count: number; expiresAt: number }>();

export interface RateLimitConfig {
  limit: number;
  windowMs: number;
}

export interface RateLimitResult {
  limit: number;
  remaining: number;
  resetAt: number;
  retryAfterSeconds: number;
  limited: boolean;
}

function boundedInteger(value: string | undefined, fallback: number, min: number, max: number): number {
  if (value === undefined || value.trim() === '') return fallback;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`Rate limit configuration must be an integer between ${min} and ${max}.`);
  }
  return parsed;
}

export function getRateLimitConfig(env = process.env): RateLimitConfig {
  return {
    limit: boundedInteger(env.PUBLIC_RATE_LIMIT_MAX, DEFAULT_LIMIT, 1, 100_000),
    windowMs: boundedInteger(env.PUBLIC_RATE_LIMIT_WINDOW_MS, DEFAULT_WINDOW_MS, 1_000, 3_600_000),
  };
}

export function getRateLimitWindowSeconds(): number {
  return Math.ceil(getRateLimitConfig().windowMs / 1000);
}

/** Heroku appends the source address at the right side of X-Forwarded-For. */
export function getClientIp(req: IncomingMessage): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string') {
    const addresses = forwarded.split(',').map((part) => part.trim());
    for (let i = addresses.length - 1; i >= 0; i -= 1) {
      const candidate = addresses[i].replace(/^\[|\]$/g, '');
      if (isIP(candidate)) return candidate.toLowerCase();
    }
  }
  const remote = req.socket.remoteAddress?.replace(/^::ffff:/i, '');
  return remote && isIP(remote) ? remote.toLowerCase() : 'unknown';
}

function hashIp(ip: string, bucket: string): string {
  const key = process.env.HACKRADAR_INTERNAL_SECRET || process.env.RATE_LIMIT_HASH_SECRET;
  if (!key && process.env.NODE_ENV === 'production') {
    throw new Error('HACKRADAR_INTERNAL_SECRET is required to hash rate-limit client addresses.');
  }
  return createHmac('sha256', key || 'hackradar-development-rate-limit').update(`${bucket}\0${ip}`).digest('hex');
}

export function getInitiativeRateLimitConfig(env = process.env): RateLimitConfig {
  return {
    limit: boundedInteger(env.INITIATIVE_RATE_LIMIT_MAX, 5, 1, 100_000),
    windowMs: boundedInteger(env.INITIATIVE_RATE_LIMIT_WINDOW_MS, 3_600_000, 1_000, 86_400_000),
  };
}

/**
 * Oldest counter row the periodic cleanup may delete.
 *
 * Every bucket shares the `api_rate_limits` table, but their windows differ:
 * the public API window is about a minute while the initiative window is an
 * hour. Basing the cutoff on the current caller's window would let routine
 * public traffic delete the still-live initiative counter (its
 * `window_start` is the start of the hour) and silently reset that limit.
 * Keep rows for twice the longest configured window instead.
 */
export function getRateLimitCleanupCutoff(
  now: number,
  currentWindowMs: number,
  env = process.env,
): Date {
  let longestWindowMs = currentWindowMs;
  for (const loadConfig of [getRateLimitConfig, getInitiativeRateLimitConfig]) {
    try {
      longestWindowMs = Math.max(longestWindowMs, loadConfig(env).windowMs);
    } catch {
      // A misconfigured sibling bucket must not break this request; its own
      // calls will surface the configuration error when they run.
    }
  }
  return new Date(now - longestWindowMs * 2);
}

export async function consumePublicRateLimit(
  ip: string,
  now = Date.now(),
  options: { bucket?: string; config?: RateLimitConfig } = {},
): Promise<RateLimitResult> {
  const { limit, windowMs } = options.config ?? getRateLimitConfig();
  const bucket = options.bucket ?? 'public-api';
  const windowStartMs = Math.floor(now / windowMs) * windowMs;
  const windowStart = new Date(windowStartMs);
  const resetAt = Math.ceil((windowStartMs + windowMs) / 1000);
  const ipHash = hashIp(ip, bucket);
  // Explicit opt-in for local development against a database without the
  // rate-limit migration. Production always uses shared PostgreSQL counters.
  if (process.env.NODE_ENV !== 'production' && process.env.LOCAL_MEMORY_RATE_LIMIT === 'true') {
    for (const [key, entry] of localCounters) {
      if (entry.expiresAt <= now) localCounters.delete(key);
    }
    const key = `${ipHash}:${windowStartMs}`;
    const requestCount = (localCounters.get(key)?.count ?? 0) + 1;
    localCounters.set(key, { count: requestCount, expiresAt: windowStartMs + windowMs });
    return {
      limit,
      remaining: Math.max(0, limit - requestCount),
      resetAt,
      retryAfterSeconds: Math.max(1, resetAt - Math.floor(now / 1000)),
      limited: requestCount > limit,
    };
  }
  const result = await getPool().query<{ request_count: number }>(
    `INSERT INTO api_rate_limits (ip_hash, window_start, request_count)
     VALUES ($1, $2, 1)
     ON CONFLICT (ip_hash, window_start)
     DO UPDATE SET request_count = api_rate_limits.request_count + 1
     RETURNING request_count`,
    [ipHash, windowStart],
  );
  const requestCount = Number(result.rows[0]?.request_count ?? limit + 1);

  requestsSinceCleanup += 1;
  if (requestsSinceCleanup >= CLEANUP_EVERY) {
    requestsSinceCleanup = 0;
    void getPool().query('DELETE FROM api_rate_limits WHERE window_start < $1', [getRateLimitCleanupCutoff(now, windowMs)])
      .catch(() => console.warn(JSON.stringify({ event: 'rate_limit_counter_cleanup_failed' })));
  }

  return {
    limit,
    remaining: Math.max(0, limit - requestCount),
    resetAt,
    retryAfterSeconds: Math.max(1, resetAt - Math.floor(now / 1000)),
    limited: requestCount > limit,
  };
}
