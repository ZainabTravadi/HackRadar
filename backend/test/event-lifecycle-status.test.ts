import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PgDialect } from 'drizzle-orm/pg-core';
import { hackathons } from '../src/db/schema';
import {
  CLOSING_SOON_WINDOW_MS,
  computeHackathonStatus,
  hackathonStatusSql,
  hasEventEnded,
  resolveNextLifecycleMilestone,
} from '../src/pipeline/status';

const now = new Date('2030-06-15T12:00:00.000Z');
const days = (n: number) => new Date(now.getTime() + n * 86_400_000);
const iso = (n: number) => days(n).toISOString();

// Scenario 1: a past registration deadline with a future event end is not ended.
assert.notEqual(computeHackathonStatus({ registrationDeadline: iso(-5), eventEndDate: iso(10) }, now), 'ended');
assert.equal(computeHackathonStatus({ registrationDeadline: iso(-5), eventEndDate: iso(10) }, now), 'open');

// Scenario 2: a past submission deadline with a future event end is not ended.
assert.notEqual(
  computeHackathonStatus({ registrationDeadline: iso(-10), submissionDeadline: iso(-2), eventEndDate: iso(7) }, now),
  'ended',
);

// Scenario 3: a valid past event end date ends the event, even with future deadlines.
assert.equal(computeHackathonStatus({ eventEndDate: iso(-1) }, now), 'ended');
assert.equal(computeHackathonStatus({ endDate: iso(-1) }, now), 'ended');
assert.equal(computeHackathonStatus({ registrationDeadline: iso(5), eventEndDate: iso(-1) }, now), 'ended');
assert.equal(computeHackathonStatus({ startDate: iso(-1) }, now), 'open');

// Scenario 4: missing dates never mark an event ended.
assert.equal(computeHackathonStatus({}, now), 'upcoming');
assert.equal(
  computeHackathonStatus({ registrationDeadline: null, submissionDeadline: null, startDate: null, endDate: null }, now),
  'upcoming',
);
assert.notEqual(computeHackathonStatus({ registrationDeadline: iso(-2) }, now), 'ended');
assert.notEqual(computeHackathonStatus({ submissionDeadline: iso(-2) }, now), 'ended');
assert.equal(hasEventEnded({ startDate: iso(-30) }, now), false, 'start date must not act as an end date');
assert.equal(computeHackathonStatus({ startDate: iso(4) }, now), 'upcoming');

// Scenario 5: invalid dates never mark an event ended.
for (const invalid of ['', '   ', 'not-a-date', '2026-02-30', '2026-13-01', 'invalid']) {
  assert.notEqual(computeHackathonStatus({ eventEndDate: invalid }, now), 'ended', invalid);
  assert.notEqual(computeHackathonStatus({ registrationDeadline: invalid, endDate: null }, now), 'ended', invalid);
}
assert.notEqual(computeHackathonStatus({ eventEndDate: '2030-06-15T12:00:00' }, now), 'ended');
assert.notEqual(computeHackathonStatus({ eventEndDate: '2030-06-15 12:00:00' }, now), 'ended');

// Scenario 6: equivalent instants in different offsets agree.
assert.equal(computeHackathonStatus({ eventEndDate: '2030-06-14T00:00:00Z' }, now), 'ended');
assert.equal(computeHackathonStatus({ eventEndDate: '2030-06-14T05:30:00+05:30' }, now), 'ended');
assert.equal(computeHackathonStatus({ eventEndDate: '2030-06-15T23:59:59+00:00' }, now), 'closing_soon');
assert.equal(computeHackathonStatus({ eventEndDate: '2030-06-20T04:00:00+05:30' }, now), 'open');
assert.equal(computeHackathonStatus({ eventEndDate: '2030-06-19T22:30:00Z' }, now), 'open');
// Date-only values are UTC midnight, so they compare consistently on every host.
assert.equal(computeHackathonStatus({ eventEndDate: '2030-06-15' }, now), 'ended');
assert.equal(computeHackathonStatus({ eventEndDate: '2030-06-20' }, now), 'open');
assert.equal(computeHackathonStatus({ eventEndDate: '2030-06-15T07:00:00-04:00' }, now), 'ended');
assert.equal(computeHackathonStatus({ eventEndDate: '2030-06-15T08:00:00-04:00' }, now), 'closing_soon');

// Milestones: past participant deadlines are skipped, not treated as "ended".
assert.equal(
  resolveNextLifecycleMilestone({ submissionDeadline: iso(-1), endDate: iso(9) }, now)?.toISOString(),
  days(9).toISOString(),
);
const boundary = new Date(now.getTime() + CLOSING_SOON_WINDOW_MS);
assert.equal(computeHackathonStatus({ endDate: boundary }, now), 'closing_soon');
assert.equal(
  computeHackathonStatus({ endDate: new Date(boundary.getTime() + 1) }, now),
  'open',
);
assert.equal(computeHackathonStatus({ startDate: iso(4), registrationDeadline: iso(1) }, now), 'closing_soon');

// Scenario 11: the SQL form follows the same rule and has no start date fallback.
const dialect = new PgDialect();
const statusSql = dialect.sqlToQuery(hackathonStatusSql({
  registrationDeadline: hackathons.registrationDeadline,
  submissionDeadline: hackathons.submissionDeadline,
  startDate: hackathons.startDate,
  endDate: hackathons.endDate,
}, now)).sql;
assert.match(statusSql, /when "hackathons"\."end_date" < \$\d+ then 'ended'/);
assert.equal((statusSql.match(/then 'ended'/g) ?? []).length, 1, 'only the event end date may end an event');
assert.doesNotMatch(statusSql, /start_date" < \$\d+ then 'ended'/, 'start date must not end an event');
assert.doesNotMatch(statusSql, /registration_deadline" < \$\d+ then 'ended'/);
assert.doesNotMatch(statusSql, /submission_deadline" < \$\d+ then 'ended'/);
assert.match(statusSql, /least\(/);
assert.match(statusSql, /then 'closing_soon'/);

const updaterSource = readFileSync(resolve(__dirname, '../src/pipeline/statusUpdater.ts'), 'utf8');
assert.match(updaterSource, /hackathonStatusSql/, 'the updater must reuse the shared lifecycle rule');
assert.doesNotMatch(updaterSource, /start_date/, 'the updater must not fall back to the start date');
assert.doesNotMatch(updaterSource, /coalesce/i, 'the updater must not keep the old deadline precedence');

const routesSource = readFileSync(resolve(__dirname, '../src/api/hackathonRoutes.ts'), 'utf8');
assert.match(routesSource, /hackathonStatusSql/, 'API filtering must reuse the shared lifecycle rule');
assert.doesNotMatch(routesSource, /when \$\{deadline\} < /, 'API filtering must not end events from the display deadline');

// Scenario 10: all three milestones are candidates for deadline alerts.
const alertsSource = readFileSync(resolve(__dirname, '../src/services/deadlineAlerts.ts'), 'utf8');
assert.match(alertsSource, /CROSS JOIN LATERAL/);
assert.match(alertsSource, /'registration', h\.registration_deadline/);
assert.match(alertsSource, /'submission', h\.submission_deadline/);
assert.match(alertsSource, /'event_end', h\.end_date/);
assert.doesNotMatch(
  alertsSource,
  /CASE WHEN h\.registration_deadline > \$1 THEN h\.registration_deadline ELSE h\.submission_deadline END/i,
  'one deadline must not suppress the other',
);

console.log('Event lifecycle status regression tests passed');
