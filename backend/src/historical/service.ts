import { asc, eq, inArray } from 'drizzle-orm';
import { db } from '../db';
import { hackathonEditions, historicalOutcomes, historicalSponsors } from '../db/schema';
import {
  aggregateTechnologyTrends,
  analyzeSponsorEvolution,
  analyzeThemeEvolution,
} from './analyzer';
import type {
  EditionSummary,
  HistoricalIntelligenceReport,
  OutcomeSummary,
  SponsorSummary,
} from './types';

export async function getHistoricalIntelligence(
  hackathonId: string
): Promise<HistoricalIntelligenceReport> {
  const editionRows = await db
    .select()
    .from(hackathonEditions)
    .where(eq(hackathonEditions.parentHackathonId, hackathonId))
    .orderBy(asc(hackathonEditions.year));

  const editionIds = editionRows.map((e) => e.id);

  const [outcomeRows, sponsorRows] = editionIds.length > 0
    ? await Promise.all([
        db.select().from(historicalOutcomes).where(inArray(historicalOutcomes.editionId, editionIds)),
        db.select().from(historicalSponsors).where(inArray(historicalSponsors.editionId, editionIds)),
      ])
    : [[], []];

  const editions: EditionSummary[] = editionRows.map((e) => ({
    id: e.id,
    parentHackathonId: e.parentHackathonId,
    editionName: e.editionName,
    year: e.year,
    startDate: e.startDate ? e.startDate.toISOString() : null,
    endDate: e.endDate ? e.endDate.toISOString() : null,
    location: e.location,
    format: e.format,
    themes: e.themes,
    prizeAmount: e.prizeAmount,
    prizeCurrency: e.prizeCurrency,
    sourceUrl: e.sourceUrl,
    isVerified: e.isVerified,
  }));

  const outcomes: OutcomeSummary[] = outcomeRows.map((o) => ({
    id: o.id,
    editionId: o.editionId,
    projectTitle: o.projectTitle,
    projectDescription: o.projectDescription,
    outcomeType: o.outcomeType,
    awardCategory: o.awardCategory,
    teamName: o.teamName,
    technologies: o.technologies,
    repoUrl: o.repoUrl,
    announcementUrl: o.announcementUrl,
    isVerified: o.isVerified,
  }));

  const sponsors: SponsorSummary[] = sponsorRows.map((s) => ({
    id: s.id,
    editionId: s.editionId,
    sponsorName: s.sponsorName,
    sponsorCategory: s.sponsorCategory,
    challengeTrack: s.challengeTrack,
    sourceUrl: s.sourceUrl,
  }));

  const historicalPeriod =
    editions.length === 0
      ? null
      : editions.length === 1
        ? String(editions[0].year)
        : `${editions[0].year}–${editions[editions.length - 1].year}`;

  return {
    hackathonId,
    editionCount: editions.length,
    historicalPeriod,
    editions,
    outcomes,
    sponsors,
    themeEvolution: analyzeThemeEvolution(editions),
    sponsorEvolution: analyzeSponsorEvolution(editions, sponsors),
    technologyTrends: aggregateTechnologyTrends(outcomes),
    prizeHistory: editions.map((e) => ({
      editionId: e.id,
      editionName: e.editionName,
      year: e.year,
      amount: e.prizeAmount,
      currency: e.prizeCurrency,
    })),
    disclaimer:
      'Observed patterns are derived solely from stored historical records. Different currencies are preserved as reported and never summed directly. Historical frequency does not imply causation or predict future winners.',
  };
}
