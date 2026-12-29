import {
  ACTIVE_CONFLICT_STAGES,
  DEFAULT_PROXIMITY_WINDOW_HOURS,
  MAX_PROXIMITY_WINDOW_HOURS,
  MIN_PROXIMITY_WINDOW_HOURS,
  type ConflictAnalysisResult,
  type ConflictEventInput,
  type ConflictEventRef,
  type ConflictSeverity,
  type ConflictType,
  type IncompleteDateEvent,
  type IncompleteDateReason,
  type ScheduleConflict,
} from './types';

const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const TZ_DATETIME_REGEX = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:?\d{2})$/i;
const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 60 * MS_PER_MINUTE;

const ACTIVE_STAGE_SET = new Set<string>(ACTIVE_CONFLICT_STAGES);

const SEVERITY_RANK: Record<ConflictSeverity, number> = {
  high: 3,
  medium: 2,
  low: 1,
};

/**
 * Parses a Date or ISO timestamp string into a UTC Date instance.
 * Rejects invalid calendar dates (e.g. 2026-02-30) and timezone-naive datetimes
 * so conflict comparisons are deterministic across server timezones.
 */
export function parseStrictUtcDate(value: Date | string | null | undefined): Date | null {
  if (value === null || value === undefined) return null;

  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? value : null;
  }

  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  const dateOnlyMatch = DATE_ONLY_REGEX.exec(trimmed);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    const date = new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));
    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      return null;
    }
    return date;
  }

  if (!TZ_DATETIME_REGEX.test(trimmed)) {
    return null;
  }

  const normalized = trimmed.replace(' ', 'T').replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  const parsed = new Date(normalized);
  if (!Number.isFinite(parsed.getTime())) return null;

  // Reject silent calendar rollovers like 2026-02-30T10:00:00Z.
  const datePartMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(normalized);
  if (datePartMatch) {
    const year = Number(datePartMatch[1]);
    const month = Number(datePartMatch[2]);
    const day = Number(datePartMatch[3]);
    const calendarCheck = new Date(Date.UTC(year, month - 1, day));
    if (
      calendarCheck.getUTCFullYear() !== year ||
      calendarCheck.getUTCMonth() !== month - 1 ||
      calendarCheck.getUTCDate() !== day
    ) {
      return null;
    }
  }

  return parsed;
}

export function formatDurationMinutes(minutes: number): string {
  const safeMinutes = Math.max(0, Math.round(minutes));
  if (safeMinutes === 0) return '0m';

  const days = Math.floor(safeMinutes / (60 * 24));
  const remainingAfterDays = safeMinutes % (60 * 24);
  const hours = Math.floor(remainingAfterDays / 60);
  const mins = remainingAfterDays % 60;

  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (mins > 0 && days === 0) parts.push(`${mins}m`);
  return parts.join(' ') || '0m';
}

function roundHours(minutes: number): number {
  return Math.round((minutes / 60) * 10) / 10;
}

function toRef(event: ConflictEventInput): ConflictEventRef {
  return {
    hackathonId: event.hackathonId,
    slug: event.slug,
    title: event.title,
    stage: event.stage,
  };
}

function pairId(type: ConflictType, a: string, b: string): string {
  return a < b ? `${type}:${a}:${b}` : `${type}:${b}:${a}`;
}

function orderedRefs(a: ConflictEventInput, b: ConflictEventInput): [ConflictEventRef, ConflictEventRef] {
  return a.hackathonId < b.hackathonId ? [toRef(a), toRef(b)] : [toRef(b), toRef(a)];
}

function windowSeverity(overlapMinutes: number): ConflictSeverity {
  if (overlapMinutes >= 24 * 60) return 'high';
  if (overlapMinutes >= 6 * 60) return 'medium';
  return 'low';
}

function deadlineSeverity(gapMinutes: number): ConflictSeverity {
  if (gapMinutes <= 12 * 60) return 'high';
  if (gapMinutes <= 24 * 60) return 'medium';
  return 'low';
}

