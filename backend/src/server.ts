import 'dotenv/config';
import { summarizeCrawlResults } from './ops/crawlJobSummary';

import { createServer, type ServerResponse, type IncomingMessage } from 'node:http';
import { randomUUID } from 'node:crypto';
import { URL } from 'node:url';

import {
  CRAWLER_HISTORY_DEFAULT_LIMIT,
  CRAWLER_HISTORY_MAX_LIMIT,
  CRAWLER_METRICS_DEFAULT_HOURS,
  CRAWLER_METRICS_MAX_HOURS,
  CRAWLER_METRICS_RAW_DEFAULT_LIMIT,
  CRAWLER_METRICS_RAW_MAX_LIMIT,
  CRAWLER_METRICS_RAW_MAX_OFFSET,
  parseNonNegativeBoundedInteger,
  parsePositiveBoundedNumber,
} from './utils/crawlerQueryParams';

import { db, getPool } from './db';
import { consumePublicRateLimit, getClientIp, getRateLimitWindowSeconds } from './middleware/publicRateLimit';
import { hackathons, type Hackathon as DbHackathon } from './db/schema';
import { distributedLockService } from './crawler/core/distributedLock';
import { sourceIntervalService } from './crawler/core/sourceIntervals';
import { crawlQueueService } from './crawler/core/queueService';
import { crawlerMetrics, cacheRefreshStatus } from './db/schema';
import { computeHackathonStatus, resolveHackathonDeadline } from './pipeline/status';
import { parseHackathonSort, sortHackathons } from './utils/hackathonSorting';
import { eq, desc, count, sql } from 'drizzle-orm';
import { InitiativeSubmissionError, submitInitiativeApplication } from './services/initiativeApplications';
import { completeCrawlJobRun, startCrawlJobRun } from './services/crawlJobRuns';
import { isMaintainerBearer } from './utils/maintainerAuth';
import { logPrivacySafeFailure } from './utils/safeLog';
import { handleNotificationRoute } from './notificationRoutes';
import {
  getFellowshipContributor,
  getFellowshipLeaderboard,
  getPublicContributorsResult,
  recordMergedContribution,
  type RecordContributionInput,
} from './services/fellowship';

type ApiHackathon = {
  slug: string;
  title: string;
  platform: string;
  description: string;
  imageUrl: string | null;
  registrationDeadline: string | null;
  submissionDeadline: string | null;
  eventEndDate: string | null;
  mode: string;
  status: 'open' | 'closing-soon' | 'ended' | 'upcoming';
  country?: string;
  location: string | null;
  prize?: string;
  tags: string[];
  organizer: string;
  url: string;
  updatedHoursAgo: number;
};

const PORT = Number(process.env.PORT || 3001);
const HOST = '0.0.0.0';
const FRONTEND_URL = process.env.FRONTEND_URL?.trim().replace(/\/$/, '');
const FRONTEND_ORIGINS = new Set([
  FRONTEND_URL,
  ...(process.env.FRONTEND_ALLOWED_ORIGINS || '').split(',').map((value) => value.trim().replace(/\/$/, '')),
].filter((value): value is string => Boolean(value)));
const INTERNAL_SECRET = process.env.HACKRADAR_INTERNAL_SECRET || process.env.INTERNAL_SECRET || (process.env.NODE_ENV === 'production' ? '' : 'dev-secret-change-in-production');
const MAINTAINER_SECRET = process.env.HACKRADAR_MAINTAINER_SECRET || '';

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
    eventEndDate: toApiDate(row.endDate),
    mode: toModeLabel(row.mode),
    status: computedStatus,
    country: row.countryCode ?? undefined,
    location: row.location ?? null,
    prize: row.prizeDescription?.trim() || formatPrize(row.prizePool),
    tags: Array.isArray(row.themes) ? row.themes.filter(Boolean) : [],
    organizer: row.organizerName?.trim() || toPlatformLabel(row.source),
    url: row.sourceUrl,
    updatedHoursAgo: Math.max(0, Math.floor((Date.now() - updatedAt.getTime()) / 3_600_000)),
  };
}

