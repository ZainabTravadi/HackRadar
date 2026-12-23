import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { PgDialect } from 'drizzle-orm/pg-core';

if (!process.env.HACKRADAR_QUEUE_CLAIM_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: { ...process.env, HACKRADAR_QUEUE_CLAIM_TEST_CHILD: '1' },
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

  let claimed = false;
  const capturedSql: string[] = [];

  const sampleJob = {
    id: 'job-1',
    source: 'devpost',
    classification: 'full',
    priority: 1,
    status: 'processing',
    attempts: 1,
    maxAttempts: 3,
    scheduledAt: new Date('2026-01-01T00:00:00Z'),
    startedAt: new Date(),
    completedAt: null,
    errorMessage: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
  };

  const fakeDb = {
    execute: async (query: Parameters<PgDialect['sqlToQuery']>[0]) => {
      const compiled = dialect.sqlToQuery(query);
      capturedSql.push(compiled.sql);
      if (!claimed) {
        claimed = true;
        return { rows: [sampleJob] };
      }
      return { rows: [] };
    },
  };
  Object.defineProperty(dbModule, 'db', { value: fakeDb });

  const { crawlQueueService: queueService } = await import('../src/crawler/core/queueService');

  // Concurrent dequeue calls: only one worker can claim the job.
  const [first, second] = await Promise.all([
    queueService.getNextJob(),
    queueService.getNextJob(),
  ]);

  const winners = [first, second].filter((j) => j !== null);
  assert.equal(winners.length, 1);
  assert.equal(winners[0]?.id, 'job-1');
  assert.equal(winners[0]?.status, 'processing');
  assert.match(capturedSql[0], /LIMIT 1\s+FOR UPDATE SKIP LOCKED/i);
  assert.match(capturedSql[0], /UPDATE[\s\S]*RETURNING/i);
  assert.doesNotMatch(capturedSql[0], /"attempts"\s*=\s*"attempts"\s*\+\s*1/i);

  // An empty queue returns null cleanly.
  const empty = await queueService.claimNextJob();
  assert.equal(empty, null);

  console.log('Queue atomic claim tests passed');
}