interface NormalizedEvent {
  raw: ConflictEventInput;
  startMs: number | null;
  endMs: number | null;
  registrationMs: number | null;
  submissionMs: number | null;
}

function inspectIncompleteDates(item: NormalizedEvent): IncompleteDateEvent | null {
  const reasons: IncompleteDateReason[] = [];
  const hasStart = item.startMs !== null;
  const hasEnd = item.endMs !== null;
  const hasReg = item.registrationMs !== null;
  const hasSub = item.submissionMs !== null;

  if (!hasStart && !hasEnd && !hasReg && !hasSub) {
    reasons.push('missing_all_dates');
  } else {
    if (!hasStart && !hasEnd) {
      reasons.push('missing_event_window');
    } else if (!hasStart) {
      reasons.push('missing_start_date');
    } else if (!hasEnd) {
      reasons.push('missing_end_date');
    } else if (item.endMs! < item.startMs!) {
      reasons.push('invalid_event_window');
    }
    if (!hasReg) reasons.push('missing_registration_deadline');
    if (!hasSub) reasons.push('missing_submission_deadline');
  }

  if (reasons.length === 0) return null;
  return {
    hackathonId: item.raw.hackathonId,
    slug: item.raw.slug,
    title: item.raw.title,
    stage: item.raw.stage,
    reasons,
  };
}

function detectWindowOverlaps(items: NormalizedEvent[]): ScheduleConflict[] {
  const intervals = items
    .filter((item) => item.startMs !== null && item.endMs !== null && item.endMs! > item.startMs!)
    .sort((a, b) => a.startMs! - b.startMs! || a.endMs! - b.endMs! || a.raw.hackathonId.localeCompare(b.raw.hackathonId));

  const conflicts: ScheduleConflict[] = [];
  for (let i = 0; i < intervals.length; i++) {
    const first = intervals[i];
    for (let j = i + 1; j < intervals.length; j++) {
      const second = intervals[j];
      // Sorted by startMs; touching endpoints (second.startMs === first.endMs) do not overlap.
      if (second.startMs! >= first.endMs!) break;

      const overlapStartMs = Math.max(first.startMs!, second.startMs!);
      const overlapEndMs = Math.min(first.endMs!, second.endMs!);
      if (overlapEndMs <= overlapStartMs) continue;

      const overlapMinutes = Math.round((overlapEndMs - overlapStartMs) / MS_PER_MINUTE);
      if (overlapMinutes <= 0) continue;

      const formattedDuration = formatDurationMinutes(overlapMinutes);
      const refs = orderedRefs(first.raw, second.raw);
      conflicts.push({
        id: pairId('event_window_overlap', first.raw.hackathonId, second.raw.hackathonId),
        type: 'event_window_overlap',
        severity: windowSeverity(overlapMinutes),
        events: refs,
        durationMinutes: overlapMinutes,
        durationHours: roundHours(overlapMinutes),
        formattedDuration,
        startAt: new Date(overlapStartMs).toISOString(),
        endAt: new Date(overlapEndMs).toISOString(),
        summary: `${first.raw.title} and ${second.raw.title} overlap by ${formattedDuration}.`,
      });
    }
  }
  return conflicts;
}

