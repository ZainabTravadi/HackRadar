import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { PgDialect } from 'drizzle-orm/pg-core';

if (!process.env.HACKRADAR_QUEUE_STATE_GUARDS_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: { ...process.env, HACKRADAR_QUEUE_STATE_GUARDS_CHILD: '1' },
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

  let crawlStatus = 'processing';
  let retryRows = [{ id: 'r-1', crawlQueueId: 'job-1', nextRetryAt: new Date('2026-01-01T00:00:00Z') }];
  let updateWhereSql = '';

  const fakeDb = {
    update: () => ({
      set: (patch: { status?: string }) => ({
        where: async (whereExpr: Parameters<PgDialect['sqlToQuery']>[0]) => {
          updateWhereSql = dialect.sqlToQuery(whereExpr).sql;
          if (patch.status && crawlStatus === 'queued') {
            crawlStatus = patch.status;
          }
        },
      }),
    }),
    transaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
      const tx = {
        execute: async () => {
          const claimed = [...retryRows];
          retryRows = [];
          return { rows: claimed };
        },
        update: () => ({
          set: (patch: { status?: string }) => ({
            where: async (whereExpr: Parameters<PgDialect['sqlToQuery']>[0]) => {
              updateWhereSql = dialect.sqlToQuery(whereExpr).sql;
              // Simulate DB WHERE status = 'queued' / 'processing' guard
              if (patch.status === 'completed' && crawlStatus === 'processing') {
                crawlStatus = 'completed';
              } else if (patch.status === 'queued' && crawlStatus === 'queued') {
                crawlStatus = 'queued';
              }
            },
          }),
        }),
        delete: () => ({
          where: async () => {
            retryRows = [];
          },
        }),
      };
      return fn(tx);
    },
  };
  Object.defineProperty(dbModule, 'db', { value: fakeDb });

  const { crawlQueueService } = await import('../src/crawler/core/queueService');

  // 1. markProcessing does not overwrite a processing/completed job
  await crawlQueueService.markProcessing('job-1');
  assert.match(updateWhereSql, /"status"\s*=\s*\$2/i);

  // 2. markCompleted transitions processing -> completed and clears pending retry rows
  await crawlQueueService.markCompleted('job-1');
  assert.equal(crawlStatus, 'completed');
  assert.equal(retryRows.length, 0);

  // 3. processRetries does not revert a completed job back to queued
  retryRows = [{ id: 'r-2', crawlQueueId: 'job-1', nextRetryAt: new Date('2026-01-01T00:00:00Z') }];
  await crawlQueueService.processRetries();
  assert.equal(crawlStatus, 'completed');
  assert.match(updateWhereSql, /"status"\s*=\s*\$3/i);

  console.log('Queue retry state guard tests passed');
}
