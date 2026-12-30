import type {
  CapacityPreferences,
  CapacityStatus,
  PlannedHackathonInput,
  PlannerReport,
  ScheduleCollision,
} from './types';

function parseDateMs(value?: string | null): number | null {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

function clamp(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}

export function analyzeScheduleAndCapacity(
  hackathons: PlannedHackathonInput[],
  prefs: CapacityPreferences
): PlannerReport {
  const collisions: ScheduleCollision[] = [];
  const incompleteEvents: Array<{ id: string; title: string; missingFields: string[] }> = [];
  const recommendations: string[] = [];

  const warningWindowMs = Math.max(1, prefs.deadlineWarningDays) * 24 * 60 * 60 * 1000;

  for (const h of hackathons) {
    const missingFields: string[] = [];
    if (!parseDateMs(h.startDate)) missingFields.push('startDate');
    if (!parseDateMs(h.endDate)) missingFields.push('endDate');
    if (!parseDateMs(h.submissionDeadline)) missingFields.push('submissionDeadline');
    if (missingFields.length > 0) {
      incompleteEvents.push({ id: h.id, title: h.title, missingFields });
    }
  }

  for (let i = 0; i < hackathons.length; i++) {
    for (let j = i + 1; j < hackathons.length; j++) {
      const a = hackathons[i];
      const b = hackathons[j];

      const aStart = parseDateMs(a.startDate);
      const aEnd = parseDateMs(a.endDate);
      const bStart = parseDateMs(b.startDate);
      const bEnd = parseDateMs(b.endDate);

      if (aStart !== null && aEnd !== null && bStart !== null && bEnd !== null) {
        if (aStart <= bEnd && bStart <= aEnd) {
          collisions.push({
            type: 'window_overlap',
            hackathonAId: a.id,
            hackathonATitle: a.title,
            hackathonBId: b.id,
            hackathonBTitle: b.title,
            details: `Event participation windows overlap between "${a.title}" and "${b.title}".`,
          });
        }
      }

      const aSub = parseDateMs(a.submissionDeadline);
      const bSub = parseDateMs(b.submissionDeadline);
      if (aSub !== null && bSub !== null) {
        const diffMs = Math.abs(aSub - bSub);
        if (diffMs === 0) {
          collisions.push({
            type: 'identical_deadline',
            hackathonAId: a.id,
            hackathonATitle: a.title,
            hackathonBId: b.id,
            hackathonBTitle: b.title,
            details: `"${a.title}" and "${b.title}" share the exact same submission deadline.`,
          });
        } else if (diffMs <= warningWindowMs) {
          const days = Math.round((diffMs / (24 * 60 * 60 * 1000)) * 10) / 10;
          collisions.push({
            type: 'deadline_proximity',
            hackathonAId: a.id,
            hackathonATitle: a.title,
            hackathonBId: b.id,
            hackathonBTitle: b.title,
            details: `Submission deadlines for "${a.title}" and "${b.title}" are within ${days} day(s).`,
          });
        }
      }
    }
  }

  const weeklyAvailableHours = Math.max(0, prefs.hoursPerDay * prefs.daysPerWeek);
  const totalEstimatedHours = hackathons.reduce((sum, h) => sum + Math.max(0, h.estimatedHours), 0);
  const activeCommitments = hackathons.length;

  const hasHardConflict = collisions.some((c) => c.type === 'identical_deadline');
  const overMaxCommitments = activeCommitments > prefs.maxSimultaneousCommitments;
  const loadRatio = weeklyAvailableHours > 0 ? totalEstimatedHours / weeklyAvailableHours : (totalEstimatedHours > 0 ? 2 : 0);

  let status: CapacityStatus = 'manageable';
  if (hasHardConflict || (collisions.some((c) => c.type === 'window_overlap') && overMaxCommitments)) {
    status = 'scheduling_conflict';
  } else if (loadRatio > 1.0 || overMaxCommitments) {
    status = 'potential_overload';
  } else if (loadRatio >= 0.75 || collisions.length > 0) {
    status = 'high_workload';
  }

  const feasibilityScore = clamp(
    100 -
      collisions.filter((c) => c.type === 'identical_deadline').length * 25 -
      collisions.filter((c) => c.type === 'window_overlap').length * 15 -
      collisions.filter((c) => c.type === 'deadline_proximity').length * 8 -
      (loadRatio > 1 ? Math.min(35, Math.round((loadRatio - 1) * 40)) : 0) -
      (overMaxCommitments ? 15 : 0)
  );

  if (collisions.length > 0) {
    recommendations.push('Prioritize the hackathon with the closest submission deadline and freeze scope early.');
  }
  if (overMaxCommitments) {
    recommendations.push(`You have ${activeCommitments} commitments vs your preferred max of ${prefs.maxSimultaneousCommitments}. Consider deferring one event.`);
  }
  if (loadRatio > 1) {
    recommendations.push('Estimated workload exceeds weekly available hours. Reduce MVP scope or adjust your schedule.');
  }
  if (incompleteEvents.length > 0) {
    recommendations.push(`${incompleteEvents.length} event(s) are missing complete schedule dates; confirm official deadlines.`);
  }
  if (recommendations.length === 0) {
    recommendations.push('Your planned commitments fit comfortably within your configured capacity.');
  }

  return {
    status,
    feasibilityScore,
    weeklyAvailableHours,
    totalEstimatedHours,
    activeCommitments,
    collisions,
    incompleteEvents,
    recommendations,
    disclaimer:
      'Capacity and feasibility scores are deterministic planning estimates based on supplied dates and hours.',
    generatedAt: new Date().toISOString(),
  };
}
