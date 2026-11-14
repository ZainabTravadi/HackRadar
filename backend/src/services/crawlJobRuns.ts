import { and, eq, lt } from 'drizzle-orm';

import { db } from '../db';
import { crawlJobRuns } from '../db/schema';

export type CrawlJobStatus = 'succeeded' | 'failed' | 'skipped';

export async function startCrawlJobRun(id: string) {
  const [run] = await db.insert(crawlJobRuns).values({ id, status: 'running' }).returning();
  return run;
}

export async function completeCrawlJobRun(
  id: string,
  status: CrawlJobStatus,
  totals: { total: number; succeeded: number; failed: number; skipped: number },
  errorMessage?: string,
): Promise<void> {
  const started = await db.select({ startedAt: crawlJobRuns.startedAt }).from(crawlJobRuns).where(eq(crawlJobRuns.id, id)).limit(1);
  const startedAt = started[0]?.startedAt ?? new Date();
  await db.update(crawlJobRuns).set({
    status,
    completedAt: new Date(),
    durationMs: Math.max(0, Date.now() - startedAt.getTime()),
    totalSources: totals.total,
    succeededSources: totals.succeeded,
    failedSources: totals.failed,
    skippedSources: totals.skipped,
    errorMessage: errorMessage?.slice(0, 300) ?? null,
  }).where(eq(crawlJobRuns.id, id));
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
