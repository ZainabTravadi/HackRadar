import assert from 'node:assert/strict';
import { RETENTION_BATCH_SIZE, runApplicationRetention } from '../src/services/retention';

async function run() {
  const now = new Date('2026-12-01T00:00:00Z');
  const expiredDate = new Date('2026-01-01T00:00:00Z');
  let remainingExpired = RETENTION_BATCH_SIZE * 2 + 15;
  const batchLimits: number[] = [];

  const summary = await runApplicationRetention(
    {
      tryLock: async () => true,
      unlock: async () => {},
      inspect: async () => [
        { concludedAt: expiredDate, initiativeStatus: 'concluded', retentionHold: false },
      ],
      deleteExpired: async (limit: number) => {
        batchLimits.push(limit);
        const toDelete = Math.min(limit, remainingExpired);
        remainingExpired -= toDelete;
        return toDelete;
      },
    },
    { now, dryRun: false },
  );

  assert.equal(summary.deleted, RETENTION_BATCH_SIZE * 2 + 15);
  assert.equal(summary.eligible, RETENTION_BATCH_SIZE * 2 + 15);
  assert.equal(remainingExpired, 0);
  assert.deepEqual(batchLimits, [
    RETENTION_BATCH_SIZE,
    RETENTION_BATCH_SIZE,
    RETENTION_BATCH_SIZE,
    RETENTION_BATCH_SIZE,
  ]);
  assert.equal(summary.failed, 0);

  let batchCalls = 0;
  const partialFailure = await runApplicationRetention(
    {
      tryLock: async () => true,
      unlock: async () => {},
      inspect: async () => Array.from({ length: RETENTION_BATCH_SIZE }, () => ({
        concludedAt: expiredDate,
        initiativeStatus: 'concluded',
        retentionHold: false,
      })),
      deleteExpired: async () => {
        batchCalls += 1;
        if (batchCalls === 1) return RETENTION_BATCH_SIZE;
        throw new Error('Simulated persistent batch failure');
      },
    },
    { now, dryRun: false, retries: 1 },
  );

  assert.equal(partialFailure.deleted, RETENTION_BATCH_SIZE);
  assert.ok(partialFailure.failed > 0);
  assert.equal(batchCalls, 2);

  console.log('Retention multi-batch cleanup tests passed');
}

void run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
