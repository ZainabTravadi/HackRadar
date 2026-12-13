import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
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
    const { service, getRow } = await setup();

    await service.recordCrawlFailure(source, error);
    await service.recordCrawlFailure(source, error);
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
    const { service } = await setup();

    await service.recordCrawlFailure(source, error);
    await service.recordCrawlStart(source);

    const state = await service.getState(source);
    assert.equal(state?.lastError, error);
    assert.equal(state?.totalCrawls, 1);
  });
}

async function setup() {
  let row: CrawlStateRow | undefined;
  const database = await import('../../db');
  const fakeDb = {
    select: () => ({
      from: () => ({
        where: () => ({ limit: async () => row ? [row] : [] }),
      }),
    }),
    insert: () => ({
      values: (value: CrawlStateRow) => ({
        onConflictDoUpdate: async ({ set }: { set: Partial<CrawlStateRow> }) => {
          row = row
            ? { ...row, ...set }
            : { totalCrawls: 0, totalFailures: 0, totalSuccesses: 0, ...value };
        },
      }),
    }),
  };
  Object.defineProperty(database, 'db', { value: fakeDb, configurable: true });
  const { CrawlStateService } = await import('./crawlState');
  return { service: new CrawlStateService(), getRow: () => row };
}
