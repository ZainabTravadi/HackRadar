import { createDefaultScheduler } from './scheduler';
import { crawlQueueService } from './queueService';
import { getDueSourceConfigs, sourceIntervalService } from './sourceIntervals';
import { crawlStateService } from './crawlState';
import { distributedLockService } from './distributedLock';
import { db } from '../../db';
import { crawlerMetrics, cacheRefreshStatus, crawlState } from '../../db/schema';
import { eq, desc, sql } from 'drizzle-orm';
import { combineCrawlResults, classifyCrawlResult } from './crawlResultAggregation';

class CrawlTimeoutError extends Error {
  constructor(source: string, timeoutMs: number) {
    super(`Source ${source} timed out after ${timeoutMs}ms`);
    this.name = 'CrawlTimeoutError';
  }
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw signal.reason ?? new Error('Crawl cancelled');
  }
}

export interface ProductionCrawlResult {
  source: string;
  crawlType: 'discovery' | 'primary' | 'incremental';
  startedAt: Date;
  completedAt?: Date;
  durationMs?: number;
  requests: number;
  avgResponseTimeMs?: number;
  itemsFound: number;
  itemsNew: number;
  itemsUpdated: number;
  duplicates: number;
  rejected: number;
  validationFailures: number;
  retryCount: number;
  failureCount: number;
  success: boolean;
  status?: 'success' | 'partial_success' | 'failure';
  errorMessage?: string;
  skipped: boolean;
  skipReason?: string;
}

export class ProductionScheduler {
  private scheduler = createDefaultScheduler();
  private lockTtlMs = Number(process.env.LOCK_TTL_MS) || 300000;
  private maxConcurrentSources = Number(process.env.MAX_CONCURRENT_SOURCES) || 3;
  private enableDiscovery = process.env.ENABLE_DISCOVERY !== 'false';
  private enableIncremental = process.env.ENABLE_INCREMENTAL !== 'false';
  private readonly activeSourceAttempts = new Map<string, Promise<void>>();

