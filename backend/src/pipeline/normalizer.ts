import { sourceEnum } from '../db/schema';
import { createHash } from 'node:crypto';
import type { NewHackathon } from '../db/schema';
import { cleanHackathonDescription, cleanHackathonTitle, extractQualityHints, inferHackathonOrganizer } from './qualityCleanup';
import { computeHackathonStatus } from './status';
import { decodeHtmlEntities } from './htmlEntities';

export { decodeHtmlEntities };

type Theme =
  | 'ai'
  | 'web3'
  | 'climate'
  | 'health'
  | 'fintech'
  | 'social'
  | 'gaming'
  | 'security'
  | 'robotics'
  | 'education'
  | 'opensource'
  | 'cloud'
  | 'devtools'
  | 'open';
type Mode = 'online' | 'in_person' | 'hybrid' | 'unknown';
type PrizeType = 'cash' | 'non_cash' | 'mixed' | 'none' | 'unknown';

// Theme keyword dictionary used for fast classification from arbitrary source text.
export const THEME_KEYWORDS: Record<Theme, string[]> = {
  ai: ['ai', 'artificial intelligence', 'machine learning', 'ml', 'llm', 'genai', 'agents'],
  web3: ['web3', 'blockchain', 'crypto', 'defi', 'solidity', 'smart contract', 'nft'],
  climate: ['climate', 'sustainability', 'green', 'environment', 'carbon', 'energy'],
  health: ['health', 'healthcare', 'medical', 'medtech', 'wellness', 'biotech'],
  fintech: ['fintech', 'payments', 'banking', 'finance', 'insurtech', 'trading'],
  social: ['social impact', 'community', 'education', 'ngo', 'inclusion', 'accessibility'],
  gaming: ['game', 'gaming', 'esports', 'unity', 'unreal', 'metagame'],
  security: ['security', 'cyber', 'cybersecurity', 'infosec', 'vulnerability', 'ctf'],
  robotics: ['robot', 'robotics', 'automation', 'mechatronic'],
  education: ['education', 'edtech', 'learning', 'teaching', 'student'],
  opensource: ['open source', 'opensource', 'git', 'github', 'contribute', 'community'],
  cloud: ['cloud', 'aws', 'azure', 'gcp', 'serverless', 'kubernetes'],
  devtools: ['devtools', 'developer tools', 'sdk', 'cli', 'api', 'tooling'],
  open: [],
};

const ONLINE_KEYWORDS = [
  'online',
  'virtual',
  'remote',
  'worldwide',
  'discord',
  'zoom',
  'webinar',
  'virtual event',
  'remote event',
  'streaming',
  'livestream',
  'live stream',
  'google meet',
  'microsoft teams',
  'stream',
  'gather',
  'slack',
  'twitch',
  'youtube live',
  'hopin',
  'gather.town',
  'gather town',
  'airmeet',
  'vfairs',
  'expo platform',
  'virtual platform',
  'online platform',
  'digital event',
  'hybrid event',
  'global',
  'anywhere',
];

const IN_PERSON_KEYWORDS = [
  'in person',
  'in-person',
  'onsite',
  'on-site',
  'venue',
  'location',
  'city',
  'street',
  'campus',
  'auditorium',
  'hall',
  'centre',
  'center',
  'physical',
  'address',
  'building',
  'room',
  'floor',
  'convention center',
  'conference center',
  'hotel',
  'university',
  'college',
  'campus',
  'arena',
  'stadium',
  'museum',
  'expo center',
  'exhibition center',
  'tech hub',
  'innovation center',
  'coworking',
  'incubator',
  'accelerator',
  'maker space',
  'hackerspace',
  'lab',
  'laboratory',
];

const HYBRID_KEYWORDS = [
  'hybrid',
  'both online and in-person',
  'online and onsite',
  'virtual and physical',
  'attend online or in person',
  'join remotely or onsite',
  'flexible attendance',
  'online and in-person',
  'virtual and in-person',
  'remote and onsite',
];

const TITLE_PREFIX_PATTERNS = [
  /^(?:view|save this event|share this event|sales end soon|just added|tomorrow at|today at|this weekend|this week|next week|next weekend|starting soon)\b/i,
  /^(?:tomorrow|today|this weekend|this week|next week|next weekend)\s+at\b[^|•\-:]*?(?:[|•\-:]\s*)?/i,
];

