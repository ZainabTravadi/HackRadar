import assert from 'node:assert/strict';
import type { AxiosRequestConfig, AxiosResponse } from 'axios';
import { CircuitBreakerOpenError, Fetcher, SourceCircuitBreaker } from '../src/crawler/core/fetcher';

function response(url: string, status: number): AxiosResponse {
  return {
    status,
    statusText: String(status),
    data: '<html></html>',
    headers: {},
    config: { url } as AxiosRequestConfig,
  } as AxiosResponse;
}

async function run() {
  let nowMs = 1_000;
  const breaker = new SourceCircuitBreaker(3, 10_000, () => nowMs);

  // 1. Closed initially
  assert.equal(breaker.getState('devpost'), 'closed');
  breaker.beforeRequest('devpost');

  // 2. Opens after reaching failure threshold
  breaker.recordFailure('devpost');
  breaker.recordFailure('devpost');
  assert.equal(breaker.getState('devpost'), 'closed');
  breaker.recordFailure('devpost');
  assert.equal(breaker.getState('devpost'), 'open');

  // 3. Fails fast while open, other sources remain unaffected
  assert.throws(() => breaker.beforeRequest('devpost'), CircuitBreakerOpenError);
  assert.equal(breaker.getState('unstop'), 'closed');
  breaker.beforeRequest('unstop');

  // 4. Transitions to half_open after cooldown and closes on success
  nowMs += 10_000;
  assert.equal(breaker.getState('devpost'), 'half_open');
  breaker.beforeRequest('devpost');
  assert.throws(() => breaker.beforeRequest('devpost'), CircuitBreakerOpenError);
  breaker.recordSuccess('devpost');
  assert.equal(breaker.getState('devpost'), 'closed');

  let fetchNow = 1_000;
  const fetchBreaker = new SourceCircuitBreaker(1, 10_000, () => fetchNow);
  const failedSourceUrl = 'https://devpost.example/events';
  let failedSourceCalls = 0;
  let otherSourceCalls = 0;
  const fetcher = new Fetcher(
    async (config) => {
      const url = String(config.url);
      if (url === failedSourceUrl) {
        failedSourceCalls += 1;
        return response(url, failedSourceCalls <= 3 ? 503 : 200);
      }
      otherSourceCalls += 1;
      return response(url, 200);
    },
    async () => {},
    fetchBreaker,
  );

  await assert.rejects(fetcher.fetch({ url: failedSourceUrl }), /HTTP 503 after 3 attempts/);
  assert.equal(failedSourceCalls, 3);
  await assert.rejects(fetcher.fetch({ url: failedSourceUrl }), CircuitBreakerOpenError);
  assert.equal(failedSourceCalls, 3);
  await fetcher.fetch({ url: 'https://unstop.example/events' });
  assert.equal(otherSourceCalls, 1);
  fetchNow += 10_000;
  await fetcher.fetch({ url: failedSourceUrl });
  assert.equal(failedSourceCalls, 4);
  assert.equal(fetchBreaker.getState('devpost.example'), 'closed');

  console.log('Fetcher circuit breaker tests passed');
}

void run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
