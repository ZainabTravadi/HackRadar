import assert from 'node:assert/strict';
import { sourceEnum } from '../src/db/schema';
import { normalizeSource } from '../src/pipeline/normalizer';

for (const source of sourceEnum.enumValues) {
  assert.equal(normalizeSource(source), source);
  assert.equal(normalizeSource(` ${source.toUpperCase()} `), source);
}

assert.equal(normalizeSource('unknown-source'), 'manual');
assert.equal(normalizeSource(''), 'manual');

console.log('Normalizer source preservation tests passed');
