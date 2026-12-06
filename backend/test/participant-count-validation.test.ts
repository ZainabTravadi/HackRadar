import test from 'node:test';
import assert from 'node:assert/strict';

import { normalize, type RawHackathon } from '../src/pipeline/normalizer';

const baseHackathon: RawHackathon = {
  title: 'Test Hackathon',
  description: 'Build something useful',
  sourceUrl: 'https://example.com/hackathon',
  sourceId: 'test-123',
  source: 'devpost',
  rawData: {},
};

test('normalize accepts valid participant counts', () => {
  const cases = [
    { input: 0, expected: 0 },
    { input: 1, expected: 1 },
    { input: 1200, expected: 1200 },
    { input: 2_147_483_647, expected: 2_147_483_647 },
    { input: 12.9, expected: 12 },
  ];

  for (const { input, expected } of cases) {
    const result = normalize({
      ...baseHackathon,
      participantCount: input,
    });
    assert.equal(result.participantCount, expected);
  }
});

test('normalize rejects negative participant counts', () => {
  for (const input of [-1, -100, -0.5]) {
    const result = normalize({
      ...baseHackathon,
      participantCount: input,
    });
    assert.equal(result.participantCount, null);
  }
});

test('normalize rejects non-finite participant counts', () => {
  for (const input of [NaN, Infinity, -Infinity]) {
    const result = normalize({
      ...baseHackathon,
      participantCount: input,
    });
    assert.equal(result.participantCount, null);
  }
});

test('normalize rejects counts exceeding PostgreSQL integer range', () => {
  const result = normalize({
    ...baseHackathon,
    participantCount: 2_147_483_648,
  });
  assert.equal(result.participantCount, null);
});

test('normalize converts missing participant counts to null', () => {
  const result = normalize(baseHackathon);
  assert.equal(result.participantCount, null);
});

q
