import assert from 'node:assert/strict';
import type { IncomingMessage } from 'node:http';
import { test } from 'node:test';

import { consumePublicRateLimit, getClientIp, getInitiativeRateLimitConfig, getRateLimitCleanupCutoff, getRateLimitConfig } from '../src/middleware/publicRateLimit';

const request = (forwardedFor: string | undefined, remoteAddress = '127.0.0.1') => ({
  headers: forwardedFor === undefined ? {} : { 'x-forwarded-for': forwardedFor },
  socket: { remoteAddress },
}) as IncomingMessage;

assert.equal(getClientIp(request('198.51.100.7, 203.0.113.9')), '203.0.113.9');
assert.equal(getClientIp(request('198.51.100.7, invalid')), '198.51.100.7');
assert.equal(getClientIp(request(undefined, '::ffff:192.0.2.4')), '192.0.2.4');
assert.deepEqual(getRateLimitConfig({}), { limit: 120, windowMs: 60_000 });
assert.deepEqual(getRateLimitConfig({ PUBLIC_RATE_LIMIT_MAX: '25', PUBLIC_RATE_LIMIT_WINDOW_MS: '30000' }), {
  limit: 25,
  windowMs: 30_000,
});
assert.deepEqual(getInitiativeRateLimitConfig({}), { limit: 5, windowMs: 3_600_000 });
assert.deepEqual(getInitiativeRateLimitConfig({ INITIATIVE_RATE_LIMIT_MAX: '3', INITIATIVE_RATE_LIMIT_WINDOW_MS: '7200000' }), {
  limit: 3,
  windowMs: 7_200_000,
});
assert.throws(() => getRateLimitConfig({ PUBLIC_RATE_LIMIT_MAX: '0' }), /integer between/);

test('local rate limiter enforces separate buckets and resets after the window', async () => {
  const previous = process.env.LOCAL_MEMORY_RATE_LIMIT;
  const previousNodeEnv = process.env.NODE_ENV;
  process.env.LOCAL_MEMORY_RATE_LIMIT = 'true';
  process.env.NODE_ENV = 'test';
  try {
    const options = { bucket: 'local-test', config: { limit: 1, windowMs: 1000 } };
    assert.equal((await consumePublicRateLimit('192.0.2.1', 1000, options)).limited, false);
    assert.equal((await consumePublicRateLimit('192.0.2.1', 1001, options)).limited, true);
    assert.equal((await consumePublicRateLimit('192.0.2.2', 1001, options)).limited, false);
    assert.equal((await consumePublicRateLimit('192.0.2.1', 2000, options)).limited, false);
  } finally {
    if (previous === undefined) delete process.env.LOCAL_MEMORY_RATE_LIMIT; else process.env.LOCAL_MEMORY_RATE_LIMIT = previous;
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previousNodeEnv;
  }
});

test('cleanup cutoff never deletes a live initiative counter', () => {
  // Ten minutes into the hour, a public-API cleanup (60s window) must keep
  // the initiative row whose window started at the top of the hour.
  const hourStart = Date.UTC(2026, 11, 18, 10, 0, 0);
  const now = hourStart + 10 * 60_000;
  const cutoff = getRateLimitCleanupCutoff(now, 60_000, {});
  assert.ok(cutoff.getTime() <= hourStart, 'initiative counter row would be deleted early');
  // Default initiative window is one hour, so rows are kept for two hours.
  assert.equal(cutoff.getTime(), now - 2 * 3_600_000);
});

test('cleanup cutoff follows the longest configured window', () => {
  const now = Date.UTC(2026, 11, 18, 10, 0, 0);
  // A longer initiative window wins over the public window.
  assert.equal(
    getRateLimitCleanupCutoff(now, 60_000, { INITIATIVE_RATE_LIMIT_WINDOW_MS: '7200000' }).getTime(),
    now - 2 * 7_200_000,
  );
  // A custom current-call window longer than both configs is honoured too.
  assert.equal(getRateLimitCleanupCutoff(now, 10_800_000, {}).getTime(), now - 2 * 10_800_000);
  // Misconfigured sibling config falls back instead of throwing.
  assert.equal(
    getRateLimitCleanupCutoff(now, 60_000, { INITIATIVE_RATE_LIMIT_WINDOW_MS: 'nope' }).getTime(),
    now - 2 * 60_000,
  );
});

console.info('Public rate limit configuration and Heroku client IP tests passed.');
