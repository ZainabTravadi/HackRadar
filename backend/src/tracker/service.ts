import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '../db';
import {
  hackathonParticipations,
  hackathons,
  trackedHackathons,
  type Hackathon as DbHackathon,
  type TrackedHackathon as DbTrackedHackathon,
} from '../db/schema';
import { computeHackathonStatus } from '../pipeline/status';
import { detectDeadlineConflicts } from './conflicts';
import {
  DEFAULT_PROXIMITY_WINDOW_HOURS,
  TRACKED_STAGES,
  type ConflictAnalysisResult,
  type IcsHackathonInput,
  type TrackedHackathonHackathonDTO,
  type TrackedHackathonItem,
  type TrackedPriority,
  type TrackedStage,
  type TrackerListResponse,
  type TrackerSummary,
} from './types';
import { isUuid, TrackerRequestError, type TrackerPatchInput } from './validation';

const PLATFORM_LABELS: Record<DbHackathon['source'], string> = {
  devpost: 'Devpost',
  mlh: 'MLH',
  devfolio: 'Devfolio',
  unstop: 'Unstop',
  dorahacks: 'DoraHacks',
  taikai: 'TAIKAI',
  hackerearth: 'HackerEarth',
  hack2skill: 'Hack2Skill',
  reskilll: 'Reskilll',
  lablab: 'lablab.ai',
  ethglobal: 'ETHGlobal',
  angelhack: 'AngelHack',
  hackclub: 'Hack Club',
  university: 'University',
  eventbrite: 'Eventbrite',
  luma: 'Luma',
  meetup: 'Meetup',
  github: 'GitHub Events',
  reddit: 'Reddit',
  discord: 'Discord',
  telegram: 'Telegram',
  linkedin: 'LinkedIn',
  twitter: 'X',
  facebook: 'Facebook',
  google: 'Google Events',
  manual: 'Manual',
};

const MODE_LABELS: Record<DbHackathon['mode'], string> = {
  online: 'Online',
  in_person: 'In-person',
  hybrid: 'Hybrid',
  unknown: 'Unknown',
};

function toIsoOrNull(value: Date | null | undefined): string | null {
  return value && Number.isFinite(value.getTime()) ? value.toISOString() : null;
}

function formatPrize(value: number | null): string | null {
  if (value == null || !Number.isFinite(value)) return null;
  return `$${Number(value).toLocaleString('en-US')}`;
}

function toHackathonDto(row: DbHackathon, now: Date): TrackedHackathonHackathonDTO {
  const computed = computeHackathonStatus(
    {
      registrationDeadline: row.registrationDeadline,
      submissionDeadline: row.submissionDeadline,
      startDate: row.startDate,
      eventEndDate: row.endDate,
    },
    now
  ).replace('_', '-') as TrackedHackathonHackathonDTO['status'];

  const platform = PLATFORM_LABELS[row.source] ?? row.source;
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    platform,
    sourceUrl: row.sourceUrl,
    imageUrl: row.imageUrl?.trim() || null,
    organizer: row.organizerName?.trim() || platform,
    mode: MODE_LABELS[row.mode] ?? 'Unknown',
    status: computed,
    eligibility: row.eligibility ?? 'unknown',
    country: row.countryCode ?? null,
    location: row.location ?? null,
    prize: row.prizeDescription?.trim() || formatPrize(row.prizePool),
    tags: Array.isArray(row.themes) ? row.themes.filter(Boolean) : [],
    registrationDeadline: toIsoOrNull(row.registrationDeadline),
    submissionDeadline: toIsoOrNull(row.submissionDeadline),
    startDate: toIsoOrNull(row.startDate),
    eventEndDate: toIsoOrNull(row.endDate),
  };
}

function toTrackedItem(
  tracked: DbTrackedHackathon,
  hackathon: DbHackathon,
  now: Date
): TrackedHackathonItem {
  return {
    id: tracked.id,
    userId: tracked.userId,
    hackathonId: tracked.hackathonId,
    stage: tracked.stage,
    priority: tracked.priority,
    notes: tracked.notes ?? null,
    createdAt: tracked.createdAt.toISOString(),
    updatedAt: tracked.updatedAt.toISOString(),
    hackathon: toHackathonDto(hackathon, now),
  };
}

function buildSummary(
  items: TrackedHackathonItem[],
  conflicts: ConflictAnalysisResult,
  now: Date
): TrackerSummary {
  const byStage: Record<TrackedStage, number> = {
    saved: 0,
    registered: 0,
    participating: 0,
    completed: 0,
    withdrawn: 0,
  };
  let upcomingDeadlinesCount = 0;
  const nowMs = now.getTime();

  for (const item of items) {
    byStage[item.stage]++;
    if (item.stage === 'completed' || item.stage === 'withdrawn') continue;
    const regMs = item.hackathon.registrationDeadline
      ? Date.parse(item.hackathon.registrationDeadline)
      : NaN;
    const subMs = item.hackathon.submissionDeadline
      ? Date.parse(item.hackathon.submissionDeadline)
      : NaN;
    if ((Number.isFinite(regMs) && regMs >= nowMs) || (Number.isFinite(subMs) && subMs >= nowMs)) {
      upcomingDeadlinesCount++;
    }
  }

  return {
    total: items.length,
    byStage,
    activeCount: byStage.saved + byStage.registered + byStage.participating,
    upcomingDeadlinesCount,
    conflictCount: conflicts.conflicts.length,
  };
}

