import assert from 'node:assert/strict';
import test from 'node:test';
import {
  detectScheduleConflicts,
  findMatchingSlots,
  slotFitsAvailability,
  slotsOverlap,
} from '../src/mentors/scheduling';

const MENTOR = '11111111-1111-4111-8111-111111111111';
const PARTICIPANT = '22222222-2222-4222-8222-222222222222';
const OTHER = '33333333-3333-4333-8333-333333333333';

test('slotsOverlap treats back-to-back sessions as non-overlapping', () => {
  assert.equal(
    slotsOverlap(
      '2026-12-28T10:00:00.000Z',
      '2026-12-28T11:00:00.000Z',
      '2026-12-28T11:00:00.000Z',
      '2026-12-28T12:00:00.000Z'
    ),
    false
  );
  assert.equal(
    slotsOverlap(
      '2026-12-28T10:00:00.000Z',
      '2026-12-28T11:30:00.000Z',
      '2026-12-28T11:00:00.000Z',
      '2026-12-28T12:00:00.000Z'
    ),
    true
  );
});

test('detectScheduleConflicts flags mentor and participant overlaps and ignores cancelled or self session', () => {
  const existing = [
    {
      id: 's-mentor',
      title: 'Mentor Existing',
      mentorUserId: MENTOR,
      participantUserId: OTHER,
      scheduledStart: '2026-12-28T15:00:00.000Z',
      scheduledEnd: '2026-12-28T16:00:00.000Z',
      status: 'scheduled',
    },
    {
      id: 's-participant',
      title: 'Participant Existing',
      mentorUserId: OTHER,
      participantUserId: PARTICIPANT,
      scheduledStart: '2026-12-28T15:30:00.000Z',
      scheduledEnd: '2026-12-28T16:30:00.000Z',
      status: 'rescheduled',
    },
    {
      id: 's-cancelled',
      title: 'Cancelled Session',
      mentorUserId: MENTOR,
      participantUserId: PARTICIPANT,
      scheduledStart: '2026-12-28T15:00:00.000Z',
      scheduledEnd: '2026-12-28T16:00:00.000Z',
      status: 'cancelled',
    },
  ];

  const conflicts = detectScheduleConflicts(
    { start: '2026-12-28T15:15:00.000Z', end: '2026-12-28T15:45:00.000Z' },
    MENTOR,
    PARTICIPANT,
    existing
  );

  assert.equal(conflicts.length, 2);
  assert.ok(conflicts.some((c) => c.party === 'mentor' && c.sessionId === 's-mentor'));
  assert.ok(conflicts.some((c) => c.party === 'participant' && c.sessionId === 's-participant'));

  const ignoringMentor = detectScheduleConflicts(
    { start: '2026-12-28T15:15:00.000Z', end: '2026-12-28T15:45:00.000Z' },
    MENTOR,
    PARTICIPANT,
    existing,
    's-mentor'
  );
  assert.equal(ignoringMentor.length, 1);
  assert.equal(ignoringMentor[0].sessionId, 's-participant');
});

test('slotFitsAvailability and findMatchingSlots check UTC day and time bounds', () => {
  const availability = [
    { dayOfWeek: 1, startTime: '14:00', endTime: '17:00' }, // Monday
  ];

  // 2026-12-28 is a Monday
  const inside = { start: '2026-12-28T14:30:00.000Z', end: '2026-12-28T15:30:00.000Z' };
  const outsideTime = { start: '2026-12-28T16:30:00.000Z', end: '2026-12-28T17:30:00.000Z' };
  const wrongDay = { start: '2026-12-29T14:30:00.000Z', end: '2026-12-29T15:30:00.000Z' };

  assert.equal(slotFitsAvailability(inside, availability), true);
  assert.equal(slotFitsAvailability(outsideTime, availability), false);
  assert.equal(slotFitsAvailability(wrongDay, availability), false);

  const matched = findMatchingSlots([inside, outsideTime, wrongDay], availability);
  assert.equal(matched.length, 1);
  assert.equal(matched[0].start, inside.start);
});
