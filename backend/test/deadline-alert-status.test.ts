import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { computeHackathonStatus } from '../src/pipeline/status';
import { renderAlertLifecycleStatus } from '../src/services/deadlineAlerts';

const now = new Date('2030-06-15T12:00:00.000Z');
const daysFromNow = (days: number) => new Date(now.getTime() + days * 86_400_000);

test('deadline alert status SQL uses dates and follows the pagination parameter offset', () => {
  const lifecycle = renderAlertLifecycleStatus(now, 13);
  const placeholders = [...new Set(
    [...lifecycle.sql.matchAll(/\$(\d+)/g)].map(([, value]) => Number(value)),
  )].sort((a, b) => a - b);

  assert.doesNotMatch(lifecycle.sql, /\bh\.status\b/i);
  assert.match(lifecycle.sql, /h\.registration_deadline/);
  assert.match(lifecycle.sql, /h\.submission_deadline/);
  assert.match(lifecycle.sql, /h\.end_date/);
  assert.match(lifecycle.sql, /then 'upcoming'/);
  assert.deepEqual(
    placeholders,
    Array.from({ length: lifecycle.params.length }, (_, index) => index + 13),
  );
  assert.ok(lifecycle.params.includes(now.toISOString()));

  const source = readFileSync(resolve(__dirname, '../src/services/deadlineAlerts.ts'), 'utf8');
  assert.match(source, /renderAlertLifecycleStatus\(now, 13\)/);
  assert.match(source, /\(\$7::text IS NULL OR \(\$\{lifecycle\.sql\}\) = \$7\)/);
  assert.match(source, /\(\$12::text IS NULL OR h\.source::text = \$12\)/);
  assert.match(source, /cursor\?\.deadline_kind \?\? null,\s*limit,\s*platformSource,\s*\.\.\.lifecycle\.params/);
  assert.doesNotMatch(source, /h\.status::text\s*=\s*\$7/);
  const deliveryClaim = source.match(/`INSERT INTO notification_deliveries[\s\S]*?RETURNING id`/);
  assert.ok(deliveryClaim);
  assert.doesNotMatch(deliveryClaim[0], /\\n/);
});

test('deadline alert lifecycle follows date changes and treats missing dates as upcoming', () => {
  assert.equal(
    computeHackathonStatus(
      { registrationDeadline: daysFromNow(-1), eventEndDate: daysFromNow(10) },
      now,
    ),
    'open',
  );
  assert.equal(
    computeHackathonStatus({ registrationDeadline: daysFromNow(1) }, now),
    'closing_soon',
  );
  assert.equal(
    computeHackathonStatus({ eventEndDate: daysFromNow(-1) }, now),
    'ended',
  );
  assert.equal(
    computeHackathonStatus({
      registrationDeadline: null,
      submissionDeadline: null,
      startDate: null,
      eventEndDate: null,
    }, now),
    'upcoming',
  );
});

test('alert LIKE filters escape literal wildcards and preserve parameter slots', async () => {
  const { escapeLikePattern } = await import('../src/utils/escapeLikePattern');
  assert.equal(escapeLikePattern('A%B_C\\D'), 'A\\%B\\_C\\\\D');
  assert.equal(escapeLikePattern('ordinary'), 'ordinary');
  assert.equal(escapeLikePattern('all'), 'all');
  assert.equal(escapeLikePattern(''), '');
  const source = readFileSync(resolve(__dirname, '../src/services/deadlineAlerts.ts'), 'utf8');
  for (const [slot, count] of [[4, 4], [5, 1], [6, 2]]) {
    const predicate = "ILIKE '%' || $" + slot + " || '%' ESCAPE '\\\\'";
    assert.equal(source.split(predicate).length - 1, count);
  }
  assert.match(source, /escapeLikePattern\(f\.query \|\| ''\),\s*escapeLikePattern\(f\.theme \|\| 'all'\),\s*escapeLikePattern\(f\.country \|\| 'all'\),\s*statusFilter,/);
  assert.match(source, /Upcoming:\s*'upcoming'/);
  assert.match(source, /mapAlertStatusToDbStatus\(f\.status\)/);
});
