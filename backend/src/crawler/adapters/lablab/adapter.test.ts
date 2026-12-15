import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { PgDialect } from 'drizzle-orm/pg-core';

if (!process.env.HACKRADAR_LABLAB_RECOVERY_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: { ...process.env, HACKRADAR_LABLAB_RECOVERY_TEST_CHILD: '1' },
  });
} else {
  void run().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

async function run(): Promise<void> {
  const rows = new Map([
    ['https://lablab.ai/ai-hackathons/ibm-bob-hackathon', { id: 'ibm-bob', imageUrl: '/_next/image?url=ibm-bob' }],
    ['https://lablab.ai/ai-hackathons/alpaca-ai-trading-agents-hackathon', { id: 'alpaca', imageUrl: null }],
  ]);
  const updates: Array<{ sourceId: string; imageUrl: string }> = [];
  const dialect = new PgDialect();
  const fakeDb = {
    update: () => ({
      set: (values: { imageUrl: string; updatedAt: Date }) => ({
        where: (condition: Parameters<PgDialect['sqlToQuery']>[0]) => ({
          returning: async () => {
            const query = dialect.sqlToQuery(condition);
            const sourceId = query.params.find(
              (param): param is string => typeof param === 'string' && rows.has(param),
            );
            const row = sourceId ? rows.get(sourceId) : undefined;
            if (!sourceId || !row || row.imageUrl === values.imageUrl) return [];

            row.imageUrl = values.imageUrl;
            updates.push({ sourceId, imageUrl: values.imageUrl });
            return [{ id: row.id }];
          },
        }),
      }),
    }),
  };

  const dbModule = await import('../../../db');
  Object.defineProperty(dbModule, 'db', { value: fakeDb });

  const { LablabAdapter } = await import('../lablab');
  const adapter = new LablabAdapter();
  const result = await adapter.crawlDetails();

  assert.equal(result.updatedItems, 2);
  assert.equal(result.accepted, 2);
  assert.equal(rows.get('https://lablab.ai/ai-hackathons/ibm-bob-hackathon')?.imageUrl,
    'https://storage.googleapis.com/lablab-static-eu/events/Main_Banner_IBM_BOB_Hackathon_2_vxadtnyaotelzvj2rusn6z8i.jpg');
  assert.equal(rows.get('https://lablab.ai/ai-hackathons/alpaca-ai-trading-agents-hackathon')?.imageUrl,
    'https://storage.googleapis.com/lablab-static-eu/events/main-banner_fxo90dbt1arkl5tzfnylx4yi.jpg');

  const repeatedResult = await adapter.crawlDetails();
  assert.equal(repeatedResult.updatedItems, 0);
  assert.equal(updates.length, 2);

  console.log('Lablab existing artwork refresh tests passed');
}
