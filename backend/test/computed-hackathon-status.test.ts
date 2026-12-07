import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const server = readFileSync(
  resolve(__dirname, '../src/api/hackathonRoutes.ts'),
  'utf8',
);

assert.match(server, /function normalizeStatusFilter/);
assert.match(server, /const value = status\?\.toLowerCase\(\)\.trim\(\)/);
assert.match(server, /statusMap\[value\]/);
assert.match(server, /status: computedStatus/);
assert.match(server, /status\.replace\('-', '_'\) !== requestedStatus/);
assert.match(server, /filtered\.map\(\(\{ row, status \}\) => toApiHackathon\(row, status\)\)/);

const whereBuilder = server.match(
  /function buildWhereClause\(params: URLSearchParams\) \{([\s\S]*?)\n\}/,
)?.[1];

assert.ok(whereBuilder, 'buildWhereClause must exist');
assert.doesNotMatch(
  whereBuilder,
  /hackathons\.status/,
  'Filtering must not use the stored database status',
);

console.log('Computed hackathon status regression tests passed');
