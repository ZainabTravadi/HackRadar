import type { IncomingMessage, ServerResponse } from 'node:http';
import { db } from '../db';
import { crawlerMetrics, cacheRefreshStatus } from '../db/schema';
import { crawlQueueService } from '../crawler/core/queueService';
import { eq, desc, sql } from 'drizzle-orm';
import { CRAWLER_HISTORY_DEFAULT_LIMIT, CRAWLER_HISTORY_MAX_LIMIT, CRAWLER_METRICS_DEFAULT_HOURS, CRAWLER_METRICS_MAX_HOURS, parsePositiveBoundedNumber } from '../utils/crawlerQueryParams';

type SendJson = (res: ServerResponse, statusCode: number, body: unknown, origin?: string | null) => void;

export async function handleCrawlerRoute(req: IncomingMessage, res: ServerResponse, url: URL, origin: string | undefined, sendJson: SendJson): Promise<boolean> {
  if (url.pathname === '/crawler/status' && req.method === 'GET') {
    const { productionScheduler } = await import('../crawler/core/productionScheduler');
    const health = await productionScheduler.getHealthStatus();
    sendJson(res, 200, health, origin);
    return true;
  }

  if (url.pathname === '/crawler/history' && req.method === 'GET') {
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
    let hours: number;
    try {
      hours = parsePositiveBoundedNumber(url.searchParams.get('hours'), 'hours', CRAWLER_METRICS_DEFAULT_HOURS, CRAWLER_METRICS_MAX_HOURS);
    } catch (error) {
      sendJson(res, 400, { error: error instanceof Error ? error.message : 'Invalid hours parameter.' }, origin);
      return true;
    }

    const since = new Date(Date.now() - hours * 60 * 60 * 1000);
    const metrics = await db.select().from(crawlerMetrics).where(sql`${crawlerMetrics.startedAt} >= ${since}`).orderBy(desc(crawlerMetrics.startedAt));

    const aggregated = metrics.reduce((acc, m) => {
      if (!acc[m.source]) acc[m.source] = { total: 0, success: 0, failed: 0, itemsFound: 0, itemsNew: 0, avgDuration: 0 };
      acc[m.source].total++;
      if (m.success) acc[m.source].success++; else acc[m.source].failed++;
      acc[m.source].itemsFound += m.itemsFound || 0;
      acc[m.source].itemsNew += m.itemsNew || 0;
      acc[m.source].avgDuration = ((acc[m.source].avgDuration * (acc[m.source].total - 1)) + (m.durationMs || 0)) / acc[m.source].total;
      return acc;
    }, {} as Record<string, any>);

    sendJson(res, 200, { periodHours: hours, sources: aggregated, raw: metrics }, origin);
    return true;
  }

  if (url.pathname === '/crawler/queue' && req.method === 'GET') {
    const stats = await crawlQueueService.getQueueStats();
    const pending = await crawlQueueService.getDueJobs(50);
    const retry = await db.select().from(crawlerMetrics).where(eq(crawlerMetrics.crawlType, 'retry')).orderBy(desc(crawlerMetrics.startedAt)).limit(50);
    sendJson(res, 200, { stats, pending, retry }, origin);
    return true;
  }

  if (url.pathname === '/crawler/cache' && req.method === 'GET') {
    const cache = await db.select().from(cacheRefreshStatus);
    sendJson(res, 200, cache, origin);
    return true;
  }
  return false;
}
