import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

if (!process.env.HACKRADAR_CACHE_REFRESH_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: { ...process.env, HACKRADAR_CACHE_REFRESH_TEST_CHILD: '1' },
  });
} else {
  void run().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

async function run() {
  const recorded: Array<{ cacheType: string; status: string; itemsRefreshed?: number; errorMessage?: string | null }> = [];
  const dbModule = await import('../src/db');

  const fakeDb = {
    insert: () => ({
      values: (val: { cacheType: string; status: string; itemsRefreshed?: number; errorMessage?: string | null }) => ({
        onConflictDoUpdate: async () => {
          recorded.push(val);
        },
      }),
    }),
  };
  Object.defineProperty(dbModule, 'db', { value: fakeDb });

  const { productionScheduler } = await import('../src/crawler/core/productionScheduler');

  // 1. Default no-op handlers should record 'unsupported' with itemsRefreshed: 0
  await productionScheduler.refreshCache();
  const finalStates = recorded.filter((r) => r.status !== 'refreshing');
  assert.equal(finalStates.length, 4);
  for (const state of finalStates) {
    assert.equal(state.status, 'unsupported');
    assert.equal(state.itemsRefreshed, 0);
    assert.ok(state.errorMessage && state.errorMessage.includes('not implemented'));
  }

  // 2. Supported and failing paths
  recorded.length = 0;
  Object.defineProperty(productionScheduler, 'updateStatistics', {
    value: async () => ({ supported: true, itemsRefreshed: 42 }),
  });
  Object.defineProperty(productionScheduler, 'refreshSearchCache', {
    value: async () => {
      throw new Error('Redis unreachable');
    },
  });

  await productionScheduler.refreshCache();
  const nextStates = recorded.filter((r) => r.status !== 'refreshing');
  const statsState = nextStates.find((r) => r.cacheType === 'statistics');
  assert.equal(statsState?.status, 'completed');
  assert.equal(statsState?.itemsRefreshed, 42);

  const searchState = nextStates.find((r) => r.cacheType === 'search_cache');
  assert.equal(searchState?.status, 'failed');
  assert.equal(searchState?.itemsRefreshed, 0);
  assert.equal(searchState?.errorMessage, 'Redis unreachable');

  console.log('Cache refresh status tests passed');
}
