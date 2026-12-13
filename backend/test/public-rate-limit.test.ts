import assert from 'node:assert/strict';
import type { IncomingMessage } from 'node:http';
import { test } from 'node:test';

import { consumePublicRateLimit, getClientIp, getInitiativeRateLimitConfig, getRateLimitConfig } from '../src/middleware/publicRateLimit';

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

console.info('Public rate limit configuration and Heroku client IP tests passed.');
