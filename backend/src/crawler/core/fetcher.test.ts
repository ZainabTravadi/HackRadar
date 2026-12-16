import test from 'node:test';
import assert from 'node:assert/strict';
import type { AxiosRequestConfig, AxiosResponse } from 'axios';

import { Fetcher } from './fetcher';
import { BaseAdapter } from '../adapters/baseAdapter';
import { DiscoveryAdapter } from '../adapters/discoveryAdapter';
import { ProductionScheduler } from './productionScheduler';
import { sourceIntervalService } from './sourceIntervals';
import { crawlStateService } from './crawlState';
import { distributedLockService } from './distributedLock';
import type { CrawlResult } from './types';

function response(status: number, headers: Record<string, string> = {}): AxiosResponse {
  return {
    status,
    statusText: String(status),
    data: '<html></html>',
    headers,
    config: { url: 'https://example.com' } as AxiosRequestConfig,
  } as AxiosResponse;
}

function createFetcher(
  statuses: AxiosResponse[],
  delays: number[] = [],
) {
  let calls = 0;
  const fetcher = new Fetcher(
    async () => {
      const result = statuses[Math.min(calls, statuses.length - 1)];
      calls += 1;
      return result;
    },
    async (ms) => { delays.push(ms); },
  );

  return { fetcher, getCalls: () => calls, delays };
}

test('retries transient 5xx responses and succeeds', async () => {
  const state = createFetcher([response(503), response(502), response(200)]);
  const result = await state.fetcher.fetch({ url: 'https://example.com' });

  assert.equal(result.statusCode, 200);
  assert.equal(state.getCalls(), 3);
  assert.deepEqual(state.delays, [500, 1000]);
});

test('retries HTTP 429 using Retry-After seconds', async () => {
  const state = createFetcher([
    response(429, { 'retry-after': '2' }),
    response(200),
  ]);

  const result = await state.fetcher.fetch({ url: 'https://example.com' });

  assert.equal(result.statusCode, 200);
  assert.equal(state.getCalls(), 2);
  assert.deepEqual(state.delays, [2000]);
});

test('does not retry HTTP 304', async () => {
  const state = createFetcher([response(304)]);
  const result = await state.fetcher.fetch({ url: 'https://example.com' });

  assert.equal(result.statusCode, 304);
  assert.equal(state.getCalls(), 1);
  assert.deepEqual(state.delays, []);
});

test('does not retry non-retryable client errors', async () => {
  const state = createFetcher([response(404)]);
  const result = await state.fetcher.fetch({ url: 'https://example.com' });

  assert.equal(result.statusCode, 404);
  assert.equal(state.getCalls(), 1);
  assert.deepEqual(state.delays, []);
});

test('throws a clear error after exhausting transient HTTP retries', async () => {
  const state = createFetcher([response(503)]);

  await assert.rejects(
    state.fetcher.fetch({ url: 'https://example.com' }),
    /HTTP 503 after 3 attempts/,
  );

  assert.equal(state.getCalls(), 3);
  assert.deepEqual(state.delays, [500, 1000]);
});

test('bounds Retry-After delays', async () => {
  const state = createFetcher([
    response(429, { 'retry-after': '120' }),
    response(200),
  ]);

  await state.fetcher.fetch({ url: 'https://example.com' });

  assert.deepEqual(state.delays, [30_000]);
});


test('uses configured retry backoff', async () => {
  const state = createFetcher([
    response(503),
    response(502),
    response(200),
  ]);

  const result = await state.fetcher.fetch({
    url: 'https://example.com',
    retryAfterMs: 1500,
  });

  assert.equal(result.statusCode, 200);
  assert.deepEqual(state.delays, [1500, 3000]);
});

test('retries 408 and preserves conditional headers', async () => {
  const configs: AxiosRequestConfig[] = [];
  const f = new Fetcher(async (config) => { configs.push(config); return response(configs.length === 1 ? 408 : 304); }, async () => {});
  const result = await f.fetchConditional({ url: 'https://example.com', etag: 'tag', lastModified: 'Wed, 21 Oct 2015 07:28:00 GMT' });
  assert.equal(result.notModified, true);
  assert.equal(configs.length, 2);
  for (const config of configs) {
    assert.equal(config.headers?.['If-None-Match'], 'tag');
    assert.equal(config.headers?.['If-Modified-Since'], 'Wed, 21 Oct 2015 07:28:00 GMT');
  }
});

