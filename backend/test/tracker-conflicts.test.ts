import assert from 'node:assert/strict';
import test from 'node:test';
import {
  detectDeadlineConflicts,
  formatDurationMinutes,
  parseStrictUtcDate,
} from '../src/tracker/conflicts';
import type { ConflictEventInput } from '../src/tracker/types';

function makeEvent(overrides: Partial<ConflictEventInput> & { hackathonId: string }): ConflictEventInput {
  return {
    slug: `event-${overrides.hackathonId}`,
    title: `Hackathon ${overrides.hackathonId}`,
    stage: 'saved',
    startDate: null,
    endDate: null,
    registrationDeadline: null,
    submissionDeadline: null,
    ...overrides,
  };
}

test('parseStrictUtcDate handles UTC, offsets, date-only, and rejects invalid/naive values', () => {
  const utc = parseStrictUtcDate('2026-06-01T12:00:00Z');
  const ist = parseStrictUtcDate('2026-06-01T17:30:00+05:30');
  assert.ok(utc && ist);
  assert.equal(utc.getTime(), ist.getTime());

  const dateOnly = parseStrictUtcDate('2026-06-01');
  assert.ok(dateOnly);
  assert.equal(dateOnly.toISOString(), '2026-06-01T00:00:00.000Z');

  assert.equal(parseStrictUtcDate('2026-02-30'), null);
  assert.equal(parseStrictUtcDate('2026-02-30T10:00:00Z'), null);
  assert.equal(parseStrictUtcDate('2026-06-01T12:00:00'), null);
  assert.equal(parseStrictUtcDate('not-a-date'), null);
  assert.equal(parseStrictUtcDate(new Date(NaN)), null);
  assert.equal(parseStrictUtcDate(null), null);
});

test('formatDurationMinutes renders readable durations', () => {
  assert.equal(formatDurationMinutes(0), '0m');
  assert.equal(formatDurationMinutes(45), '45m');
  assert.equal(formatDurationMinutes(90), '1h 30m');
  assert.equal(formatDurationMinutes(24 * 60), '1d');
  assert.equal(formatDurationMinutes(26 * 60), '1d 2h');
});

test('detects overlapping event windows with exact duration and ignores touching endpoints', () => {
  const result = detectDeadlineConflicts([
    makeEvent({
      hackathonId: 'a',
      title: 'Alpha',
      startDate: '2026-07-01T00:00:00Z',
      endDate: '2026-07-03T12:00:00Z',
    }),
    makeEvent({
      hackathonId: 'b',
      title: 'Beta',
      startDate: '2026-07-02T00:00:00Z',
      endDate: '2026-07-05T00:00:00Z',
    }),
    // Touches Beta's end exactly -> MUST NOT report an overlap!
    makeEvent({
      hackathonId: 'c',
      title: 'Gamma',
      startDate: '2026-07-05T00:00:00Z',
      endDate: '2026-07-07T00:00:00Z',
    }),
  ]);

  const overlaps = result.conflicts.filter((c) => c.type === 'event_window_overlap');
  assert.equal(overlaps.length, 1);
  assert.equal(overlaps[0].durationHours, 36);
  assert.equal(overlaps[0].formattedDuration, '1d 12h');
  assert.equal(overlaps[0].severity, 'high');
  assert.equal(overlaps[0].startAt, '2026-07-02T00:00:00.000Z');
  assert.equal(overlaps[0].endAt, '2026-07-03T12:00:00.000Z');
});

test('detects timezone-equivalent registration and submission deadline proximity with configurable window', () => {
  const events: ConflictEventInput[] = [
    makeEvent({
      hackathonId: '1',
      title: 'One',
      registrationDeadline: '2026-08-10T12:00:00Z',
      submissionDeadline: '2026-08-20T18:00:00Z',
    }),
    makeEvent({
      hackathonId: '2',
      title: 'Two',
      // Exact same instant in IST (+05:30) as 12:00Z!
      registrationDeadline: '2026-08-10T17:30:00+05:30',
      // 36 hours after One's submission deadline
      submissionDeadline: '2026-08-22T06:00:00Z',
    }),
  ];

  const defaultResult = detectDeadlineConflicts(events, { proximityWindowHours: 48 });
  const regConflict = defaultResult.conflicts.find((c) => c.type === 'registration_deadline_proximity');
  const subConflict = defaultResult.conflicts.find((c) => c.type === 'submission_deadline_proximity');
  assert.ok(regConflict);
  assert.equal(regConflict.durationMinutes, 0);
  assert.equal(regConflict.severity, 'high');
  assert.match(regConflict.summary, /share the same registration deadline/i);

  assert.ok(subConflict);
  assert.equal(subConflict.durationHours, 36);
  assert.equal(subConflict.severity, 'low');

  const tightResult = detectDeadlineConflicts(events, { proximityWindowHours: 24 });
  assert.equal(
    tightResult.conflicts.filter((c) => c.type === 'submission_deadline_proximity').length,
    0
  );
  assert.equal(
    tightResult.conflicts.filter((c) => c.type === 'registration_deadline_proximity').length,
    1
  );
});

test('excludes completed and withdrawn events from active conflicts and reports incomplete dates', () => {
  const result = detectDeadlineConflicts([
    makeEvent({
      hackathonId: 'active-1',
      stage: 'registered',
      startDate: '2026-09-01T00:00:00Z',
      endDate: '2026-09-04T00:00:00Z',
    }),
    makeEvent({
      hackathonId: 'done',
      stage: 'completed',
      startDate: '2026-09-01T00:00:00Z',
      endDate: '2026-09-04T00:00:00Z',
      registrationDeadline: '2026-08-25T00:00:00Z',
    }),
    makeEvent({
      hackathonId: 'dropped',
      stage: 'withdrawn',
      startDate: '2026-09-02T00:00:00Z',
      endDate: '2026-09-05T00:00:00Z',
    }),
    makeEvent({
      hackathonId: 'missing',
      stage: 'saved',
    }),
    makeEvent({
      hackathonId: 'inverted',
      stage: 'participating',
      startDate: '2026-10-10T00:00:00Z',
      endDate: '2026-10-08T00:00:00Z',
    }),
  ]);

  assert.equal(result.analyzedActiveCount, 3);
  assert.equal(result.excludedInactiveCount, 2);
  assert.equal(result.conflicts.length, 0);

  const missingEntry = result.incompleteEvents.find((e) => e.hackathonId === 'missing');
  assert.ok(missingEntry);
  assert.deepEqual(missingEntry.reasons, ['missing_all_dates']);

  const invertedEntry = result.incompleteEvents.find((e) => e.hackathonId === 'inverted');
  assert.ok(invertedEntry);
  assert.ok(invertedEntry.reasons.includes('invalid_event_window'));
});
