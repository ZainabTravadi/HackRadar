import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

if (!process.env.HACKRADAR_DISCOVERY_BATCH_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: { ...process.env, HACKRADAR_DISCOVERY_BATCH_TEST_CHILD: '1' },
  });
} else {
  void run().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

async function run() {
  const dbModule = await import('../src/db');

  let ddlExecutions = 0;
  let selectCalls = 0;
  let batchInsertCalls = 0;
  const persisted = new Set<string>(['https://devpost.com/hackathons/existing']);

  const fakeDb = {
    execute: async () => {
      ddlExecutions += 1;
      return { rows: [] };
    },
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => {
            selectCalls += 1;
            return [];
          },
        }),
      }),
    }),
    insert: () => ({
      values: (rows: Array<{ canonicalUrl: string }> | { canonicalUrl: string }) => {
        const list = Array.isArray(rows) ? rows : [rows];
        return {
          onConflictDoNothing: () => ({
            returning: async () => {
              batchInsertCalls += 1;
              const inserted: Array<{ canonicalUrl: string }> = [];
              for (const row of list) {
                if (!persisted.has(row.canonicalUrl)) {
                  persisted.add(row.canonicalUrl);
                  inserted.push({ canonicalUrl: row.canonicalUrl });
                }
              }
              return inserted;
            },
          }),
        };
      },
    }),
  };
  Object.defineProperty(dbModule, 'db', { value: fakeDb });

  const { collectDiscoveryMetrics } = await import('../src/crawler/core/discoveryQueue');

  const html = `
    <a href="https://devpost.com/hackathons/existing">already in db</a>
    <a href="https://devpost.com/hackathons/new-one">new one</a>
    <a href="https://devpost.com/hackathons/new-one#section">in-page dup</a>
    <a href="https://devpost.com/hackathons/new-two">new two</a>
    <a href="https://unrelated.example/page">ignored</a>
  `;

  // 1. First run executes DDL once (2 statements: table + index), 0 selects, 1 batch insert
  const metrics1 = await collectDiscoveryMetrics(html, 'https://devpost.com/', 'devpost');
  assert.deepEqual(metrics1, {
    urlsFound: 5,
    canonicalUrls: 4,
    duplicates: 2, // 1 in-page dup + 1 already in db
    queued: 2,
    ignored: 1,
  });
  assert.equal(ddlExecutions, 2);
  assert.equal(selectCalls, 0);
  assert.equal(batchInsertCalls, 1);

  // 2. Second run reuses cached table init (0 additional DDL executions)
  const metrics2 = await collectDiscoveryMetrics(
    `<a href="https://devpost.com/hackathons/new-three">new three</a>`,
    'https://devpost.com/',
    'devpost',
  );
  assert.equal(metrics2.queued, 1);
  assert.equal(ddlExecutions, 2);
  assert.equal(selectCalls, 0);
  assert.equal(batchInsertCalls, 2);

  // 3. Pre-aborted signal rejects before hitting DB
  const controller = new AbortController();
  controller.abort(new Error('Aborted'));
  await assert.rejects(
    () => collectDiscoveryMetrics(html, 'https://devpost.com/', 'devpost', controller.signal),
    /Aborted/,
  );

  console.log('Discovery queue batch ingestion tests passed');
}
