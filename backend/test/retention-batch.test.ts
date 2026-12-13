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
  assert.equal(remainingExpired, 0);
  assert.deepEqual(batchLimits, [RETENTION_BATCH_SIZE, RETENTION_BATCH_SIZE, RETENTION_BATCH_SIZE]);
  assert.equal(summary.failed, 0);

  console.log('Retention multi-batch cleanup tests passed');
}

void run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
