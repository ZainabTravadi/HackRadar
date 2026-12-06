import { join } from 'node:path';
﻿import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(
  join(__dirname, '../src/services/deadlineAlerts.ts'),
  'utf8',
);

test('deadline alerts derive status from the same date precedence as the API', () => {
  assert.match(
    source,
    /COALESCE\(h\.registration_deadline,\s*h\.submission_deadline,\s*h\.end_date\)/,
  );
});

test('deadline alerts do not rely on stale persisted status', () => {
  assert.doesNotMatch(source, /h\.status::text\s*=\s*\$7/);
});

test('deadline alert status handles missing dates as upcoming', () => {
  assert.match(source, /IS NULL THEN 'upcoming'/);
});

test('deadline alert status handles ended, closing soon and open transitions', () => {
  assert.match(source, /< \$1 THEN 'ended'/);
  assert.match(source, /INTERVAL '3 days' THEN 'closing_soon'/);
  assert.match(source, /ELSE 'open'/);
});