test('handles Retry-After dates, case, invalid and past values', async () => {
  const future = createFetcher([response(429, { 'Retry-After': new Date(Date.now() + 20_000).toUTCString() }), response(200)]);
  await future.fetcher.fetch({ url: 'https://example.com' });
  assert.ok(future.delays[0] > 18_000 && future.delays[0] <= 20_000);
  const past = createFetcher([response(429, { 'retry-after': 'Wed, 21 Oct 2015 07:28:00 GMT' }), response(200)]);
  await past.fetcher.fetch({ url: 'https://example.com' });
  assert.deepEqual(past.delays, [0]);
  const invalid = createFetcher([response(429, { 'retry-after': 'invalid' }), response(200)]);
  await invalid.fetcher.fetch({ url: 'https://example.com', retryAfterMs: NaN });
  assert.deepEqual(invalid.delays, [500]);
});

test('caps extreme headers and exponential backoff', async () => {
  const huge = createFetcher([response(429, { 'retry-after': '9'.repeat(400) }), response(200)]);
  await huge.fetcher.fetch({ url: 'https://example.com' });
  assert.deepEqual(huge.delays, [30_000]);
  const backoff = createFetcher([response(503), response(503), response(200)]);
  await backoff.fetcher.fetch({ url: 'https://example.com', retryAfterMs: 4000 });
  assert.deepEqual(backoff.delays, [4000, 5000]);
});

test('does not retry POST responses', async () => {
  const state = createFetcher([response(503)]);
  const result = await state.fetcher.fetch({ url: 'https://example.com', method: 'POST' });
  assert.equal(result.statusCode, 503);
  assert.equal(state.getCalls(), 1);
});

test('bounds mixed network and HTTP errors and preserves the final cause', async () => {
  let calls = 0;
  const error = new Error('timeout');
  const delays: number[] = [];
  const f = new Fetcher(async () => { calls++; if (calls === 1) return response(503); throw error; }, async (ms) => { delays.push(ms); });
  await assert.rejects(f.fetch({ url: 'https://example.com' }), (e: Error) => e.message === 'Network request failed after 3 attempts' && e.cause === error);
  assert.equal(calls, 3);
  assert.deepEqual(delays, [500, 1000]);
});

test('cancellation prevents another request during backoff', async () => {
  const controller = new AbortController();
  let calls = 0;
  const f = new Fetcher(async () => { calls++; return response(503); }, async () => { controller.abort(); });
  await assert.rejects(f.fetch({ url: 'https://example.com', signal: controller.signal }), /canceled/i);
  assert.equal(calls, 1);
});

test('aborting default backoff interrupts the wait', async () => {
  const controller = new AbortController();
  let calls = 0;
  const f = new Fetcher(async () => { calls++; queueMicrotask(() => controller.abort()); return response(503); });
  await assert.rejects(f.fetch({ url: 'https://example.com', signal: controller.signal }), /canceled/i);
  assert.equal(calls, 1);
});

test('both adapter paths stop after shared fetcher exhaustion and propagate failure', async () => {
  const config = { id: 'test', name: 'test', baseUrl: 'https://example.com', delayMs: 0, concurrency: 1, retryAfterMs: 0, timeoutMs: 100, enableProxy: false, userAgent: 'test' };
  class Primary extends BaseAdapter {
    id = 'test'; name = 'test';
    constructor() { super(config); }
    protected override listingUrls() { return ['https://example.com']; }
    protected override async delay() { /* no delay in tests */ }
  }
  class Discovery extends DiscoveryAdapter {
    id = 'test'; name = 'test';
    constructor() { super(config); }
    protected override listingUrls() { return ['https://example.com']; }
    protected override async delay() { /* no delay in tests */ }
  }
  for (const adapter of [new Primary(), new Discovery()]) {
    const state = createFetcher([response(503)]);
    Object.defineProperty(adapter, 'fetcher', { value: state.fetcher });
    await assert.rejects(adapter.crawlListings(), /HTTP 503 after 3 attempts/);
    assert.equal(state.getCalls(), 3);
  }
});

