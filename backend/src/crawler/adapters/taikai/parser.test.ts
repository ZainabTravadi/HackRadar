import test from 'node:test';
import assert from 'node:assert/strict';

import { parseTaikaiPayload } from './parser';
import { normalize } from '../../../pipeline/normalizer';

function normalizeTaikaiPrize(prize: unknown, currency?: unknown) {
  const parsed = parseTaikaiPayload({
    data: {
      challenges: [{
        id: 'test-90',
        slug: 'currency-test',
        name: 'Currency Test Hackathon',
        shortDescription: 'A test hackathon',
        prize,
        prizeCurrency: currency,
        organization: {
          name: 'Test Organization',
          slug: 'test-org',
        },
      }],
    },
  });

  assert.equal(parsed.length, 1);

  return normalize(parsed[0]!);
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
