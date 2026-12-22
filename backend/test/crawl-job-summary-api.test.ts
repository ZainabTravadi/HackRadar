import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';

if (!process.env.HACKRADAR_CRAWL_SUMMARY_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: {
      ...process.env,
      HACKRADAR_CRAWL_SUMMARY_TEST_CHILD: '1',
      HACKRADAR_INTERNAL_SECRET: 'test-secret',
      LOCAL_SCHEDULER: 'false',
      PORT: '0',
    },
  });
} else {
  void run().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}

async function run(): Promise<void> {
  type Result = { success: boolean; skipped?: boolean };
  type CompletedRun = {
    status: string;
    totals: { total: number; succeeded: number; failed: number; skipped: number };
  };

  let results: Result[] = [];
  const completedRuns: CompletedRun[] = [];
  const timeoutCleanups: number[] = [];
  const crawlJobRuns = await import('../src/services/crawlJobRuns');
  const callOrder: string[] = [];
  Object.defineProperty(crawlJobRuns, 'markTimedOutCrawlJobRuns', {
    value: async (timeoutMs: number) => {
      timeoutCleanups.push(timeoutMs);
      callOrder.push('timeout-cleanup');
    },
  });
  Object.defineProperty(crawlJobRuns, 'startCrawlJobRun', {
    value: async () => {
      callOrder.push('start');
    },
  });
  Object.defineProperty(crawlJobRuns, 'completeCrawlJobRun', {
    value: async (
      _id: string,
      status: string,
      totals: CompletedRun['totals'],
    ) => {
      completedRuns.push({ status, totals });
    },
  });
  const scheduler = await import('../src/crawler/core/productionScheduler');
  Object.defineProperty(scheduler, 'productionScheduler', {
    value: { runFullCycle: async () => results },
  });
  const { server } = await import('../src/server');
  if (!server.listening) await once(server, 'listening');
  const address = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${address.port}`;

  const request = async () => {
    const response = await fetch(`${base}/internal/crawl`, {
      method: 'POST',
      headers: { authorization: 'Bearer test-secret' },
    });
    return {
      status: response.status,
      body: await response.json() as { success: boolean; summary: { status: string } },
    };
  };

  try {
    results = [];
    let response = await request();
    assert.equal(response.status, 200);
    // Stale running job runs are expired before the new run is recorded.
    assert.deepEqual(callOrder.slice(0, 2), ['timeout-cleanup', 'start']);
    assert.equal(timeoutCleanups[0], 1_500_000);
    assert.equal(response.body.summary.status, 'succeeded');
    assert.deepEqual(completedRuns.at(-1), {
      status: 'succeeded',
      totals: { total: 0, succeeded: 0, failed: 0, skipped: 0 },
    });

    results = [{ success: false, skipped: true }];
    response = await request();
    assert.equal(response.status, 200);
    assert.equal(response.body.summary.status, 'skipped');
    assert.equal(response.body.success, true);
    assert.deepEqual(completedRuns.at(-1), {
      status: 'skipped',
      totals: { total: 1, succeeded: 0, failed: 0, skipped: 1 },
    });

    results = [{ success: true }, { success: false, skipped: true }];
    response = await request();
    assert.equal(response.status, 200);
    assert.equal(response.body.summary.status, 'succeeded');
    assert.deepEqual(completedRuns.at(-1), {
      status: 'succeeded',
      totals: { total: 2, succeeded: 1, failed: 0, skipped: 1 },
    });

    results = [{ success: false }, { success: false, skipped: true }];
    response = await request();
    assert.equal(response.status, 500);
    assert.equal(response.body.summary.status, 'failed');
    assert.deepEqual(completedRuns.at(-1), {
      status: 'failed',
      totals: { total: 2, succeeded: 0, failed: 1, skipped: 1 },
    });
    assert.equal(timeoutCleanups.length, 4);
    assert.equal(callOrder.filter((call) => call === 'start').length, 4);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }

  console.log('Crawl job summary API tests passed.');
}