test('scheduler records success after a retry and failure after exhaustion', async (t) => {
  t.mock.method(distributedLockService, 'acquire', async () => ({ acquired: true, lockId: 'test-lease' }));
  t.mock.method(distributedLockService, 'release', async () => true);
  t.mock.method(sourceIntervalService, 'getConfig', async () => ({ retryMaxAttempts: 1, requestTimeoutMs: 1000 } as Awaited<ReturnType<typeof sourceIntervalService.getConfig>>));
  t.mock.method(crawlStateService, 'recordCrawlStart', async () => undefined);
  t.mock.method(crawlStateService, 'recordCrawlSuccess', async () => undefined);
  t.mock.method(crawlStateService, 'recordCrawlFailure', async () => undefined);
  const scheduler = new ProductionScheduler();
  const internal = scheduler as unknown as {
    runSource: (source: string, kind: 'discovery') => Promise<{ success: boolean; errorMessage?: string }>;
    executeCrawl: () => Promise<unknown>;
    recordMetrics: () => Promise<void>;
  };
  internal.recordMetrics = async () => {};
  const success = createFetcher([response(503), response(200)]);
  internal.executeCrawl = async () => { await success.fetcher.fetch({ url: 'https://example.com' }); return { requests: 2, failed: 0 }; };
  assert.equal((await internal.runSource('test', 'discovery')).success, true);
  assert.equal(success.getCalls(), 2);
  const failure = createFetcher([response(503)]);
  internal.executeCrawl = async () => { await failure.fetcher.fetch({ url: 'https://example.com' }); return {}; };
  const result = await internal.runSource('test', 'discovery');
  assert.equal(result.success, false);
  assert.match(result.errorMessage ?? '', /HTTP 503 after 3 attempts/);
  assert.equal(failure.getCalls(), 3);
});

for (const settlesBeforeRetry of [true, false]) {
  test(`scheduler contains late crawl work (settles before retry: ${settlesBeforeRetry})`, async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    t.mock.method(sourceIntervalService, 'getConfig', async () => ({
      requestTimeoutMs: 1, retryMaxAttempts: 2, retryBaseBackoffMs: 20,
    } as Awaited<ReturnType<typeof sourceIntervalService.getConfig>>));
    t.mock.method(crawlStateService, 'recordCrawlStart', async () => undefined);
    t.mock.method(crawlStateService, 'recordCrawlSuccess', async () => undefined);
    const failure = t.mock.method(crawlStateService, 'recordCrawlFailure', async () => undefined);

    let leased = false;
    t.mock.method(distributedLockService, 'acquire', async () => {
      if (leased) return { acquired: false, error: 'Source lease already held' };
      leased = true;
      return { acquired: true, lockId: 'test-lease' };
    });
    t.mock.method(distributedLockService, 'release', async () => {
      leased = false;
      return true;
    });

    let finishFirstAttempt!: () => void;
    const firstAttempt = new Promise<void>((resolve) => { finishFirstAttempt = resolve; });
    let firstSignal: AbortSignal | undefined;
    let listingCalls = 0;
    let detailCalls = 0;
    const result: CrawlResult = {
      source: 'test', pages: 1, itemsFound: 0, newItems: 0, updatedItems: 0,
      duplicates: 0, failed: 0, durationMs: 0, requests: 1, averageResponseTimeMs: 0,
    };
    const adapter = {
      id: 'test',
      crawlListings: async (signal: AbortSignal) => {
        if (++listingCalls === 1) {
          firstSignal = signal;
          await firstAttempt;
        }
        return result;
      },
      crawlDetails: async () => {
        detailCalls++;
        return { ...result, pages: 0, requests: 0 };
      },
      parse: async () => [], normalize: async () => [], validate: async () => [],
    };
    function makeScheduler() {
      const scheduler = new ProductionScheduler() as unknown as {
        scheduler: { getAdapters: () => unknown[] };
        runSource: (source: string, kind: 'primary') => Promise<{
          success: boolean; retryCount: number; skipped: boolean; errorMessage?: string;
        }>;
        recordMetrics: () => Promise<void>;
      };
      scheduler.scheduler = { getAdapters: () => [adapter] };
      scheduler.recordMetrics = async () => {};
      return scheduler;
    }
    const flush = () => new Promise<void>((resolve) => setImmediate(resolve));
    const scheduler = makeScheduler();
    const crawl = scheduler.runSource('test', 'primary');
    await flush();
    t.mock.timers.tick(120_000);
    await flush();
    assert.match(String(firstSignal?.reason), /timed out/i);
    assert.equal(listingCalls, 1);

    if (settlesBeforeRetry) {
      finishFirstAttempt();
      await flush();
      t.mock.timers.tick(20);
      const retried = await crawl;
      assert.equal(retried.success, true);
      assert.equal(retried.retryCount, 1);
    } else {
      t.mock.timers.tick(20);
      const timedOut = await crawl;
      assert.equal(timedOut.success, false);
      assert.equal(timedOut.retryCount, 0);
      assert.match(timedOut.errorMessage ?? '', /timed out/i);
      assert.equal(failure.mock.callCount(), 1);
      const otherScheduler = makeScheduler();
      assert.equal((await otherScheduler.runSource('test', 'primary')).skipped, true);
      assert.equal(listingCalls, 1);
      assert.equal(detailCalls, 0);

      finishFirstAttempt();
      await flush();
      assert.equal(detailCalls, 0);
      assert.equal((await otherScheduler.runSource('test', 'primary')).success, true);
    }
    assert.equal(listingCalls, 2);
    assert.equal(detailCalls, 1);
    assert.equal(leased, false);
  });
}

