import type { AvailabilitySlot, ScheduleConflict, SessionTimeSlot } from './types';

export interface ExistingSessionWindow {
  id: string;
  title: string;
  mentorUserId: string;
  participantUserId: string;
  scheduledStart: Date | string;
  scheduledEnd: Date | string;
  status: string;
}

const ACTIVE_SESSION_STATUSES = new Set(['scheduled', 'rescheduled']);

function toMs(value: Date | string): number {
  return value instanceof Date ? value.getTime() : new Date(value).getTime();
}

export function slotsOverlap(startA: Date | string, endA: Date | string, startB: Date | string, endB: Date | string): boolean {
  const a0 = toMs(startA);
  const a1 = toMs(endA);
  const b0 = toMs(startB);
  const b1 = toMs(endB);
  return a0 < b1 && b0 < a1;
}

/**
 * Checks whether a candidate session slot overlaps any active session for either
 * the mentor or the participant. Optionally ignores one sessionId when rescheduling.
 */
export function detectScheduleConflicts(
  candidate: SessionTimeSlot,
  mentorUserId: string,
  participantUserId: string,
  existingSessions: ExistingSessionWindow[],
  ignoreSessionId?: string
): ScheduleConflict[] {
  const conflicts: ScheduleConflict[] = [];

  for (const session of existingSessions) {
    if (ignoreSessionId && session.id === ignoreSessionId) continue;
    if (!ACTIVE_SESSION_STATUSES.has(session.status)) continue;

    if (!slotsOverlap(candidate.start, candidate.end, session.scheduledStart, session.scheduledEnd)) {
      continue;
    }

    const startIso = session.scheduledStart instanceof Date ? session.scheduledStart.toISOString() : new Date(session.scheduledStart).toISOString();
    const endIso = session.scheduledEnd instanceof Date ? session.scheduledEnd.toISOString() : new Date(session.scheduledEnd).toISOString();

    if (session.mentorUserId === mentorUserId || session.participantUserId === mentorUserId) {
      conflicts.push({
        sessionId: session.id,
        title: session.title,
        scheduledStart: startIso,
        scheduledEnd: endIso,
        party: 'mentor',
      });
    } else if (session.mentorUserId === participantUserId || session.participantUserId === participantUserId) {
      conflicts.push({
        sessionId: session.id,
        title: session.title,
        scheduledStart: startIso,
        scheduledEnd: endIso,
        party: 'participant',
      });
    }
  }

  return conflicts;
}

function hhmmToMinutes(value: string): number {
  const [h, m] = value.split(':').map(Number);
  return h * 60 + m;
}

/**
 * Returns true if the requested ISO time slot fits completely within at least
 * one declared UTC weekly availability window for a mentor.
 */
export function slotFitsAvailability(slot: SessionTimeSlot, availability: AvailabilitySlot[]): boolean {
  if (availability.length === 0) return false;
  const start = new Date(slot.start);
  const end = new Date(slot.end);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) return false;

  // Must fall on the same UTC calendar day to match a single HH:MM window.
  if (
    start.getUTCFullYear() !== end.getUTCFullYear() ||
    start.getUTCMonth() !== end.getUTCMonth() ||
    start.getUTCDate() !== end.getUTCDate()
  ) {
    return false;
  }

  const day = start.getUTCDay();
  const startMin = start.getUTCHours() * 60 + start.getUTCMinutes();
  const endMin = end.getUTCHours() * 60 + end.getUTCMinutes();

  return availability.some((window) => {
    if (window.dayOfWeek !== day) return false;
    return startMin >= hhmmToMinutes(window.startTime) && endMin <= hhmmToMinutes(window.endTime);
  });
}

export function findMatchingSlots(
  preferredSlots: SessionTimeSlot[],
  availability: AvailabilitySlot[]
): SessionTimeSlot[] {
  if (preferredSlots.length === 0 || availability.length === 0) return [];
  return preferredSlots.filter((slot) => slotFitsAvailability(slot, availability));
}