  async runFullCycle(): Promise<ProductionCrawlResult[]> {
    const lockResult = await distributedLockService.acquire('scheduler_run', 'scheduler', this.lockTtlMs);

    if (!lockResult.acquired) {
      console.info(JSON.stringify({ event: 'crawl_scheduler_lock_not_acquired' }));
      return [{
        source: 'scheduler',
        crawlType: 'primary',
        startedAt: new Date(),
        itemsFound: 0, itemsNew: 0, itemsUpdated: 0, duplicates: 0, rejected: 0,
        validationFailures: 0, retryCount: 0, failureCount: 0, success: false,
        skipped: true, skipReason: lockResult.error || 'Lock not acquired',
        requests: 0
      }];
    }

    console.info('[Scheduler] Lock acquired, starting production crawl cycle');
    const heartbeatInterval = Math.max(1_000, Math.min(Math.floor(this.lockTtlMs / 3), 60_000));
    const lockHeartbeat = setInterval(() => {
      void distributedLockService.extend('scheduler_run', 'scheduler', this.lockTtlMs, lockResult.lockId).then((extended) => {
        if (!extended) {
          console.error(JSON.stringify({ event: 'crawl_lock_renewal_failed' }));
        }
      });
    }, heartbeatInterval);
    const results: ProductionCrawlResult[] = [];

    try {
      await crawlQueueService.processRetries();

      const enabledSources = await sourceIntervalService.getEnabledConfigs();
      const crawlStates = await db.select({
        source: crawlState.source,
        lastCrawledAt: crawlState.lastCrawledAt,
      }).from(crawlState);
      const dueSources = getDueSourceConfigs(enabledSources, crawlStates);

      const discoverySources = dueSources.filter(s => s.classification === 'DISCOVERY' && this.enableDiscovery);
      const primarySources = dueSources.filter(s => s.classification === 'PRIMARY');
      const aggregatorSources = dueSources.filter(s => s.classification === 'AGGREGATOR');

      console.info(`[Scheduler] Due sources: ${discoverySources.length} discovery, ${primarySources.length} primary, ${aggregatorSources.length} aggregator`);

      if (discoverySources.length > 0) {
        console.info('[Scheduler] Phase 1: Running discovery sources');
        for (const source of discoverySources) {
          const result = await this.runSource(source.source, 'discovery');
          results.push(result);
          if (!result.success) {
            console.error(JSON.stringify({ event: 'crawl_discovery_source_failed', source: source.source }));
          }
        }
      }

      if (primarySources.length > 0) {
        console.info('[Scheduler] Phase 2: Running primary sources');
        for (const source of primarySources) {
          const result = await this.runSource(source.source, 'primary');
          results.push(result);
          if (!result.success) {
            console.error(JSON.stringify({ event: 'crawl_primary_source_failed', source: source.source }));
          }
        }
      }

      if (aggregatorSources.length > 0) {
        console.info('[Scheduler] Phase 3: Running aggregator sources');
        for (const source of aggregatorSources) {
          const result = await this.runSource(source.source, 'primary');
          results.push(result);
          if (!result.success) {
            console.error(JSON.stringify({ event: 'crawl_aggregator_source_failed', source: source.source }));
          }
        }
      }

      if (this.enableIncremental) {
        console.info('[Scheduler] Phase 4: Running incremental updates for recently changed sources');
        const incrementalResults = await this.runIncrementalUpdates();
        results.push(...incrementalResults);
      }

      console.info('[Scheduler] Phase 5: Refreshing cache');
      await this.refreshCache();

      console.info('[Scheduler] Phase 6: Updating statistics');
      await this.updateStatistics();

      console.info('[Scheduler] Phase 7: Emitting metrics');
      await this.emitMetrics(results);

    } catch (error) {
      console.error(JSON.stringify({ event: 'crawl_scheduler_cycle_failed' }));
      results.push({
        source: 'scheduler',
        crawlType: 'primary',
        startedAt: new Date(),
        itemsFound: 0, itemsNew: 0, itemsUpdated: 0, duplicates: 0, rejected: 0,
        validationFailures: 0, retryCount: 0, failureCount: 1, success: false,
        errorMessage: 'crawl_scheduler_cycle_failed',
        skipped: false, requests: 0
      });
    } finally {
      clearInterval(lockHeartbeat);
      await distributedLockService.release('scheduler_run', 'scheduler', lockResult.lockId);
      console.info('[Scheduler] Lock released, cycle complete');
    }

    return results;
  }

  private async runSource(source: string, crawlType: 'discovery' | 'primary' | 'incremental'): Promise<ProductionCrawlResult> {
    const lockKey = `source_crawl:${source}`;
    const lease = this.activeSourceAttempts.has(source)
      ? { acquired: false, error: 'Previous source attempt is still stopping' }
      : await distributedLockService.acquire(lockKey, 'crawl', this.lockTtlMs);
    if (!lease.acquired) {
      console.info(JSON.stringify({ event: 'crawl_source_lock_not_acquired', source }));
      return {
        source, crawlType, startedAt: new Date(), requests: 0,
        itemsFound: 0, itemsNew: 0, itemsUpdated: 0, duplicates: 0,
        rejected: 0, validationFailures: 0, retryCount: 0, failureCount: 0,
        success: false, skipped: true, skipReason: lease.error ?? 'Source lock not acquired',
      };
    }

    const heartbeatInterval = Math.max(1_000, Math.min(Math.floor(this.lockTtlMs / 3), 60_000));
    const heartbeat = setInterval(() => {
      void distributedLockService.extend(lockKey, 'crawl', this.lockTtlMs, lease.lockId).then((extended) => {
        if (!extended) {
          console.error(JSON.stringify({ event: 'crawl_source_lock_renewal_failed', source }));
        }
      });
    }, heartbeatInterval);
    heartbeat.unref();

    const release = async () => {
      clearInterval(heartbeat);
      await distributedLockService.release(lockKey, 'crawl', lease.lockId);
    };

    try {
      return await this.runSourceAttempts(source, crawlType);
    } finally {
      const pending = this.activeSourceAttempts.get(source);
      // Keep this source leased while its aborted work drains, even across scheduler instances.
      if (pending) {
        void pending.then(release);
      } else {
        await release();
      }
    }
  }