// Issue #192: redirect and image validation regression tests.
test('Fetcher returns the final URL after an HTTP redirect', async () => {
  const redirected = {
    ...response(200),
    request: {
      res: {
        responseUrl: 'https://cdn.example.test/final/image.png?size=large',
      },
    },
  } as AxiosResponse;

  const state = createFetcher([redirected]);
  const result = await state.fetcher.fetch({
    url: 'https://example.com/image',
    method: 'HEAD',
  });

  assert.equal(
    result.url,
    'https://cdn.example.test/final/image.png?size=large',
  );
});

test('shared image validation accepts image MIME types and rejects HTML', async () => {
  const config = {
    id: 'image-validation-test',
    name: 'image-validation-test',
    baseUrl: 'https://example.test',
    delayMs: 0,
    concurrency: 1,
    retryAfterMs: 0,
    timeoutMs: 100,
    enableProxy: false,
    userAgent: 'test',
  };

  class TestImageAdapter extends BaseAdapter {
    id = 'image-validation-test';
    name = 'image-validation-test';

    constructor() {
      super(config);
    }

    protected override listingUrls() {
      return [];
    }

    protected override async delay() {}

    public validateCandidate(candidate: string | null | undefined) {
      return this.validateImageCandidate(
        candidate,
        'https://example.test/events/',
      );
    }
  }

  const adapter = new TestImageAdapter();

  const valid = createFetcher([
    response(200, { 'content-type': 'image/png' }),
  ]);
  Object.defineProperty(adapter, 'fetcher', { value: valid.fetcher });

  assert.equal(
    await adapter.validateCandidate('/images/event.png'),
    'https://example.com',
  );
  assert.equal(valid.getCalls(), 1);

  const html = createFetcher([
    response(200, { 'content-type': 'text/html' }),
  ]);
  Object.defineProperty(adapter, 'fetcher', { value: html.fetcher });

  assert.equal(await adapter.validateCandidate('/images/event.png'), undefined);

  const forbidden = createFetcher([
    response(403, { 'content-type': 'image/png' }),
  ]);
  Object.defineProperty(adapter, 'fetcher', { value: forbidden.fetcher });

  assert.equal(
    await adapter.validateCandidate('/images/private.png'),
    undefined,
  );
});

test('shared image validation preserves omitted and explicit null candidates', async () => {
  const config = {
    id: 'image-null-test',
    name: 'image-null-test',
    baseUrl: 'https://example.test',
    delayMs: 0,
    concurrency: 1,
    retryAfterMs: 0,
    timeoutMs: 100,
    enableProxy: false,
    userAgent: 'test',
  };

  class TestImageAdapter extends BaseAdapter {
    id = 'image-null-test';
    name = 'image-null-test';

    constructor() {
      super(config);
    }

    protected override listingUrls() {
      return [];
    }

    protected override async delay() {}

    public validateCandidate(candidate: string | null | undefined) {
      return this.validateImageCandidate(candidate, 'https://example.test/');
    }
  }

  const adapter = new TestImageAdapter();

  assert.equal(await adapter.validateCandidate(undefined), undefined);
  assert.equal(await adapter.validateCandidate(null), null);
});