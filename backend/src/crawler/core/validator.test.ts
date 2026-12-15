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

test('each evidence field independently contributes its configured weight', () => {
  const validator = new Validator();
  const empty = createRaw({ title: '', description: '', sourceUrl: '' });
  const cases: Array<[string, Partial<RawHackathon>, number]> = [
    ['registrationDeadline', { registrationDeadline: new Date('2024-02-29T00:00:00Z') }, 5],
    ['submissionDeadline', { submissionDeadline: new Date('2025-01-01T00:00:00Z') }, 5],
    ['title', { title: 'Buildathon' }, 3],
    ['organizer', { organizerName: 'Community' }, 3],
    ['prize', { prizeText: '$100' }, 2],
    ['location', { locationText: 'Delhi' }, 2],
    ['mode', { mode: 'online' }, 2],
    ['description', { description: 'Build something' }, 2],
    ['canonicalUrl', { sourceUrl: 'https://devpost.com/software/event?ref=listing#details' }, 3],
    ['applicationLink', { applicationUrl: 'https://example.com/apply?x=1#form' }, 3],
  ];
  for (const [field, input, expected] of cases) {
    const result = validator.calculateEvidenceScore({ ...empty, ...input });
    assert.equal(result.breakdown[field], expected, field);
    assert.equal(result.total, expected, field);
    assert.equal(result.total, Object.values(result.breakdown).reduce((a, b) => a + b, 0));
    assert.deepEqual(result, validator.calculateEvidenceScore({ ...empty, ...input }));
  }
});

test('invalid, placeholder and incorrectly typed evidence is not counted', () => {
  const validator = new Validator();
  for (const value of ['', '  ', 'N/A', 'unknown', 'TBD', 'Not available', null, {}, []]) {
    const raw = createRaw({ title: value, description: value, organizerName: value, prizeText: value, locationText: value, mode: value, sourceUrl: '', applicationUrl: value } as unknown as Partial<RawHackathon>);
    assert.equal(validator.calculateEvidenceScore(raw).total, 0, String(value));
  }
});

test('date evidence accepts valid ISO values and rejects invalid calendar dates', () => {
  const validator = new Validator();
  const raw = createRaw({ title: '', description: '', sourceUrl: '' });
  for (const value of ['2024-02-29', '2020-01-01T12:30:00+05:30', '1999-01-01T00:00:00Z']) {
    assert.equal(validator.calculateEvidenceScore({ ...raw, registrationDeadline: value } as unknown as RawHackathon).total, 5, value);
  }
  for (const value of ['2023-02-29', '2024-04-31', '2024-01-01T25:00:00Z', '2024-01-01T12:00:00', 'bad', null, 42, new Date(NaN)]) {
    assert.equal(validator.calculateEvidenceScore({ ...raw, registrationDeadline: value } as unknown as RawHackathon).total, 0, String(value));
  }
});

test('URL evidence accepts HTTP(S) and rejects malformed or unsafe schemes', () => {
  const validator = new Validator();
  const raw = createRaw({ title: '', description: '', sourceUrl: '' });
  for (const value of ['javascript:alert(1)', 'data:text/plain,hi', 'ftp://example.com', 'example.com', 'https://', null, {}]) {
    assert.equal(validator.calculateEvidenceScore({ ...raw, applicationUrl: value } as unknown as RawHackathon).total, 0, String(value));
  }
  for (const value of ['http://example.com/apply', 'https://例え.テスト/apply?x=1#form']) {
    assert.equal(validator.calculateEvidenceScore({ ...raw, applicationUrl: value }).total, 3);
  }
  assert.equal(validator.calculateEvidenceScore({ ...raw, source: 'taikai', sourceUrl: 'https://taikai.network/en/org/hackathons/event/overview?ref=list' }).total, 3);
});

test('Taikai event URLs pass admission validation', () => {
  const validator = new Validator();
  const raw = createRaw({
    source: 'taikai',
    sourceId: 'taikai-event',
    title: 'Taikai Network Hackathon',
    sourceUrl: 'https://taikai.network/hackathons/taikai-hackathon',
    description: 'A valid Taikai event.',
  });

  assert.deepEqual(validator.validate(raw), []);
});

test('existing validate admission behavior is independent of advisory evidence', () => {
  const validator = new Validator();
  const raw = createRaw({ title: 'Buildathon 2026', description: '', sourceUrl: 'https://example.com/event' });
  assert.equal(validator.calculateEvidenceScore(raw).passed, false);
  assert.deepEqual(validator.validate(raw), []);
  assert.ok(validator.validate({ ...raw, title: '' }).length > 0);
});

test('accepts legitimate event titles containing navigation keywords', () => {
  const validator = new Validator();
  for (const title of [
    'Community Security Hackathon',
    'Global Community Security Hackathon',
    'Developer Community Hackathon',
    'Cybersecurity Innovation Challenge',
    'Community Events Security Innovation Hackathon',
  ]) {
    assert.deepEqual(validator.validate(createRaw({ title })), [], title);
  }
});

test('rejects exact generic navigation titles', () => {
  const validator = new Validator();
  const cases: Array<[string, string]> = [
    ['community', 'blocked title (navigation/non-event page)'],
    ['security', 'blocked title (navigation/non-event page)'],
    ['login', 'blocked title (navigation/non-event page)'],
    ['pricing', 'blocked title (navigation/non-event page)'],
    ['dashboard', 'blocked title (navigation/non-event page)'],
    ['community events', 'navigation/directory page pattern'],
    ['hackathon directory', 'navigation/directory page pattern'],
  ];
  for (const [title, expectedReason] of cases) {
    const issues = validator.validate(createRaw({ title }));
    assert.ok(issues.some((issue) => issue.reason === expectedReason), title);
  }
});

test('matches exact navigation titles without case sensitivity', () => {
  const validator = new Validator();
  for (const title of ['CoMmUnItY', 'SeCuRiTy', 'LoGiN', 'CoMmUnItY EvEnTs']) {
    assert.ok(validator.validate(createRaw({ title })).length > 0, title);
  }
});

test('preserves URL-path navigation detection for legitimate event titles', () => {
  const validator = new Validator();
  const issues = validator.validate(createRaw({
    title: 'Community Security Hackathon',
    sourceUrl: 'https://example.com/issues',
  }));
  assert.ok(issues.some((issue) => issue.reason === 'navigation/directory page pattern'));
});

test('Lablab evidence recognizes legacy, Starfield and original event URLs', () => {
  const validator = new Validator();

  const validUrls = [
    'https://lablab.ai/event/legacy-event',
    'https://lablab.ai/ai-hackathons/ibm-bob-hackathon',
    'https://starfieldlabs.ai/ai-hackathons/current-event',
    'https://lablab.build/ai-hackathons/alpaca-ai-trading-agents-hackathon',
  ];

  for (const sourceUrl of validUrls) {
    const result = validator.calculateEvidenceScore(
      createRaw({ source: 'lablab', sourceUrl }),
    );
    assert.equal(result.breakdown.canonicalUrl, 3, sourceUrl);
  }

  for (const sourceUrl of [
    'https://lablab.ai/event',
    'https://starfieldlabs.ai/ai-hackathons',
    'https://images.starfieldlabs.ai/events/banner.webp',
  ]) {
    const result = validator.calculateEvidenceScore(
      createRaw({ source: 'lablab', sourceUrl }),
    );
    assert.equal(result.breakdown.canonicalUrl, 0, sourceUrl);
  }
});
