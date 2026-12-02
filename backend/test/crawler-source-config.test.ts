import assert from 'node:assert/strict';
import { DEFAULT_SOURCE_INTERVALS, isSourceApproved, isSourceEnabled, isSourceHardDisabled, isSourceDue } from '../src/crawler/core/sourceIntervals';

assert.equal(isSourceHardDisabled('reddit', 'devpost, reddit, linkedin'), true);
assert.equal(isSourceHardDisabled('Reddit', 'devpost, reddit, linkedin'), true);
assert.equal(isSourceHardDisabled('github', 'devpost, reddit, linkedin'), false);
assert.equal(isSourceHardDisabled('reddit', ''), false);
assert.equal(isSourceApproved('github', ''), false);
assert.equal(isSourceApproved('github', 'github,mlh'), true);
assert.equal(isSourceEnabled('reddit', true, 'reddit', 'reddit'), false);
assert.equal(isSourceEnabled('reddit', false, '', 'reddit'), false);
assert.equal(isSourceEnabled('github', true, '', ''), false);
assert.equal(isSourceEnabled('github', true, '', 'github'), true);
assert.equal(Object.values(DEFAULT_SOURCE_INTERVALS).every((source) => !source.enabled), true);
const now = Date.parse('2026-12-02T12:00:00.000Z');
const interval = 60;
const dueAt = new Date(now - interval * 60_000);

assert.equal(isSourceDue(undefined, interval, now), true);
assert.equal(isSourceDue(null, interval, now), true);
assert.equal(isSourceDue(new Date(now - 59 * 60_000), interval, now), false);
assert.equal(isSourceDue(dueAt, interval, now), true);
assert.equal(isSourceDue(new Date(now - 61 * 60_000), interval, now), true);

for (const classification of ['PRIMARY', 'AGGREGATOR', 'DISCOVERY'] as const) {
  const configs = Object.values(DEFAULT_SOURCE_INTERVALS)
    .filter(source => source.classification === classification);

  assert.ok(configs.length > 0, `Expected configured ${classification} sources`);

  for (const config of configs) {
    const sourceDueAt = new Date(now - config.intervalMinutes * 60_000);

    assert.equal(isSourceDue(sourceDueAt, config.intervalMinutes, now), true);
    assert.equal(
      isSourceDue(new Date(now - (config.intervalMinutes - 1) * 60_000), config.intervalMinutes, now),
      false,
    );
  }
}

assert.equal(isSourceEnabled('github', false, '', 'github'), false);
assert.equal(isSourceEnabled('github', true, 'github', 'github'), false);
assert.equal(isSourceEnabled('github', true, '', ''), false);

console.log('Crawler source interval tests passed');
