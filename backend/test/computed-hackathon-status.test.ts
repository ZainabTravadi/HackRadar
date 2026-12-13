import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { computeHackathonStatus } from '../src/pipeline/status';

const server = readFileSync(
  resolve(__dirname, '../src/api/hackathonRoutes.ts'),
  'utf8',
);

assert.match(server, /function normalizeStatusFilter/);
assert.match(server, /const value = status\?\.toLowerCase\(\)\.trim\(\)/);
assert.match(server, /statusMap\[value\]/);
assert.match(server, /status: computedStatus/);
assert.ok(server.includes('${computedStatus} = ${requestedStatus}'));
assert.ok(server.includes('rows.map((row) => toApiHackathon(row, getStatus(row, now)))'));

const whereBuilder = server.match(
  /function buildWhereClause\(params: URLSearchParams\) \{([\s\S]*?)\n\}/,
)?.[1];

assert.ok(whereBuilder, 'buildWhereClause must exist');
assert.doesNotMatch(
  whereBuilder,
  /hackathons\.status/,
  'Filtering must not use the stored database status',
);

const now = new Date('2027-01-01T00:00:00.000Z');
const daysFromNow = (days: number) => new Date(now.getTime() + days * 86_400_000);
// Participant deadlines drive closing_soon, but they never end an event.
assert.notEqual(computeHackathonStatus({ registrationDeadline: daysFromNow(-1) }, now), 'ended');
assert.equal(computeHackathonStatus({ registrationDeadline: now }, now), 'closing_soon');
assert.equal(computeHackathonStatus({ registrationDeadline: daysFromNow(3) }, now), 'closing_soon');
assert.equal(
  computeHackathonStatus(
    { registrationDeadline: new Date(daysFromNow(3).getTime() + 1) },
    now,
  ),
  'open',
);
assert.equal(computeHackathonStatus({ eventEndDate: daysFromNow(-1) }, now), 'ended');
assert.equal(
  computeHackathonStatus({ registrationDeadline: daysFromNow(-1), eventEndDate: daysFromNow(10) }, now),
  'open',
);

console.log('Computed hackathon status regression tests passed');
