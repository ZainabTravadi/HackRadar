import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';

if (!process.env.HACKRADAR_CRAWLER_METRICS_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: {
      ...process.env,
      HACKRADAR_CRAWLER_METRICS_TEST_CHILD: '1',
      HACKRADAR_INTERNAL_SECRET: 'crawler-metrics-test-secret',
      PORT: '0',
      LOCAL_SCHEDULER: 'false',
    },
  });
} else {
  void run().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

type MetricRow = {
  id: number;
  source: string;
  crawlType: string;
  startedAt: Date;
  success: boolean;
  itemsFound: number;
  itemsNew: number;
  durationMs: number;
};

async function run() {
  const baseTime = Date.now();
  // Create 150 rows (exceeds default raw limit of 100) with deterministic timestamps and tie-breaking IDs.
  const rows: MetricRow[] = Array.from({ length: 150 }, (_, idx) => {
    const id = 150 - idx;
    const source = idx % 2 === 0 ? 'devpost' : 'mlh';
    return {
      id,
      source,
      crawlType: 'full',
      startedAt: new Date(baseTime - Math.floor(idx / 2) * 1000),
      success: idx % 5 !== 0,
      itemsFound: 10,
      itemsNew: 2,
      durationMs: 100,
    };
  });

  const dbModule = await import('../src/db');
  const rateLimit = await import('../src/middleware/publicRateLimit');
  Object.defineProperty(rateLimit, 'consumePublicRateLimit', {
    value: async () => ({ limit: 100, remaining: 99, resetAt: 0, limited: false }),
  });
  const fakeDb = {
    select: (selection?: Record<string, unknown>) => {
      let limit = rows.length;
      let offset = 0;
      const isAggregate = selection !== undefined && 'source' in selection;
      const query = {
        from() {
          return this;
        },
        where() {
          return this;
        },
        orderBy() {
          return this;
        },
        groupBy() {
          return this;
        },
        limit(value: number) {
          limit = value;
          return this;
        },
        offset(value: number) {
          offset = value;
          return this;
        },
        then<TResult1 = unknown, TResult2 = never>(
          onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
        ) {
          let result: unknown;
          if (isAggregate) {
            const grouped = new Map<string, {
              source: string;
              total: number;
              success: number;
              failed: number;
              itemsFound: number;
              itemsNew: number;
              avgDuration: number;
            }>();
            for (const row of rows) {
              const stats = grouped.get(row.source) ?? {
                source: row.source,
                total: 0,
                success: 0,
                failed: 0,
                itemsFound: 0,
                itemsNew: 0,
                avgDuration: 0,
              };
              stats.total++;
              if (row.success) stats.success++;
              else stats.failed++;
              stats.itemsFound += row.itemsFound;
              stats.itemsNew += row.itemsNew;
              stats.avgDuration += row.durationMs;
              grouped.set(row.source, stats);
            }
            result = [...grouped.values()].map((stats) => ({
              ...stats,
              avgDuration: stats.avgDuration / stats.total,
            }));
          } else {
            const orderedRows = [...rows].sort((a, b) =>
              b.startedAt.getTime() - a.startedAt.getTime() || b.id - a.id,
            );
            result = orderedRows.slice(offset, offset + limit);
          }
          return Promise.resolve(result).then(onfulfilled, onrejected);
        },
      };
      return query;
    },
  };
  Object.defineProperty(dbModule, 'db', { value: fakeDb });

  const { server } = await import('../src/server');
  if (!server.listening) await once(server, 'listening');

  try {
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const authHeaders = { authorization: 'Bearer crawler-metrics-test-secret' };

    // 1. Default cap bounds raw rows to 100 while aggregating all 150 rows.
    const defaultRes = await fetch(`${baseUrl}/crawler/metrics`, { headers: authHeaders });
    assert.equal(defaultRes.status, 200);
    const defaultBody = (await defaultRes.json()) as {
      periodHours: number;
      sources: Record<string, { total: number; success: number; failed: number; itemsFound: number; itemsNew: number; avgDuration: number }>;
      raw: MetricRow[];
      rawPagination: { total: number; limit: number; offset: number; returned: number; hasMore: boolean };
    };
    assert.equal(defaultBody.periodHours, 24);
    assert.equal(defaultBody.raw.length, 100);
    assert.deepEqual(defaultBody.rawPagination, {
      total: 150,
      limit: 100,
      offset: 0,
      returned: 100,
      hasMore: true,
    });
    assert.equal(defaultBody.sources.devpost.total, 75);
    assert.equal(defaultBody.sources.mlh.total, 75);
    assert.equal(defaultBody.sources.devpost.success, 60);
    assert.equal(defaultBody.sources.devpost.failed, 15);
    assert.equal(defaultBody.sources.devpost.itemsFound, 750);
    assert.equal(defaultBody.sources.mlh.itemsFound, 750);
    assert.equal(defaultBody.sources.devpost.avgDuration, 100);
    assert.deepEqual(defaultBody.raw.map((row) => row.id), rows.slice(0, 100).map((row) => row.id));

    // 2. Subsequent page via limit & offset preserves stable order without overlap/gaps and keeps full aggregation.
    const page2Res = await fetch(`${baseUrl}/crawler/metrics?limit=100&offset=100`, { headers: authHeaders });
    assert.equal(page2Res.status, 200);
    const page2Body = (await page2Res.json()) as typeof defaultBody;
    assert.equal(page2Body.raw.length, 50);
    assert.deepEqual(page2Body.rawPagination, {
      total: 150,
      limit: 100,
      offset: 100,
      returned: 50,
      hasMore: false,
    });
    const seenIds = [...defaultBody.raw.map((r) => r.id), ...page2Body.raw.map((r) => r.id)];
    assert.equal(new Set(seenIds).size, 150);
    assert.equal(page2Body.sources.devpost.total, 75);
    assert.equal(page2Body.sources.mlh.total, 75);
    assert.deepEqual(page2Body.raw.map((row) => row.id), rows.slice(100).map((row) => row.id));

    // 3. Maximum 30-day (720h) window is accepted; >720h and invalid limit/offset are rejected with 400.
    const maxHoursRes = await fetch(`${baseUrl}/crawler/metrics?hours=720&limit=500`, { headers: authHeaders });
    assert.equal(maxHoursRes.status, 200);
    const maxOffsetRes = await fetch(`${baseUrl}/crawler/metrics?limit=500&offset=100000`, { headers: authHeaders });
    assert.equal(maxOffsetRes.status, 200);
    const firstItemRes = await fetch(`${baseUrl}/crawler/metrics?limit=1&offset=0`, { headers: authHeaders });
    assert.equal(firstItemRes.status, 200);

    for (const badQuery of [
      'hours=721',
      'limit=501',
      'limit=0',
      'limit=1.5',
      'offset=-1',
      'offset=1.5',
      'offset=100001',
      'offset=abc',
    ]) {
      const badRes = await fetch(`${baseUrl}/crawler/metrics?${badQuery}`, { headers: authHeaders });
      assert.equal(badRes.status, 400, `Expected 400 for ${badQuery}`);
    }

    console.log('Crawler metrics API pagination and aggregation tests passed');
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
}
