import type { ConflictAnalysisDTO, TrackedHackathonDTO, TrackedStage } from '@/lib/trackerApi';

export type MilestoneKind = 'registration' | 'submission' | 'event_start' | 'event_end';

export interface CalendarMilestone {
  id: string;
  hackathonId: string;
  slug: string;
  title: string;
  platform: string;
  stage: TrackedStage;
  kind: MilestoneKind;
  label: string;
  date: Date;
  dateKey: string; // YYYY-MM-DD in local browser timezone
  hasConflict: boolean;
}

export const MILESTONE_META: Record<
  MilestoneKind,
  { label: string; shortLabel: string; badgeClass: string; dotClass: string }
> = {
  registration: {
    label: 'Registration deadline',
    shortLabel: 'Reg',
    badgeClass: 'border-cyan-500/40 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300',
    dotClass: 'bg-cyan-500',
  },
  submission: {
    label: 'Submission deadline',
    shortLabel: 'Sub',
    badgeClass: 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
    dotClass: 'bg-amber-500',
  },
  event_start: {
    label: 'Event start',
    shortLabel: 'Start',
    badgeClass: 'border-primary/40 bg-primary/10 text-primary',
    dotClass: 'bg-primary',
  },
  event_end: {
    label: 'Event end',
    shortLabel: 'End',
    badgeClass: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    dotClass: 'bg-emerald-500',
  },
};

export function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function buildConflictHackathonIds(conflicts?: ConflictAnalysisDTO): Set<string> {
  const set = new Set<string>();
  if (!conflicts) return set;
  for (const conflict of conflicts.conflicts) {
    set.add(conflict.events[0].hackathonId);
    set.add(conflict.events[1].hackathonId);
  }
  return set;
}

export function extractMilestones(
  items: TrackedHackathonDTO[],
  conflictHackathonIds: Set<string>
): CalendarMilestone[] {
  const milestones: CalendarMilestone[] = [];

  for (const item of items) {
    const h = item.hackathon;
    const hasConflict = conflictHackathonIds.has(item.hackathonId);
    const candidates: Array<{ kind: MilestoneKind; raw: string | null }> = [
      { kind: 'registration', raw: h.registrationDeadline },
      { kind: 'submission', raw: h.submissionDeadline },
      { kind: 'event_start', raw: h.startDate },
      { kind: 'event_end', raw: h.eventEndDate },
    ];

    for (const candidate of candidates) {
      if (!candidate.raw) continue;
      const date = new Date(candidate.raw);
      if (Number.isNaN(date.getTime())) continue;
      milestones.push({
        id: `${item.hackathonId}:${candidate.kind}`,
        hackathonId: item.hackathonId,
        slug: h.slug,
        title: h.title,
        platform: h.platform,
        stage: item.stage,
        kind: candidate.kind,
        label: MILESTONE_META[candidate.kind].label,
        date,
        dateKey: toLocalDateKey(date),
        hasConflict,
      });
    }
  }

  return milestones.sort(
    (a, b) => a.date.getTime() - b.date.getTime() || a.title.localeCompare(b.title)
  );
}
