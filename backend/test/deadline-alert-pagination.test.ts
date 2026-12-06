import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const source = readFileSync(
  join(__dirname, '../src/services/deadlineAlerts.ts'),
  'utf8',
);

test('deadline alert query uses deterministic bounded keyset batches', () => {
  assert.match(source, /ORDER BY deadline_at ASC, h\.id ASC LIMIT 100/);
  assert.match(source, /while \(true\)/);
  assert.match(source, /lastDeadlineAt/);
  assert.match(source, /lastHackathonId/);
  assert.match(source, /\$8::timestamptz/);
  assert.match(source, /\$9::uuid/);
});

test('deadline alert pagination advances using the final row of each batch', () => {
  assert.match(source, /matches\.rows\.length === 0/);
  assert.match(source, /matches\.rows\.length < 100/);
  assert.match(source, /lastMatch(?:: DeadlineMatch)? = matches\.rows\[matches\.rows\.length - 1\]/);
  assert.match(source, /lastDeadlineAt = lastMatch\.deadline_at/);
  assert.match(source, /lastHackathonId = lastMatch\.id/);
});

test('deadline alert pagination does not use offset', () => {
  assert.doesNotMatch(source, /OFFSET\s+\d+/i);
});
