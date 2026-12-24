import { db } from '../db';
import { hackathons, type Hackathon as DbHackathon } from '../db/schema';
import { computeHackathonStatus, hackathonStatusSql } from '../pipeline/status';
import { escapeLikePattern } from '../utils/escapeLikePattern';
import { parseHackathonSort } from '../utils/hackathonSorting';
import { and, eq, sql } from 'drizzle-orm';
import type { IncomingMessage, ServerResponse } from 'node:http';
type SendJson = (res: ServerResponse, statusCode: number, body: unknown, origin?: string | null) => void;

type ApiHackathon = {
  slug: string;
  title: string;
  platform: string;
  description: string;
  imageUrl: string | null;
  registrationDeadline: string | null;
  submissionDeadline: string | null;
  startDate: string | null;
  eventEndDate: string | null;
  mode: string;
  status: 'open' | 'closing-soon' | 'ended' | 'upcoming';
  country?: string;
  location: string | null;
  prize?: string;
  tags: string[];
  organizer: string;
  url: string;
  eligibility: DbHackathon['eligibility'];
  updatedHoursAgo: number;
};

function toApiDate(value: Date | null): string | null {
  return value && !Number.isNaN(value.getTime()) ? value.toISOString() : null;
}

function toApiHackathon(
  row: DbHackathon,
  computedStatus: 'open' | 'closing-soon' | 'ended' | 'upcoming' = getStatus(row),
): ApiHackathon {
  const updatedAt = row.updatedAt ?? row.scrapedAt ?? new Date();

  return {
    slug: row.slug,
    title: row.title,
    platform: toPlatformLabel(row.source),
    description: row.description?.trim() || row.title,
    imageUrl: row.imageUrl?.trim() || null,
    registrationDeadline: toApiDate(row.registrationDeadline),
    submissionDeadline: toApiDate(row.submissionDeadline),
    startDate: toApiDate(row.startDate),
    eventEndDate: toApiDate(row.endDate),
    mode: toModeLabel(row.mode),
    status: computedStatus,
    country: row.countryCode ?? undefined,
    location: row.location ?? null,
    prize: row.prizeDescription?.trim() || formatPrize(row.prizePool),
    tags: Array.isArray(row.themes) ? row.themes.filter(Boolean) : [],
    organizer: row.organizerName?.trim() || toPlatformLabel(row.source),
    url: row.sourceUrl,
    eligibility: row.eligibility ?? 'unknown',
    updatedHoursAgo: Math.max(0, Math.floor((Date.now() - updatedAt.getTime()) / 3_600_000)),
  };
}

const PLATFORM_LABELS: Record<DbHackathon['source'], string> = {
  devpost: 'Devpost', mlh: 'MLH', devfolio: 'Devfolio', unstop: 'Unstop', dorahacks: 'DoraHacks',
  taikai: 'TAIKAI', hackerearth: 'HackerEarth', hack2skill: 'Hack2Skill', reskilll: 'Reskilll',
  lablab: 'lablab.ai', ethglobal: 'ETHGlobal', angelhack: 'AngelHack', hackclub: 'Hack Club',
  university: 'University', eventbrite: 'Eventbrite', luma: 'Luma', meetup: 'Meetup',
  github: 'GitHub Events', reddit: 'Reddit', discord: 'Discord', telegram: 'Telegram',
  linkedin: 'LinkedIn', twitter: 'X', facebook: 'Facebook', google: 'Google Events', manual: 'Manual',
};

const PLATFORM_LOOKUP = new Map<string, DbHackathon['source']>(
  (Object.entries(PLATFORM_LABELS) as Array<[DbHackathon['source'], string]>).flatMap(
    ([source, label]) => [
      [source.toLowerCase(), source],
      [label.toLowerCase(), source],
    ],
  ),
);

export function resolvePlatformSource(platform: string): DbHackathon['source'] | null {
  const normalized = platform.trim().toLowerCase();
  if (!normalized) return null;
  return PLATFORM_LOOKUP.get(normalized) ?? null;
}

function toPlatformLabel(source: DbHackathon['source']): string {
  return PLATFORM_LABELS[source] ?? source;
}

function toModeLabel(mode: DbHackathon['mode']): string {
  const labels: Record<DbHackathon['mode'], string> = { online: 'Online', in_person: 'In-person', hybrid: 'Hybrid', unknown: 'Unknown' };
  return labels[mode];
}

