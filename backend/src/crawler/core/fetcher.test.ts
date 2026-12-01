import test from 'node:test';
import assert from 'node:assert/strict';
import type { AxiosRequestConfig, AxiosResponse } from 'axios';

import { Fetcher } from './fetcher';

function response(status: number, headers: Record<string, string> = {}): AxiosResponse {
  return {
    status,
    statusText: String(status),
    data: '<html></html>',
    headers,
    config: { url: 'https://example.com' } as AxiosRequestConfig,
  } as AxiosResponse;
}

function createFetcher(
  statuses: AxiosResponse[],
  delays: number[] = [],
) {
  let calls = 0;
  const fetcher = new Fetcher(
    async () => {
      const result = statuses[Math.min(calls, statuses.length - 1)];
      calls += 1;
      return result;
    },
    async (ms) => { delays.push(ms); },
  );

  return { fetcher, getCalls: () => calls, delays };
}

test('retries transient 5xx responses and succeeds', async () => {
  const state = createFetcher([response(503), response(502), response(200)]);
  const result = await state.fetcher.fetch({ url: 'https://example.com' });

  assert.equal(result.statusCode, 200);
  assert.equal(state.getCalls(), 3);
  assert.deepEqual(state.delays, [500, 1000]);
});

test('retries HTTP 429 using Retry-After seconds', async () => {
  const state = createFetcher([
    response(429, { 'retry-after': '2' }),
    response(200),
  ]);

  const result = await state.fetcher.fetch({ url: 'https://example.com' });

  assert.equal(result.statusCode, 200);
  assert.equal(state.getCalls(), 2);
  assert.deepEqual(state.delays, [2000]);
});

test('does not retry HTTP 304', async () => {
  const state = createFetcher([response(304)]);
  const result = await state.fetcher.fetch({ url: 'https://example.com' });

  assert.equal(result.statusCode, 304);
  assert.equal(state.getCalls(), 1);
  assert.deepEqual(state.delays, []);
});

test('does not retry non-retryable client errors', async () => {
  const state = createFetcher([response(404)]);
  const result = await state.fetcher.fetch({ url: 'https://example.com' });

  assert.equal(result.statusCode, 404);
  assert.equal(state.getCalls(), 1);
  assert.deepEqual(state.delays, []);
});

test('throws a clear error after exhausting transient HTTP retries', async () => {
  const state = createFetcher([response(503)]);

  await assert.rejects(
    state.fetcher.fetch({ url: 'https://example.com' }),
    /HTTP 503 after 3 attempts/,
  );

  assert.equal(state.getCalls(), 3);
  assert.deepEqual(state.delays, [500, 1000]);
});

test('bounds Retry-After delays', async () => {
  const state = createFetcher([
    response(429, { 'retry-after': '120' }),
    response(200),
  ]);

  await state.fetcher.fetch({ url: 'https://example.com' });

  assert.deepEqual(state.delays, [30_000]);
});


test('uses configured retry backoff', async () => {
  const state = createFetcher([
    response(503),
    response(502),
    response(200),
  ]);

  const result = await state.fetcher.fetch({
    url: 'https://example.com',
    retryAfterMs: 1500,
  });

  assert.equal(result.statusCode, 200);
  assert.deepEqual(state.delays, [1500, 3000]);
});
