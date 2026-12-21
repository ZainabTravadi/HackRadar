import type { IncomingMessage, ServerResponse } from 'node:http';
import { db } from '../db';
import { crawlerMetrics, cacheRefreshStatus } from '../db/schema';
import { crawlQueueService } from '../crawler/core/queueService';
import { count, eq, desc, sql } from 'drizzle-orm';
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
} from '../utils/crawlerQueryParams';

type SendJson = (res: ServerResponse, statusCode: number, body: unknown, origin?: string | null) => void;

export async function handleCrawlerRoute(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  origin: string | undefined,
  sendJson: SendJson,
  checkInternalAuth: (req: IncomingMessage) => boolean,
): Promise<boolean> {
  if (url.pathname === '/crawler/status' && req.method === 'GET') {
    const { productionScheduler } = await import('../crawler/core/productionScheduler');
    const health = await productionScheduler.getHealthStatus();
    sendJson(res, 200, health, origin);
    return true;
  }

  if (url.pathname === '/crawler/history' && req.method === 'GET') {
    if (!checkInternalAuth(req)) { sendJson(res, 401, { error: 'Unauthorized' }, origin); return true; }
    let limit: number;
    try {
      limit = parsePositiveBoundedNumber(url.searchParams.get('limit'), 'limit', CRAWLER_HISTORY_DEFAULT_LIMIT, CRAWLER_HISTORY_MAX_LIMIT, true);
    } catch (error) {
      sendJson(res, 400, { error: error instanceof Error ? error.message : 'Invalid limit parameter.' }, origin);
      return true;
    }

    const metrics = await db.select().from(crawlerMetrics).orderBy(desc(crawlerMetrics.startedAt)).limit(limit);
    sendJson(res, 200, metrics, origin);
    return true;
  }

  if (url.pathname === '/crawler/metrics' && req.method === 'GET') {
    if (!checkInternalAuth(req)) { sendJson(res, 401, { error: 'Unauthorized' }, origin); return true; }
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
      return true;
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
    sendJson(res, 200, {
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
    }, origin);
    return true;
  }

  if (url.pathname === '/crawler/queue' && req.method === 'GET') {
    if (!checkInternalAuth(req)) { sendJson(res, 401, { error: 'Unauthorized' }, origin); return true; }
    const stats = await crawlQueueService.getQueueStats();
    const pending = await crawlQueueService.getDueJobs(50);
    const retry = await db.select().from(crawlerMetrics).where(eq(crawlerMetrics.crawlType, 'retry')).orderBy(desc(crawlerMetrics.startedAt)).limit(50);
    sendJson(res, 200, { stats, pending, retry }, origin);
    return true;
  }

  if (url.pathname === '/crawler/cache' && req.method === 'GET') {
    if (!checkInternalAuth(req)) { sendJson(res, 401, { error: 'Unauthorized' }, origin); return true; }
    const cache = await db.select().from(cacheRefreshStatus);
    sendJson(res, 200, cache, origin);
    return true;
  }
  return false;
}