function detectDeadlineProximity(
  items: NormalizedEvent[],
  field: 'registrationMs' | 'submissionMs',
  type: 'registration_deadline_proximity' | 'submission_deadline_proximity',
  label: string,
  proximityWindowMs: number
): ScheduleConflict[] {
  const milestones = items
    .filter((item) => item[field] !== null)
    .sort((a, b) => a[field]! - b[field]! || a.raw.hackathonId.localeCompare(b.raw.hackathonId));

  const conflicts: ScheduleConflict[] = [];
  for (let i = 0; i < milestones.length; i++) {
    const first = milestones[i];
    const firstMs = first[field]!;
    for (let j = i + 1; j < milestones.length; j++) {
      const second = milestones[j];
      const secondMs = second[field]!;
      const gapMs = secondMs - firstMs;
      if (gapMs > proximityWindowMs) break;

      const gapMinutes = Math.round(gapMs / MS_PER_MINUTE);
      const formattedDuration = formatDurationMinutes(gapMinutes);
      const refs = orderedRefs(first.raw, second.raw);
      conflicts.push({
        id: pairId(type, first.raw.hackathonId, second.raw.hackathonId),
        type,
        severity: deadlineSeverity(gapMinutes),
        events: refs,
        durationMinutes: gapMinutes,
        durationHours: roundHours(gapMinutes),
        formattedDuration,
        startAt: new Date(firstMs).toISOString(),
        endAt: new Date(secondMs).toISOString(),
        summary:
          gapMinutes === 0
            ? `${first.raw.title} and ${second.raw.title} share the same ${label} deadline.`
            : `${first.raw.title} and ${second.raw.title} have ${label} deadlines ${formattedDuration} apart.`,
      });
    }
  }
  return conflicts;
}

function clampProximityHours(value?: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_PROXIMITY_WINDOW_HOURS;
  }
  const rounded = Math.round(value);
  return Math.min(MAX_PROXIMITY_WINDOW_HOURS, Math.max(MIN_PROXIMITY_WINDOW_HOURS, rounded));
}

/**
 * Deterministic deadline conflict detection engine.
 *
 * Complexity:
 * - Sorting active events: O(n log n)
 * - Sweep-line comparisons: O(n + k), where k is the number of detected conflicts.
 *
 * Guarantees:
 * - Completed and withdrawn events are excluded from active conflict analysis.
 * - Touching event windows (end === start) never report false overlaps.
 * - Missing, null, or invalid dates are never fabricated; they are reported in `incompleteEvents`.
 * - Comparisons operate on UTC epoch milliseconds so differing timezone offsets resolve accurately.
 */
export function detectDeadlineConflicts(
  events: ConflictEventInput[],
  options: { proximityWindowHours?: number } = {}
): ConflictAnalysisResult {
  const proximityWindowHours = clampProximityHours(options.proximityWindowHours);
  const proximityWindowMs = proximityWindowHours * MS_PER_HOUR;

  const active: NormalizedEvent[] = [];
  let excludedInactiveCount = 0;

  for (const event of events) {
    if (!ACTIVE_STAGE_SET.has(event.stage)) {
      excludedInactiveCount++;
      continue;
    }

    const start = parseStrictUtcDate(event.startDate);
    const end = parseStrictUtcDate(event.endDate);
    const reg = parseStrictUtcDate(event.registrationDeadline);
    const sub = parseStrictUtcDate(event.submissionDeadline);

    active.push({
      raw: event,
      startMs: start ? start.getTime() : null,
      endMs: end ? end.getTime() : null,
      registrationMs: reg ? reg.getTime() : null,
      submissionMs: sub ? sub.getTime() : null,
    });
  }

  const incompleteEvents = active
    .map(inspectIncompleteDates)
    .filter((item): item is IncompleteDateEvent => item !== null)
    .sort((a, b) => a.title.localeCompare(b.title) || a.hackathonId.localeCompare(b.hackathonId));

  const conflicts: ScheduleConflict[] = [
    ...detectWindowOverlaps(active),
    ...detectDeadlineProximity(
      active,
      'registrationMs',
      'registration_deadline_proximity',
      'registration',
      proximityWindowMs
    ),
    ...detectDeadlineProximity(
      active,
      'submissionMs',
      'submission_deadline_proximity',
      'submission',
      proximityWindowMs
    ),
  ].sort(
    (a, b) =>
      SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] ||
      a.startAt.localeCompare(b.startAt) ||
      a.id.localeCompare(b.id)
  );

  return {
    proximityWindowHours,
    analyzedActiveCount: active.length,
    excludedInactiveCount,
    conflicts,
    incompleteEvents,
  };
}
