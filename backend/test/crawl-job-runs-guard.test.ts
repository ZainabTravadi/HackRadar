import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';

if (!process.env.HACKRADAR_CRAWL_JOB_RUNS_GUARD_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: { ...process.env, HACKRADAR_CRAWL_JOB_RUNS_GUARD_TEST_CHILD: '1' },
  });
} else {
  void run().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}

type RunRow = {
  id: string;
  status: string;
  startedAt: Date;
  completedAt: Date | null;
  durationMs: number | null;
  totalSources: number;
  succeededSources: number;
  failedSources: number;
  skippedSources: number;
  errorMessage: string | null;
};

type Compiled = { sql: string; params: unknown[] };

async function run(): Promise<void> {
  const dialect = new PgDialect();
  const dbModule = await import('../src/db');

  const rows = new Map<string, RunRow>();
  const statements: { kind: 'where' | 'duration'; query: Compiled }[] = [];
  let selectCalls = 0;

  const addRun = (id: string, status: string, startedAt: Date, extra: Partial<RunRow> = {}) => {
    rows.set(id, {
      id,
      status,
      startedAt,
      completedAt: null,
      durationMs: null,
      totalSources: 0,
      succeededSources: 0,
      failedSources: 0,
      skippedSources: 0,
      errorMessage: null,
      ...extra,
    });
  };

  // Minimal in-memory stand-in for the drizzle update builder. It compiles the generated
  // SQL and applies the two statement shapes used by crawlJobRuns.ts against the rows map.
  const fakeDb = {
    select: () => {
      selectCalls += 1;
      throw new Error('completeCrawlJobRun must not read the row before updating it.');
    },
    update: () => ({
      set: (values: Record<string, unknown>) => ({
        where: (condition: SQL) => {
          const where = dialect.sqlToQuery(condition);
          const execute = async (): Promise<{ id: string }[]> => {
            statements.push({ kind: 'where', query: where });
            const isTimeoutCleanup = values.status === 'failed' && !('totalSources' in values);
            if (isTimeoutCleanup) {
              // markTimedOutCrawlJobRuns: status = 'running' AND started_at < $before
              assert.match(where.sql, /"crawl_job_runs"\."status" = \$\d+/);
              assert.match(where.sql, /"crawl_job_runs"\."started_at" < \$\d+/);
              assert.equal(where.params[0], 'running');
              const before = new Date(where.params[1] as string | Date);
              const affected: { id: string }[] = [];
              for (const row of rows.values()) {
                if (row.status === 'running' && row.startedAt.getTime() < before.getTime()) {
                  row.status = 'failed';
                  row.completedAt = values.completedAt as Date;
                  row.durationMs = values.durationMs as number;
                  row.errorMessage = values.errorMessage as string;
                  affected.push({ id: row.id });
                }
              }
              return affected;
            }

            // completeCrawlJobRun: id = $id AND status = 'running', duration computed in SQL.
            const durationQuery = dialect.sqlToQuery(values.durationMs as SQL);
            statements.push({ kind: 'duration', query: durationQuery });
            assert.match(where.sql, /"crawl_job_runs"\."id" = \$\d+/);
            assert.match(where.sql, /"crawl_job_runs"\."status" = \$\d+/);
            assert.ok(where.params.includes('running'), 'completion must be guarded by status = running');
            const id = where.params.find((param) => param !== 'running') as string;
            const completedAt = new Date(durationQuery.params[0] as string | Date);
            const row = rows.get(id);
            if (!row || row.status !== 'running') return [];
            row.status = values.status as string;
            row.completedAt = values.completedAt as Date;
            row.durationMs = Math.max(0, Math.floor(completedAt.getTime() - row.startedAt.getTime()));
            row.totalSources = values.totalSources as number;
            row.succeededSources = values.succeededSources as number;
            row.failedSources = values.failedSources as number;
            row.skippedSources = values.skippedSources as number;
            row.errorMessage = values.errorMessage as string | null;
            return [{ id: row.id }];
          };
          const promise = execute();
          return Object.assign(promise, { returning: async () => promise });
        },
      }),
    }),
  };
  Object.defineProperty(dbModule, 'db', { value: fakeDb });

  const {
    completeCrawlJobRun,
    markTimedOutCrawlJobRuns,
    resolveCrawlJobTimeoutMs,
    DEFAULT_CRAWL_JOB_TIMEOUT_MS,
  } = await import('../src/services/crawlJobRuns');

  const totals = { total: 3, succeeded: 2, failed: 1, skipped: 0 };

  // 1. Completing a running job updates it once, computes duration in SQL, and stores totals.
  addRun('run-ok', 'running', new Date(Date.now() - 5_000));
  statements.length = 0;
  assert.equal(await completeCrawlJobRun('run-ok', 'succeeded', totals), true);
  const ok = rows.get('run-ok')!;
  assert.equal(ok.status, 'succeeded');
  assert.ok(ok.completedAt instanceof Date);
  assert.ok(ok.durationMs !== null && ok.durationMs >= 5_000 && ok.durationMs < 60_000);
  assert.equal(ok.totalSources, 3);
  assert.equal(ok.succeededSources, 2);
  assert.equal(ok.failedSources, 1);
  assert.equal(selectCalls, 0, 'no SELECT should precede the completion update');
  const durationSql = statements.find((s) => s.kind === 'duration');
  assert.ok(durationSql, 'duration must be computed by a SQL expression');
  assert.match(durationSql!.query.sql, /extract\(epoch/i);
  assert.match(durationSql!.query.sql, /"crawl_job_runs"\."started_at"/);
  assert.match(durationSql!.query.sql, /greatest\(0,/i);

  // 2. A late completion cannot overwrite a run that already finished.
  assert.equal(await completeCrawlJobRun('run-ok', 'failed', { total: 0, succeeded: 0, failed: 1, skipped: 0 }, 'late'), false);
  assert.equal(rows.get('run-ok')!.status, 'succeeded');
  assert.equal(rows.get('run-ok')!.errorMessage, null);

  // 3. Stale running runs are marked failed; fresh running and finished runs are untouched.
  const timeoutMs = 1_500_000;
  addRun('stale', 'running', new Date(Date.now() - timeoutMs - 60_000));
  addRun('fresh', 'running', new Date(Date.now() - 10_000));
  addRun('done', 'succeeded', new Date(Date.now() - timeoutMs - 60_000), { durationMs: 1234 });
  statements.length = 0;
  await markTimedOutCrawlJobRuns(timeoutMs);
  assert.equal(rows.get('stale')!.status, 'failed');
  assert.equal(rows.get('stale')!.durationMs, timeoutMs);
  assert.equal(rows.get('stale')!.errorMessage, 'Job exceeded its configured execution timeout.');
  assert.equal(rows.get('fresh')!.status, 'running');
  assert.equal(rows.get('done')!.status, 'succeeded');
  assert.equal(rows.get('done')!.durationMs, 1234);
  assert.match(statements[0].query.sql, /"status" = \$\d+ and "crawl_job_runs"\."started_at" < \$\d+/);

  // 4. A completion that arrives after the timeout cleanup does not overwrite the timed-out state.
  assert.equal(await completeCrawlJobRun('stale', 'succeeded', totals), false);
  assert.equal(rows.get('stale')!.status, 'failed');
  assert.equal(rows.get('stale')!.errorMessage, 'Job exceeded its configured execution timeout.');
  assert.equal(rows.get('stale')!.durationMs, timeoutMs);

  // 5. A fresh running run still completes normally after cleanup.
  assert.equal(await completeCrawlJobRun('fresh', 'skipped', { total: 1, succeeded: 0, failed: 0, skipped: 1 }), true);
  assert.equal(rows.get('fresh')!.status, 'skipped');

  // 6. Completing an unknown run is a no-op.
  assert.equal(await completeCrawlJobRun('missing', 'failed', totals), false);

  // 7. Error messages are truncated to 300 characters.
  addRun('long-error', 'running', new Date());
  await completeCrawlJobRun('long-error', 'failed', totals, 'x'.repeat(400));
  assert.equal(rows.get('long-error')!.errorMessage?.length, 300);

  // 8. Timeout resolution honours valid configuration and falls back safely otherwise.
  assert.equal(resolveCrawlJobTimeoutMs({}), DEFAULT_CRAWL_JOB_TIMEOUT_MS);
  assert.equal(resolveCrawlJobTimeoutMs({ CRAWL_JOB_TIMEOUT_MS: '' }), DEFAULT_CRAWL_JOB_TIMEOUT_MS);
  assert.equal(resolveCrawlJobTimeoutMs({ CRAWL_JOB_TIMEOUT_MS: '600000' }), 600_000);
  assert.equal(resolveCrawlJobTimeoutMs({ CRAWL_JOB_TIMEOUT_MS: '60000' }), 60_000);
  assert.equal(resolveCrawlJobTimeoutMs({ CRAWL_JOB_TIMEOUT_MS: '7200000' }), 7_200_000);
  assert.equal(resolveCrawlJobTimeoutMs({ CRAWL_JOB_TIMEOUT_MS: '1000' }), DEFAULT_CRAWL_JOB_TIMEOUT_MS);
  assert.equal(resolveCrawlJobTimeoutMs({ CRAWL_JOB_TIMEOUT_MS: '9000000' }), DEFAULT_CRAWL_JOB_TIMEOUT_MS);
  assert.equal(resolveCrawlJobTimeoutMs({ CRAWL_JOB_TIMEOUT_MS: 'soon' }), DEFAULT_CRAWL_JOB_TIMEOUT_MS);

  console.log('Crawl job run guard tests passed.');
}
