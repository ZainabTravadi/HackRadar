import assert from 'node:assert/strict';
import type { IncomingMessage } from 'node:http';

import { getClientIp, getInitiativeRateLimitConfig, getRateLimitConfig } from '../src/middleware/publicRateLimit';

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

console.info('Public rate limit configuration and Heroku client IP tests passed.');