const GENERIC_DESCRIPTION_TERMS = [
  'learn more',
  'join us',
  'register now',
  'view details',
  'click here',
  'read more',
  'discover',
  'explore',
  'browse',
  'host a hackathon',
  'your hackathons',
  'host a hackathons',
  'my hackathons',
  'dashboard',
  'profile',
  'organizer',
  'organizers',
  'guides',
  'guide',
  'documentation',
  'docs',
  'blog',
  'news',
  'resources',
];

// Raw scraper contract consumed by the normalization pipeline.
export type Eligibility = 'open' | 'student_only' | 'invite_only' | 'regional' | 'unknown';

export function normalizeEligibility(value: unknown): Eligibility {
  switch (value) {
    case 'open': case 'student_only': case 'invite_only': case 'regional': return value;
    default: return 'unknown';
  }
}

export interface RawHackathon {
  /** Cheerio listing parsers have already decoded title and description entities. */
  textFormat?: 'html' | 'plain';
  eligibility?: Eligibility;
  title: string;
  description: string;
  sourceUrl: string;
  sourceId: string;
  source:
    | 'devpost'
    | 'mlh'
    | 'devfolio'
    | 'unstop'
    | 'dorahacks'
    | 'taikai'
    | 'hackerearth'
    | 'hack2skill'
    | 'reskilll'
    | 'lablab'
    | 'ethglobal'
    | 'angelhack'
    | 'hackclub'
    | 'university'
    | 'eventbrite'
    | 'luma'
    | 'meetup'
    | 'github'
    | 'reddit'
    | 'discord'
    | 'telegram'
    | 'linkedin'
    | 'twitter'
    | 'facebook'
    | 'google';
  imageUrl?: string | null;
  organizerName?: string;
  registrationDeadline?: Date;
  submissionDeadline?: Date;
  startDate?: Date;
  endDate?: Date;
  prizeText?: string;
  locationText?: string;
  country?: string | null;
  themeText?: string;
  participantCount?: number;
  mode?: 'online' | 'in_person' | 'hybrid' | 'unknown';
  applicationUrl?: string;
  rawData: Record<string, unknown>;
}

// Devfolio provides country names, while the stored country field is ISO alpha-2.
const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
const countryCodesByName = new Map<string, string>();

for (let first = 65; first <= 90; first += 1) {
  for (let second = 65; second <= 90; second += 1) {
    const code = String.fromCharCode(first, second);
    const name = regionNames.of(code);
    if (name && name !== code && name !== 'Unknown Region') {
      const normalizedName = name.toLocaleLowerCase('en');
      if (!countryCodesByName.has(normalizedName)) countryCodesByName.set(normalizedName, code);
    }
  }
}

function normalizeCountryCode(value: string | null | undefined): string | null {
  const country = value?.trim();
  if (!country) return null;

  const name = /^[a-z]{2}$/i.test(country)
    ? regionNames.of(country.toUpperCase())
    : country;
  return name ? countryCodesByName.get(name.toLocaleLowerCase('en')) ?? null : null;
}

// Returns all matching themes from text; falls back to 'open' when no match is found.
export function classifyThemes(text: string): string[] {
  const normalizedText = text.toLowerCase();
  const matchedThemes: Theme[] = [];

  for (const [theme, keywords] of Object.entries(THEME_KEYWORDS) as [Theme, string[]][]) {
    if (theme === 'open') {
      continue;
    }

    const hasMatch = keywords.some((keyword) => {
      const requireEndBoundary = keyword.length <= 3 || keyword.includes(' ');
      if (matchesKeyword(normalizedText, keyword, requireEndBoundary)) return true;

      return keyword.includes(' ')
        && !keyword.endsWith('s')
        && matchesKeyword(normalizedText, `${keyword}s`);
    });
    if (hasMatch) {
      matchedThemes.push(theme);
    }
  }

  return matchedThemes.length > 0 ? matchedThemes : ['open'];
}

