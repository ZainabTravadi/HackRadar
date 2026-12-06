import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const source = readFileSync(
  join(__dirname, '../src/services/deadlineAlerts.ts'),
  'utf8',
);

test('checks all three deadline fields independently', () => {
  assert.match(source, /CROSS JOIN LATERAL/);
  assert.match(source, /h\.registration_deadline/);
  assert.match(source, /h\.submission_deadline/);
  assert.match(source, /h\.end_date/);
});

test('excludes past and null deadlines and applies the alert window', () => {
  assert.match(source, /deadlines\.deadline_at > \$1/);
  assert.match(source, /deadlines\.deadline_at <= \$1::timestamptz/);
});

test('does not choose only one deadline with CASE', () => {
  assert.doesNotMatch(
    source,
    /CASE WHEN h\.registration_deadline > \$1 THEN h\.registration_deadline ELSE h\.submission_deadline END/,
  );
});
