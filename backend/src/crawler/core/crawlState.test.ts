import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import type { crawlState } from '../../db/schema';

type CrawlStateRow = typeof crawlState.$inferInsert;

// Keep the fake database isolated from the other backend tests.
if (!process.env.HACKRADAR_CRAWL_STATE_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: { ...process.env, HACKRADAR_CRAWL_STATE_TEST_CHILD: '1' },
  });
} else {
  const source = 'devpost';
  const error = 'Listing request failed';

  test('a successful crawl clears a persisted error and restores healthy state', async () => {
    const { service, getRow, getSelectCount } = await setup();

    await service.recordCrawlFailure(source, error);
    await service.recordCrawlFailure(source, error);
    assert.equal(getSelectCount(), 0);
    const failed = await service.getState(source);
    assert.equal(failed?.lastError, error);
    assert.equal(failed?.consecutiveFailures, 2);
    assert.equal(failed?.health, 'degraded');

    await service.recordCrawlSuccess(source);
    const recovered = await service.getState(source);
    assert.equal(getRow()?.lastError, null);
    assert.ok(recovered);
    assert.equal(recovered.lastError, undefined);
    assert.equal(recovered.consecutiveFailures, 0);
    assert.equal(recovered.health, 'healthy');
    assert.equal(recovered.totalFailures, 2);
    assert.equal(recovered.totalSuccesses, 1);
  });

  test('an update that omits the error preserves the persisted error', async () => {
    const { service, getSelectCount } = await setup();

    await service.recordCrawlFailure(source, error);
    await service.recordCrawlStart(source);
    assert.equal(getSelectCount(), 0);

    const state = await service.getState(source);
    assert.equal(state?.lastError, error);
    assert.equal(state?.totalCrawls, 1);
  });

  test('counter increments use atomic SQL expressions and transition to unhealthy at 3 failures', async () => {
    const { service, getCapturedSql } = await setup();

    await Promise.all([
      service.recordCrawlStart(source),
      service.recordCrawlStart(source),
    ]);
    const started = await service.getState(source);
    assert.equal(started?.totalCrawls, 2);

    await service.recordCrawlFailure(source, error);
    await service.recordCrawlFailure(source, error);
    await service.recordCrawlFailure(source, error);
    const failed = await service.getState(source);
    assert.equal(failed?.consecutiveFailures, 3);
    assert.equal(failed?.totalFailures, 3);
    assert.equal(failed?.health, 'unhealthy');

    const sqlTexts = getCapturedSql();
    assert.ok(sqlTexts.some((s) => s.includes('"total_crawls" + 1')));
    assert.ok(sqlTexts.some((s) => s.includes('"total_failures" + 1')));
    assert.ok(sqlTexts.some((s) => s.includes('"consecutive_failures" + 1')));
  });
}

async function setup() {
  let row: CrawlStateRow | undefined;
  let selectCount = 0;
  const capturedSql: string[] = [];
  const dialect = new PgDialect();
  const database = await import('../../db');

  const isSqlExpr = (val: unknown): val is SQL =>
    Boolean(val && typeof val === 'object' && 'queryChunks' in val);

  const fakeDb = {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => {
            selectCount += 1;
            return row ? [row] : [];
          },
        }),
      }),
    }),
    insert: () => ({
      values: (value: CrawlStateRow) => ({
        onConflictDoUpdate: async ({ set }: { set: Record<string, unknown> }) => {
          if (!row) {
            row = {
              consecutiveFailures: 0,
              totalCrawls: 0,
              totalFailures: 0,
              totalSuccesses: 0,
              health: 'healthy',
              ...value,
            };
            return;
          }
          const next: Record<string, unknown> = { ...row };
          for (const [k, v] of Object.entries(set)) {
            if (isSqlExpr(v)) {
              const rendered = dialect.sqlToQuery(v).sql;
              capturedSql.push(rendered);
              if (k === 'totalCrawls') next[k] = Number(row.totalCrawls ?? 0) + 1;
              else if (k === 'totalSuccesses') next[k] = Number(row.totalSuccesses ?? 0) + 1;
              else if (k === 'totalFailures') next[k] = Number(row.totalFailures ?? 0) + 1;
              else if (k === 'consecutiveFailures') next[k] = Number(row.consecutiveFailures ?? 0) + 1;
              else if (k === 'health') {
                const failures = Number(next.consecutiveFailures ?? row.consecutiveFailures ?? 0);
                next[k] = failures >= 3 ? 'unhealthy' : failures >= 2 ? 'degraded' : 'healthy';
              }
            } else {
              next[k] = v;
            }
          }
          row = next as CrawlStateRow;
        },
      }),
    }),
  };
  Object.defineProperty(database, 'db', { value: fakeDb, configurable: true });
  const { CrawlStateService } = await import('./crawlState');
  return {
    service: new CrawlStateService(),
    getRow: () => row,
    getSelectCount: () => selectCount,
    getCapturedSql: () => capturedSql,
  };
}
