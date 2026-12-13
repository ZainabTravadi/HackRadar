import assert from 'node:assert/strict';
import { CircuitBreakerOpenError, SourceCircuitBreaker } from '../src/crawler/core/fetcher';

function run() {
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
  breaker.recordSuccess('devpost');
  assert.equal(breaker.getState('devpost'), 'closed');

  console.log('Fetcher circuit breaker tests passed');
}

run();
