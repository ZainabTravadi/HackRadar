import { desc, eq } from 'drizzle-orm';
import { db } from '../db';
import { hackathonParticipations, hackathons, projectSubmissions } from '../db/schema';
import { calculateAchievements } from './achievements';
import type {
  AnalyticsFilter,
  DistributionItem,
  PersonalAnalyticsResponse,
  TimelineEvent,
} from './types';

function safePercent(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Math.round((numerator / denominator) * 100);
}

function matchesDateFilter(date: Date, filter: AnalyticsFilter): boolean {
  if (filter.period === 'all') return true;
  if (filter.year && date.getUTCFullYear() !== filter.year) return false;
  if (filter.period === 'monthly' && filter.month && date.getUTCMonth() + 1 !== filter.month) return false;
  return true;
}

function countDistribution(values: string[]): DistributionItem[] {
  const map = new Map<string, number>();
  const labels = new Map<string, string>();
  for (const raw of values) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!labels.has(key)) labels.set(key, trimmed);
    map.set(key, (map.get(key) ?? 0) + 1);
  }
  return [...map.entries()]
    .map(([key, count]) => ({ name: labels.get(key) ?? key, count }))
    .sort((a, b) => b.count - a.count);
}

export async function getPersonalAnalytics(
  userId: string,
  filter: AnalyticsFilter
): Promise<PersonalAnalyticsResponse> {
  const [participationRows, submissionRows] = await Promise.all([
    db
      .select({
        id: hackathonParticipations.id,
        hackathonId: hackathonParticipations.hackathonId,
        status: hackathonParticipations.status,
        registeredAt: hackathonParticipations.registeredAt,
        participatedAt: hackathonParticipations.participatedAt,
        completedAt: hackathonParticipations.completedAt,
        hackathonTitle: hackathons.title,
        hackathonThemes: hackathons.themes,
      })
      .from(hackathonParticipations)
      .leftJoin(hackathons, eq(hackathonParticipations.hackathonId, hackathons.id))
      .where(eq(hackathonParticipations.userId, userId))
      .orderBy(desc(hackathonParticipations.registeredAt)),
    db
      .select({
        id: projectSubmissions.id,
        hackathonId: projectSubmissions.hackathonId,
        title: projectSubmissions.title,
        status: projectSubmissions.status,
        technologies: projectSubmissions.technologies,
        languages: projectSubmissions.languages,
        frameworks: projectSubmissions.frameworks,
        repoUrl: projectSubmissions.repoUrl,
        liveUrl: projectSubmissions.liveUrl,
        awardTitle: projectSubmissions.awardTitle,
        isFinalist: projectSubmissions.isFinalist,
        isVerified: projectSubmissions.isVerified,
        submittedAt: projectSubmissions.submittedAt,
        hackathonTitle: hackathons.title,
      })
      .from(projectSubmissions)
      .leftJoin(hackathons, eq(projectSubmissions.hackathonId, hackathons.id))
      .where(eq(projectSubmissions.userId, userId))
      .orderBy(desc(projectSubmissions.submittedAt)),
  ]);

  const filteredRegistrations = participationRows.filter((p) =>
    matchesDateFilter(p.registeredAt, filter)
  );
  const filteredParticipations = participationRows.filter((p) =>
    matchesDateFilter(p.participatedAt ?? p.registeredAt, filter)
  );
  const filteredSubmissionRows = submissionRows.filter((s) =>
    matchesDateFilter(s.submittedAt, filter)
  );
  const filteredSubmissions = filteredSubmissionRows.filter((s) => s.status !== 'draft');
  const availableYears = new Set<number>([new Date().getUTCFullYear()]);
  for (const p of participationRows) {
    availableYears.add(p.registeredAt.getUTCFullYear());
    if (p.participatedAt) availableYears.add(p.participatedAt.getUTCFullYear());
  }
  for (const s of submissionRows) availableYears.add(s.submittedAt.getUTCFullYear());

  const registered = filteredRegistrations.length;
  const participated = filteredParticipations.filter(
    (p) => p.status === 'participating' || p.status === 'completed'
  ).length;
  const completed = filteredParticipations.filter((p) => p.status === 'completed').length;
  const ongoing = filteredParticipations.filter((p) => p.status === 'participating').length;
  const submissions = filteredSubmissions.length;
  const participatedHackathonIds = new Set(
    filteredParticipations
      .filter((p) => p.status === 'participating' || p.status === 'completed')
      .map((p) => p.hackathonId)
  );
  const submittedHackathonIds = new Set(
    filteredSubmissions
      .map((s) => s.hackathonId)
      .filter((hackathonId) => participatedHackathonIds.has(hackathonId))
  );
  const awards = filteredSubmissions.filter(
    (s) => s.isVerified && (Boolean(s.awardTitle) || s.status === 'winner')
  ).length;
  const finalistPositions = filteredSubmissions.filter(
    (s) => s.isVerified && (s.isFinalist || s.status === 'finalist')
  ).length;

  const monthlyMap = new Map<string, number>();
  const yearlyMap = new Map<string, number>();
  const allThemes: string[] = [];

  for (const p of filteredParticipations.filter(
    (item) => item.status === 'participating' || item.status === 'completed'
  )) {
    const dt = p.participatedAt ?? p.registeredAt;
    const monthKey = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
    const yearKey = String(dt.getUTCFullYear());
    monthlyMap.set(monthKey, (monthlyMap.get(monthKey) ?? 0) + 1);
    yearlyMap.set(yearKey, (yearlyMap.get(yearKey) ?? 0) + 1);
    if (Array.isArray(p.hackathonThemes)) {
      allThemes.push(...p.hackathonThemes);
    }
  }

  const timeline: TimelineEvent[] = [];
  for (const p of filteredRegistrations) {
    const title = p.hackathonTitle ?? 'Deleted Hackathon';
    timeline.push({
      id: `reg-${p.id}`,
      type: 'registration',
      title: `Registered for ${title}`,
      hackathonTitle: title,
      date: p.registeredAt.toISOString(),
      verified: false,
    });
  }
  for (const p of filteredParticipations) {
    if (p.participatedAt && (p.status === 'participating' || p.status === 'completed')) {
      const title = p.hackathonTitle ?? 'Deleted Hackathon';
      timeline.push({
        id: `part-${p.id}`,
        type: 'participation',
        title: `Participated in ${title}`,
        hackathonTitle: title,
        date: p.participatedAt.toISOString(),
        verified: false,
      });
    }
  }
  for (const s of filteredSubmissions) {
    const hackTitle = s.hackathonTitle ?? 'Deleted Hackathon';
    timeline.push({
      id: `sub-${s.id}`,
      type: 'submission',
      title: `Submitted ${s.title}`,
      hackathonTitle: hackTitle,
      date: s.submittedAt.toISOString(),
      verified: s.isVerified,
    });
    if (s.isVerified && (s.isFinalist || s.status === 'finalist')) {
      timeline.push({
        id: `fin-${s.id}`,
        type: 'finalist',
        title: `Finalist with ${s.title}`,
        hackathonTitle: hackTitle,
        date: s.submittedAt.toISOString(),
        verified: true,
      });
    }
    if (s.isVerified && (s.awardTitle || s.status === 'winner')) {
      timeline.push({
        id: `awd-${s.id}`,
        type: 'award',
        title: s.awardTitle ? `Won ${s.awardTitle}` : `Award winner with ${s.title}`,
        hackathonTitle: hackTitle,
        date: s.submittedAt.toISOString(),
        verified: true,
      });
    }
  }
  timeline.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const languages = countDistribution(filteredSubmissions.flatMap((s) => s.languages));
  const frameworks = countDistribution(filteredSubmissions.flatMap((s) => s.frameworks));
  const mostUsed = countDistribution(
    filteredSubmissions.flatMap((s) => [...s.technologies, ...s.languages, ...s.frameworks])
  );

  // Achievements are calculated from the user's full persisted history
  const achievements = calculateAchievements(participationRows, submissionRows);

  return {
    availableYears: [...availableYears].sort((a, b) => b - a),
    overview: {
      registered,
      participated,
      completed,
      ongoing,
      submissions,
      awards,
      finalistPositions,
      participationRate: safePercent(participated, filteredParticipations.length),
      submissionRate: safePercent(submittedHackathonIds.size, participatedHackathonIds.size),
    },
    participation: {
      monthly: [...monthlyMap.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([period, count]) => ({ period, count })),
      yearly: [...yearlyMap.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([period, count]) => ({ period, count })),
      statusDistribution: [
        { name: 'Completed', count: completed },
        { name: 'Ongoing', count: ongoing },
        { name: 'Registered', count: filteredParticipations.filter((p) => p.status === 'registered').length },
        { name: 'Withdrawn', count: filteredParticipations.filter((p) => p.status === 'withdrawn').length },
      ].filter((item) => item.count > 0),
      timeline,
    },
    projects: filteredSubmissionRows.map((s) => ({
      id: s.id,
      title: s.title,
      hackathonId: s.hackathonId,
      hackathonTitle: s.hackathonTitle ?? 'Deleted Hackathon',
      status: s.status,
      submittedAt: s.submittedAt.toISOString(),
      technologies: s.technologies,
      languages: s.languages,
      frameworks: s.frameworks,
      repoUrl: s.repoUrl,
      liveUrl: s.liveUrl,
      awardTitle: s.awardTitle,
      isFinalist: s.isFinalist,
      isVerified: s.isVerified,
    })),
    technologies: { languages, frameworks, mostUsed },
    achievements,
    categories: countDistribution(allThemes),
    lastUpdated: new Date().toISOString(),
  };
}
