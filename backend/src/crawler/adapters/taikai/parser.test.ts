import test from 'node:test';
import assert from 'node:assert/strict';

import { parseTaikaiPayload } from './parser';
import { normalize } from '../../../pipeline/normalizer';

function parseTaikaiChallenge(fields: Record<string, unknown>) {
  const parsed = parseTaikaiPayload({
    data: {
      challenges: [{
        id: 'test-90',
        slug: 'currency-test',
        name: 'Currency Test Hackathon',
        shortDescription: 'A test hackathon',
        organization: {
          name: 'Test Organization',
          slug: 'test-org',
        },
        ...fields,
      }],
    },
  });

  assert.equal(parsed.length, 1);

  return parsed[0]!;
}

function normalizeTaikaiPrize(prize: unknown, currency?: unknown) {
  return normalize(parseTaikaiChallenge({ prize, prizeCurrency: currency }));
}

test('TAIKAI EUR prizes preserve currency and are not parsed as USD', () => {
  const result = normalizeTaikaiPrize(1000, { name: 'EUR' });

  assert.equal(result.prizeDescription, '1,000 EUR');
  assert.equal(result.prizePool, null);
});

test('TAIKAI USD prizes retain dollar formatting and numeric prize pools', () => {
  const result = normalizeTaikaiPrize(1000, { name: 'USD' });

  assert.equal(result.prizeDescription, '$1,000 USD');
  assert.equal(result.prizePool, 1000);
});

test('TAIKAI missing currency does not assume USD', () => {
  const result = normalizeTaikaiPrize(1000);

  assert.equal(result.prizeDescription, '1,000');
  assert.equal(result.prizePool, null);
});

test('TAIKAI unrecognized currencies are preserved without USD conversion', () => {
  const result = normalizeTaikaiPrize(1000, { name: 'XYZ' });

  assert.equal(result.prizeDescription, '1,000 XYZ');
  assert.equal(result.prizePool, null);
});

test('TAIKAI malformed prize amounts are ignored safely', () => {
  for (const amount of ['invalid', '1,2,3', -100, Number.NaN, Number.POSITIVE_INFINITY]) {
    const result = normalizeTaikaiPrize(amount, { name: 'EUR' });

    assert.equal(result.prizeDescription, null);
    assert.equal(result.prizePool, null);
  }
});

test('TAIKAI industries classify themes without supplying location or mode', () => {
  const parsed = parseTaikaiChallenge({ industries: [{ title: 'Healthcare' }, { title: 'Online' }] });
  const result = normalize(parsed);

  assert.equal(parsed.locationText, undefined);
  assert.equal(result.location, null);
  assert.equal(result.mode, 'unknown');
  assert.deepEqual(result.themes, ['health']);
});

test('TAIKAI preserves explicit location text alongside industry themes', () => {
  const parsed = parseTaikaiChallenge({ location: '  Lisbon, Portugal  ', industries: [{ title: 'Healthcare' }] });
  const result = normalize(parsed);

  assert.equal(parsed.locationText, 'Lisbon, Portugal');
  assert.equal(result.location, 'Lisbon, Portugal');
  assert.deepEqual(result.themes, ['health']);
});

test('TAIKAI leaves missing or malformed location and industry values unset', () => {
  const missing = normalize(parseTaikaiChallenge({}));
  const malformed = normalize(parseTaikaiChallenge({ location: {}, industries: [null, {}, { title: 42 }] }));

  assert.equal(missing.location, null);
  assert.deepEqual(missing.themes, ['open']);
  assert.equal(malformed.location, null);
  assert.deepEqual(malformed.themes, ['open']);
});
