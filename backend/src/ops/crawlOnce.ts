import { closeDatabasePool } from '../db';
import { completeCrawlJobRun, markTimedOutCrawlJobRuns, startCrawlJobRun } from '../services/crawlJobRuns';
import { randomUUID } from 'node:crypto';

async function main(): Promise<void> {
  const timeoutMs = Number(process.env.CRAWL_JOB_TIMEOUT_MS || 1_500_000);
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 60_000 || timeoutMs > 7_200_000) {
    throw new Error('CRAWL_JOB_TIMEOUT_MS must be between 60000 and 7200000 milliseconds.');
  }
  const lockTtlMs = Number(process.env.LOCK_TTL_MS || timeoutMs + 600_000);
  if (!Number.isSafeInteger(lockTtlMs) || lockTtlMs <= timeoutMs) {
    throw new Error('LOCK_TTL_MS must be greater than CRAWL_JOB_TIMEOUT_MS.');
  }
  process.env.LOCK_TTL_MS = String(lockTtlMs);

  await markTimedOutCrawlJobRuns(timeoutMs);
  const jobId = randomUUID();
  await startCrawlJobRun(jobId);
  const { productionScheduler } = await import('../crawler/core/productionScheduler');
  const timeout = setTimeout(() => {
    console.error(JSON.stringify({ event: 'crawl_job_timeout', jobId, timeoutMs }));
    // A hard stop bounds the one-off dyno. The distributed lock expires after LOCK_TTL_MS.
    process.exit(1);
  }, timeoutMs);

  try {
    const results = await productionScheduler.runFullCycle();
    const summary = {
      success: results.filter((result) => result.success).length,
      failed: results.filter((result) => !result.success).length,
      skipped: results.filter((result) => result.skipped).length,
      totalSources: results.length,
      timestamp: new Date().toISOString(),
    };
    const status = summary.failed > 0 ? 'failed' : summary.skipped > 0 ? 'skipped' : 'succeeded';
    await completeCrawlJobRun(jobId, status, {
      total: summary.totalSources,
      succeeded: summary.success,
      failed: summary.failed,
      skipped: summary.skipped,
    }, summary.failed > 0 ? `${summary.failed} source or scheduler failures.` : undefined);
    console.info(JSON.stringify({ event: 'crawl_job_completed', jobId, ...summary }));
    if (summary.failed > 0) process.exitCode = 1;
  } catch (error) {
    console.error(JSON.stringify({
      event: 'crawl_job_failed',
      jobId,
      message: 'unexpected crawl job error',
    }));
    await completeCrawlJobRun(jobId, 'failed', { total: 0, succeeded: 0, failed: 1, skipped: 0 }, 'Crawl job failed.')
      .catch(() => undefined);
    process.exitCode = 1;
  } finally {
    clearTimeout(timeout);
    await closeDatabasePool();
  }
}

void main().catch(async (error: unknown) => {
  console.error(JSON.stringify({
    event: 'crawl_job_configuration_failed',
    message: 'crawl job could not be initialized',
  }));
  await closeDatabasePool().catch(() => undefined);
  process.exitCode = 1;
});
