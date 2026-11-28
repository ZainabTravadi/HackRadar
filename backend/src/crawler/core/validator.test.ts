import test from 'node:test';
import assert from 'node:assert/strict';

import { Validator } from './validator';
import type { RawHackathon } from '../../pipeline/normalizer';

const createRaw = (overrides: Partial<RawHackathon> = {}): RawHackathon => ({
  title: 'AI Buildathon',
  description: 'Build useful AI applications.',
  sourceUrl: 'https://devpost.com/software/ai-buildathon',
  sourceId: 'ai-buildathon',
  source: 'devpost',
  rawData: {},
  ...overrides,
});

test('returns zero evidence and fails when all evidence is missing', () => {
  const validator = new Validator();
  const result = validator.calculateEvidenceScore(createRaw({
    title: '',
    description: '',
    sourceUrl: 'https://example.com/event',
  }));

  assert.equal(result.total, 0);
  assert.equal(result.passed, false);
  assert.equal(Object.keys(result.breakdown).length, 10);
  assert.ok(Object.values(result.breakdown).every((score) => score === 0));
});

test('calculates weighted evidence and passes at the exact threshold', () => {
  const validator = new Validator();
  const result = validator.calculateEvidenceScore(createRaw({
    organizerName: 'Open AI Community',
    sourceUrl: 'https://example.com/event',
  }));

  assert.equal(result.breakdown.title, 3);
  assert.equal(result.breakdown.description, 2);
  assert.equal(result.breakdown.organizer, 3);
  assert.equal(result.total, 8);
  assert.equal(result.passed, true);
});

test('fails when evidence score is below the threshold', () => {
  const validator = new Validator();
  const result = validator.calculateEvidenceScore(createRaw({
    sourceUrl: 'https://example.com/event',
  }));

  assert.equal(result.total, 5);
  assert.equal(result.passed, false);
});

test('awards all configured weights for complete valid evidence', () => {
  const validator = new Validator();
  const result = validator.calculateEvidenceScore(createRaw({
    registrationDeadline: new Date('2026-12-01T00:00:00Z'),
    submissionDeadline: new Date('2026-12-10T00:00:00Z'),
    organizerName: 'Open AI Community',
    prizeText: '$10,000',
    locationText: 'Jaipur, India',
    mode: 'hybrid',
    applicationUrl: 'https://example.com/apply',
  }));

  assert.equal(result.total, 30);
  assert.equal(result.passed, true);
  assert.deepEqual(result.breakdown, {
    registrationDeadline: 5,
    submissionDeadline: 5,
    title: 3,
    organizer: 3,
    prize: 2,
    location: 2,
    mode: 2,
    description: 2,
    canonicalUrl: 3,
    applicationLink: 3,
  });
});

test('does not award points for invalid dates or application URLs', () => {
  const validator = new Validator();
  const result = validator.calculateEvidenceScore(createRaw({
    registrationDeadline: new Date(Number.NaN),
    submissionDeadline: undefined,
    applicationUrl: 'javascript:alert(1)',
    sourceUrl: 'https://example.com/event',
  }));

  assert.equal(result.breakdown.registrationDeadline, 0);
  assert.equal(result.breakdown.submissionDeadline, 0);
  assert.equal(result.breakdown.applicationLink, 0);
  assert.equal(result.total, 5);
  assert.equal(result.passed, false);
});
