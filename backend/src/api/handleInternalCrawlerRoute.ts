import { randomUUID } from 'node:crypto';
import { summarizeCrawlResults } from '../ops/crawlJobSummary';
import { distributedLockService } from '../crawler/core/distributedLock';
import { sourceIntervalService } from '../crawler/core/sourceIntervals';
import { crawlQueueService } from '../crawler/core/queueService';
import { completeCrawlJobRun, markTimedOutCrawlJobRuns, resolveCrawlJobTimeoutMs, startCrawlJobRun } from '../services/crawlJobRuns';
async function getProductionScheduler() { return (await import('../crawler/core/productionScheduler')).productionScheduler; }
import type { IncomingMessage, ServerResponse } from 'node:http';
type SendJson = (res: ServerResponse, statusCode: number, body: unknown, origin?: string | null) => void;

export async function handleInternalCrawlerRoute(req: IncomingMessage, res: ServerResponse, url: URL, origin: string | undefined, sendJson: SendJson, checkInternalAuth: (req: IncomingMessage) => boolean): Promise<boolean> {
  if (url.pathname === '/internal/crawl' && req.method === 'POST') {
    if (!checkInternalAuth(req)) {
      sendJson(res, 401, { error: 'Unauthorized' }, origin);
      return true;
    }
    const jobId = randomUUID();
    try {
      // Expire crawl job runs left in `running` by crashed or hard-stopped jobs before recording a new run.
      await markTimedOutCrawlJobRuns(resolveCrawlJobTimeoutMs());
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
    return true;
  }

  if (url.pathname === '/internal/lock/status' && req.method === 'GET') {
    if (!checkInternalAuth(req)) { sendJson(res, 401, { error: 'Unauthorized' }, origin); return true; }
    const status = await distributedLockService.isLocked('scheduler_run', 'scheduler');
    sendJson(res, 200, status, origin);
    return true;
  }

  if (url.pathname === '/internal/lock/release' && req.method === 'POST') {
    if (!checkInternalAuth(req)) { sendJson(res, 401, { error: 'Unauthorized' }, origin); return true; }
    await distributedLockService.forceRelease('scheduler_run', 'scheduler');
    sendJson(res, 200, { released: true }, origin);
    return true;
  }

  if (url.pathname === '/internal/intervals' && req.method === 'GET') {
    if (!checkInternalAuth(req)) { sendJson(res, 401, { error: 'Unauthorized' }, origin); return true; }
    const intervals = await sourceIntervalService.getAllConfigs();
    sendJson(res, 200, intervals, origin);
    return true;
  }

  if (url.pathname === '/internal/queue/stats' && req.method === 'GET') {
    if (!checkInternalAuth(req)) { sendJson(res, 401, { error: 'Unauthorized' }, origin); return true; }
    const stats = await crawlQueueService.getQueueStats();
    sendJson(res, 200, stats, origin);
    return true;
  }
  return false;
}
