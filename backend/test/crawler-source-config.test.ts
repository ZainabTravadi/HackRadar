import assert from 'node:assert/strict';
import { DEFAULT_SOURCE_INTERVALS, isSourceApproved, isSourceEnabled, isSourceHardDisabled } from '../src/crawler/core/sourceIntervals';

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
console.log('Crawler source hard-disable tests passed');
