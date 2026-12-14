import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

if (!process.env.HACKRADAR_QUEUE_TX_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: { ...process.env, HACKRADAR_QUEUE_TX_TEST_CHILD: '1' },
  });
} else {
  void run().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

async function run() {
  const dbModule = await import('../src/db');

  let txCount = 0;
  let rowLockCount = 0;
  let failDeadLetterInsert = false;
  let queueStatus = 'processing';
  let deadLetterInserts = 0;
  let retryInserts = 0;

  let currentJob = {
    id: 'job-1',
    source: 'devpost',
    status: 'processing',
    attempts: 0,
    maxAttempts: 2,
  };

  const fakeDb = {
    transaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
      txCount += 1;
      const prevStatus = queueStatus;
      const prevDeadLetter = deadLetterInserts;
      const prevRetry = retryInserts;
      const tx = {
        select: () => ({
          from: () => ({
            where: () => ({
              limit: () => ({
                for: async (lockMode: string) => {
                  assert.equal(lockMode, 'update');
                  rowLockCount += 1;
                  return [currentJob];
                },
              }),
            }),
          }),
        }),
        insert: () => ({
          values: async (val: Record<string, unknown>) => {
            if ('finalError' in val) {
              if (failDeadLetterInsert) throw new Error('Simulated DLQ insert failure');
              deadLetterInserts += 1;
            } else {
              retryInserts += 1;
            }
          },
        }),
        update: () => ({
          set: (patch: { status: string }) => ({
            where: async () => {
              queueStatus = patch.status;
              currentJob = { ...currentJob, ...patch };
            },
          }),
        }),
      };
      try {
        return await fn(tx);
      } catch (err) {
        queueStatus = prevStatus;
        deadLetterInserts = prevDeadLetter;
        retryInserts = prevRetry;
        throw err;
      }
    },
  };
  Object.defineProperty(dbModule, 'db', { value: fakeDb });

  const { crawlQueueService } = await import('../src/crawler/core/queueService');

  // 1. Retryable failure
  await crawlQueueService.markFailed('job-1', 'transient error');
  assert.equal(txCount, 1);
  assert.equal(retryInserts, 1);
  assert.equal(deadLetterInserts, 0);
  assert.equal(queueStatus, 'queued');

  // 2. Rollback on DLQ insert failure
  currentJob = { ...currentJob, status: 'processing', attempts: 1 };
  queueStatus = 'processing';
  failDeadLetterInsert = true;
  await assert.rejects(() => crawlQueueService.markFailed('job-1', 'fatal error'), /Simulated DLQ insert failure/);
  assert.equal(queueStatus, 'processing');
  assert.equal(deadLetterInserts, 0);

  // 3. Exhausted attempts moves to dead-letter atomically
  failDeadLetterInsert = false;
  await crawlQueueService.markFailed('job-1', 'fatal error');
  assert.equal(deadLetterInserts, 1);
  assert.equal(queueStatus, 'dead_letter');
  await crawlQueueService.markFailed('job-1', 'duplicate failure');
  assert.equal(deadLetterInserts, 1);
  assert.equal(queueStatus, 'dead_letter');
  assert.equal(rowLockCount, 4);

  console.log('Queue failed transaction tests passed');
}
