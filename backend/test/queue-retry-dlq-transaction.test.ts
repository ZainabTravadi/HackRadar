import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { PgDialect } from 'drizzle-orm/pg-core';

if (!process.env.HACKRADAR_RETRY_DLQ_TX_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: { ...process.env, HACKRADAR_RETRY_DLQ_TX_TEST_CHILD: '1' },
  });
} else {
  void run().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

async function run() {
  const dialect = new PgDialect();
  const dbModule = await import('../src/db');

  let retryRows = [{ id: 'r-1', crawlQueueId: 'q-1', nextRetryAt: new Date('2026-01-01T00:00:00Z') }];
  let dlqRows = [{ id: 'd-1', source: 'devpost' }];
  let crawlQueueRequeued: string[] = [];
  let crawlQueueInserted = 0;
  let failCrawlUpdate = false;
  let failCrawlInsert = false;
  let capturedRetrySql = '';

  const fakeDb = {
    transaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
      const snapRetry = [...retryRows];
      const snapDlq = [...dlqRows];
      const snapRequeued = [...crawlQueueRequeued];
      const snapInserted = crawlQueueInserted;

      const tx = {
        execute: async (query: Parameters<PgDialect['sqlToQuery']>[0]) => {
          capturedRetrySql = dialect.sqlToQuery(query).sql;
          const claimed = [...retryRows];
          retryRows = [];
          return { rows: claimed };
        },
        update: () => ({
          set: () => ({
            where: async () => {
              if (failCrawlUpdate) throw new Error('Simulated crawlQueue update failure');
              crawlQueueRequeued.push('q-1');
            },
          }),
        }),
        delete: () => ({
          where: () => ({
            returning: async () => {
              if (dlqRows.length === 0) return [];
              const [removed] = dlqRows.splice(0, 1);
              return [{ source: removed.source }];
            },
          }),
        }),
        insert: () => ({
          values: async () => {
            if (failCrawlInsert) throw new Error('Simulated crawlQueue insert failure');
            crawlQueueInserted += 1;
          },
        }),
      };

      try {
        return await fn(tx);
      } catch (err) {
        retryRows = snapRetry;
        dlqRows = snapDlq;
        crawlQueueRequeued = snapRequeued;
        crawlQueueInserted = snapInserted;
        throw err;
      }
    },
  };
  Object.defineProperty(dbModule, 'db', { value: fakeDb });

  const { crawlQueueService } = await import('../src/crawler/core/queueService');

  // 1. processRetries rollback on crawlQueue update failure
  failCrawlUpdate = true;
  await assert.rejects(() => crawlQueueService.processRetries(), /Simulated crawlQueue update failure/);
  assert.equal(retryRows.length, 1);
  assert.equal(crawlQueueRequeued.length, 0);

  // 2. processRetries succeeds atomically with FOR UPDATE SKIP LOCKED
  failCrawlUpdate = false;
  const processed = await crawlQueueService.processRetries();
  assert.equal(processed, 1);
  assert.equal(retryRows.length, 0);
  assert.deepEqual(crawlQueueRequeued, ['q-1']);
  assert.match(capturedRetrySql, /FOR UPDATE SKIP LOCKED/i);

  // 3. retryDeadLetter rollback on crawlQueue insert failure
  failCrawlInsert = true;
  await assert.rejects(() => crawlQueueService.retryDeadLetter('d-1'), /Simulated crawlQueue insert failure/);
  assert.equal(dlqRows.length, 1);
  assert.equal(crawlQueueInserted, 0);

  // 4. retryDeadLetter succeeds and second call returns false
  failCrawlInsert = false;
  assert.equal(await crawlQueueService.retryDeadLetter('d-1'), true);
  assert.equal(dlqRows.length, 0);
  assert.equal(crawlQueueInserted, 1);
  assert.equal(await crawlQueueService.retryDeadLetter('d-1'), false);

  console.log('Queue retry and DLQ transaction tests passed');
}
