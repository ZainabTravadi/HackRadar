import assert from 'node:assert/strict';
import { normalize, toIntegerOrNull } from '../src/pipeline/normalizer';

assert.equal(toIntegerOrNull(250), 250, 'valid integer is kept');
assert.equal(toIntegerOrNull(0), 0, 'zero is kept');
assert.equal(toIntegerOrNull(12.9), 12, 'fraction is truncated');
assert.equal(toIntegerOrNull('1500'), 1500, 'numeric string is accepted');
assert.equal(toIntegerOrNull(' 1,500 '), 1500, 'numeric string with a separator is accepted');
assert.equal(toIntegerOrNull(2_147_483_647), 2_147_483_647, 'largest database integer is kept');

assert.equal(toIntegerOrNull(undefined), null, 'undefined becomes null');
assert.equal(toIntegerOrNull(NaN), null, 'NaN becomes null');
assert.equal(toIntegerOrNull(Infinity), null, 'Infinity becomes null');
assert.equal(toIntegerOrNull(-Infinity), null, '-Infinity becomes null');
assert.equal(toIntegerOrNull(-5), null, 'negative count becomes null');
assert.equal(toIntegerOrNull(2_147_483_648), null, 'value above the integer range becomes null');
assert.equal(toIntegerOrNull('abc'), null, 'malformed string becomes null');
assert.equal(toIntegerOrNull('-3'), null, 'negative string becomes null');
assert.equal(toIntegerOrNull(''), null, 'empty string becomes null');

const result = normalize({
  source: 'devpost',
  sourceId: 'count',
  title: 'Count test',
  description: 'Count test',
  sourceUrl: 'https://example.com/count',
  participantCount: Infinity,
  rawData: {},
});
assert.equal(result.participantCount, null, 'normalize stores null for a non-finite count');
assert.ok(!JSON.stringify(result).includes('Infinity'), 'summary does not mention Infinity');

console.log('Participant count tests passed.');