// Match complete words or phrases, not incidental substrings.
function matchesKeyword(text: string, keyword: string, requireEndBoundary = true): boolean {
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const endBoundary = requireEndBoundary
    ? '(?=$|[^\\p{L}\\p{M}\\p{N}_])'
    : '(?=$|[^\\p{M}\\p{N}_])';
  return new RegExp(`(?:^|[^\\p{L}\\p{M}\\p{N}_])${escaped}${endBoundary}`, 'u').test(text);
}

// Detects participation mode from location/description language.
export function detectMode(text: string): Mode {
  const normalizedText = text.toLowerCase();

  const hasExplicitHybrid = HYBRID_KEYWORDS.some((keyword) => matchesKeyword(normalizedText, keyword));
  const hasOnline = ONLINE_KEYWORDS.some((keyword) => matchesKeyword(normalizedText, keyword));
  const hasInPerson = IN_PERSON_KEYWORDS.some((keyword) => matchesKeyword(normalizedText, keyword));

  if (hasExplicitHybrid || (hasOnline && hasInPerson)) {
    return 'hybrid';
  }

  if (hasOnline) {
    return 'online';
  }

  if (hasInPerson) {
    return 'in_person';
  }

  return 'unknown';
}

// Parses prize metadata and attempts to extract USD amounts.
export function parsePrize(text: string): { prizePool: number | null; prizeType: PrizeType } {
  const normalizedText = text.trim();
  if (!normalizedText) {
    return { prizePool: null, prizeType: 'unknown' };
  }

  const lowerText = normalizedText.toLowerCase();
  if (/^\$?\s*0(?:\.0+)?$/.test(normalizedText) || /(no\s+prize|without\s+prizes?|no\s+awards?)/.test(lowerText)) {
    return { prizePool: null, prizeType: 'none' };
  }

  const prizeAmounts = extractDollarAmounts(normalizedText);
  const hasPrizeTerms = /(prize|award)/.test(lowerText);
  const hasNonCashTerms = /(swag|credits?|voucher|internship|certificate|merch|goodies)/.test(lowerText);

  if (prizeAmounts.length > 0) {
    const prizePool = prizeAmounts.reduce((sum, amount) => sum + amount, 0);
    if (prizePool <= 0) {
      return { prizePool: null, prizeType: 'none' };
    }
    const prizeType: PrizeType = hasNonCashTerms ? 'mixed' : 'cash';
    return { prizePool, prizeType };
  }

  if (hasPrizeTerms) {
    return { prizePool: null, prizeType: 'non_cash' };
  }

  return { prizePool: null, prizeType: 'unknown' };
}

// Builds a deterministic slug for deduplication and SEO-friendly routing.
export function generateSlug(title: string, source: string, sourceId: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');

  const sanitizedSource = source.toLowerCase().replace(/[^a-z0-9]/g, '');
  const normalizedSourceId = sourceId.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
  const sourceSuffix = normalizedSourceId.slice(-6) || 'unknown';
  const sourceIdHash = sourceId
    ? createHash('sha256').update(sourceId).digest('hex').slice(0, 10)
    : 'unknown0000';

  const safeBase = base || 'hackathon';
  return `${safeBase}-${sanitizedSource}-${sourceSuffix}-${sourceIdHash}`;
}

export function stripHtml(value: string): string {
  if (!value) return '';
  return stripStyleText(decodeHtmlEntities(value.replace(/<[^>]*>/g, ' ')));
}