  private async runSourceAttempts(source: string, crawlType: 'discovery' | 'primary' | 'incremental'): Promise<ProductionCrawlResult> {
    const config = await sourceIntervalService.getConfig(source);
    const startedAt = new Date();
    let retryCount = 0;
    let lastError: string | undefined;
    const crawlTimeoutMs = Math.max((config?.requestTimeoutMs ?? 30000) * 4, 120000);

    for (let attempt = 0; attempt < (config?.retryMaxAttempts || 3); attempt++) {
      if (attempt > 0) {
        const backoffMs = Math.min((config?.retryBaseBackoffMs || 5000) * Math.pow(2, attempt - 1), 300000);
        await new Promise(r => setTimeout(r, backoffMs));
        if (this.activeSourceAttempts.has(source)) break;
        retryCount++;
        console.info(`[Scheduler] Retry ${attempt}/${config?.retryMaxAttempts} for ${source}`);
      }

      try {
        await crawlStateService.recordCrawlStart(source);
        const result = await this.withTimeout(
          (signal) => this.executeCrawl(source, crawlType, signal),
          crawlTimeoutMs,
          source,
        );
        const completedAt = new Date();
        const durationMs = completedAt.getTime() - startedAt.getTime();

        const etag = result.etag;
        const lastModified = result.lastModified ? new Date(result.lastModified) : undefined;
        const classification = classifyCrawlResult({ ...result, successfulStage: result.successfulStage || (crawlType === 'discovery' && result.pages > 0) });
        const failureMessage = classification.failureCount > 0 ? `${classification.status}: ${classification.failureCount} adapter records failed` : undefined;
        if (classification.failureCount > 0) {
          await crawlStateService.recordCrawlFailure(
            source,
            failureMessage!,
          );
        } else {
          await crawlStateService.recordCrawlSuccess(source, result.contentHash, etag, lastModified);
        }
        await this.recordMetrics({
          source,
          crawlType,
          startedAt,
          completedAt,
          durationMs,
          requests: result.requests || 0,
          avgResponseTimeMs: result.averageResponseTimeMs,
          itemsFound: result.itemsFound || 0,
          itemsNew: result.newItems || 0,
          itemsUpdated: result.updatedItems || 0,
          duplicates: result.duplicates || 0,
          rejected: result.rejected || 0,
          validationFailures: result.validationFailures || 0,
          retryCount,
          failureCount: classification.failureCount,
          success: classification.success,
          status: classification.status,
          errorMessage: failureMessage,
          skipped: false
        });

        return {
          source,
          crawlType,
          startedAt,
          completedAt,
          durationMs,
          requests: result.requests || 0,
          avgResponseTimeMs: result.averageResponseTimeMs,
          itemsFound: result.itemsFound || 0,
          itemsNew: result.newItems || 0,
          itemsUpdated: result.updatedItems || 0,
          duplicates: result.duplicates || 0,
          rejected: result.rejected || 0,
          validationFailures: result.validationFailures || 0,
          retryCount,
          failureCount: classification.failureCount,
          success: classification.success,
          status: classification.status,
          errorMessage: failureMessage,
          skipped: false
        };
      } catch (error) {
        lastError = error instanceof Error ? error.message : String(error);
        console.error(JSON.stringify({ event: 'crawl_source_attempt_failed', source, attempt: attempt + 1 }));
      }
    }

    await crawlStateService.recordCrawlFailure(source, lastError || 'Unknown error');
    await this.recordMetrics({
      source,
      crawlType,
      startedAt,
      completedAt: new Date(),
      durationMs: new Date().getTime() - startedAt.getTime(),
      requests: 0,
      itemsFound: 0,
      itemsNew: 0,
      itemsUpdated: 0,
      duplicates: 0,
      rejected: 0,
      validationFailures: 0,
      retryCount,
      failureCount: 1,
      success: false,
      status: 'failure',
      errorMessage: lastError,
      skipped: false
    });

    return {
      source,
      crawlType,
      startedAt,
      completedAt: new Date(),
      durationMs: new Date().getTime() - startedAt.getTime(),
      requests: 0,
      itemsFound: 0, itemsNew: 0, itemsUpdated: 0, duplicates: 0, rejected: 0,
      validationFailures: 0, retryCount, failureCount: 1, success: false,
      status: 'failure', errorMessage: lastError, skipped: false
    };
  }

