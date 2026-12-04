import assert from 'node:assert/strict';
import {
  DEFAULT_SOURCE_INTERVALS,
  getDueSourceConfigs,
  isSourceApproved,
  isSourceDue,
  isSourceEnabled,
  isSourceHardDisabled,
  type SourceIntervalConfig,
} from '../src/crawler/core/sourceIntervals';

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
const configs: SourceIntervalConfig[] = [
  { source: 'devpost', ...DEFAULT_SOURCE_INTERVALS.devpost, enabled: true },
  { source: 'hackclub', ...DEFAULT_SOURCE_INTERVALS.hackclub, enabled: true },
  { source: 'github', ...DEFAULT_SOURCE_INTERVALS.github, enabled: true },
];

const statesAtBoundary = configs.map(config => ({
  source: config.source,
  lastCrawledAt: new Date(now - config.intervalMinutes * 60_000),
}));
const statesBeforeBoundary = configs.map(config => ({
  source: config.source,
  lastCrawledAt: new Date(now - config.intervalMinutes * 60_000 + 1),
}));

assert.deepEqual(getDueSourceConfigs(configs, statesBeforeBoundary, now), []);
assert.deepEqual(
  getDueSourceConfigs(configs, statesAtBoundary, now).map(config => config.source).sort(),
  ['devpost', 'github', 'hackclub'],
);
assert.deepEqual(
  getDueSourceConfigs(configs, [{ source: 'devpost', lastCrawledAt: null }], now).map(config => config.source),
  ['devpost', 'hackclub', 'github'],
);

const recentFailedAttempt = new Date(now - 1_000);
const failedAttemptState = [{
  source: 'devpost',
  lastCrawledAt: recentFailedAttempt,
  lastSuccessfulCrawlAt: new Date(now - 24 * 60 * 60_000),
  consecutiveFailures: 1,
}];
assert.deepEqual(
  getDueSourceConfigs(configs, failedAttemptState, now)
    .map(config => config.source),
  ['hackclub', 'github'],
);

const safeguards: SourceIntervalConfig[] = [
  { source: 'devpost', ...DEFAULT_SOURCE_INTERVALS.devpost, enabled: false },
  { source: 'hackclub', ...DEFAULT_SOURCE_INTERVALS.hackclub, enabled: isSourceEnabled('hackclub', true, '', '') },
  { source: 'github', ...DEFAULT_SOURCE_INTERVALS.github, enabled: isSourceEnabled('github', true, 'github', 'github') },
];
assert.deepEqual(getDueSourceConfigs(safeguards, [], now), []);

assert.equal(isSourceApproved('github', 'github'), true);
assert.equal(isSourceEnabled('github', false, '', 'github'), false);
assert.equal(isSourceHardDisabled('github', 'github'), true);
assert.equal(isSourceDue(new Date(Number.NaN), 60, now), false);

console.log('Crawler source interval tests passed');