function toConflictInputs(items: TrackedHackathonItem[]) {
  return items.map((item) => ({
    hackathonId: item.hackathonId,
    slug: item.hackathon.slug,
    title: item.hackathon.title,
    stage: item.stage,
    startDate: item.hackathon.startDate,
    endDate: item.hackathon.eventEndDate,
    registrationDeadline: item.hackathon.registrationDeadline,
    submissionDeadline: item.hackathon.submissionDeadline,
  }));
}

export type AnalyticsSyncStage = Exclude<TrackedStage, 'saved'>;
export type ParticipationSyncMode = 'none' | 'update_only' | 'upsert';

/**
 * Determines how a tracker stage change interacts with `hackathon_participations`.
 * Pure helper exported for unit testing.
 *
 * Important business rules:
 * - `saved` MUST NEVER create, update, or delete `hackathon_participations` records.
 * - `withdrawn` only updates an EXISTING participation row (never inserts a new row),
 *   so withdrawing a bookmarked-only event never inflates analytics `registered` counts.
 * - `registered`, `participating`, and `completed` upsert while preserving existing
 *   historical timestamps (`registeredAt`, `participatedAt`, `completedAt`).
 */
export function getParticipationSyncMode(stage: TrackedStage): ParticipationSyncMode {
  if (stage === 'saved') return 'none';
  if (stage === 'withdrawn') return 'update_only';
  return 'upsert';
}

export function shouldSyncParticipationForStage(stage: TrackedStage): stage is AnalyticsSyncStage {
  return getParticipationSyncMode(stage) !== 'none';
}

type TransactionExecutor = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function syncParticipationRecord(
  tx: TransactionExecutor,
  userId: string,
  hackathonId: string,
  stage: TrackedStage,
  now: Date
): Promise<void> {
  if (stage === 'saved') {
    return;
  }

  if (stage === 'withdrawn') {
    await tx
      .update(hackathonParticipations)
      .set({
        status: 'withdrawn',
        updatedAt: now,
      })
      .where(
        and(
          eq(hackathonParticipations.userId, userId),
          eq(hackathonParticipations.hackathonId, hackathonId)
        )
      );
    return;
  }

  const participatedAt = stage === 'participating' || stage === 'completed' ? now : null;
  const completedAt = stage === 'completed' ? now : null;

  await tx
    .insert(hackathonParticipations)
    .values({
      userId,
      hackathonId,
      status: stage,
      registeredAt: now,
      participatedAt,
      completedAt,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [hackathonParticipations.userId, hackathonParticipations.hackathonId],
      set: {
        status: stage,
        participatedAt: participatedAt
          ? sql`COALESCE(${hackathonParticipations.participatedAt}, ${participatedAt})`
          : hackathonParticipations.participatedAt,
        completedAt: completedAt
          ? sql`COALESCE(${hackathonParticipations.completedAt}, ${completedAt})`
          : hackathonParticipations.completedAt,
        updatedAt: now,
      },
    });
}

async function resolveHackathonRow(ref: string): Promise<DbHackathon | null> {
  const condition = isUuid(ref) ? eq(hackathons.id, ref) : eq(hackathons.slug, ref);
  const [row] = await db.select().from(hackathons).where(condition).limit(1);
  return row ?? null;
}

export async function listTrackedHackathons(
  userId: string,
  options: { stage?: TrackedStage | null; proximityWindowHours?: number; now?: Date } = {}
): Promise<TrackerListResponse> {
  const now = options.now ?? new Date();
  const windowHours = options.proximityWindowHours ?? DEFAULT_PROXIMITY_WINDOW_HOURS;

  const rows = await db
    .select({
      tracked: trackedHackathons,
      hackathon: hackathons,
    })
    .from(trackedHackathons)
    .innerJoin(hackathons, eq(trackedHackathons.hackathonId, hackathons.id))
    .where(eq(trackedHackathons.userId, userId))
    .orderBy(desc(trackedHackathons.updatedAt));

  const allItems = rows.map((row) => toTrackedItem(row.tracked, row.hackathon, now));
  const conflicts = detectDeadlineConflicts(toConflictInputs(allItems), {
    proximityWindowHours: windowHours,
  });
  const summary = buildSummary(allItems, conflicts, now);

  const items =
    options.stage && TRACKED_STAGES.includes(options.stage)
      ? allItems.filter((item) => item.stage === options.stage)
      : allItems;

  return { items, summary, conflicts };
}

