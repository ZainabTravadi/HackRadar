export type TrackedStage = 'saved' | 'registered' | 'participating' | 'completed' | 'withdrawn';
export type TrackedPriority = 'low' | 'medium' | 'high';

export const TRACKED_STAGES: readonly TrackedStage[] = [
  'saved',
  'registered',
  'participating',
  'completed',
  'withdrawn',
] as const;

export const TRACKED_PRIORITIES: readonly TrackedPriority[] = ['low', 'medium', 'high'] as const;

export const ACTIVE_CONFLICT_STAGES: readonly TrackedStage[] = [
  'saved',
  'registered',
  'participating',
] as const;

export const DEFAULT_PROXIMITY_WINDOW_HOURS = 48;
export const MIN_PROXIMITY_WINDOW_HOURS = 1;
export const MAX_PROXIMITY_WINDOW_HOURS = 720;
export const MAX_NOTES_LENGTH = 1000;

export interface ConflictEventInput {
  hackathonId: string;
  slug: string;
  title: string;
  stage: TrackedStage;
  startDate?: Date | string | null;
  endDate?: Date | string | null;
  registrationDeadline?: Date | string | null;
  submissionDeadline?: Date | string | null;
}

export type ConflictType =
  | 'event_window_overlap'
  | 'registration_deadline_proximity'
  | 'submission_deadline_proximity';

export type ConflictSeverity = 'high' | 'medium' | 'low';

export interface ConflictEventRef {
  hackathonId: string;
  slug: string;
  title: string;
  stage: TrackedStage;
}

export interface ScheduleConflict {
  id: string;
  type: ConflictType;
  severity: ConflictSeverity;
  events: [ConflictEventRef, ConflictEventRef];
  /** Duration in minutes (overlap length for windows; gap length for deadlines). */
  durationMinutes: number;
  /** Duration rounded to 1 decimal hour. */
  durationHours: number;
  /** Human-readable duration label, e.g. "2d 4h" or "6h 30m". */
  formattedDuration: string;
  /** Window start or earlier deadline in ISO UTC string. */
  startAt: string;
  /** Window end or later deadline in ISO UTC string. */
  endAt: string;
  summary: string;
}

export type IncompleteDateReason =
  | 'missing_all_dates'
  | 'missing_event_window'
  | 'missing_start_date'
  | 'missing_end_date'
  | 'invalid_event_window'
  | 'missing_registration_deadline'
  | 'missing_submission_deadline';

export interface IncompleteDateEvent {
  hackathonId: string;
  slug: string;
  title: string;
  stage: TrackedStage;
  reasons: IncompleteDateReason[];
}

export interface ConflictAnalysisResult {
  proximityWindowHours: number;
  analyzedActiveCount: number;
  excludedInactiveCount: number;
  conflicts: ScheduleConflict[];
  incompleteEvents: IncompleteDateEvent[];
}

export interface TrackedHackathonHackathonDTO {
  id: string;
  slug: string;
  title: string;
  platform: string;
  sourceUrl: string;
  imageUrl: string | null;
  organizer: string;
  mode: string;
  status: 'open' | 'closing-soon' | 'ended' | 'upcoming';
  eligibility: string;
  country: string | null;
  location: string | null;
  prize: string | null;
  tags: string[];
  registrationDeadline: string | null;
  submissionDeadline: string | null;
  startDate: string | null;
  eventEndDate: string | null;
}

export interface TrackedHackathonItem {
  id: string;
  userId: string;
  hackathonId: string;
  stage: TrackedStage;
  priority: TrackedPriority;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  hackathon: TrackedHackathonHackathonDTO;
}

export interface TrackerSummary {
  total: number;
  byStage: Record<TrackedStage, number>;
  activeCount: number;
  upcomingDeadlinesCount: number;
  conflictCount: number;
}

export interface TrackerListResponse {
  items: TrackedHackathonItem[];
  summary: TrackerSummary;
  conflicts: ConflictAnalysisResult;
}

export interface IcsHackathonInput {
  id: string;
  slug: string;
  title: string;
  description?: string | null;
  sourceUrl: string;
  organizerName?: string | null;
  location?: string | null;
  mode?: string | null;
  registrationDeadline?: Date | string | null;
  submissionDeadline?: Date | string | null;
  startDate?: Date | string | null;
  endDate?: Date | string | null;
}
