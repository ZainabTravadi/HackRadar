import { and, asc, eq, inArray } from 'drizzle-orm';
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
  HistoricalEditionInput,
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

function historicalKey(...parts: Array<string | null | undefined>): string {
  return parts.map((part) => (part ?? '').trim().toLowerCase()).join('|');
}

export async function ingestHistoricalIntelligence(
  hackathonId: string,
  input: { editions: HistoricalEditionInput[] }
): Promise<{ editionsInserted: number; outcomesInserted: number; sponsorsInserted: number }> {
  return db.transaction(async (tx) => {
    let editionsInserted = 0;
    let outcomesInserted = 0;
    let sponsorsInserted = 0;

    for (const item of input.editions) {
      const [created] = await tx.insert(hackathonEditions).values({
        parentHackathonId: hackathonId,
        editionName: item.editionName,
        year: item.year,
        startDate: item.startDate ? new Date(item.startDate) : null,
        endDate: item.endDate ? new Date(item.endDate) : null,
        location: item.location ?? null,
        format: (item.format ?? 'unknown') as 'online' | 'in_person' | 'hybrid' | 'unknown',
        themes: item.themes ?? [],
        prizeAmount: item.prizeAmount ?? null,
        prizeCurrency: item.prizeCurrency ?? null,
        sourceUrl: item.sourceUrl ?? null,
        isVerified: item.isVerified === true,
      }).onConflictDoNothing({
        target: [hackathonEditions.parentHackathonId, hackathonEditions.year, hackathonEditions.editionName],
      }).returning();

      const edition = created ?? (await tx.select().from(hackathonEditions).where(and(
        eq(hackathonEditions.parentHackathonId, hackathonId),
        eq(hackathonEditions.year, item.year),
        eq(hackathonEditions.editionName, item.editionName),
      )).limit(1))[0];
      if (!edition) continue;
      if (created) editionsInserted += 1;

      const existingOutcomes = await tx.select({
        projectTitle: historicalOutcomes.projectTitle,
        outcomeType: historicalOutcomes.outcomeType,
        awardCategory: historicalOutcomes.awardCategory,
      }).from(historicalOutcomes).where(eq(historicalOutcomes.editionId, edition.id));
      const outcomeKeys = new Set(existingOutcomes.map((outcome) => historicalKey(outcome.projectTitle, outcome.outcomeType, outcome.awardCategory)));
      for (const outcome of item.outcomes ?? []) {
        const key = historicalKey(outcome.projectTitle, outcome.outcomeType, outcome.awardCategory);
        if (outcomeKeys.has(key)) continue;
        await tx.insert(historicalOutcomes).values({
          editionId: edition.id,
          projectTitle: outcome.projectTitle,
          projectDescription: outcome.projectDescription ?? null,
          outcomeType: outcome.outcomeType,
          awardCategory: outcome.awardCategory ?? null,
          teamName: outcome.teamName ?? null,
          technologies: outcome.technologies ?? [],
          repoUrl: outcome.repoUrl ?? null,
          announcementUrl: outcome.announcementUrl ?? null,
          isVerified: outcome.isVerified === true,
        });
        outcomeKeys.add(key);
        outcomesInserted += 1;
      }

      const existingSponsors = await tx.select({
        sponsorName: historicalSponsors.sponsorName,
        challengeTrack: historicalSponsors.challengeTrack,
      }).from(historicalSponsors).where(eq(historicalSponsors.editionId, edition.id));
      const sponsorKeys = new Set(existingSponsors.map((sponsor) => historicalKey(sponsor.sponsorName, sponsor.challengeTrack)));
      for (const sponsor of item.sponsors ?? []) {
        const key = historicalKey(sponsor.sponsorName, sponsor.challengeTrack);
        if (sponsorKeys.has(key)) continue;
        await tx.insert(historicalSponsors).values({
          editionId: edition.id,
          sponsorName: sponsor.sponsorName,
          sponsorCategory: sponsor.sponsorCategory ?? null,
          challengeTrack: sponsor.challengeTrack ?? null,
          sourceUrl: sponsor.sourceUrl ?? null,
        });
        sponsorKeys.add(key);
        sponsorsInserted += 1;
      }
    }

    return { editionsInserted, outcomesInserted, sponsorsInserted };
  });
}