function formatPrize(value: number | null): string | undefined {
  if (value == null) return undefined;
  return `$${Number(value).toLocaleString('en-US')}`;
}

function getStatus(row: DbHackathon, now?: Date): 'open' | 'closing-soon' | 'ended' | 'upcoming' {
  return computeHackathonStatus({
    registrationDeadline: row.registrationDeadline,
    submissionDeadline: row.submissionDeadline,
    startDate: row.startDate,
    eventEndDate: row.endDate,
  }, now).replace('_', '-') as 'open' | 'closing-soon' | 'ended' | 'upcoming';
}

function normalizeStatusFilter(status: string | null): DbHackathon['status'] | null {
  const value = status?.toLowerCase().trim();
  if (!value || value === 'all') return null;

  const statusMap: Record<string, DbHackathon['status']> = {
    open: 'open',
    opening: 'open',
    'closing-soon': 'closing_soon',
    'closing soon': 'closing_soon',
    closing_soon: 'closing_soon',
    ended: 'ended',
    upcoming: 'upcoming',
    'not started': 'upcoming',
  };

  const normalized = Object.hasOwn(statusMap, value) ? statusMap[value] : undefined;
  if (!normalized) throw new Error(`Invalid status parameter: ${status}`);

  return normalized;
}

// Server-side filter builder: builds a WHERE expression using parameterized values
function buildWhereClause(params: URLSearchParams) {
  const clauses: any[] = [];
  const q = params.get('q') || params.get('search');
  const mode = params.get('mode');
  const country = params.get('country');
  const theme = params.get('theme');
  const platform = params.get('platform') || params.get('source');

  if (mode && mode !== 'all') {
    const m = mode.toLowerCase().replace(/[-\s]/g, '_');
    const allowedModes = ['online', 'in_person', 'hybrid', 'unknown'];
    if (!allowedModes.includes(m)) throw new Error(`Invalid mode parameter: ${mode}`);
    clauses.push(sql`${hackathons.mode} = ${m}`);
  }

  if (country) {
    const lowered = `%${escapeLikePattern(country.toLowerCase())}%`;
    clauses.push(sql`(LOWER(${hackathons.countryCode}) LIKE ${lowered} ESCAPE '\\' OR LOWER(${hackathons.location}) LIKE ${lowered} ESCAPE '\\')`);
  }

  if (platform) {
    const p = resolvePlatformSource(platform);
    if (!p) throw new Error(`Invalid source/platform parameter: ${platform}`);
    clauses.push(sql`${hackathons.source} = ${p}`);
  }

  if (theme) {
    const t = escapeLikePattern(theme.toLowerCase());
    // match against joined themes string
    clauses.push(sql`LOWER(array_to_string(${hackathons.themes}, ' ')) LIKE ${'%' + t + '%'} ESCAPE '\\'`);
  }

  if (q) {
    const like = `%${escapeLikePattern(q)}%`;
    clauses.push(sql`(${hackathons.title} ILIKE ${like} ESCAPE '\\' OR ${hackathons.description} ILIKE ${like} ESCAPE '\\' OR ${hackathons.organizerName} ILIKE ${like} ESCAPE '\\' OR array_to_string(${hackathons.themes}, ' ') ILIKE ${like} ESCAPE '\\')`);
  }

  if (clauses.length === 0) return null;
  // combine clauses with AND
  return clauses.reduce((acc, c) => (acc ? sql`${acc} AND ${c}` : c), null as any);
}

function parseOptionalBoundedInt(
  value: string | null,
  parameter: string,
  min: number,
  max: number,
): number | null {
  if (value === null) return null;

  const normalized = value.trim();
  if (!normalized || !/^\d+$/.test(normalized)) {
    throw new Error(
      `Invalid ${parameter} parameter: must be an integer between ${min} and ${max}.`,
    );
  }

  const parsed = Number(normalized);
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(
      `Invalid ${parameter} parameter: must be an integer between ${min} and ${max}.`,
    );
  }

  return parsed;
}