function toPlatformLabel(source: DbHackathon['source']): string {
  const labels: Record<DbHackathon['source'], string> = {
    devpost: 'Devpost', mlh: 'MLH', devfolio: 'Devfolio', unstop: 'Unstop', dorahacks: 'DoraHacks',
    taikai: 'TAIKAI', hackerearth: 'HackerEarth', hack2skill: 'Hack2Skill', reskilll: 'Reskilll',
    lablab: 'lablab.ai', ethglobal: 'ETHGlobal', angelhack: 'AngelHack', hackclub: 'Hack Club',
    university: 'University', eventbrite: 'Eventbrite', luma: 'Luma', meetup: 'Meetup',
    github: 'GitHub Events', reddit: 'Reddit', discord: 'Discord', telegram: 'Telegram',
    linkedin: 'LinkedIn', twitter: 'X', facebook: 'Facebook', google: 'Google Events', manual: 'Manual',
  };
  return labels[source] ?? source;
}

function toModeLabel(mode: DbHackathon['mode']): string {
  const labels: Record<DbHackathon['mode'], string> = { online: 'Online', in_person: 'In-person', hybrid: 'Hybrid', unknown: 'Unknown' };
  return labels[mode];
}

function formatPrize(value: number | null): string | undefined {
  if (value == null) return undefined;
  return `$${Number(value).toLocaleString('en-US')}`;
}

function getStatus(row: DbHackathon): 'open' | 'closing-soon' | 'ended' | 'upcoming' {
  return computeHackathonStatus({
    registrationDeadline: row.registrationDeadline,
    submissionDeadline: row.submissionDeadline,
    eventEndDate: row.endDate,
  }).replace('_', '-') as 'open' | 'closing-soon' | 'ended' | 'upcoming';
}

function isLocalOrigin(origin: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) || /^https?:\/\/\[::1\](?::\d+)?$/.test(origin);
}

function isAllowedOrigin(origin: string): boolean {
  if (!origin) {
    return false;
  }

  if (FRONTEND_ORIGINS.has(origin)) {
    return true;
  }

  return isLocalOrigin(origin);
}

function getCorsHeaders(origin?: string | null) {
  const allowedOrigin = origin && isAllowedOrigin(origin) ? origin : null;

  return {
    ...(allowedOrigin ? { 'Access-Control-Allow-Origin': allowedOrigin } : {}),
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function sendJson(res: ServerResponse, statusCode: number, body: unknown, origin?: string | null) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    ...getCorsHeaders(origin),
  });
  if (statusCode === 204) {
    res.end();
    return;
  }

  res.end(JSON.stringify(body));
}

