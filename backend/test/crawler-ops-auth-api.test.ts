import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';

const TEST_SECRET = 'crawler-ops-auth-secret';
const OPERATIONAL_PATHS = [
  '/crawler/status',
  '/crawler/history',
  '/crawler/metrics',
  '/crawler/queue',
  '/crawler/cache',
] as const;

if (!process.env.HACKRADAR_CRAWLER_OPS_AUTH_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: {
      ...process.env,
      HACKRADAR_CRAWLER_OPS_AUTH_TEST_CHILD: '1',
      HACKRADAR_INTERNAL_SECRET: TEST_SECRET,
      LOCAL_SCHEDULER: 'false',
      PORT: '0',
    },
  });
} else {
  void run().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}

function thenableQuery(result: unknown) {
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
    limit() {
      return this;
    },
    offset() {
      return this;
    },
    then<TResult1 = unknown, TResult2 = never>(
      onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null,
      onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
    ) {
      return Promise.resolve(result).then(onfulfilled, onrejected);
    },
  };
  return query;
}

async function run(): Promise<void> {
  const dbModule = await import('../src/db');
  const rateLimit = await import('../src/middleware/publicRateLimit');
  Object.defineProperty(rateLimit, 'consumePublicRateLimit', {
    value: async () => ({ limit: 100, remaining: 99, resetAt: 0, limited: false }),
  });
  Object.defineProperty(dbModule, 'db', {
    value: {
      select: (selection?: Record<string, unknown>) => {
        if (selection && 'source' in selection) {
          return thenableQuery([]);
        }
        return thenableQuery([]);
      },
    },
  });

  const queueModule = await import('../src/crawler/core/queueService');
  Object.defineProperty(queueModule.crawlQueueService, 'getQueueStats', {
    value: async () => ({
      crawlQueued: 1,
      crawlProcessing: 0,
      crawlCompleted: 2,
      crawlFailed: 0,
      crawlDeadLetter: 0,
      retryPending: 0,
      discoveryQueued: 0,
      discoveryProcessing: 0,
      deadLetterCount: 0,
    }),
  });
  Object.defineProperty(queueModule.crawlQueueService, 'getDueJobs', {
    value: async () => [],
  });

  const scheduler = await import('../src/crawler/core/productionScheduler');
  Object.defineProperty(scheduler, 'productionScheduler', {
    value: {
      getHealthStatus: async () => ({
        status: 'idle',
        lockHeld: false,
        queueStats: { crawlQueued: 1 },
      }),
    },
  });

  const { server } = await import('../src/server');
  if (!server.listening) await once(server, 'listening');
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const authHeaders = { authorization: `Bearer ${TEST_SECRET}` };

  try {
    const health = await fetch(`${base}/health`);
    assert.equal(health.status, 200);
    assert.equal((await health.json() as { status: string }).status, 'healthy');

    const ready = await fetch(`${base}/health/ready`);
    assert.notEqual(ready.status, 401);
    assert.notEqual(ready.status, 403);
    assert.ok([200, 503].includes(ready.status), `/health/ready should stay public, got ${ready.status}`);

    for (const path of OPERATIONAL_PATHS) {
      const unauthenticated = await fetch(`${base}${path}`);
      assert.equal(unauthenticated.status, 401, `${path} should reject missing auth`);
      assert.deepEqual(await unauthenticated.json(), { error: 'Unauthorized' });

      const invalid = await fetch(`${base}${path}`, { headers: { authorization: 'Bearer wrong-secret' } });
      assert.equal(invalid.status, 401, `${path} should reject invalid auth`);
      assert.deepEqual(await invalid.json(), { error: 'Unauthorized' });

      const authorized = await fetch(`${base}${path}`, { headers: authHeaders });
      assert.equal(authorized.status, 200, `${path} should succeed with valid internal auth`);
    }

    const unauthenticatedBadQuery = await fetch(`${base}/crawler/metrics?hours=721`);
    assert.equal(unauthenticatedBadQuery.status, 401);
    assert.deepEqual(await unauthenticatedBadQuery.json(), { error: 'Unauthorized' });

    const authorizedStatus = await fetch(`${base}/crawler/status`, { headers: authHeaders });
    assert.equal(authorizedStatus.status, 200);
    assert.equal((await authorizedStatus.json() as { status: string }).status, 'idle');

    const authorizedQueue = await fetch(`${base}/crawler/queue`, { headers: authHeaders });
    assert.equal(authorizedQueue.status, 200);
    const queueBody = await authorizedQueue.json() as { stats: { crawlQueued: number }; pending: unknown[]; retry: unknown[] };
    assert.equal(queueBody.stats.crawlQueued, 1);
    assert.deepEqual(queueBody.pending, []);
    assert.deepEqual(queueBody.retry, []);

    const rawSecret = await fetch(`${base}/crawler/cache`, { headers: { authorization: TEST_SECRET } });
    assert.equal(rawSecret.status, 401);
    assert.deepEqual(await rawSecret.json(), { error: 'Unauthorized' });
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }

  console.log('Crawler operational endpoint auth tests passed');
}