  private async withTimeout<T>(
    operation: (signal: AbortSignal) => Promise<T>,
    timeoutMs: number,
    source: string,
  ): Promise<T> {
    const controller = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    const timeoutError = new CrawlTimeoutError(source, timeoutMs);
    const operationPromise = Promise.resolve().then(() => operation(controller.signal));
    const drained = operationPromise.then(() => undefined, () => undefined).then(() => {
      this.activeSourceAttempts.delete(source);
    });
    this.activeSourceAttempts.set(source, drained);

    try {
      return await Promise.race([
        operationPromise,
        new Promise<T>((_, reject) => {
          timer = setTimeout(() => {
            reject(timeoutError);
            controller.abort(timeoutError);
          }, timeoutMs);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private async executeCrawl(
    source: string,
    crawlType: 'discovery' | 'primary' | 'incremental',
    signal?: AbortSignal,
  ): Promise<any> {
    const adapter = this.scheduler.getAdapters().find(a => a.id === source);
    if (!adapter) throw new Error(`Adapter not found: ${source}`);
    throwIfAborted(signal);

    if (crawlType === 'discovery') {
      return adapter.crawlListings(signal);
    }

    if (crawlType === 'incremental' && typeof (adapter as any).crawlListingsIncremental === 'function') {
      const listings = await (adapter as any).crawlListingsIncremental(signal);
      throwIfAborted(signal);
      if (listings.skippedUnchanged && listings.skippedUnchanged > 0) {
        console.info(`[${source}] Incremental crawl: ${listings.skippedUnchanged} pages unchanged, skipping details`);
        return { ...listings, accepted: 0, rejected: 0, skippedUnchanged: true };
      }
      const details = await this.crawlDetailsPreservingFailure(adapter, signal);
      throwIfAborted(signal);
      const parsed = await adapter.parse();
      throwIfAborted(signal);
      const normalized = await adapter.normalize(signal);
      throwIfAborted(signal);
      const issues = await adapter.validate();
      throwIfAborted(signal);

      const { db } = await import('../../db');
      const { hackathons } = await import('../../db/schema');

      for (const item of normalized) {
        throwIfAborted(signal);
        await db.insert(hackathons).values(item).onConflictDoNothing();
      }

      const combined = combineCrawlResults(listings, details);
      return {
        ...combined,
        accepted: normalized.length,
        rejected: (combined.rejected ?? 0) + issues.length,
      };
    }

    const listings = await adapter.crawlListings(signal);
    throwIfAborted(signal);
    const details = await this.crawlDetailsPreservingFailure(adapter, signal);
    throwIfAborted(signal);
    const parsed = await adapter.parse();
    throwIfAborted(signal);
    const normalized = await adapter.normalize(signal);
    throwIfAborted(signal);
    const issues = await adapter.validate();
    throwIfAborted(signal);

    const { db } = await import('../../db');
    const { hackathons } = await import('../../db/schema');

    for (const item of normalized) {
      throwIfAborted(signal);
      await db.insert(hackathons).values(item).onConflictDoNothing();
    }

    const combined = combineCrawlResults(listings, details);
    return {
      ...combined,
      accepted: normalized.length,
      rejected: (combined.rejected ?? 0) + issues.length,
    };
  }

  private async crawlDetailsPreservingFailure(
    adapter: import('./types').SourceAdapter,
    signal?: AbortSignal,
  ): Promise<import('./types').CrawlResult> {
    try {
      throwIfAborted(signal);
      const result = await adapter.crawlDetails(signal);
      throwIfAborted(signal);
      return result;
    } catch (error) {
      if (signal?.aborted) throw error;
      console.error(JSON.stringify({ event: 'crawler_detail_stage_failed', source: adapter.id }));
      return { source: adapter.id, pages: 0, itemsFound: 0, newItems: 0, updatedItems: 0, duplicates: 0, failed: 1, durationMs: 0, requests: 0, averageResponseTimeMs: 0 };
    }
  }

  private async runIncrementalUpdates(): Promise<ProductionCrawlResult[]> {
    const results: ProductionCrawlResult[] = [];
    const states = await db.select().from(crawlState);
    const enabledSources = await sourceIntervalService.getEnabledConfigs();
    const dueSources = new Map(
      getDueSourceConfigs(enabledSources, states).map((config) => [config.source, config]),
    );

    for (const state of states) {
      if (state.consecutiveFailures > 0) continue;
      if (state.lastSuccessfulCrawlAt) {
        const hoursSinceSuccess = (Date.now() - new Date(state.lastSuccessfulCrawlAt).getTime()) / (1000 * 60 * 60);
        if (hoursSinceSuccess < 1) continue;
      }

      const config = dueSources.get(state.source);
      if (!config || config.classification === 'DISCOVERY') continue;

      const result = await this.runSource(state.source, 'incremental');
      results.push(result);
    }
    return results;
  }

  async refreshCache(): Promise<void> {
    const cacheTypes = ['statistics', 'homepage_counters', 'search_cache', 'aggregated_filters'] as const;

    for (const cacheType of cacheTypes) {
      try {
        await db.insert(cacheRefreshStatus).values({
          cacheType,
          status: 'refreshing',
          lastRefreshedAt: new Date(),
        }).onConflictDoUpdate({
          target: cacheRefreshStatus.cacheType,
          set: { status: 'refreshing', lastRefreshedAt: new Date() },
        });

        let result: { supported: boolean; itemsRefreshed: number };
        if (cacheType === 'statistics') {
          result = await this.updateStatistics();
        } else if (cacheType === 'homepage_counters') {
          result = await this.refreshHomepageCounters();
        } else if (cacheType === 'search_cache') {
          result = await this.refreshSearchCache();
        } else {
          result = await this.refreshAggregatedFilters();
        }

        if (!result.supported) {
          await db.insert(cacheRefreshStatus).values({
            cacheType,
            status: 'unsupported',
            itemsRefreshed: 0,
            errorMessage: 'Cache refresh is not implemented for this cache type.',
          }).onConflictDoUpdate({
            target: cacheRefreshStatus.cacheType,
            set: {
              status: 'unsupported',
              itemsRefreshed: 0,
              errorMessage: 'Cache refresh is not implemented for this cache type.',
            },
          });
          continue;
        }

        await db.insert(cacheRefreshStatus).values({
          cacheType,
          status: 'completed',
          lastSuccessfulAt: new Date(),
          itemsRefreshed: result.itemsRefreshed,
          errorMessage: null,
        }).onConflictDoUpdate({
          target: cacheRefreshStatus.cacheType,
          set: {
            status: 'completed',
            lastSuccessfulAt: new Date(),
            itemsRefreshed: result.itemsRefreshed,
            errorMessage: null,
          },
        });
      } catch (error) {
        await db.insert(cacheRefreshStatus).values({
          cacheType,
          status: 'failed',
          itemsRefreshed: 0,
          errorMessage: error instanceof Error ? error.message : String(error),
        }).onConflictDoUpdate({
          target: cacheRefreshStatus.cacheType,
          set: {
            status: 'failed',
            itemsRefreshed: 0,
            errorMessage: error instanceof Error ? error.message : String(error),
          },
        });
      }
    }
  }

  private async updateStatistics(): Promise<{ supported: boolean; itemsRefreshed: number }> {
    return { supported: false, itemsRefreshed: 0 };
  }

  private async refreshHomepageCounters(): Promise<{ supported: boolean; itemsRefreshed: number }> {
    return { supported: false, itemsRefreshed: 0 };
  }

  private async refreshSearchCache(): Promise<{ supported: boolean; itemsRefreshed: number }> {
    return { supported: false, itemsRefreshed: 0 };
  }

  private async refreshAggregatedFilters(): Promise<{ supported: boolean; itemsRefreshed: number }> {
    return { supported: false, itemsRefreshed: 0 };
  }

  private async emitMetrics(results: ProductionCrawlResult[]): Promise<void> {
    for (const result of results) {
      console.info(JSON.stringify({
        type: 'crawler_metrics',
        ...result,
        timestamp: new Date().toISOString()
      }));
    }
  }

  private async recordMetrics(metric: Omit<ProductionCrawlResult, 'source' | 'crawlType' | 'startedAt' | 'completedAt' | 'durationMs'> & {
    source: string; crawlType: string; startedAt: Date; completedAt: Date; durationMs: number; skipped: boolean; skipReason?: string
  }): Promise<void> {
    await db.insert(crawlerMetrics).values({
      source: metric.source as any,
      crawlType: metric.crawlType,
      startedAt: metric.startedAt,
      completedAt: metric.completedAt,
      durationMs: metric.durationMs,
      requests: metric.requests,
      avgResponseTimeMs: metric.avgResponseTimeMs,
      itemsFound: metric.itemsFound,
      itemsNew: metric.itemsNew,
      itemsUpdated: metric.itemsUpdated,
      duplicates: metric.duplicates,
      rejected: metric.rejected,
      validationFailures: metric.validationFailures,
      retryCount: metric.retryCount,
      failureCount: metric.failureCount,
      success: metric.success,
      errorMessage: metric.errorMessage,
      skipped: metric.skipped,
      skipReason: metric.skipReason,
    });
  }

  async getHealthStatus(): Promise<any> {
    const queueStats = await crawlQueueService.getQueueStats();
    const lockStatus = await distributedLockService.isLocked('scheduler_run', 'scheduler');
    const metrics = await db.select().from(crawlerMetrics).orderBy(desc(crawlerMetrics.startedAt)).limit(100);

    const sourceHealth = new Map<string, { healthy: number; degraded: number; unhealthy: number; lastCrawl: Date | null }>();
    for (const m of metrics) {
      if (!sourceHealth.has(m.source)) {
        sourceHealth.set(m.source, { healthy: 0, degraded: 0, unhealthy: 0, lastCrawl: null });
      }
      const h = sourceHealth.get(m.source)!;
      if (m.success) h.healthy++; else if (m.errorMessage?.startsWith('partial_success:')) h.degraded++; else h.unhealthy++;
      if (!h.lastCrawl || m.startedAt > h.lastCrawl) h.lastCrawl = m.startedAt;
    }

    return {
      status: lockStatus.locked ? 'running' : 'idle',
      lockHeld: lockStatus.locked,
      lockOwner: lockStatus.ownerId,
      lockExpiresAt: lockStatus.expiresAt,
      queueStats,
      sourceHealth: Object.fromEntries(sourceHealth),
      lastCycle: metrics[0]?.startedAt || null,
      uptime: process.uptime(),
    };
  }
}

export const productionScheduler = new ProductionScheduler();
