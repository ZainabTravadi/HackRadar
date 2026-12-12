import { parseHackathonDate } from './date';

export type HackathonStatus = 'upcoming' | 'open' | 'closing_soon' | 'ended';

/** An upcoming lifecycle milestone inside this window is reported as `closing_soon`. */
export const CLOSING_SOON_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;

export interface StatusDates {
  registrationDeadline?: Date | string | null;
  submissionDeadline?: Date | string | null;
  startDate?: Date | string | null;
  eventEndDate?: Date | string | null;
  endDate?: Date | string | null;
}

/**
 * Shared hackathon lifecycle rule, mirroring `backend/src/pipeline/status.ts`.
 *
 * 1. An event is `ended` only when its event end date (`endDate`, alias
 *    `eventEndDate`) is a valid date in the past. Registration and submission
 *    deadlines never end an event, and the start date is not used as a
 *    fallback end date.
 * 2. `closing_soon` means the next lifecycle milestone (registration deadline,
 *    submission deadline or event end) is at most three days away. Only
 *    milestones at or after `now` count, so a closed registration does not hide
 *    a still-ongoing event or suppress a later submission deadline.
 * 3. `open` means a later milestone exists, the event is already in progress,
 *    or dates exist but are all in the past without a valid end date.
 * 4. `upcoming` is the fallback for an event with no usable dates, or an event
 *    whose start date is still in the future.
 *
 * Date-only values (for example `2030-01-01`) are UTC midnight, as defined by
 * ECMAScript. Comparisons use absolute instants so equivalent timezone
 * representations agree. Missing, empty or malformed dates are ignored and
 * never mark an event ended.
 */
export function computeHackathonStatus(dates: StatusDates, now = new Date()): HackathonStatus {
  const nowMs = now.getTime();

  if (hasEventEnded(dates, now)) {
    return 'ended';
  }

  const milestone = resolveNextLifecycleMilestone(dates, now);
  if (milestone) {
    return milestone.getTime() <= nowMs + CLOSING_SOON_WINDOW_MS ? 'closing_soon' : 'open';
  }

  if (!hasAnyUsableDate(dates)) {
    return 'upcoming';
  }

  const start = toDate(dates.startDate);
  if (start && start.getTime() > nowMs) {
    return 'upcoming';
  }

  return 'open';
}

/** True only when the event's own end date is valid and in the past. */
export function hasEventEnded(dates: StatusDates, now = new Date()): boolean {
  const end = resolveEventEndDate(dates);
  return Boolean(end && end.getTime() < now.getTime());
}

/** The event lifecycle end date. The start date is never used as a fallback. */
export function resolveEventEndDate(dates: StatusDates): Date | null {
  return toDate(dates.eventEndDate) ?? toDate(dates.endDate);
}

/**
 * Earliest lifecycle milestone at or after `now`: registration deadline,
 * submission deadline or event end. Past milestones are skipped so each
 * participant deadline is evaluated independently.
 */
export function resolveNextLifecycleMilestone(dates: StatusDates, now = new Date()): Date | null {
  const nowMs = now.getTime();
  const candidates = [
    toDate(dates.registrationDeadline),
    toDate(dates.submissionDeadline),
    resolveEventEndDate(dates),
  ].filter((value): value is Date => value !== null && value.getTime() >= nowMs);

  if (candidates.length === 0) {
    return null;
  }

  return new Date(Math.min(...candidates.map((value) => value.getTime())));
}

/**
 * Display and sort priority only (registration, submission, then event end).
 * It does not decide lifecycle status and must not be used for `ended`.
 */
export function resolveHackathonDeadline(dates: StatusDates): Date | null {
  return toDate(dates.registrationDeadline)
    ?? toDate(dates.submissionDeadline)
    ?? resolveEventEndDate(dates);
}

function hasAnyUsableDate(dates: StatusDates): boolean {
  return Boolean(
    toDate(dates.registrationDeadline) ??
    toDate(dates.submissionDeadline) ??
    toDate(dates.startDate) ??
    resolveEventEndDate(dates),
  );
}

function toDate(value: Date | string | null | undefined): Date | null {
  return parseHackathonDate(value);
}