export async function handleHackathonRoute(req: IncomingMessage, res: ServerResponse, url: URL, origin: string | undefined, sendJson: SendJson): Promise<boolean> {
  if (req.method !== 'GET') return false;
  if (url.pathname === '/api/hackathons/options') {
    let where;
    let requestedStatus: DbHackathon['status'] | null;
    try {
      where = buildWhereClause(url.searchParams);
      requestedStatus = normalizeStatusFilter(url.searchParams.get('status'));
    } catch (error) {
      sendJson(res, 400, { error: error instanceof Error ? error.message : 'Invalid filter parameters.' }, origin);
      return true;
    }

    const computedStatus = hackathonStatusSql({
      registrationDeadline: hackathons.registrationDeadline,
      submissionDeadline: hackathons.submissionDeadline,
      startDate: hackathons.startDate,
      endDate: hackathons.endDate,
    }, new Date());
    const statusCondition = requestedStatus
      ? sql`${computedStatus} = ${requestedStatus}`
      : sql`${computedStatus} <> 'ended'`;
    const matchingRows = await db.select({
      themes: hackathons.themes,
      countryCode: hackathons.countryCode,
      source: hackathons.source,
    }).from(hackathons).where(and(where ?? undefined, statusCondition));

    const themes = new Set<string>();
    const countries = new Set<string>();
    const platforms = new Set<string>();
    for (const row of matchingRows) {
      row.themes.forEach((theme) => {
        if (theme) themes.add(theme);
      });
      if (row.countryCode) countries.add(row.countryCode);
      platforms.add(toPlatformLabel(row.source));
    }

    sendJson(res, 200, {
      themes: Array.from(themes).sort(),
      countries: Array.from(countries).sort(),
      platforms: Array.from(platforms).sort(),
    }, origin);
    return true;
  }

  if (url.pathname === '/api/hackathons') {
    const sortValue = url.searchParams.get('sort');
    const sort = parseHackathonSort(sortValue);

    if (!sort) {
      sendJson(res, 400, { error: `Invalid sort parameter: ${sortValue}` }, origin);
      return true;
    }

    let where;
    let requestedStatus: DbHackathon['status'] | null;
    let limit: number | null;
    let offset: number;

    try {
      limit = parseOptionalBoundedInt(url.searchParams.get('limit'), 'limit', 1, 100);
      offset = parseOptionalBoundedInt(url.searchParams.get('offset'), 'offset', 0, 100_000) ?? 0;
      where = buildWhereClause(url.searchParams);
      requestedStatus = normalizeStatusFilter(url.searchParams.get('status'));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Invalid parameters';
      sendJson(res, 400, { error: message }, origin);
      return true;
    }
    const now = new Date();
    // Ordering uses the display deadline; lifecycle status uses the shared rule.
    const deadline = sql`coalesce(${hackathons.registrationDeadline}, ${hackathons.submissionDeadline}, ${hackathons.endDate})`;
    const computedStatus = hackathonStatusSql({
      registrationDeadline: hackathons.registrationDeadline,
      submissionDeadline: hackathons.submissionDeadline,
      startDate: hackathons.startDate,
      endDate: hackathons.endDate,
    }, now);
    const statusCondition = requestedStatus
      ? sql`${computedStatus} = ${requestedStatus}`
      : sql`${computedStatus} <> 'ended'`;
    const order = sort === 'newest'
      ? sql`${hackathons.updatedAt} desc nulls last`
      : sort === 'name-asc'
        ? sql`lower(${hackathons.title}) asc`
        : sort === 'name-desc'
          ? sql`lower(${hackathons.title}) desc`
          : sort === 'deadline-latest'
            ? sql`${deadline} desc nulls last`
            : sql`${deadline} asc nulls last`;
    const query = db.select().from(hackathons)
      .where(and(where ?? undefined, statusCondition))
      .orderBy(order, sql`${hackathons.slug} asc`)
      .$dynamic();
    if (limit !== null) query.limit(limit);
    if (offset > 0) query.offset(offset);
    const rows = await query;

    sendJson(res, 200, rows.map((row) => toApiHackathon(row, getStatus(row, now))), origin);

    return true;
  }

  const match = url.pathname.match(/^\/api\/hackathons\/([^/]+)$/);
  if (match) {
    let slug: string;
    try {
      slug = decodeURIComponent(match[1]);
    } catch {
      sendJson(res, 400, { error: 'Malformed URL path encoding' }, origin);
      return true;
    }
    const [row] = await db
      .select()
      .from(hackathons)
      .where(eq(hackathons.slug, slug))
      .limit(1);
    if (!row) { sendJson(res, 404, { error: 'Not found' }, origin); return true; }
    sendJson(res, 200, toApiHackathon(row), origin);
    return true;
  }

  return false;
}