// Summary inputs have already been through title and description cleanup.
function stripStyleText(value: string): string {
  return value
    .replace(/@media\b[^;{]*/gi, ' ')
    .replace(/\b(?:display|position|margin|padding|width|height|font-size|font-weight|line-height|color|background(?:-color)?|gap|align-items|justify-content|border(?:-[a-z-]+)?|opacity|transform)\s*:\s*[^;]+;?/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanTitleText(value: string): string {
  const cleaned = stripStyleText(value);
  if (!cleaned) {
    return '';
  }

  const normalized = cleaned.replace(/\s+/g, ' ').trim();
  const segments = normalized
    .split(/(?:\s*[|•:-]\s*|\s{2,})/)
    .map((segment) => segment.trim())
    .filter(Boolean);

  const lastMeaningfulSegment = segments.length > 1
    ? segments[segments.length - 1]
    : normalized;

  let title = lastMeaningfulSegment.replace(/\s+/g, ' ').trim();
  for (const pattern of TITLE_PREFIX_PATTERNS) {
    title = title.replace(pattern, '').trim();
  }

  title = title.replace(/^(?:view|save this event|share this event|sales end soon|just added|tomorrow at|today at|this weekend|this week|next week|next weekend|starting soon)\b[\s:•|-]*/i, '').trim();
  title = title.replace(/^(?:at|on|for)\b/i, '').trim();
  title = title.replace(/^[\s•|:\-]+/, '').trim();
  title = title.replace(/[|•\-]+$/, '').trim();
  return title.replace(/\s+/g, ' ').trim();
}

function cleanDescriptionText(value: string): string {
  const cleaned = stripStyleText(value);
  if (!cleaned) {
    return '';
  }

  return cleaned
    .replace(/\s+/g, ' ')
    .replace(/^(?:view|save this event|share this event|sales end soon|just added|tomorrow at|today at)\b/i, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s•|:\-]+/, '')
    .replace(/[\s•|:\-]+$/, '')
    .trim();
}

function looksLikeGenericDescription(text: string): boolean {
  const lowerText = text.toLowerCase();
  if (!lowerText) {
    return true;
  }

  return GENERIC_DESCRIPTION_TERMS.some((term) => lowerText.includes(term)) ||
    /https?:\/\//i.test(lowerText) ||
    /[\u{1F300}-\u{1FAFF}]/u.test(lowerText);
}

function formatModeLabel(mode: Mode): string {
  switch (mode) {
    case 'online':
      return 'Online';
    case 'in_person':
      return 'In-person';
    case 'hybrid':
      return 'Hybrid';
    default:
      return 'Unknown';
  }
}

function formatParticipantCount(value: number): string {
  return `${value.toLocaleString('en-US')} participant${value === 1 ? '' : 's'}`;
}

function buildMeaningfulDescription(
  title: string,
  description: string,
  location: string,
  organizer: string,
  participantCount: number | undefined,
  mode: Mode,
): string {
  const normalizedTitle = cleanTitleText(title);
  const normalizedDescription = cleanDescriptionText(description);

  let summary = normalizedDescription && !looksLikeGenericDescription(normalizedDescription)
    ? normalizedDescription
    : normalizedTitle || 'Hackathon opportunity';

  if (location && !summary.includes(location)) {
    summary = `${summary} • ${location}`;
  }

  if (participantCount && participantCount > 0 && !summary.includes(formatParticipantCount(participantCount))) {
    summary = `${summary} • ${formatParticipantCount(participantCount)}`;
  }

  if (mode !== 'unknown' && !summary.includes(formatModeLabel(mode))) {
    summary = `${summary} • ${formatModeLabel(mode)}`;
  }

  if (organizer && !summary.includes(organizer)) {
    summary = `${summary} • Hosted by ${organizer}`;
  }

  return summary.slice(0, 500);
}

const CORE_SOURCES = sourceEnum.enumValues;

function isCoreSource(source: string): source is typeof CORE_SOURCES[number] {
  return CORE_SOURCES.includes(source as typeof CORE_SOURCES[number]);
}

export function normalizeSource(source: string): typeof CORE_SOURCES[number] {
  const normalizedSource = source.trim().toLowerCase();
  return isCoreSource(normalizedSource)
    ? normalizedSource
    : 'manual';
}

// Converts source-specific raw data into a consistent database insert payload.
export function normalize(raw: RawHackathon): NewHackathon {
  // Strip HTML tags and decode entities from all text fields
  const cleanTitle = cleanHackathonTitle(raw.title, raw.rawData, raw.sourceUrl, raw.textFormat);
  const cleanDescription = cleanHackathonDescription(raw.description, cleanTitle, raw.rawData, raw.textFormat);
  const cleanPrizeText = raw.prizeText ? stripHtml(raw.prizeText).trim() : '';
  const cleanLocationText = raw.locationText ? stripHtml(raw.locationText).trim() : '';
  const cleanOrganizerName = inferHackathonOrganizer(raw, cleanDescription, cleanLocationText);

  const safeSource = normalizeSource(raw.source);

  const analysisText = [cleanTitle, cleanDescription, cleanLocationText, raw.sourceUrl ?? '', cleanOrganizerName, extractQualityHints(raw.rawData)]
    .filter(Boolean)
    .join(' ');
  const themes = classifyThemes(`${analysisText} ${stripHtml(raw.themeText ?? '')}`);
  const mode = raw.mode && raw.mode !== 'unknown'
    ? raw.mode
    : detectMode(analysisText);
  const status = calculateStatus(raw);
  const { prizePool, prizeType } = parsePrize(cleanPrizeText);
  const participantCount = toIntegerOrNull(raw.participantCount);
  const validParticipantCount = participantCount ?? undefined;
  const safeDescription = buildMeaningfulDescription(
    cleanTitle,
    cleanDescription,
    cleanLocationText,
    cleanOrganizerName ?? '',
    validParticipantCount,
    mode,
  );

  return {
    source: safeSource,
    sourceId: raw.sourceId.trim(),
    sourceUrl: raw.sourceUrl.trim(),
    title: cleanTitle,
    slug: generateSlug(cleanTitle, safeSource, raw.sourceId),
    description: safeDescription || null,
    imageUrl: raw.imageUrl === undefined ? undefined : (raw.imageUrl?.trim() || null),
    organizerName: cleanOrganizerName || null,
    registrationDeadline: toDateOrNull(raw.registrationDeadline),
    submissionDeadline: toDateOrNull(raw.submissionDeadline),
    startDate: toDateOrNull(raw.startDate),
    endDate: toDateOrNull(raw.endDate),
    mode,
    themes,
    location: cleanLocationText || null,
    prizePool,
    prizeType,
    prizeDescription: cleanPrizeText && prizeType !== 'none' ? cleanPrizeText : null,
    participantCount,
    canonicalId: null,
    isDuplicate: false,
    scrapedAt: new Date(),
    updatedAt: new Date(),
    // Source payloads are used above for in-memory parsing/quality checks only.
    // Avoid retaining copied HTML/JSON or source response bodies in listings.
    rawData: null,
    countryCode: normalizeCountryCode(raw.country),
    eligibility: normalizeEligibility(raw.eligibility),
    status,
  } satisfies NewHackathon;
}

function calculateStatus(raw: RawHackathon): NewHackathon['status'] {
  return computeHackathonStatus({
    registrationDeadline: raw.registrationDeadline ?? null,
    submissionDeadline: raw.submissionDeadline ?? null,
    eventEndDate: raw.endDate ?? null,
  });
}

const DOLLAR_SUFFIX_MULTIPLIERS: Record<string, number> = {
  k: 1_000,
  thousand: 1_000,
  m: 1_000_000,
  million: 1_000_000,
  b: 1_000_000_000,
  billion: 1_000_000_000,
};

function extractDollarAmounts(text: string): number[] {
  const amounts: number[] = [];
  // A comma or period only continues the amount when followed by a digit.
  // The magnitude suffix must stand alone, so "$100 marketing" stays $100
  // while "$1.5 million", "$2M" and "$500K" scale to their real values.
  const regex = /\$\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)(\s*(?:thousand|million|billion|k|m|b)\b)?(?!\d|[.,]\d)/gi;

  for (const match of text.matchAll(regex)) {
    const numericPart = match[1].replace(/,/g, '');
    const parsed = Number(numericPart);
    if (Number.isNaN(parsed)) {
      continue;
    }

    const suffix = match[2]?.trim().toLowerCase();
    const multiplier = suffix ? DOLLAR_SUFFIX_MULTIPLIERS[suffix] ?? 1 : 1;
    amounts.push(parsed * multiplier);
  }

  return amounts;
}

function toDateOrNull(value: Date | undefined): Date | null {
  if (!value) {
    return null;
  }

  return new Date(value);
}

function toIntegerOrNull(value: number | undefined): number | null {
  if (
    value === undefined ||
    !Number.isFinite(value) ||
    value < 0
  ) {
    return null;
  }
  const integer = Math.trunc(value);
  if (integer > 2_147_483_647) {
    return null;
  }
  return integer;
}
