import {
  DEFAULT_PROXIMITY_WINDOW_HOURS,
  MAX_NOTES_LENGTH,
  MAX_PROXIMITY_WINDOW_HOURS,
  MIN_PROXIMITY_WINDOW_HOURS,
  TRACKED_PRIORITIES,
  TRACKED_STAGES,
  type TrackedPriority,
  type TrackedStage,
} from './types';

export class TrackerRequestError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 400
  ) {
    super(message);
    this.name = 'TrackerRequestError';
  }
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

export function parseTrackedStage(value: unknown): TrackedStage | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase();
  return TRACKED_STAGES.includes(normalized as TrackedStage) ? (normalized as TrackedStage) : null;
}

export function parseTrackedPriority(value: unknown): TrackedPriority | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase();
  return TRACKED_PRIORITIES.includes(normalized as TrackedPriority)
    ? (normalized as TrackedPriority)
    : null;
}

export function validateNotes(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') {
    throw new TrackerRequestError('Notes must be a string or null.', 400);
  }
  const normalized = value.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (normalized.length > MAX_NOTES_LENGTH) {
    throw new TrackerRequestError(`Notes must be at most ${MAX_NOTES_LENGTH} characters.`, 400);
  }
  return normalized.length > 0 ? normalized : null;
}

export function parseProximityWindowHours(value: string | null): number {
  if (value === null || value.trim() === '') return DEFAULT_PROXIMITY_WINDOW_HOURS;
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new TrackerRequestError(
      `Invalid windowHours parameter: must be an integer between ${MIN_PROXIMITY_WINDOW_HOURS} and ${MAX_PROXIMITY_WINDOW_HOURS}.`,
      400
    );
  }
  const parsed = Number(trimmed);
  if (
    !Number.isSafeInteger(parsed) ||
    parsed < MIN_PROXIMITY_WINDOW_HOURS ||
    parsed > MAX_PROXIMITY_WINDOW_HOURS
  ) {
    throw new TrackerRequestError(
      `Invalid windowHours parameter: must be an integer between ${MIN_PROXIMITY_WINDOW_HOURS} and ${MAX_PROXIMITY_WINDOW_HOURS}.`,
      400
    );
  }
  return parsed;
}

export function validateHackathonRef(value: unknown): string {
  if (typeof value !== 'string') {
    throw new TrackerRequestError('A valid hackathonId or hackathonSlug is required.', 400);
  }
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 250) {
    throw new TrackerRequestError('A valid hackathonId or hackathonSlug is required.', 400);
  }
  return trimmed;
}

export function mapBodyParseError(error: unknown): TrackerRequestError | null {
  if (error instanceof TrackerRequestError) return error;
  if (error instanceof SyntaxError) {
    return new TrackerRequestError('Invalid JSON payload.', 400);
  }
  if (error instanceof Error) {
    if (error.message === 'Request body too large') {
      return new TrackerRequestError('Request body too large.', 413);
    }
    if (error.message === 'Invalid JSON payload') {
      return new TrackerRequestError('Invalid JSON payload.', 400);
    }
  }
  return null;
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

export function safeDecodePathSegment(segment: string): string | null {
  try {
    const decoded = decodeURIComponent(segment);
    return decoded.trim() ? decoded : null;
  } catch {
    return null;
  }
}

export function parseCreateTrackerBody(raw: unknown): {
  hackathonRef: string;
  stage: TrackedStage;
  priority: TrackedPriority;
  notes: string | null;
} {
  if (!isPlainObject(raw)) {
    throw new TrackerRequestError('Request body must be a JSON object.', 400);
  }

  const hackathonRef = validateHackathonRef(raw.hackathonId ?? raw.hackathonSlug ?? raw.slug);

  let stage: TrackedStage = 'saved';
  if (raw.stage !== undefined) {
    const parsedStage = parseTrackedStage(raw.stage);
    if (!parsedStage) {
      throw new TrackerRequestError(
        `Invalid stage. Must be one of: ${TRACKED_STAGES.join(', ')}.`,
        400
      );
    }
    stage = parsedStage;
  }

  let priority: TrackedPriority = 'medium';
  if (raw.priority !== undefined) {
    const parsedPriority = parseTrackedPriority(raw.priority);
    if (!parsedPriority) {
      throw new TrackerRequestError(
        `Invalid priority. Must be one of: ${TRACKED_PRIORITIES.join(', ')}.`,
        400
      );
    }
    priority = parsedPriority;
  }

  const notes = validateNotes(raw.notes);
  return { hackathonRef, stage, priority, notes };
}

export interface TrackerPatchInput {
  stage?: TrackedStage;
  priority?: TrackedPriority;
  notes?: string | null;
}

const ALLOWED_PATCH_KEYS = new Set(['stage', 'priority', 'notes']);

export function parsePatchTrackerBody(raw: unknown): TrackerPatchInput {
  if (!isPlainObject(raw)) {
    throw new TrackerRequestError('Request body must be a JSON object.', 400);
  }

  const keys = Object.keys(raw);
  if (keys.length === 0) {
    throw new TrackerRequestError('At least one field (stage, priority, or notes) is required.', 400);
  }

  for (const key of keys) {
    if (!ALLOWED_PATCH_KEYS.has(key)) {
      throw new TrackerRequestError(`Unsupported field: ${key}.`, 400);
    }
  }

  const patch: TrackerPatchInput = {};
  if (Object.hasOwn(raw, 'stage')) {
    const parsedStage = parseTrackedStage(raw.stage);
    if (!parsedStage) {
      throw new TrackerRequestError(
        `Invalid stage. Must be one of: ${TRACKED_STAGES.join(', ')}.`,
        400
      );
    }
    patch.stage = parsedStage;
  }

  if (Object.hasOwn(raw, 'priority')) {
    const parsedPriority = parseTrackedPriority(raw.priority);
    if (!parsedPriority) {
      throw new TrackerRequestError(
        `Invalid priority. Must be one of: ${TRACKED_PRIORITIES.join(', ')}.`,
        400
      );
    }
    patch.priority = parsedPriority;
  }

  if (Object.hasOwn(raw, 'notes')) {
    patch.notes = validateNotes(raw.notes);
  }

  return patch;
}
