import test from "node:test";
import assert from "node:assert/strict";
import {
  combineCrawlResults,
  classifyCrawlResult,
} from "./crawlResultAggregation";
import type { CrawlResult } from "./types";
import { ProductionScheduler, type ProductionCrawlResult } from './productionScheduler';
import { sourceIntervalService } from './sourceIntervals';
import { crawlStateService } from './crawlState';
import { distributedLockService } from './distributedLock';

const createResult = (overrides: Partial<CrawlResult> = {}): CrawlResult => ({
  source: "devpost",
  pages: 1,
  itemsFound: 2,
  newItems: 1,
  updatedItems: 0,
  duplicates: 1,
  failed: 0,
  durationMs: 100,
  requests: 2,
  averageResponseTimeMs: 50,
  ...overrides,
});

test("combines listing and detail counters without overwriting", () => {
  const result = combineCrawlResults(
    createResult(),
    createResult({ pages: 2, itemsFound: 3, newItems: 2, failed: 1 }),
  );

  assert.equal(result.pages, 3);
  assert.equal(result.itemsFound, 5);
  assert.equal(result.newItems, 3);
  assert.equal(result.failed, 1);
  assert.equal(result.requests, 4);
});

test("combines detail-only results", () => {
  const empty = createResult({
    pages: 0,
    itemsFound: 0,
    newItems: 0,
    updatedItems: 0,
    duplicates: 0,
    requests: 0,
    durationMs: 0,
  });
  const details = createResult({ pages: 2, requests: 3 });

  const result = combineCrawlResults(empty, details);

  assert.equal(result.pages, 2);
  assert.equal(result.itemsFound, 2);
  assert.equal(result.requests, 3);
});

test("classifies combined results with no failures as success", () => {
  const result = combineCrawlResults(createResult(), createResult());
  assert.deepEqual(classifyCrawlResult(result), {
    status: "success",
    success: true,
    failureCount: 0,
  });
});

test("preserves listing-only results", () => {
  const result = createResult();
  assert.equal(classifyCrawlResult(result).status, "success");
});

test("classifies detail failures as partial success when items were found", () => {
  const result = createResult({ failed: 2 });
  assert.deepEqual(classifyCrawlResult(result), {
    status: "partial_success",
    success: false,
    failureCount: 2,
  });
});

test("classifies all-failed crawls as failure", () => {
  const result = createResult({
    itemsFound: 3,
    newItems: 0,
    updatedItems: 0,
    duplicates: 0,
    failed: 3,
  });
  assert.equal(classifyCrawlResult(result).status, "failure");
  assert.equal(classifyCrawlResult(result).success, false);
});

test("preserves full success when no records fail", () => {
  assert.equal(classifyCrawlResult(createResult()).success, true);
});

test('recognizes successful empty work alongside a failed stage', () => {
  const emptySuccess = createResult({ pages: 1, requests: 1, itemsFound: 0, newItems: 0, duplicates: 0 });
  const failedDetails = createResult({ pages: 0, requests: 0, itemsFound: 0, newItems: 0, duplicates: 0, failed: 1 });
  assert.equal(classifyCrawlResult(combineCrawlResults(emptySuccess, failedDetails)).status, 'partial_success');
  assert.equal(classifyCrawlResult(combineCrawlResults(failedDetails, emptySuccess)).status, 'partial_success');
  assert.equal(classifyCrawlResult(emptySuccess).status, 'success');
});

test('handles optional counters and rejects missing or invalid failure metadata', () => {
  const sparse = { source: 'test', failed: 0 } as CrawlResult;
  const combined = combineCrawlResults(sparse, sparse);
  assert.equal(combined.requests, 0);
  assert.equal(combined.averageResponseTimeMs, 0);
  assert.equal(classifyCrawlResult(combined).status, 'success');
  assert.throws(() => classifyCrawlResult({} as CrawlResult), /Missing crawl failure count/);
  assert.throws(() => classifyCrawlResult(createResult({ failed: NaN })), /Invalid crawl counter/);
});

test('scheduler preserves counters and classifies stages independently', async (t) => {
  t.mock.method(distributedLockService, 'acquire', async () => ({ acquired: true, lockId: 'test-lease' }));
  t.mock.method(distributedLockService, 'release', async () => true);
  t.mock.method(sourceIntervalService, 'getConfig', async () => ({ retryMaxAttempts: 1, requestTimeoutMs: 1000 } as Awaited<ReturnType<typeof sourceIntervalService.getConfig>>));
  t.mock.method(crawlStateService, 'recordCrawlStart', async () => undefined);
  const success = t.mock.method(crawlStateService, 'recordCrawlSuccess', async () => undefined);
  const failure = t.mock.method(crawlStateService, 'recordCrawlFailure', async () => undefined);
  const scheduler = new ProductionScheduler();
  const metrics: ProductionCrawlResult[] = [];
  const adapter = {
    id: 'test', crawlListings: async () => createResult({ source: 'test', itemsFound: 0, newItems: 0, duplicates: 0 }),
    crawlDetails: async (): Promise<CrawlResult> => { throw new Error('sensitive detail'); },
    parse: async () => [], normalize: async () => [], validate: async () => [],
  };
  const internals = scheduler as unknown as {
    scheduler: { getAdapters: () => unknown[] };
    runSource: (source: string, kind: 'primary') => Promise<ProductionCrawlResult>;
    recordMetrics: (metric: ProductionCrawlResult) => Promise<void>;
  };
  internals.scheduler = { getAdapters: () => [adapter] };
  internals.recordMetrics = async (metric) => { metrics.push(metric); };
  const partial = await internals.runSource('test', 'primary');
  assert.equal(partial.status, 'partial_success');
  assert.equal(partial.failureCount, 1);
  assert.equal(partial.requests, 2);
  assert.equal(partial.success, false);
  assert.equal(metrics[0].status, partial.status);
  assert.equal(metrics[0].failureCount, partial.failureCount);
  assert.doesNotMatch(partial.errorMessage ?? '', /sensitive/);
  assert.equal(failure.mock.callCount(), 1);
  adapter.crawlDetails = async () => createResult({ source: 'test', pages: 0, itemsFound: 0, newItems: 0, duplicates: 0, requests: 0 });
  const complete = await internals.runSource('test', 'primary');
  assert.equal(complete.status, 'success');
  assert.equal(complete.failureCount, 0);
  assert.equal(success.mock.callCount(), 1);
  const missing = await internals.runSource('missing', 'primary');
  assert.equal(missing.status, 'failure');
  assert.equal(missing.failureCount, 1);
  assert.equal(metrics[2].failureCount, missing.failureCount);
  assert.equal((await internals.runSource('test', 'primary')).status, 'success');
});