function parseBody(req: IncomingMessage, maxBytes = 32 * 1024): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let body = '';
    let bytesRead = 0;
    let tooLarge = false;

    req.on('data', (chunk) => {
      if (tooLarge) return;
      bytesRead += Buffer.byteLength(chunk);
      if (bytesRead > maxBytes) {
        tooLarge = true;
        reject(new Error('Request body too large'));
        return;
      }

      body += chunk;
    });

    req.on('end', () => {
      if (tooLarge) return;
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

async function getHackathons(): Promise<DbHackathon[]> {
  return db.select().from(hackathons);
}

async function getProductionScheduler() {
  const { productionScheduler } = await import('./crawler/core/productionScheduler');
  return productionScheduler;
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

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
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
    const p = platform.toLowerCase();
    const allowed = [
      'devpost', 'mlh', 'devfolio', 'unstop', 'dorahacks', 'taikai', 'hackerearth', 'hack2skill', 'reskilll', 'lablab', 'ethglobal', 'angelhack', 'hackclub', 'university', 'eventbrite', 'luma', 'meetup', 'github', 'reddit', 'discord', 'telegram', 'linkedin', 'twitter', 'facebook', 'google', 'manual'
    ];
    if (!allowed.includes(p)) throw new Error(`Invalid source/platform parameter: ${platform}`);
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

function checkInternalAuth(req: IncomingMessage): boolean {
  if (!INTERNAL_SECRET) {
    return false;
  }

  const auth = req.headers.authorization || '';
  return auth === `Bearer ${INTERNAL_SECRET}` || auth === INTERNAL_SECRET;
}

function checkMaintainerAuth(req: IncomingMessage): boolean {
  return isMaintainerBearer(req.headers.authorization, MAINTAINER_SECRET, INTERNAL_SECRET);
}

export const server = createServer((req, res) => {
  void handleRequest(req, res).catch((error: unknown) => {
    logPrivacySafeFailure('request_handler_failed');
    if (res.headersSent) {
      res.destroy(error instanceof Error ? error : undefined);
      return;
    }

    sendJson(res, 503, { error: 'Service temporarily unavailable.' }, req.headers.origin);
  });
});

async function handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;

  if (req.method === 'OPTIONS') {
    if (origin && !isAllowedOrigin(origin)) {
      sendJson(res, 403, { error: 'Origin not allowed' }, origin);
      return;
    }

    sendJson(res, 204, {}, origin);
    return;
  }

  if (url.pathname === '/internal/crawl' && req.method === 'POST') {
    if (!checkInternalAuth(req)) {
      sendJson(res, 401, { error: 'Unauthorized' }, origin);
      return;
    }
    const jobId = randomUUID();
    try {
      await startCrawlJobRun(jobId);
      const productionScheduler = await getProductionScheduler();
      const results = await productionScheduler.runFullCycle();
      const summary = {
        ...summarizeCrawlResults(results),
        timestamp: new Date().toISOString(),
      };
      const succeeded = summary.failed === 0;
      const status = summary.status;
      await completeCrawlJobRun(jobId, status, {
        total: summary.totalSources,
        succeeded: summary.success,
        failed: summary.failed,
        skipped: summary.skipped,
      }, summary.failed > 0 ? `${summary.failed} source or scheduler failures.` : undefined);
      console.info(JSON.stringify({ event: 'crawl_job_completed', jobId, ...summary }));
      sendJson(res, succeeded ? 200 : 500, { success: succeeded, summary, results }, origin);
    } catch (error) {
      await completeCrawlJobRun(jobId, 'failed', { total: 0, succeeded: 0, failed: 1, skipped: 0 }, 'Crawl job failed.').catch(() => undefined);
      console.error(JSON.stringify({ event: 'crawl_job_failed', jobId, message: 'unexpected crawl job error' }));
      sendJson(res, 500, { success: false, error: 'Internal crawl failed.' }, origin);
    }
    return;
  }

  if (url.pathname === '/internal/lock/status' && req.method === 'GET') {
    if (!checkInternalAuth(req)) { sendJson(res, 401, { error: 'Unauthorized' }, origin); return; }
    const status = await distributedLockService.isLocked('scheduler_run', 'scheduler');
    sendJson(res, 200, status, origin);
    return;
  }

  if (url.pathname === '/internal/lock/release' && req.method === 'POST') {
    if (!checkInternalAuth(req)) { sendJson(res, 401, { error: 'Unauthorized' }, origin); return; }
    await distributedLockService.forceRelease('scheduler_run', 'scheduler');
    sendJson(res, 200, { released: true }, origin);
    return;
  }

  if (url.pathname === '/internal/intervals' && req.method === 'GET') {
    if (!checkInternalAuth(req)) { sendJson(res, 401, { error: 'Unauthorized' }, origin); return; }
    const intervals = await sourceIntervalService.getAllConfigs();
    sendJson(res, 200, intervals, origin);
    return;
  }

  if (url.pathname === '/internal/queue/stats' && req.method === 'GET') {
    if (!checkInternalAuth(req)) { sendJson(res, 401, { error: 'Unauthorized' }, origin); return; }
    const stats = await crawlQueueService.getQueueStats();
    sendJson(res, 200, stats, origin);
    return;
  }

  if (url.pathname === '/internal/initiatives/community-contributors/conclude' && req.method === 'POST') {
    if (!checkMaintainerAuth(req)) { sendJson(res, 401, { error: 'Unauthorized' }, origin); return; }
    const result = await getPool().query(
      `UPDATE initiatives SET status = 'concluded', concluded_at = now(), updated_at = now()
       WHERE slug = 'community-contributors' AND status = 'active' AND concluded_at IS NULL
       RETURNING id`,
    );
    if (result.rowCount !== 1) { sendJson(res, 409, { error: 'Initiative missing or already concluded.' }, origin); return; }
    console.info(JSON.stringify({ event: 'initiative_concluded', initiative: 'community-contributors' }));
    sendJson(res, 200, { concluded: true }, origin);
    return;
  }

  if (url.pathname === '/health' && req.method === 'GET') {
    sendJson(res, 200, { status: 'healthy', timestamp: new Date().toISOString(), uptime: process.uptime() }, origin);
    return;
  }

  if (url.pathname === '/health/ready' && req.method === 'GET') {
    try {
      await getPool().query('SELECT 1');
      sendJson(res, 200, { status: 'ready', database: 'connected', timestamp: new Date().toISOString() }, origin);
    } catch {
      sendJson(res, 503, { status: 'not_ready', database: 'unavailable' }, origin);
    }
    return;
  }

  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/crawler/')) {
    const rateLimit = await consumePublicRateLimit(getClientIp(req));
    const headers = {
      'RateLimit-Limit': String(rateLimit.limit),
      'RateLimit-Remaining': String(rateLimit.remaining),
      'RateLimit-Reset': String(rateLimit.resetAt),
      'RateLimit-Policy': `${rateLimit.limit};w=${Math.ceil(getRateLimitWindowSeconds())}`,
      ...(rateLimit.limited ? { 'Retry-After': String(rateLimit.retryAfterSeconds) } : {}),
    };
    for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
    if (rateLimit.limited) {
      sendJson(res, 429, { error: 'Too many requests. Please retry after the rate limit window resets.' }, origin);
      return;
    }
  }

  if (await handleNotificationRoute(req, res, url, origin && isAllowedOrigin(origin) ? origin : undefined)) return;

  if (url.pathname === '/crawler/status' && req.method === 'GET') {
    const productionScheduler = await getProductionScheduler();
    const health = await productionScheduler.getHealthStatus();
    sendJson(res, 200, health, origin);
    return;
  }

  if (url.pathname === '/crawler/history' && req.method === 'GET') {
    let limit: number;
    try {
      limit = parsePositiveBoundedNumber(url.searchParams.get('limit'), 'limit', CRAWLER_HISTORY_DEFAULT_LIMIT, CRAWLER_HISTORY_MAX_LIMIT, true);
    } catch (error) {
      sendJson(res, 400, { error: error instanceof Error ? error.message : 'Invalid limit parameter.' }, origin);
      return;
    }

    const metrics = await db.select().from(crawlerMetrics).orderBy(desc(crawlerMetrics.startedAt)).limit(limit);
    sendJson(res, 200, metrics, origin);
    return;
  }

  if (url.pathname === '/crawler/metrics' && req.method === 'GET') {
    let hours: number;
    let limit: number;
    let offset: number;
    try {
      hours = parsePositiveBoundedNumber(url.searchParams.get('hours'), 'hours', CRAWLER_METRICS_DEFAULT_HOURS, CRAWLER_METRICS_MAX_HOURS);
      limit = parsePositiveBoundedNumber(
        url.searchParams.get('limit'),
        'limit',
        CRAWLER_METRICS_RAW_DEFAULT_LIMIT,
        CRAWLER_METRICS_RAW_MAX_LIMIT,
        true,
      );
      offset = parseNonNegativeBoundedInteger(
        url.searchParams.get('offset'),
        'offset',
        0,
        CRAWLER_METRICS_RAW_MAX_OFFSET,
      );
    } catch (error) {
      sendJson(res, 400, { error: error instanceof Error ? error.message : 'Invalid query parameters.' }, origin);
      return;
    }

    const since = new Date(Date.now() - hours * 60 * 60 * 1000);
    const [sourceMetrics, raw] = await Promise.all([
      db
        .select({
          source: crawlerMetrics.source,
          total: count(),
          success: sql<number>`count(*) filter (where ${crawlerMetrics.success})`,
          failed: sql<number>`count(*) filter (where not ${crawlerMetrics.success})`,
          itemsFound: sql<number>`coalesce(sum(${crawlerMetrics.itemsFound}), 0)`,
          itemsNew: sql<number>`coalesce(sum(${crawlerMetrics.itemsNew}), 0)`,
          avgDuration: sql<number>`coalesce(avg(coalesce(${crawlerMetrics.durationMs}, 0)), 0)`,
        })
        .from(crawlerMetrics)
        .where(sql`${crawlerMetrics.startedAt} >= ${since}`)
        .groupBy(crawlerMetrics.source),
      db
        .select()
        .from(crawlerMetrics)
        .where(sql`${crawlerMetrics.startedAt} >= ${since}`)
        .orderBy(desc(crawlerMetrics.startedAt), desc(crawlerMetrics.id))
        .limit(limit)
        .offset(offset),
    ]);

    const aggregated = Object.fromEntries(
      sourceMetrics.map((source) => [
        source.source,
        {
          total: Number(source.total),
          success: Number(source.success),
          failed: Number(source.failed),
          itemsFound: Number(source.itemsFound),
          itemsNew: Number(source.itemsNew),
          avgDuration: Number(source.avgDuration),
        },
      ]),
    );
    const total = sourceMetrics.reduce((sum, source) => sum + Number(source.total), 0);
    sendJson(
      res,
      200,
      {
        periodHours: hours,
        sources: aggregated,
        raw,
        rawPagination: {
          total,
          limit,
          offset,
          returned: raw.length,
          hasMore: offset + raw.length < total,
        },
      },
      origin,
    );
    return;
  }

  if (url.pathname === '/crawler/queue' && req.method === 'GET') {
    const stats = await crawlQueueService.getQueueStats();
    const pending = await crawlQueueService.getDueJobs(50);
    const retry = await db.select().from(crawlerMetrics).where(eq(crawlerMetrics.crawlType, 'retry')).orderBy(desc(crawlerMetrics.startedAt)).limit(50);
    sendJson(res, 200, { stats, pending, retry }, origin);
    return;
  }

  if (url.pathname === '/crawler/cache' && req.method === 'GET') {
    const cache = await db.select().from(cacheRefreshStatus);
    sendJson(res, 200, cache, origin);
    return;
  }

  // Allow POST for the initiative application endpoint; otherwise only GET is permitted
  if (
    req.method !== 'GET' &&
    !(url.pathname === '/api/initiative/applications' && req.method === 'POST') &&
    !(url.pathname === '/internal/initiatives/community-contributors/conclude' && req.method === 'POST') &&
    !(url.pathname === '/internal/fellowship/contributions' && req.method === 'POST')
  ) {
    sendJson(res, 405, { error: 'Method not allowed' }, origin);
    return;
  }

  if (url.pathname === '/api/contributors' && req.method === 'GET') {
    const result = await getPublicContributorsResult();
    sendJson(
      res,
      200,
      {
        updatedAt: new Date().toISOString(),
        contributors: result.contributors,
        partial: result.partial,
      },
      origin,
    );
    return;
  }

  if (url.pathname === '/api/fellowship/leaderboard' && req.method === 'GET') {
    const leaderboard = await getFellowshipLeaderboard();
    sendJson(res, 200, {
      updatedAt: new Date().toISOString(),
      leaderboard,
    }, origin);
    return;
  }

  const fellowshipContributorMatch = url.pathname.match(/^\/api\/fellowship\/contributors\/([^/]+)$/);
  if (fellowshipContributorMatch && req.method === 'GET') {
    let username: string;
    try {
      username = decodeURIComponent(fellowshipContributorMatch[1]);
    } catch {
      sendJson(res, 400, { error: 'Malformed URL path encoding' }, origin);
      return;
    }
    const contributor = await getFellowshipContributor(username);
    if (!contributor) {
      sendJson(res, 404, { error: 'Contributor not found' }, origin);
      return;
    }
    sendJson(res, 200, { contributor, updatedAt: new Date().toISOString() }, origin);
    return;
  }

  if (url.pathname === '/internal/fellowship/contributions' && req.method === 'POST') {
    if (!checkInternalAuth(req)) {
      sendJson(res, 401, { error: 'Unauthorized' }, origin);
      return;
    }

    try {
      const body = await parseBody(req, 64 * 1024);
      const result = await recordMergedContribution(body as RecordContributionInput);
      sendJson(res, result.recorded ? 201 : 200, {
        success: result.recorded,
        duplicate: result.duplicate,
        ...(result.recorded ? { contribution: result.contribution } : {}),
        ...(result.recorded || result.duplicate ? {} : { reason: result.reason }),
      }, origin);
      return;
    } catch (error) {
      if (error instanceof Error && error.message === 'Invalid JSON payload') {
        sendJson(res, 400, { success: false, error: error.message }, origin);
        return;
      }
      if (error instanceof Error && error.message === 'Request body too large') {
        sendJson(res, 413, { success: false, error: error.message }, origin);
        return;
      }
      console.error(JSON.stringify({ event: 'fellowship_contribution_record_failed' }));
      sendJson(res, 500, { success: false, error: 'Unable to record contribution.' }, origin);
      return;
    }
  }

  if (url.pathname === '/api/hackathons/options' && req.method === 'GET') {
    let where;
    let requestedStatus: DbHackathon['status'] | null;
    try {
      where = buildWhereClause(url.searchParams);
      requestedStatus = normalizeStatusFilter(url.searchParams.get('status'));
    } catch (error) {
      sendJson(res, 400, { error: error instanceof Error ? error.message : 'Invalid filter parameters.' }, origin);
      return;
    }

    const rows: DbHackathon[] = where
      ? await db.select().from(hackathons).where(where)
      : await getHackathons();
    const matchingRows = rows.filter((row) => {
      const status = getStatus(row);
      if (requestedStatus && status.replace('-', '_') !== requestedStatus) return false;
      if (status === 'ended' && requestedStatus !== 'ended') return false;
      return true;
    });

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
    return;
  }

  if (url.pathname === '/api/hackathons') {
    const sortValue = url.searchParams.get('sort');
    const sort = parseHackathonSort(sortValue);

    if (!sort) {
      sendJson(res, 400, { error: `Invalid sort parameter: ${sortValue}` }, origin);
      return;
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
      return;
    }
    const rows: DbHackathon[] = where
      ? await db.select().from(hackathons).where(where)
      : await getHackathons();

    const allFiltered = sortHackathons(rows, sort)
      .map((row) => ({ row, status: getStatus(row) }))
      .filter(({ status }) => {
        if (requestedStatus && status.replace('-', '_') !== requestedStatus) return false;
        if (status === 'ended' && requestedStatus !== 'ended') return false;
        return true;
      });

    const filtered = limit !== null
      ? allFiltered.slice(offset, offset + limit)
      : offset > 0
        ? allFiltered.slice(offset)
        : allFiltered;

    sendJson(res, 200, filtered.map(({ row, status }) => toApiHackathon(row, status)), origin);

    return;
  }

  if (url.pathname === '/api/initiative/applications' && req.method === 'POST') {
    try {
      const body = await parseBody(req);
      const result = await submitInitiativeApplication(body, getClientIp(req));
      sendJson(res, 201, {
        success: true,
        applicationId: result.application.id,
        emailSent: result.emailSent,
        message: 'Your application was received successfully.',
      }, origin);
      return;
    } catch (err) {
      if (err instanceof InitiativeSubmissionError) {
        if (err.retryAfterSeconds) res.setHeader('Retry-After', String(err.retryAfterSeconds));
        sendJson(res, err.statusCode, { success: false, error: err.message }, origin);
        return;
      }

      if (err instanceof Error && err.message === 'Invalid JSON payload') {
        sendJson(res, 400, { success: false, error: err.message }, origin);
        return;
      }

      if (err instanceof Error && err.message === 'Request body too large') {
        sendJson(res, 413, { success: false, error: err.message }, origin);
        return;
      }

      logPrivacySafeFailure('initiative_submission_failed');
      sendJson(res, 500, { success: false, error: 'Your application could not be saved. Please try again.' }, origin);
      return;
    }
  }

  const match = url.pathname.match(/^\/api\/hackathons\/([^/]+)$/);
  if (match) {
    let slug: string;
    try {
      slug = decodeURIComponent(match[1]);
    } catch {
      sendJson(res, 400, { error: 'Malformed URL path encoding' }, origin);
      return;
    }
    const [row] = await db
      .select()
      .from(hackathons)
      .where(eq(hackathons.slug, slug))
      .limit(1);
    if (!row) { sendJson(res, 404, { error: 'Not found' }, origin); return; }
    sendJson(res, 200, toApiHackathon(row), origin);
    return;
  }

  sendJson(res, 404, { error: 'Not found' }, origin);
}

server.listen(PORT, HOST, () => {
  console.info(`HackRadar API listening on http://${HOST}:${PORT}`);
  console.info(`Internal endpoints available at /internal/* (requires INTERNAL_SECRET)`);
  console.info(`Health endpoints: /health, /crawler/status, /crawler/history, /crawler/metrics, /crawler/queue, /crawler/cache`);
});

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

let localSchedulerInterval: NodeJS.Timeout | null = null;
if (process.env.LOCAL_SCHEDULER === 'true' && process.env.NODE_ENV !== 'production') {
  const intervalMs = Number(process.env.SCHEDULER_INTERVAL_MS) || 300000;
  console.info(`[Local Scheduler] Starting with interval ${intervalMs}ms`);
  localSchedulerInterval = setInterval(async () => {
    try {
      const productionScheduler = await getProductionScheduler();
      await productionScheduler.runFullCycle();
    } catch (e) {
      console.error('[Local Scheduler] Error:', e);
    }
  }, intervalMs);
}

process.on('SIGTERM', () => {
  console.info('SIGTERM received, shutting down...');
  if (localSchedulerInterval) clearInterval(localSchedulerInterval);
  // The active crawl releases its own lease. Otherwise the lease expires.
  server.close(() => process.exit(0));
});
