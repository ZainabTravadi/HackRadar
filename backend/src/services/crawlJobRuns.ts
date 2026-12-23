import { and, eq, lt, sql } from 'drizzle-orm';

import { db } from '../db';
import { crawlJobRuns } from '../db/schema';

export type CrawlJobStatus = 'succeeded' | 'failed' | 'skipped';

export async function startCrawlJobRun(id: string) {
  const [run] = await db.insert(crawlJobRuns).values({ id, status: 'running' }).returning();
  return run;
}

export const DEFAULT_CRAWL_JOB_TIMEOUT_MS = 1_500_000;
export const MIN_CRAWL_JOB_TIMEOUT_MS = 60_000;
export const MAX_CRAWL_JOB_TIMEOUT_MS = 7_200_000;

/**
 * Resolves the configured crawl job timeout (CRAWL_JOB_TIMEOUT_MS), falling back to the
 * default when unset or invalid. Used to expire stale running job runs.
 */
export function resolveCrawlJobTimeoutMs(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.CRAWL_JOB_TIMEOUT_MS;
  if (raw === undefined || raw.trim() === '') {
    return DEFAULT_CRAWL_JOB_TIMEOUT_MS;
  }
  const timeoutMs = Number(raw);
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < MIN_CRAWL_JOB_TIMEOUT_MS || timeoutMs > MAX_CRAWL_JOB_TIMEOUT_MS) {
    return DEFAULT_CRAWL_JOB_TIMEOUT_MS;
  }
  return timeoutMs;
}

/**
 * Marks a crawl job run as completed, but only while it is still running.
 *
 * The duration is computed in PostgreSQL from the stored started_at, so no prior SELECT
 * is needed. Runs that were already completed, or marked failed by the stale-run timeout
 * cleanup, are left untouched so a late completion cannot overwrite their final state.
 *
 * @returns true when the run was still running and has been updated.
 */
export async function completeCrawlJobRun(
  id: string,
  status: CrawlJobStatus,
  totals: { total: number; succeeded: number; failed: number; skipped: number },
  errorMessage?: string,
): Promise<boolean> {
  const completedAt = new Date();
  const updated = await db.update(crawlJobRuns).set({
    status,
    completedAt,
    durationMs: sql<number>`greatest(0, floor(extract(epoch from (${completedAt}::timestamptz - ${crawlJobRuns.startedAt})) * 1000))::integer`,
    totalSources: totals.total,
    succeededSources: totals.succeeded,
    failedSources: totals.failed,
    skippedSources: totals.skipped,
    errorMessage: errorMessage?.slice(0, 300) ?? null,
  }).where(and(eq(crawlJobRuns.id, id), eq(crawlJobRuns.status, 'running'))).returning({ id: crawlJobRuns.id });
  return updated.length > 0;
}

export async function markTimedOutCrawlJobRuns(timeoutMs: number): Promise<void> {
  const before = new Date(Date.now() - timeoutMs);
  await db.update(crawlJobRuns).set({
    status: 'failed',
    completedAt: new Date(),
    durationMs: timeoutMs,
    errorMessage: 'Job exceeded its configured execution timeout.',
  }).where(and(eq(crawlJobRuns.status, 'running'), lt(crawlJobRuns.startedAt, before)));
}
