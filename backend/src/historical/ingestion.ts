import { sanitizeString, sanitizeStringArray, sanitizeUrl } from '../teams/validation';
import type { HistoricalEditionInput, HistoricalOutcomeInput, HistoricalSponsorInput } from './types';

const OUTCOME_TYPES = new Set(['winner', 'finalist', 'honorable_mention', 'track_winner']);
const FORMATS = new Set(['online', 'in_person', 'hybrid', 'unknown']);

function optionalDate(value: unknown): string | null {
  const text = sanitizeString(value, 40);
  if (!text) return null;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function optionalNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

function normalizeOutcome(value: unknown): HistoricalOutcomeInput | null {
  if (!value || typeof value !== 'object') return null;
  const item = value as Record<string, unknown>;
  const projectTitle = sanitizeString(item.projectTitle, 240);
  const outcomeType = sanitizeString(item.outcomeType, 30);
  if (!projectTitle || !outcomeType || !OUTCOME_TYPES.has(outcomeType)) return null;
  return {
    projectTitle,
    projectDescription: sanitizeString(item.projectDescription, 3000),
    outcomeType: outcomeType as HistoricalOutcomeInput['outcomeType'],
    awardCategory: sanitizeString(item.awardCategory, 200),
    teamName: sanitizeString(item.teamName, 200),
    technologies: sanitizeStringArray(item.technologies, 30, 80),
    repoUrl: sanitizeUrl(item.repoUrl),
    announcementUrl: sanitizeUrl(item.announcementUrl),
    isVerified: item.isVerified === true,
  };
}

function normalizeSponsor(value: unknown): HistoricalSponsorInput | null {
  if (!value || typeof value !== 'object') return null;
  const item = value as Record<string, unknown>;
  const sponsorName = sanitizeString(item.sponsorName, 200);
  if (!sponsorName) return null;
  return {
    sponsorName,
    sponsorCategory: sanitizeString(item.sponsorCategory, 120),
    challengeTrack: sanitizeString(item.challengeTrack, 200),
    sourceUrl: sanitizeUrl(item.sourceUrl),
  };
}

export function normalizeHistoricalIngestionPayload(value: unknown): { editions: HistoricalEditionInput[] } {
  if (!value || typeof value !== 'object' || !Array.isArray((value as Record<string, unknown>).editions)) {
    throw new Error('Payload must contain an editions array.');
  }

  const editions: HistoricalEditionInput[] = [];
  const rawEditions = (value as Record<string, unknown>).editions as unknown[];
  for (const raw of rawEditions.slice(0, 100)) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const editionName = sanitizeString(item.editionName, 240);
    const year = typeof item.year === 'number' && Number.isInteger(item.year) ? item.year : Number(item.year);
    if (!editionName || !Number.isInteger(year) || year < 1900 || year > 2200) continue;
    const format = sanitizeString(item.format, 20) ?? 'unknown';
    if (!FORMATS.has(format)) continue;
    const outcomes = Array.isArray(item.outcomes)
      ? item.outcomes.slice(0, 200).map(normalizeOutcome).filter((outcome): outcome is HistoricalOutcomeInput => Boolean(outcome))
      : [];
    const sponsors = Array.isArray(item.sponsors)
      ? item.sponsors.slice(0, 100).map(normalizeSponsor).filter((sponsor): sponsor is HistoricalSponsorInput => Boolean(sponsor))
      : [];
    editions.push({
      editionName,
      year,
      startDate: optionalDate(item.startDate),
      endDate: optionalDate(item.endDate),
      location: sanitizeString(item.location, 200),
      format: format as HistoricalEditionInput['format'],
      themes: sanitizeStringArray(item.themes, 40, 80),
      prizeAmount: optionalNumber(item.prizeAmount),
      prizeCurrency: sanitizeString(item.prizeCurrency, 20),
      sourceUrl: sanitizeUrl(item.sourceUrl),
      isVerified: item.isVerified === true,
      outcomes,
      sponsors,
    });
  }

  return { editions };
}