export async function getTrackedConflicts(
  userId: string,
  proximityWindowHours = DEFAULT_PROXIMITY_WINDOW_HOURS
): Promise<ConflictAnalysisResult> {
  const rows = await db
    .select({
      tracked: trackedHackathons,
      hackathon: hackathons,
    })
    .from(trackedHackathons)
    .innerJoin(hackathons, eq(trackedHackathons.hackathonId, hackathons.id))
    .where(eq(trackedHackathons.userId, userId));

  const inputs = rows.map((row) => ({
    hackathonId: row.tracked.hackathonId,
    slug: row.hackathon.slug,
    title: row.hackathon.title,
    stage: row.tracked.stage,
    startDate: row.hackathon.startDate,
    endDate: row.hackathon.endDate,
    registrationDeadline: row.hackathon.registrationDeadline,
    submissionDeadline: row.hackathon.submissionDeadline,
  }));

  return detectDeadlineConflicts(inputs, { proximityWindowHours });
}

export async function trackHackathon(
  userId: string,
  input: {
    hackathonRef: string;
    stage: TrackedStage;
    priority: TrackedPriority;
    notes: string | null;
  }
): Promise<TrackedHackathonItem> {
  const hackathon = await resolveHackathonRow(input.hackathonRef);
  if (!hackathon) {
    throw new TrackerRequestError('Hackathon not found.', 404);
  }

  const now = new Date();
  let inserted: DbTrackedHackathon | undefined;

  try {
    inserted = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(trackedHackathons)
        .values({
          userId,
          hackathonId: hackathon.id,
          stage: input.stage,
          priority: input.priority,
          notes: input.notes,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      await syncParticipationRecord(tx, userId, hackathon.id, input.stage, now);
      return row;
    });
  } catch (error) {
    const pgCode =
      (error as { code?: string; cause?: { code?: string } })?.code ??
      (error as { cause?: { code?: string } })?.cause?.code;
    if (pgCode === '23505') {
      throw new TrackerRequestError('This hackathon is already in your My Radar tracker.', 409);
    }
    if (pgCode === '23503') {
      throw new TrackerRequestError('Hackathon not found.', 404);
    }
    throw error;
  }

  if (!inserted) {
    throw new TrackerRequestError('Could not save hackathon.', 500);
  }

  return toTrackedItem(inserted, hackathon, now);
}

export async function updateTrackedHackathon(
  userId: string,
  hackathonId: string,
  patch: TrackerPatchInput
): Promise<TrackedHackathonItem> {
  if (!isUuid(hackathonId)) {
    throw new TrackerRequestError('Invalid hackathon ID.', 400);
  }

  const now = new Date();
  const result = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(trackedHackathons)
      .where(
        and(eq(trackedHackathons.userId, userId), eq(trackedHackathons.hackathonId, hackathonId))
      )
      .limit(1);

    if (!existing) {
      return null;
    }

    const nextStage = patch.stage ?? existing.stage;
    const nextPriority = patch.priority ?? existing.priority;
    const nextNotes = Object.hasOwn(patch, 'notes') ? (patch.notes ?? null) : existing.notes;

    const [updated] = await tx
      .update(trackedHackathons)
      .set({
        stage: nextStage,
        priority: nextPriority,
        notes: nextNotes,
        updatedAt: now,
      })
      .where(
        and(eq(trackedHackathons.userId, userId), eq(trackedHackathons.hackathonId, hackathonId))
      )
      .returning();

    if (patch.stage !== undefined) {
      await syncParticipationRecord(tx, userId, hackathonId, nextStage, now);
    }

    const [hackathon] = await tx
      .select()
      .from(hackathons)
      .where(eq(hackathons.id, hackathonId))
      .limit(1);

    if (!updated || !hackathon) return null;
    return toTrackedItem(updated, hackathon, now);
  });

  if (!result) {
    throw new TrackerRequestError('Tracked hackathon not found.', 404);
  }

  return result;
}

export async function untrackHackathon(userId: string, hackathonId: string): Promise<void> {
  if (!isUuid(hackathonId)) {
    throw new TrackerRequestError('Invalid hackathon ID.', 400);
  }

  // Only deletes from tracked_hackathons; historical hackathon_participations and
  // project_submissions records are intentionally preserved.
  const [deleted] = await db
    .delete(trackedHackathons)
    .where(
      and(eq(trackedHackathons.userId, userId), eq(trackedHackathons.hackathonId, hackathonId))
    )
    .returning({ id: trackedHackathons.id });

  if (!deleted) {
    throw new TrackerRequestError('Tracked hackathon not found.', 404);
  }
}

export async function getHackathonForIcs(slug: string): Promise<IcsHackathonInput | null> {
  const [row] = await db.select().from(hackathons).where(eq(hackathons.slug, slug)).limit(1);
  if (!row) return null;
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    sourceUrl: row.sourceUrl,
    organizerName: row.organizerName,
    location: row.location,
    mode: row.mode,
    registrationDeadline: row.registrationDeadline,
    submissionDeadline: row.submissionDeadline,
    startDate: row.startDate,
    endDate: row.endDate,
  };
}
