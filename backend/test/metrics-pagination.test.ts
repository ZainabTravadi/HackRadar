import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

if (!process.env.HACKRADAR_METRICS_PAGINATION_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: { ...process.env, HACKRADAR_METRICS_PAGINATION_TEST_CHILD: '1' },
  });
} else {
  void run().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

async function run() {
  const dbModule = await import('../src/db');
  let capturedLimit: number | undefined;
  let capturedOffset: number | undefined;
  let capturedOrderByCount = 0;

  const fakeDb = {
    select: () => ({
      from: () => ({
        where: () => ({
          orderBy: (...expressions: unknown[]) => {
            capturedOrderByCount = expressions.length;
            return {
            limit: (n: number) => {
              capturedLimit = n;
              return {
                offset: async (o: number) => {
                  capturedOffset = o;
                  return [];
                },
              };
            },
            };
          },
        }),
      }),
    }),
  };
  Object.defineProperty(dbModule, 'db', { value: fakeDb });

  const { getQualityReport } = await import('../src/crawler/core/metrics');

  // 1. Default compatibility (limit=100, offset=0)
  await getQualityReport(undefined, 24);
  assert.equal(capturedLimit, 100);
  assert.equal(capturedOffset, 0);

  // 2. Custom bounded limit and offset
  await getQualityReport('devpost', 24, 25, 50);
  assert.equal(capturedLimit, 25);
  assert.equal(capturedOffset, 50);
  assert.equal(capturedOrderByCount, 2);

  // Both ends of the supported pagination bounds are valid.
  await getQualityReport(undefined, 24, 1, 0);
  assert.equal(capturedLimit, 1);
  assert.equal(capturedOffset, 0);
  await getQualityReport(undefined, 24, 500, 100_000);
  assert.equal(capturedLimit, 500);
  assert.equal(capturedOffset, 100_000);

  // 3. Invalid bounds throw
  await assert.rejects(() => getQualityReport(undefined, 24, 0, 0), /Invalid limit parameter/);
  await assert.rejects(() => getQualityReport(undefined, 24, 501, 0), /Invalid limit parameter/);
  await assert.rejects(() => getQualityReport(undefined, 24, 1.5, 0), /Invalid limit parameter/);
  await assert.rejects(() => getQualityReport(undefined, 24, 10, -1), /Invalid offset parameter/);
  await assert.rejects(() => getQualityReport(undefined, 24, 10, 1.5), /Invalid offset parameter/);
  await assert.rejects(() => getQualityReport(undefined, 24, 10, 100_001), /Invalid offset parameter/);

  console.log('Metrics pagination tests passed');
}
